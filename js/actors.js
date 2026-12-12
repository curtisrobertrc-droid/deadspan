// Skinned crowd. Quaternius characters are baked into one bone-matrix texture per
// mesh and drawn with a single InstancedMesh, so a large squad is one skinned draw
// (plus an outline draw on medium and high). Clips: walk, shoot or punch, hit, death.
import * as THREE from '../vendor/three.module.js?v1';

const VS = `
attribute vec4 skinIndex;
attribute vec4 skinWeight;
attribute vec3 aColor;
attribute float aTintable;
attribute float aClip;
attribute float aPhase;
attribute vec3 aTeam;
attribute float aFlash;
uniform sampler2D uBones;
uniform vec4 uOff;
uniform vec4 uN;
uniform float uPush;
uniform float uOutline;
varying vec3 vN;
varying vec3 vW;
varying vec3 vCol;
varying float vFlash;
mat4 boneAt(int frame, int bone) {
  int x = bone * 4;
  return mat4(
    texelFetch(uBones, ivec2(x, frame), 0),
    texelFetch(uBones, ivec2(x + 1, frame), 0),
    texelFetch(uBones, ivec2(x + 2, frame), 0),
    texelFetch(uBones, ivec2(x + 3, frame), 0)
  );
}
mat4 boneBlend(int clip, float phase, int bone) {
  float nfr = uN[clip];
  float base = uOff[clip];
  float ff = mod(phase, 1.0) * nfr;
  float f0 = floor(ff);
  float ft = ff - f0;
  int i0 = int(base + mod(f0, nfr));
  int i1 = int(base + mod(f0 + 1.0, nfr));
  return boneAt(i0, bone) * (1.0 - ft) + boneAt(i1, bone) * ft;
}
mat4 skinMat(int clip, float phase) {
  mat4 m = mat4(0.0);
  m += boneBlend(clip, phase, int(skinIndex.x + 0.5)) * skinWeight.x;
  m += boneBlend(clip, phase, int(skinIndex.y + 0.5)) * skinWeight.y;
  m += boneBlend(clip, phase, int(skinIndex.z + 0.5)) * skinWeight.z;
  m += boneBlend(clip, phase, int(skinIndex.w + 0.5)) * skinWeight.w;
  return m;
}
void main() {
  int clip = int(aClip + 0.1);
  mat4 sm = skinMat(clip, aPhase);
  vec3 pos = (sm * vec4(position, 1.0)).xyz;
  vec3 nrm = mat3(sm) * normal;
  pos += normalize(nrm + vec3(0.0001, 0.0, 0.0)) * uPush;
  vec4 world = modelMatrix * instanceMatrix * vec4(pos, 1.0);
  vW = world.xyz;
  vN = mat3(modelMatrix * instanceMatrix) * nrm;
  vec3 albedo = mix(aColor, aTeam, aTintable * 0.78);
  vCol = albedo;
  vFlash = aFlash;
  gl_Position = projectionMatrix * viewMatrix * world;
}
`;

const FS = `
varying vec3 vN;
varying vec3 vW;
varying vec3 vCol;
varying float vFlash;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uAmbient;
uniform vec3 uRim;
uniform float uOutline;
void main() {
  if (uOutline > 0.5) {
    gl_FragColor = vec4(0.015, 0.02, 0.035, 1.0);
    return;
  }
  vec3 N = normalize(vN);
  vec3 V = normalize(cameraPosition - vW);
  float ndl = max(dot(N, normalize(uSunDir)), 0.0);
  vec3 col = vCol * (uAmbient + uSunColor * (ndl * 0.72 + 0.28));
  float rim = pow(1.0 - max(dot(N, V), 0.0), 2.15);
  col += uRim * rim;
  col = mix(col, vec3(1.0), clamp(vFlash, 0.0, 1.0));
  gl_FragColor = vec4(col, 1.0);
}
`;

const ROAD_C = 200;
const SCALE = 0.03;
const YAW = { soldier: Math.PI, zombie: 0, goblin: 0 };

