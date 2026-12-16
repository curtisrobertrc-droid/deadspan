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
attribute float aMat;
uniform sampler2D uBones;
uniform vec4 uOff;
uniform vec4 uN;
uniform float uPush;
uniform float uOutline;
varying vec3 vN;
varying vec3 vW;
varying vec3 vLocal;
varying vec3 vCol;
varying float vFlash;
varying float vMat;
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
  vec3 n = normalize(nrm + vec3(0.0001, 0.0, 0.0));
  if (uPush > 0.0) {
    float sc = max(0.2, length(instanceMatrix[1].xyz));
    vec4 viewP = viewMatrix * modelMatrix * instanceMatrix * vec4(pos, 1.0);
    float dist = clamp(-viewP.z, 2.5, 42.0);
    pos += n * (uPush * dist / sc);
  }
  vec4 world = modelMatrix * instanceMatrix * vec4(pos, 1.0);
  vW = world.xyz;
  vLocal = pos;
  vN = mat3(modelMatrix * instanceMatrix) * nrm;
  vCol = mix(aColor, aTeam, clamp(aTintable, 0.0, 1.0));
  vFlash = aFlash;
  vMat = aMat;
  gl_Position = projectionMatrix * viewMatrix * world;
}
`;

const FS = `
varying vec3 vN;
varying vec3 vW;
varying vec3 vLocal;
varying vec3 vCol;
varying float vFlash;
varying float vMat;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uSky;
uniform vec3 uGround;
uniform vec3 uRim;
uniform float uOutline;
uniform float uEye;
float hash3(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float vnoise(vec3 p){
  vec3 i = floor(p); vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(hash3(i), hash3(i+vec3(1.0,0.0,0.0)), f.x), mix(hash3(i+vec3(0.0,1.0,0.0)), hash3(i+vec3(1.0,1.0,0.0)), f.x), f.y),
    mix(mix(hash3(i+vec3(0.0,0.0,1.0)), hash3(i+vec3(1.0,0.0,1.0)), f.x), mix(hash3(i+vec3(0.0,1.0,1.0)), hash3(i+vec3(1.0,1.0,1.0)), f.x), f.y),
    f.z);
}
void main() {
  if (uOutline > 0.5) {
    gl_FragColor = vec4(0.012, 0.016, 0.028, 1.0);
    return;
  }
  vec3 N = normalize(vN);
  vec3 V = normalize(cameraPosition - vW);
  vec3 L = normalize(uSunDir);
  float wrap = clamp(dot(N, L) * 0.62 + 0.38, 0.0, 1.0);
  float key = smoothstep(0.16, 0.58, wrap);
  float sky = clamp(N.y * 0.5 + 0.5, 0.0, 1.0);
  vec3 amb = mix(uGround, uSky, sky);
  float dirt = vnoise(vLocal * 2.15);
  float cavity = smoothstep(-0.35, 0.72, N.y);
  vec3 albedo = vCol * mix(0.9, 1.05, dirt) * mix(0.74, 1.0, cavity);
  float luma = dot(albedo, vec3(0.30, 0.59, 0.11));
  float specPow = 20.0;
  float specAmt = 0.07;
  if (luma > 0.52) { specPow = 42.0; specAmt = 0.2; }
  else if (luma < 0.1) { specPow = 30.0; specAmt = 0.16; }
  vec3 col = albedo * (amb + uSunColor * (0.16 + 0.84 * key));
  vec3 H = normalize(L + V);
  col += uSunColor * pow(max(dot(N, H), 0.0), specPow) * specAmt;
  float rim = pow(1.0 - max(dot(N, V), 0.0), 2.15);
  col += uRim * rim * 0.72;
  float eye = 0.0;
  if (uEye > 1.5 && abs(vMat - 3.0) < 0.5) eye = 1.0;
  if (uEye > 0.5 && uEye < 1.5 && abs(vMat - 7.0) < 0.5) eye = 1.0;
  col += vec3(0.72, 0.09, 0.06) * eye * pow(max(dot(N, V), 0.0), 1.5);
  col = mix(col, vec3(1.0), clamp(vFlash, 0.0, 0.55));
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

// Authored vertex colors, with a few materials retinted so wounds read as
// dried cloth and hair rather than bright organs, and so skin stays separated
// from the uniform. Tint weights are 0..1 mix toward the per-instance team color.
const RECOLOR = {
  soldier: { 0: [0.9, 0.7, 0.52], 4: [0.84, 0.6, 0.44] },
  zombie: { 0: [0.45, 0.63, 0.3], 2: [0.38, 0.15, 0.13], 6: [0.22, 0.17, 0.15], 7: [0.3, 0.06, 0.05] },
  goblin: { 0: [0.38, 0.56, 0.2], 2: [0.95, 0.92, 0.84], 3: [0.26, 0.05, 0.045] },
};
const TINT_W = {
  soldier: [0, 0.74, 0, 0.5, 0, 0.06],
  zombie: [0.16, 0.94, 0, 0, 0.86, 0, 0, 0],
  goblin: [0, 0.78, 0, 0],
};

function makeGeom(ch, lod) {
  const g = new THREE.BufferGeometry();
  const n = ch.rec.vertCount;
  const name = ch.rec.name;
  g.setAttribute('position', new THREE.BufferAttribute(ch.pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(ch.nor, 3));
  g.setAttribute('skinIndex', new THREE.BufferAttribute(ch.joi, 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(ch.wei, 4));
  const col = new Float32Array(n * 3);
  const tint = new Float32Array(n);
  const matId = new Float32Array(n);
  const recolor = RECOLOR[name] || {};
  const weights = TINT_W[name] || [];
  for (let i = 0; i < n; i++) {
    const m = ch.mid[i];
    const c = recolor[m] || ch.rec.colors[m] || [0.7, 0.7, 0.7];
    col[i * 3] = c[0]; col[i * 3 + 1] = c[1]; col[i * 3 + 2] = c[2];
    const w = weights[m];
    tint[i] = w != null ? w : (ch.rec.tintable[m] ? 0.55 : 0);
    matId[i] = m;
  }
  g.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
  g.setAttribute('aTintable', new THREE.BufferAttribute(tint, 1));
  g.setAttribute('aMat', new THREE.BufferAttribute(matId, 1));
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
    uPush: { value: outline ? 0.0044 : 0 },
    uOutline: { value: outline ? 1 : 0 },
    uSunDir: { value: new THREE.Vector3(0.25, 0.82, 0.42).normalize() },
    uSunColor: { value: new THREE.Color('#ffe2b8') },
    uSky: { value: new THREE.Color('#8ea4bc') },
    uGround: { value: new THREE.Color('#3a332c') },
    uRim: { value: new THREE.Color(outline ? '#000' : '#f4fbff') },
    uEye: { value: ch.rec.name === 'goblin' ? 2 : ch.rec.name === 'zombie' ? 1 : 0 },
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

const Z_LOOK = [
  { team: '#4d682e', bulk: 1, sx: 1, sy: 1, sz: 1 },
  { team: '#2f4d72', bulk: 0.98, sx: 1.02, sy: 1.02, sz: 0.96 },
  { team: '#8c3a2c', bulk: 1.04, sx: 1.06, sy: 0.98, sz: 1.04 },
];
function zombieLook(type, id) {
  const n = (id | 0) % 3;
  if (type === 'brute') return { team: '#2c211c', bulk: 1, sx: 1.28, sy: 0.98, sz: 1.18 };
  if (type === 'runner') return { team: '#d03a32', bulk: 0.98, sx: 0.78, sy: 1.12, sz: 0.86 };
  return Z_LOOK[n];
}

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
    this._ink = new THREE.Color();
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

  put(part, i, x, y, z, yaw, scale, lean, clipId, phase, team, flash, roll = 0, sx = 1, sy = 1, sz = 1) {
    this._d.position.set(x, y, z);
    this._d.rotation.set(lean, yaw, roll || 0);
    this._d.scale.set(scale * sx, scale * sy, scale * sz);
    this._d.updateMatrix();
    part.mesh.setMatrixAt(i, this._d.matrix);
    part.outline.setMatrixAt(i, this._d.matrix);
    part.phase.setX(i, phase);
    part.clip.setX(i, clipId);
    part.team.setXYZ(i, team.r, team.g, team.b);
    part.flash.setX(i, flash);
  }

  poseReview(view) {
    const d = this._sun || (this._sun = new THREE.Vector3(0.35, 0.86, 0.38));
    d.set(0.35, 0.86, 0.38).normalize();
    for (const name of Object.keys(this.parts)) {
      const p = this.parts[name];
      p.body.mat.uniforms.uSunDir.value.copy(d);
      p.line.mat.uniforms.uSunDir.value.copy(d);
    }
    const death = view.review === 'death';
    const portrait = (view.camera.aspect || 1) < 0.95;
    const counts = { soldier: 0, zombie: 0, goblin: 0 };
    const runPhase = [0.08, 0.34, 0.58, 0.8, 0.18, 0.46, 0.7, 0.22, 0.4, 0.62];
    const phaseOf = (i) => death ? 0.5 : runPhase[i % runPhase.length];
    const clip = death ? 3 : 0;
    const y = 0.06;
    const soldiers = portrait
      ? [[-1.15, 2.55], [-0.4, 2.55], [0.4, 2.55], [1.15, 2.55]]
      : [[-3.85, 0.12], [-3.0, 0.12], [-2.15, 0.12], [-1.3, 0.12]];
    const squad = this.parts.soldier;
    const scS = 2.05 / squad.ch.rec.height;
    const vests = ['#2c6fe0', '#1a4eae', '#3c86e4', '#163e8c'];
    soldiers.forEach((p, i) => {
      this.put(squad, i, p[0], y, p[1], YAW.soldier - 0.55, scS * (0.97 + (i % 2) * 0.05), death ? 0 : 0.08, clip, phaseOf(i), this._ink.set(vests[i]), 0);
      counts.soldier++;
    });
    const horde = portrait
      ? [
        ['zombie', 'zombie', -1.35, -0.15, 0],
        ['zombie', 'zombie', -0.45, -0.15, 1],
        ['zombie', 'zombie', 0.45, -0.15, 2],
        ['zombie', 'runner', 1.35, -0.15, 3],
        ['goblin', 'brute', -0.75, -2.15, 4],
        ['goblin', 'boss', 0.85, -2.15, 5],
      ]
      : [
        ['zombie', 'zombie', -0.3, 0.1, 0],
        ['zombie', 'zombie', 0.55, 0.1, 1],
        ['zombie', 'zombie', 1.4, 0.1, 2],
        ['zombie', 'runner', 2.25, 0.1, 3],
        ['goblin', 'brute', 2.95, 0.04, 4],
        ['goblin', 'boss', 3.85, 0, 5],
      ];
    for (const row of horde) {
      const kind = row[0];
      const type = row[1];
      const x = row[2];
      const z = row[3];
      const slot = row[4];
      const mesh = this.parts[kind];
      const look = type === 'boss'
        ? { team: '#8a3a2c', bulk: 1, sx: 1.18, sy: 1.06, sz: 1.14 }
        : zombieLook(type, slot);
      const base = type === 'boss' ? 2.85 : kind === 'goblin' ? 2.45 : type === 'runner' ? 1.95 : 2.15;
      const sc = base * look.bulk / mesh.ch.rec.height;
      const lean = death ? 0 : type === 'runner' ? 0.42 : type === 'boss' || type === 'brute' ? 0.06 : 0.14;
      const yaw = (slot % 2 ? 0.18 : -0.12);
      this.put(mesh, counts[kind], x, y, z, yaw, sc, lean, clip, phaseOf(4 + slot), this._ink.set(look.team), 0, death ? 0 : (type === 'runner' ? 0.03 : 0.08), look.sx, look.sy, look.sz);
      counts[kind]++;
    }
    for (const name of Object.keys(this.parts)) {
      const p = this.parts[name];
      const c = counts[name];
      p.mesh.count = c;
      p.outline.count = c;
      if (!c) continue;
      p.mesh.instanceMatrix.needsUpdate = true;
      p.outline.instanceMatrix.needsUpdate = true;
      p.phase.needsUpdate = true;
      p.clip.needsUpdate = true;
      p.team.needsUpdate = true;
      p.flash.needsUpdate = true;
    }
    return 0;
  }

  sync(game, view, dt) {
    const tier = view.tierName || 'high';
    this.setLod(tier === 'low');
    const outlineOn = tier !== 'low';
    const t = game.t || 0;
    if (view.review) { this.setLod(false); return this.poseReview(view); }
    if (view.sun) {
      const d = this._sun || (this._sun = new THREE.Vector3());
      d.copy(view.sun.position).sub(view.sun.target.position);
      if (d.lengthSq() > 0.01) d.normalize();
      else d.set(0.25, 0.82, 0.42).normalize();
      for (const name of Object.keys(this.parts)) {
        const p = this.parts[name];
        p.body.mat.uniforms.uSunDir.value.copy(d);
        p.line.mat.uniforms.uSunDir.value.copy(d);
      }
    }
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
    if (game.squad > 0 && game.state === 'play') {
      const n = Math.min(game.squad, tier === 'low' ? 12 : 16);
      const part = this.parts.soldier;
      const shootDur = part.ch.rec.clips[1].duration;
      const cols = 4;
      const vests = ['#2c6fe0', '#1a4eae', '#3c86e4', '#163e8c'];
      for (let i = 0; i < n && counts.soldier < part.max; i++) {
        const col = i % cols;
        const row = (i / cols) | 0;
        const rowN = Math.min(cols, n - row * cols);
        const gx = game.px + (col - (rowN - 1) / 2) * 26;
        const gz = 10 - row * 18;
        const sc = (2.05 / part.ch.rec.height) * (0.96 + (i % 3) * 0.03);
        const team = team0.clone();
        if (game.squadTrim) team.set('#ffd24a');
        else team.set(vests[i % vests.length]);
        const shooting = game.muz > 0 || (view._shootUntil || 0) > view.time;
        const clipId = shooting ? 1 : 0;
        const phase = clipId === 1 ? ((view.time * 1.65) % shootDur) / shootDur : (t * 2.45 + i * 0.17) % 1;
        this.put(part, counts.soldier, (gx - ROAD_C) * SCALE, 0.04, gz * SCALE, YAW.soldier + Math.sin(i) * 0.06, sc, 0.1, clipId, phase, team, 0);
        if (i % 3 === 0) {
          const mz = gz * SCALE - Math.cos(0) * 0.35;
          view.muzzlePos.push(new THREE.Vector3((gx - ROAD_C) * SCALE, 1.45, gz * SCALE - 0.55));
        }
        placeShadow((gx - ROAD_C) * SCALE, gz * SCALE, 0.85 * sc * part.ch.rec.height * 0.34);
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
      const id = it.uid || counts[kind];
      const look = zombieLook(it.type, id);
      const scBase = (kind === 'goblin' ? 2.75 : it.type === 'runner' ? 1.95 : 2.15) * look.bulk;
      const sc = scBase / part.ch.rec.height;
      if (it.flash > 0) this.hitUntil.set(id, view.time + 0.42);
      const hit = (this.hitUntil.get(id) || 0) > view.time;
      const attack = ahead < 3.2;
      const clipId = hit ? 2 : attack ? 1 : 0;
      const dur = part.ch.rec.clips[clipId].duration;
      const hz = it.type === 'runner' ? 2.8 : it.type === 'brute' ? 1.32 : 1.9 + (id % 4) * 0.07;
      const phase = clipId === 0 ? (t * hz + (it.wob || 0) * 0.17) % 1 : ((view.time * (clipId === 1 ? 1.3 : 1)) / dur) % 1;
      const flash = it.flash > 0 ? Math.min(1, it.flash * 6) : 0;
      const roll = it.type === 'runner' || kind === 'goblin' ? Math.sin(phase * 6.2832) * 0.04 : Math.sin(phase * 6.2832 + id) * 0.14;
      const lean = it.type === 'runner' ? 0.42 : kind === 'goblin' ? 0.08 : 0.16;
      this.put(part, counts[kind], x, 0.04, z, YAW[kind] + Math.sin(id) * 0.1, sc, lean, clipId, phase, this._ink.set(look.team), flash, roll, look.sx, look.sy, look.sz);
      placeShadow(x, z, 0.85 * sc * part.ch.rec.height * 0.34);
      counts[kind]++;
    }

    for (const d of view.dead || []) {
      if (d.t > 1.45) continue;
      const kind = d.type === 'brute' ? 'goblin' : 'zombie';
      const part = this.parts[kind];
      if (counts[kind] >= part.max) continue;
      const look = zombieLook(d.type, d.uid || 0);
      const sc = ((kind === 'goblin' ? 2.75 : d.type === 'runner' ? 1.95 : 2.15) * look.bulk) / part.ch.rec.height;
      const phase = Math.min(0.96, d.t / 1.35);
      this.put(part, counts[kind], d.x, 0, d.z, YAW[kind], sc, 0.16, 3, phase, this._ink.set(look.team), 0, 0, look.sx, look.sy, look.sz);
      counts[kind]++;
    }

    const bo = game.boss;
    if (bo && bo.active && counts.goblin < this.parts.goblin.max) {
      const part = this.parts.goblin;
      const ahead = (bo.at - (game.dist || 0)) * SCALE;
      const show = !bo.dead || (view.bossDieT && view.time - view.bossDieT < 1.3);
      if (show && ahead < 48) {
        const sc = 4.15 / part.ch.rec.height;
        const age = bo.dead && view.bossDieT ? view.time - view.bossDieT : 0;
        const hit = bo.flash > 0;
        const clipId = bo.dead ? 3 : hit ? 2 : ahead < 6 ? 1 : 0;
        const dur = part.ch.rec.clips[clipId].duration;
        const phase = clipId === 3 ? Math.min(0.96, age / 1.35) : clipId === 0 ? (t * 1.35) % 1 : ((view.time * 1.15) % Math.max(0.2, dur)) / dur;
        this.put(part, counts.goblin, (bo.x - ROAD_C) * SCALE, 0, -ahead, 0, sc, 0.06, clipId, phase, this._ink.set('#7a3428'), hit ? 0.55 : 0, 0, 1.12, 1.02, 1.08);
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
