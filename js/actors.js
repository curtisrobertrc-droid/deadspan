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
varying vec3 vBind;
varying vec3 vCol;
varying float vFlash;
varying float vMat;
varying float vClip;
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
  vBind = position;
  vN = mat3(modelMatrix * instanceMatrix) * nrm;
  vCol = mix(aColor, aTeam, clamp(aTintable, 0.0, 1.0));
  vFlash = aFlash;
  vMat = aMat;
  vClip = aClip;
  gl_Position = projectionMatrix * viewMatrix * world;
}
`;

const FS = `
varying vec3 vN;
varying vec3 vW;
varying vec3 vLocal;
varying vec3 vBind;
varying vec3 vCol;
varying float vFlash;
varying float vMat;
varying float vClip;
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
    gl_FragColor = vec4(0.02, 0.03, 0.045, 1.0);
    return;
  }
  vec3 N = normalize(vN);
  vec3 V = normalize(cameraPosition - vW);
  vec3 L = normalize(uSunDir);
  float soldier = uEye < 0.5 ? 1.0 : 0.0;
  float zombie = (uEye > 0.5 && uEye < 1.5) ? 1.0 : 0.0;
  float goblin = uEye > 1.5 ? 1.0 : 0.0;
  float mat = vMat;
  float grain = vnoise(vBind * 3.1);
  float fine = vnoise(vBind * 8.4);
  float specPow = 22.0;
  float specAmt = 0.08;
  vec3 albedo = vCol;
  if (soldier > 0.5) {
    if (abs(mat - 5.0) < 0.5) {
      float brim = smoothstep(0.02, 0.42, vBind.z) * smoothstep(3.02, 2.52, vBind.y);
      float crown = smoothstep(2.85, 3.22, vBind.y);
      albedo *= mix(0.62, 1.16, crown);
      albedo *= mix(1.0, 0.42, brim);
      specPow = 72.0; specAmt = 0.48;
    } else if (abs(mat - 4.0) < 0.5) {
      albedo = vec3(0.04, 0.07, 0.09);
      specPow = 96.0; specAmt = 0.85;
    } else if (abs(mat - 1.0) < 0.5) {
      float plate = smoothstep(0.02, 0.28, vBind.z) * smoothstep(0.62, 0.12, abs(vBind.x));
      float shoulder = smoothstep(0.38, 0.85, abs(vBind.x));
      albedo = mix(albedo * 0.78, albedo * 1.22, plate);
      albedo = mix(albedo, albedo * vec3(1.12, 1.16, 1.22), shoulder);
      float seam = smoothstep(0.045, 0.0, abs(abs(vBind.x) - 0.2));
      albedo *= mix(1.0, 0.62, seam);
      if (shoulder > 0.45) { specPow = 40.0; specAmt = 0.28; }
    } else if (abs(mat - 2.0) < 0.5) {
      float pack = smoothstep(-0.02, -0.2, vBind.z);
      albedo *= mix(0.9, 1.18, fine);
      specPow = mix(64.0, 18.0, pack);
      specAmt = mix(0.4, 0.06, pack);
    } else {
      albedo *= mix(0.92, 1.06, grain);
    }
  } else if (zombie > 0.5) {
    if (abs(mat - 0.0) < 0.5) {
      vec3 hide = vec3(0.46, 0.54, 0.36);
      vec3 jacket = mix(vec3(0.16, 0.11, 0.09), vCol, 0.12);
      vec3 trousers = vec3(0.055, 0.06, 0.065);
      float head = smoothstep(2.2, 2.42, vBind.y);
      float hands = smoothstep(0.58, 0.92, abs(vBind.x)) * smoothstep(0.85, 1.2, vBind.y) * (1.0 - head);
      float legs = smoothstep(1.2, 0.72, vBind.y);
      albedo = mix(jacket, hide, clamp(head + hands, 0.0, 1.0));
      albedo = mix(albedo, trousers, legs);
      albedo *= mix(0.88, 1.08, grain);
      albedo = mix(albedo, albedo * vec3(0.72, 0.8, 0.62), smoothstep(0.72, 0.94, fine) * head * 0.45);
      float jaw = smoothstep(0.18, 0.4, vBind.z) * smoothstep(2.12, 2.32, vBind.y) * smoothstep(2.58, 2.4, vBind.y);
      float brow = smoothstep(0.16, 0.38, vBind.z) * smoothstep(2.68, 2.86, vBind.y) * smoothstep(3.02, 2.88, vBind.y);
      float socket = smoothstep(0.18, 0.4, vBind.z) * smoothstep(2.42, 2.55, vBind.y) * smoothstep(2.82, 2.66, vBind.y);
      albedo = mix(albedo, albedo * vec3(0.45, 0.5, 0.4), jaw * 0.75);
      albedo *= mix(1.0, 0.55, brow);
      albedo = mix(albedo, vec3(0.07, 0.06, 0.05), socket * 0.9);
    } else if (abs(mat - 1.0) < 0.5 || abs(mat - 4.0) < 0.5) {
      float tear = smoothstep(0.7, 0.92, grain);
      albedo = mix(vec3(0.14, 0.1, 0.09), vCol, 0.12);
      albedo *= mix(0.82, 1.08, fine);
      albedo = mix(albedo, albedo * vec3(0.28, 0.24, 0.2), tear * 0.85);
    } else if (abs(mat - 3.0) < 0.5) {
      albedo = vec3(0.055, 0.06, 0.065) * mix(0.9, 1.05, fine);
    } else if (abs(mat - 2.0) < 0.5) {
      albedo = mix(albedo, vec3(0.26, 0.14, 0.12), 0.4);
      albedo *= mix(0.72, 1.05, grain);
    } else if (abs(mat - 5.0) < 0.5) {
      float rib = abs(sin(vBind.y * 17.0));
      albedo = mix(albedo * 0.62, albedo * 1.18, smoothstep(0.25, 0.85, rib));
      specPow = 16.0; specAmt = 0.06;
    } else if (abs(mat - 6.0) < 0.5) {
      albedo = mix(vec3(0.14, 0.1, 0.09), albedo, 0.4);
      albedo *= mix(0.65, 1.12, grain);
    } else if (abs(mat - 7.0) < 0.5) {
      albedo = vec3(0.04, 0.015, 0.012);
    } else {
      albedo *= mix(0.86, 1.05, grain);
    }
  } else if (goblin > 0.5) {
    if (abs(mat - 0.0) < 0.5) {
      albedo *= mix(0.74, 1.18, grain);
      albedo = mix(albedo, albedo * vec3(0.62, 0.78, 0.48), smoothstep(0.75, 0.95, fine) * 0.6);
      float brow = smoothstep(0.2, 0.42, vBind.z) * smoothstep(2.7, 2.95, vBind.y);
      albedo *= mix(1.0, 0.5, brow);
    } else if (abs(mat - 2.0) < 0.5) {
      albedo = vec3(0.93, 0.9, 0.8);
      specPow = 28.0; specAmt = 0.22;
    } else if (abs(mat - 3.0) < 0.5) {
      albedo = vec3(0.06, 0.015, 0.012);
    } else {
      albedo *= mix(0.8, 1.05, fine);
    }
  }
  float ndl = dot(N, L);
  float wrap = clamp(ndl * 0.52 + (soldier > 0.5 ? 0.28 : 0.4), 0.0, 1.0);
  float key = smoothstep(soldier > 0.5 ? 0.3 : 0.2, soldier > 0.5 ? 0.66 : 0.58, wrap);
  float sky = clamp(N.y * 0.5 + 0.5, 0.0, 1.0);
  vec3 amb = mix(uGround, uSky, sky);
  float cavity = smoothstep(-0.15, 0.8, N.y);
  albedo *= mix(soldier > 0.5 ? 0.58 : 0.5, 1.0, cavity);
  float sunAmt = soldier > 0.5 ? (0.06 + 1.02 * key) : (0.04 + 0.55 * key);
  vec3 col = albedo * (amb * (soldier > 0.5 ? 0.72 : 0.5) + uSunColor * sunAmt);
  vec3 H = normalize(L + V);
  col += uSunColor * pow(max(dot(N, H), 0.0), specPow) * specAmt;
  float rimPow = soldier > 0.5 ? 1.55 : 2.35;
  float rim = pow(1.0 - max(dot(N, V), 0.0), rimPow);
  col += uRim * rim * (soldier > 0.5 ? 1.05 : 0.2);
  float eye = 0.0;
  if (goblin > 0.5 && abs(mat - 3.0) < 0.5) eye = 1.0;
  if (zombie > 0.5 && abs(mat - 7.0) < 0.5) eye = 1.0;
  if (eye > 0.5) {
    float core = pow(max(dot(N, V), 0.0), 1.6);
    col = mix(vec3(0.08, 0.012, 0.01), vec3(1.0, 0.28, 0.08), core);
    col += vec3(1.0, 0.16, 0.05) * core;
  }
  if (soldier > 0.5 && abs(mat - 4.0) < 0.5) {
    float glint = pow(max(dot(N, H), 0.0), 28.0);
    col += vec3(0.75, 0.92, 1.0) * (0.35 + glint);
  }
  if (vClip > 2.5) col = mix(col, col * vec3(0.42, 0.36, 0.34), 0.62);
  else if (vClip > 1.5) col = mix(col, vec3(1.0, 0.82, 0.7), 0.22);
  col = mix(col, vec3(1.0, 0.96, 0.9), clamp(vFlash, 0.0, 0.72));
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
  soldier: { 0: [0.93, 0.74, 0.56], 4: [0.05, 0.08, 0.1], 5: [0.16, 0.22, 0.3] },
  zombie: { 0: [0.58, 0.62, 0.48], 1: [0.27, 0.22, 0.2], 2: [0.32, 0.14, 0.12], 3: [0.1, 0.11, 0.13], 4: [0.16, 0.15, 0.14], 5: [0.72, 0.68, 0.58], 6: [0.2, 0.15, 0.12], 7: [0.12, 0.03, 0.02] },
  goblin: { 0: [0.4, 0.52, 0.22], 2: [0.95, 0.92, 0.84], 3: [0.22, 0.04, 0.03] },
};
const TINT_W = {
  soldier: [0, 0.82, 0, 0.45, 0, 0.35],
  zombie: [0.06, 0.32, 0, 0, 0.22, 0, 0, 0],
  goblin: [0.28, 0.82, 0, 0],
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
    uPush: { value: outline ? (ch.rec.name === 'soldier' ? 0.0064 : 0.005) : 0 },
    uOutline: { value: outline ? 1 : 0 },
    uSunDir: { value: new THREE.Vector3(0.25, 0.82, 0.42).normalize() },
    uSunColor: { value: new THREE.Color(ch.rec.name === 'soldier' ? '#fff3d4' : '#ffe2b8') },
    uSky: { value: new THREE.Color('#8ea4bc') },
    uGround: { value: new THREE.Color('#3a332c') },
    uRim: { value: new THREE.Color(outline ? '#000' : ch.rec.name === 'soldier' ? '#eaf6ff' : ch.rec.name === 'goblin' ? '#e08058' : '#b6e07a') },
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
  { team: '#5a6234', bulk: 1, sx: 1.04, sy: 0.96, sz: 1.02, kit: 'shambler' },
  { team: '#3a5270', bulk: 1.02, sx: 0.96, sy: 1.04, sz: 0.98, kit: 'shambler' },
  { team: '#6a4632', bulk: 1.05, sx: 1.08, sy: 0.94, sz: 1.06, kit: 'shambler' },
];
function zombieLook(type, id) {
  const n = (id | 0) % 3;
  if (type === 'brute') return { team: '#241c18', bulk: 1.06, sx: 1.34, sy: 0.98, sz: 1.26, kit: 'brute' };
  if (type === 'runner') return { team: '#c44538', bulk: 0.96, sx: 0.74, sy: 1.14, sz: 0.8, kit: 'runner' };
  if (type === 'boss') return { team: '#8a3428', bulk: 1.08, sx: 1.24, sy: 1.08, sz: 1.18, kit: 'brute' };
  return Z_LOOK[n];
}