function readChars(meta, buffer) {
  const view = new DataView(buffer);
  const chars = {};
  for (const rec of meta.chars) {
    const n = rec.vertCount;
    const pos = new Float32Array(buffer, rec.oPos, n * 3);
    const nor = new Float32Array(buffer, rec.oNor, n * 3);
    const joi = new Uint8Array(buffer, rec.oJoi, n * 4);
    const wei = new Float32Array(buffer, rec.oWei, n * 4);
    const mid = new Uint8Array(buffer, rec.oMat, n);
    const idx = new Uint16Array(buffer, rec.oIdx, rec.indexCount);
    const lod = new Uint16Array(buffer, rec.oLod, rec.lodCount);
    let frames = 0;
    const off = [];
    const counts = [];
    for (const c of rec.clips) { off.push(frames); counts.push(c.frames); frames += c.frames; }
    const boneFloats = frames * rec.bones * 16;
    const bones = new Float32Array(buffer, rec.oBone, boneFloats);
    chars[rec.name] = { rec, pos, nor, joi, wei, mid, idx, lod, off, counts, frames, bones };
  }
  // touch view so unused import stays meaningful for alignment checks
  if (view.byteLength < 4) throw new Error('cast');
  return chars;
}

function makeGeom(ch, lod) {
  const g = new THREE.BufferGeometry();
  const n = ch.rec.vertCount;
  g.setAttribute('position', new THREE.BufferAttribute(ch.pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(ch.nor, 3));
  g.setAttribute('skinIndex', new THREE.BufferAttribute(ch.joi, 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(ch.wei, 4));
  const col = new Float32Array(n * 3);
  const tint = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const m = ch.mid[i];
    const c = ch.rec.colors[m] || [0.7, 0.7, 0.7];
    col[i * 3] = c[0]; col[i * 3 + 1] = c[1]; col[i * 3 + 2] = c[2];
    tint[i] = ch.rec.tintable[m] ? 1 : 0;
  }
  g.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
  g.setAttribute('aTintable', new THREE.BufferAttribute(tint, 1));
  g.setIndex(new THREE.BufferAttribute(lod ? ch.lod : ch.idx, 1));
  return g;
}

function makeMat(ch, outline) {
  const tex = new THREE.DataTexture(ch.bones, ch.rec.bones * 4, ch.frames, THREE.RGBAFormat, THREE.FloatType);
  tex.internalFormat = 'RGBA32F';
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  const uniforms = {
    uBones: { value: tex },
    uOff: { value: new THREE.Vector4(ch.off[0], ch.off[1], ch.off[2], ch.off[3]) },
    uN: { value: new THREE.Vector4(ch.counts[0], ch.counts[1], ch.counts[2], ch.counts[3]) },
    uPush: { value: outline ? 0.03 : 0 },
    uOutline: { value: outline ? 1 : 0 },
    uSunDir: { value: new THREE.Vector3(0.35, 0.75, 0.4) },
    uSunColor: { value: new THREE.Color('#ffe0b0') },
    uAmbient: { value: new THREE.Color('#6a7e96') },
    uRim: { value: new THREE.Color(outline ? '#000' : '#d7f4ff') },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: VS,
    fragmentShader: FS,
    side: outline ? THREE.BackSide : THREE.FrontSide,
  });
  mat.toneMapped = false;
  return { mat, tex };
}

const CAP = { soldier: 70, zombie: 90, goblin: 24 };

export function loadCast(scene) {
  const base = new URL('../assets/chars/', import.meta.url);
  return Promise.all([
    fetch(new URL('cast.json', base)).then(r => r.json()),
    fetch(new URL('cast.bin', base)).then(r => r.arrayBuffer()),
  ]).then(([meta, buf]) => new CharacterCast(scene, readChars(meta, buf)));
}