const GEAR_VS = `
varying vec3 vN;
varying vec3 vCol;
varying vec3 vW;
void main() {
  vec4 world = modelMatrix * instanceMatrix * vec4(position, 1.0);
  vW = world.xyz;
  vN = mat3(modelMatrix * instanceMatrix) * normal;
  vCol = instanceColor;
  gl_Position = projectionMatrix * viewMatrix * world;
}
`;
const GEAR_FS = `
varying vec3 vN;
varying vec3 vCol;
varying vec3 vW;
uniform vec3 uSunDir;
uniform vec3 uRim;
void main() {
  vec3 N = normalize(vN);
  vec3 V = normalize(cameraPosition - vW);
  vec3 L = normalize(uSunDir);
  float ndl = clamp(dot(N, L), 0.0, 1.0);
  float key = smoothstep(0.08, 0.72, ndl);
  float rim = pow(1.0 - max(dot(N, V), 0.0), 1.7);
  vec3 col = vCol * (0.28 + 0.85 * key);
  col += uRim * rim * 0.55;
  float metal = smoothstep(0.62, 0.92, max(vCol.r, max(vCol.g, vCol.b)));
  vec3 H = normalize(L + V);
  col += vec3(1.0, 0.96, 0.9) * pow(max(dot(N, H), 0.0), 48.0) * (0.08 + metal * 0.35);
  col += vCol * metal * 0.15;
  gl_FragColor = vec4(col, 1.0);
}
`;

function gearLocal(x, y, z, sx, sy, sz, rx = 0, rz = 0) {
  const o = new THREE.Object3D();
  o.position.set(x, y, z);
  o.rotation.set(rx, 0, rz);
  o.scale.set(sx, sy, sz);
  o.updateMatrix();
  return o.matrix.clone();
}

function createGear(scene) {
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uSunDir: { value: new THREE.Vector3(0.35, 0.86, 0.38).normalize() },
      uRim: { value: new THREE.Color('#e7f3ff') },
    },
    vertexShader: GEAR_VS,
    fragmentShader: GEAR_FS,
  });
  mat.toneMapped = false;
  const box = new THREE.BoxGeometry(1, 1, 1);
  const pieces = [];
  const piece = (x, y, z, sx, sy, sz, color, max, rx = 0, rz = 0) => {
    const mesh = new THREE.InstancedMesh(box, mat, max);
    mesh.count = 0;
    mesh.frustumCulled = false;
    mesh.castShadow = false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    const c = new THREE.Color(color);
    for (let i = 0; i < max; i++) mesh.setColorAt(i, c);
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    scene.add(mesh);
    const rec = { mesh, local: gearLocal(x, y, z, sx, sy, sz, rx, rz), n: 0, max };
    pieces.push(rec);
    return rec;
  };
  const kits = {
    soldier: [
      // Slim pack: ~33% narrower and shallower than the old slab, with a lid and a pouch.
      piece(0, 1.52, -0.4, 0.5, 0.7, 0.24, '#152033', 70),
      piece(0, 1.9, -0.38, 0.42, 0.08, 0.2, '#243044', 70),
      piece(0, 1.38, -0.53, 0.22, 0.2, 0.05, '#3a5168', 70),
      piece(-0.12, 1.78, -0.26, 0.045, 0.5, 0.05, '#0c1016', 70),
      piece(0.12, 1.78, -0.26, 0.045, 0.5, 0.05, '#0c1016', 70),
      // Shoulder caps sit on the vest, they do not stick past the arms.
      piece(-0.46, 2.1, 0.02, 0.24, 0.09, 0.24, '#8ea0b4', 70),
      piece(0.46, 2.1, 0.02, 0.24, 0.09, 0.24, '#8ea0b4', 70),
      piece(0, 2.68, 0.42, 1.05, 0.06, 0.32, '#10161e', 70, -0.35, 0),
      piece(0, 2.56, 0.5, 0.62, 0.16, 0.06, '#7ec8ea', 70),
      // Rifle hugs the right ribs. Long axis is +Z, which yaw turns down the bridge.
      piece(0.34, 1.32, 0.32, 0.06, 0.07, 0.72, '#1a1c22', 70),
      piece(0.34, 1.26, -0.1, 0.07, 0.14, 0.2, '#5c4030', 70),
      piece(0.34, 1.35, 0.86, 0.035, 0.035, 0.36, '#4e565f', 70),
      piece(0.34, 1.16, 0.22, 0.045, 0.12, 0.07, '#101216', 70),
    ],
    shambler: [],
    runner: [],
    brute: [
      piece(-0.82, 2.22, 0.12, 0.46, 0.4, 0.46, '#2a221c', 24),
      piece(0.9, 2.02, 0.1, 0.54, 0.28, 0.42, '#3d3228', 24),
      piece(0, 2.95, 0.42, 0.7, 0.16, 0.2, '#1a1412', 24),
    ],
  };
  return { mat, pieces, kits };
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
    this._m = new THREE.Matrix4();
    this._tip = new THREE.Vector3();
    this.gear = createGear(scene);
    this.muzzles = [];
  }

  beginGear() {
    for (const p of this.gear.pieces) p.n = 0;
    this.muzzles.length = 0;
  }

  stamp(kit) {
    const parts = this.gear.kits[kit];
    if (!parts) return;
    for (const p of parts) {
      if (p.n >= p.max) continue;
      this._m.multiplyMatrices(this._d.matrix, p.local);
      p.mesh.setMatrixAt(p.n++, this._m);
    }
  }

  endGear() {
    for (const p of this.gear.pieces) {
      p.mesh.count = p.n;
      if (p.n) p.mesh.instanceMatrix.needsUpdate = true;
    }
  }

  aimSun(dir) {
    for (const name of Object.keys(this.parts)) {
      const p = this.parts[name];
      p.body.mat.uniforms.uSunDir.value.copy(dir);
      p.line.mat.uniforms.uSunDir.value.copy(dir);
    }
    this.gear.mat.uniforms.uSunDir.value.copy(dir);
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

  put(part, i, x, y, z, yaw, scale, lean, clipId, phase, team, flash, roll = 0, sx = 1, sy = 1, sz = 1, kit = '') {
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
    if (kit && clipId !== 3) this.stamp(kit);
  }

  poseReview(view) {
    const d = this._sun || (this._sun = new THREE.Vector3(0.35, 0.86, 0.38));
    d.set(0.35, 0.86, 0.38).normalize();
    this.aimSun(d);
    this.beginGear();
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
      this.put(squad, i, p[0], y, p[1], YAW.soldier - 0.55, scS * (0.97 + (i % 2) * 0.05), death ? 0 : 0.08, clip, phaseOf(i), this._ink.set(vests[i]), 0, 0, 1, 1, 1, death ? '' : 'soldier');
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
      const look = type === 'boss' ? zombieLook('boss', slot) : zombieLook(type, slot);
      const base = type === 'boss' ? 2.85 : kind === 'goblin' ? 2.45 : type === 'runner' ? 1.95 : 2.15;
      const sc = base * look.bulk / mesh.ch.rec.height;
      const lean = death ? 0 : type === 'runner' ? 0.42 : type === 'boss' || type === 'brute' ? 0.06 : 0.14;
      const yaw = (slot % 2 ? 0.18 : -0.12);
      this.put(mesh, counts[kind], x, y, z, yaw, sc, lean, clip, phaseOf(4 + slot), this._ink.set(look.team), 0, death ? 0 : (type === 'runner' ? 0.03 : 0.08), look.sx, look.sy, look.sz, death ? '' : look.kit);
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
    this.endGear();
    return 0;
  }

  sync(game, view, dt) {
    const tier = view.tierName || 'high';
    this.setLod(tier === 'low');
    const outlineOn = tier !== 'low';
    const t = game.t || 0;
    this.beginGear();
    if (view.review) { this.setLod(false); return this.poseReview(view); }
    if (view.sun) {
      const d = this._sun || (this._sun = new THREE.Vector3());
      d.copy(view.sun.position).sub(view.sun.target.position);
      if (d.lengthSq() > 0.01) d.normalize();
      else d.set(0.25, 0.82, 0.42).normalize();
      this.aimSun(d);
    }
    const px = (game.px - ROAD_C) * SCALE;
    const team0 = this._c.set(game.solColor || '#2f6fe0');
    let sh = 0;
    const counts = { soldier: 0, zombie: 0, goblin: 0 };
    const placeShadow = (x, z, s) => {
      if (!view.shadows || sh >= 250) return;
      view._dummy = view._dummy || new THREE.Object3D();
      const d = view._dummy;
      d.position.set(x, 0.04, z);
      d.rotation.set(-Math.PI / 2, 0, 0);
      d.scale.set(s * 0.78, s * 0.5, 1);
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
        const sc = (2.16 / part.ch.rec.height) * (0.97 + (i % 3) * 0.025);
        const team = team0.clone();
        if (game.squadTrim) team.set('#ffd24a');
        else team.set(vests[i % vests.length]);
        const shooting = game.muz > 0 || (view._shootUntil || 0) > view.time;
        const clipId = shooting ? 1 : 0;
        const phase = clipId === 1 ? ((view.time * 1.65) % shootDur) / shootDur : (t * 2.35 + i * 0.17) % 1;
        const recoil = shooting ? 0.02 + Math.sin(view.time * 28 + i) * 0.035 : 0.11;
        this.put(part, counts.soldier, (gx - ROAD_C) * SCALE, 0.0, gz * SCALE, YAW.soldier + Math.sin(i) * 0.04, sc, recoil, clipId, phase, team, 0, 0, 1, 1, 1, 'soldier');
        if (this.muzzles.length < 8) {
          this._tip.set(0.34, 1.35, 1.04).applyMatrix4(this._d.matrix);
          this.muzzles.push(this._tip.clone());
        }
        placeShadow((gx - ROAD_C) * SCALE, gz * SCALE, 0.62 * sc * part.ch.rec.height * 0.34);
        counts.soldier++;
      }
    }
    if (game.muz > 0) view._shootUntil = view.time + 0.32;
    if (view.muzzlePos) {
      view.muzzlePos.length = 0;
      for (const p of this.muzzles) view.muzzlePos.push(p);
    }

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
      const limp = it.type === 'runner' ? Math.sin(phase * 6.2832) * 0.07 : kind === 'goblin' ? Math.sin(phase * 6.2832 + id) * 0.05 : (id % 2 ? 0.2 : -0.16) + Math.sin(phase * 6.2832) * 0.05;
      const lean = it.type === 'runner' ? 0.5 : kind === 'goblin' ? 0.12 : 0.26;
      this.put(part, counts[kind], x, 0.0, z, YAW[kind] + Math.sin(id) * 0.12, sc, lean, clipId, phase, this._ink.set(look.team), flash, limp, look.sx, look.sy, look.sz, look.kit);
      placeShadow(x, z, 0.62 * sc * part.ch.rec.height * 0.36);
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
        this.put(part, counts.goblin, (bo.x - ROAD_C) * SCALE, 0, -ahead, 0, sc, 0.1, clipId, phase, this._ink.set('#7a3428'), hit ? 0.7 : 0, Math.sin(t * 3.2) * 0.04, 1.22, 1.06, 1.16, bo.dead ? '' : 'brute');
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
    this.endGear();
    this.stats = { draws, tris: Math.round(tris), tier, lod: this.lod, counts };
    return sh;
  }
}