class CharacterCast {
  constructor(scene, chars) {
    this.chars = chars;
    this.ready = true;
    this.lod = false;
    this.stats = { draws: 0, tris: 0 };
    this.hitUntil = new Map();
    this.parts = {};
    for (const name of ['soldier', 'zombie', 'goblin']) {
      const ch = chars[name];
      const geom = makeGeom(ch, false);
      const body = makeMat(ch, false);
      const line = makeMat(ch, true);
      const max = CAP[name];
      const mesh = new THREE.InstancedMesh(geom, body.mat, max);
      const outline = new THREE.InstancedMesh(geom, line.mat, max);
      for (const m of [mesh, outline]) {
        m.count = 0;
        m.frustumCulled = false;
        m.castShadow = false;
        m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      }
      outline.renderOrder = 1;
      mesh.renderOrder = 2;
      const phase = new THREE.InstancedBufferAttribute(new Float32Array(max), 1);
      const clip = new THREE.InstancedBufferAttribute(new Float32Array(max), 1);
      const team = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3);
      const flash = new THREE.InstancedBufferAttribute(new Float32Array(max), 1);
      geom.setAttribute('aPhase', phase);
      geom.setAttribute('aClip', clip);
      geom.setAttribute('aTeam', team);
      geom.setAttribute('aFlash', flash);
      scene.add(outline, mesh);
      this.parts[name] = { ch, geom, mesh, outline, body, line, phase, clip, team, flash, max };
    }
    this._c = new THREE.Color();
    this._d = new THREE.Object3D();
  }

  setLod(on) {
    if (on === this.lod) return;
    this.lod = on;
    for (const name of Object.keys(this.parts)) {
      const p = this.parts[name];
      const src = on ? p.ch.lod : p.ch.idx;
      p.geom.setIndex(new THREE.BufferAttribute(src, 1));
    }
  }

  put(part, i, x, y, z, yaw, scale, lean, clipId, phase, team, flash) {
    this._d.position.set(x, y, z);
    this._d.rotation.set(lean, yaw, 0);
    this._d.scale.setScalar(scale);
    this._d.updateMatrix();
    part.mesh.setMatrixAt(i, this._d.matrix);
    part.outline.setMatrixAt(i, this._d.matrix);
    part.phase.setX(i, phase);
    part.clip.setX(i, clipId);
    part.team.setXYZ(i, team.r, team.g, team.b);
    part.flash.setX(i, flash);
  }

  sync(game, view, dt) {
    const tier = view.tierName || 'high';
    this.setLod(tier === 'low');
    const outlineOn = tier !== 'low';
    const t = game.t || 0;
    const px = (game.px - ROAD_C) * SCALE;
    const team0 = this._c.set(game.solColor || '#2f6fe0');
    let sh = 0;
    const counts = { soldier: 0, zombie: 0, goblin: 0 };
    const placeShadow = (x, z, s) => {
      if (!view.shadows || sh >= 250) return;
      view._dummy = view._dummy || new THREE.Object3D();
      const d = view._dummy;
      d.position.set(x, 0.05, z);
      d.rotation.set(-Math.PI / 2, 0, 0);
      d.scale.setScalar(s);
      d.updateMatrix();
      view.shadows.setMatrixAt(sh, d.matrix);
      view.shadows.setColorAt(sh, new THREE.Color(0xffffff));
      sh++;
    };

    // squad
    if (game.squad > 0 && game.state !== 'end') {
      const turn = Math.min(1, Math.abs((game.targetX || game.px) - game.px) / 80);
      const spreadK = 1.7 - turn * 0.5;
      const R = (game.squadR ? game.squadR() : 18) * spreadK;
      const n = Math.min(game.squad, tier === 'low' ? 28 : tier === 'medium' ? 48 : 64);
      const part = this.parts.soldier;
      const dur = part.ch.rec.clips[0].duration;
      const shootDur = part.ch.rec.clips[1].duration;
      for (let i = 0; i < n && counts.soldier < part.max; i++) {
        const r = n === 1 ? 0 : (R * 0.22 + R * Math.sqrt(i / n));
        const a = i * 2.399963 + 0.55;
        const gx = game.px + Math.cos(a) * r;
        const gz = Math.sin(a) * r * 0.42;
        const sc = (1.62 / part.ch.rec.height) * (0.94 + (i % 5) * 0.03);
        const team = team0.clone();
        if (game.squadTrim) team.set('#ffd24a');
        if (i % 4 === 1) team.multiplyScalar(0.78);
        else if (i % 4 === 2) team.offsetHSL(0.04, 0.08, 0.04);
        else if (i % 4 === 3) team.lerp(new THREE.Color('#f4f7fb'), 0.42);
        const shooting = game.muz > 0 || (view._shootUntil || 0) > view.time;
        const clipId = shooting ? 1 : 0;
        const phase = clipId === 1 ? ((view.time % shootDur) / shootDur) : ((t * 1.75 + i * 0.17) / dur) % 1;
        this.put(part, counts.soldier, (gx - ROAD_C) * SCALE, 0, gz * SCALE, YAW.soldier + Math.sin(i) * 0.06, sc, 0.08, clipId, phase, team, 0);
        if (i % 3 === 0) {
          const mz = gz * SCALE - Math.cos(0) * 0.35;
          view.muzzlePos.push(new THREE.Vector3((gx - ROAD_C) * SCALE, 1.15, gz * SCALE - 0.42));
        }
        placeShadow((gx - ROAD_C) * SCALE, gz * SCALE, 0.55 * sc * part.ch.rec.height * 0.34);
        counts.soldier++;
      }
    }
    if (game.muz > 0) view._shootUntil = view.time + 0.32;

    const list = game.items || [];
    for (const it of list) {
      if (!it || it.k !== 'z' || it.dead) continue;
      const ahead = (it.at - (game.dist || 0)) * SCALE;
      if (ahead < -1.5 || ahead > 42) continue;
      const kind = it.type === 'brute' ? 'goblin' : 'zombie';
      const part = this.parts[kind];
      if (counts[kind] >= part.max) continue;
      if (tier === 'low' && ahead > 26 && it.type !== 'brute') continue;
      const x = (it.x - ROAD_C) * SCALE;
      const z = -ahead;
      const scBase = kind === 'goblin' ? 2.05 : it.type === 'runner' ? 1.38 : 1.55;
      const sc = scBase / part.ch.rec.height;
      const id = it.uid || counts[kind];
      if (it.flash > 0) this.hitUntil.set(id, view.time + 0.42);
      const hit = (this.hitUntil.get(id) || 0) > view.time;
      const attack = ahead < 3.2;
      const clipId = hit ? 2 : attack ? 1 : 0;
      const dur = part.ch.rec.clips[clipId].duration;
      const rate = it.type === 'runner' ? 2.35 : it.type === 'brute' ? 1.15 : 1.55;
      const phase = clipId === 0 ? ((t * rate + (it.wob || 0)) / dur) % 1 : ((view.time % dur) / dur);
      const team = kind === 'goblin'
        ? new THREE.Color('#6d8f32')
        : new THREE.Color().setHSL(0.28 + (id % 5) * 0.015, 0.45, 0.42);
      const flash = it.flash > 0 ? Math.min(1, it.flash * 8) : 0;
      this.put(part, counts[kind], x, 0, z, YAW[kind] + Math.sin(id) * 0.12, sc, it.type === 'runner' ? 0.22 : 0.06, clipId, phase, team, flash);
      placeShadow(x, z, 0.5 * sc * part.ch.rec.height * 0.32);
      counts[kind]++;
    }

    for (const d of view.dead || []) {
      if (d.t > 1.15) continue;
      const kind = d.type === 'brute' ? 'goblin' : 'zombie';
      const part = this.parts[kind];
      if (counts[kind] >= part.max) continue;
      const sc = (kind === 'goblin' ? 2.05 : 1.55) / part.ch.rec.height;
      const phase = Math.min(0.92, d.t / 1.05);
      const team = kind === 'goblin' ? new THREE.Color('#6d8f32') : new THREE.Color('#7da05a');
      this.put(part, counts[kind], d.x, 0, d.z, YAW[kind], sc, 0.2, 3, phase, team, 0);
      counts[kind]++;
    }

    const bo = game.boss;
    if (bo && bo.active && counts.goblin < this.parts.goblin.max) {
      const part = this.parts.goblin;
      const ahead = (bo.at - (game.dist || 0)) * SCALE;
      const show = !bo.dead || (view.bossDieT && view.time - view.bossDieT < 1.3);
      if (show && ahead < 48) {
        const sc = 3.3 / part.ch.rec.height;
        const age = bo.dead && view.bossDieT ? view.time - view.bossDieT : 0;
        const hit = bo.flash > 0;
        const clipId = bo.dead ? 3 : hit ? 2 : ahead < 6 ? 1 : 0;
        const dur = part.ch.rec.clips[clipId].duration;
        const phase = clipId === 3 ? Math.min(0.9, age / 1.15) : clipId === 0 ? ((t * 0.8) / dur) % 1 : ((view.time % Math.max(0.2, dur)) / dur);
        this.put(part, counts.goblin, (bo.x - ROAD_C) * SCALE, 0, -ahead, 0, sc * (bo.dead ? 1 : 1), 0.05, clipId, phase, new THREE.Color('#8f4a32'), hit ? 0.65 : 0);
        placeShadow((bo.x - ROAD_C) * SCALE, -ahead, 1.3);
        counts.goblin++;
      }
    }

    let draws = 0, tris = 0;
    for (const name of Object.keys(this.parts)) {
      const p = this.parts[name];
      const c = counts[name];
      p.mesh.count = c;
      p.outline.count = outlineOn ? c : 0;
      if (c) {
        p.mesh.instanceMatrix.needsUpdate = true;
        p.outline.instanceMatrix.needsUpdate = true;
        p.phase.needsUpdate = true;
        p.clip.needsUpdate = true;
        p.team.needsUpdate = true;
        p.flash.needsUpdate = true;
        const per = this.lod ? (p.ch.rec.lodCount / 3) : (p.ch.rec.indexCount / 3);
        draws += 1;
        tris += per * c;
        if (outlineOn) { draws += 1; tris += per * c; }
      }
    }
    this.stats = { draws, tris: Math.round(tris), tier, lod: this.lod, counts };
    return sh;
  }
}
