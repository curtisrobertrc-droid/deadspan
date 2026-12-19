// Deadspan 3D view. three.js, procedural low-poly (no external models).
// Gameplay stays in js/game.js (the same road units, gates, shots and fairness sim).
// This file only places that world in a chase camera and draws it.
// Full 3D is used instead of a 2.5D trick: a perspective camera, real depth, lights and
// shadows stay under a few dozen draw calls via instancing, with low/medium/high tiers.
import * as THREE from '../vendor/three.module.js?v1';
import { setMood, SFX } from './audio.js?v5';
import { loadCast } from './actors.js?v8';
import { runRandom } from './daily.js?v1';

const ROAD_L = 48, ROAD_R = 352, ROAD_C = 200;
const SCALE = 0.03;
const ROAD_W = (ROAD_R - ROAD_L) * SCALE;
const SEG = 18;
const NB = { zombie: 5, runner: 3, brute: 1 };

const TIERS = {
  low:    { dpr: 1, dprMax: 1.25, cap: 960, msaa: 0, shadow: 0, bloom: 0, rigs: 26, blobs: 36, bodies: 1, buildings: 16, rain: 0, fires: 0, grain: 0, soldiers: 22 },
  medium: { dpr: 1.5, dprMax: 2, cap: 1280, msaa: 2, shadow: 1024, bloom: 0.32, rigs: 58, blobs: 80, bodies: 3, buildings: 32, rain: 160, fires: 2, grain: 0, soldiers: 40 },
  high:   { dpr: 2, dprMax: 2, cap: 2200, msaa: 4, shadow: 2048, bloom: 0.4, rigs: 96, blobs: 130, bodies: 5, buildings: 48, rain: 280, fires: 4, grain: 0, soldiers: 64 },
};

const BIOMES = [
  { skyTop: '#142033', skyHor: '#e7a06a', fog: '#d39270', fogD: 0.0082, water: '#14556e', waterSh: '#8fe4f2', sun: '#ffc48a', sunI: 3.55, hemi: '#ffd2a8', ground: '#245066', fire: 0.45, rain: 0, dust: 0.35, stars: 0.15, lightning: 0 },
  { skyTop: '#241c18', skyHor: '#c4623a', fog: '#c47858', fogD: 0.0096, water: '#4a4034', waterSh: '#c4a080', sun: '#ff8a4a', sunI: 3.25, hemi: '#e8a070', ground: '#3a3028', fire: 0.85, rain: 0, dust: 0.7, stars: 0, lightning: 0 },
  { skyTop: '#0c1824', skyHor: '#3d6c78', fog: '#2a5564', fogD: 0.0105, water: '#0e3a4a', waterSh: '#7ec8d4', sun: '#b7dce8', sunI: 2.6, hemi: '#7aa0b0', ground: '#14303c', fire: 0.2, rain: 1, dust: 0.15, stars: 0.05, lightning: 1 },
  { skyTop: '#1a0c10', skyHor: '#a33a24', fog: '#8a4030', fogD: 0.0096, water: '#3a1814', waterSh: '#e07048', sun: '#ff5a32', sunI: 3.05, hemi: '#ff7848', ground: '#3a1810', fire: 1, rain: 0, dust: 0.55, stars: 0.25, lightning: 0 },
];

const _col = new THREE.Color();
const _colB = new THREE.Color();
const _white = new THREE.Color(1, 1, 1);
const _dummy = new THREE.Object3D();
const _up = new THREE.Vector3(0, 1, 0);
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _dir = new THREE.Vector3();

function hash(i) {
  let x = Math.imul(i | 0, 374761393) + 668265263 | 0;
  x = Math.imul(x ^ (x >>> 13), 1274126177);
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
}
function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
function smooth(t) { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); }

function canvasTex(w, h, draw, repeat) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d');
  g.imageSmoothingEnabled = false;
  draw(g, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  t.anisotropy = 8;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.needsUpdate = true;
  return t;
}

const BAY_F = 5, BAY_C = 4;
function eachWindow(w, h, fn) {
  const fh = h / BAY_F, cw = w / BAY_C;
  for (let f = 0; f < BAY_F; f++) {
    for (let c = 0; c < BAY_C; c++) {
      const seed = f * 19 + c * 7 + 3;
      const ww = cw * 0.6, wh = fh * 0.48;
      const wx = c * cw + (cw - ww) * 0.5;
      const wy = f * fh + fh * 0.3;
      fn({ f, c, seed, wx, wy, ww, wh, fy: f * fh });
    }
  }
}
function paintWall(g, w, h, brick) {
  if (brick) {
    g.fillStyle = '#7d4b3d';
    g.fillRect(0, 0, w, h);
    const bh = 9, bw = 20;
    for (let y = 0; y < h; y += bh) {
      const off = ((y / bh) | 0) % 2 ? bw * 0.5 : 0;
      for (let x = -bw; x < w + bw; x += bw) {
        const n = hash(((y * 3 + x) | 0) + 11);
        g.fillStyle = n > 0.9 ? '#5c382e' : n > 0.55 ? '#a86452' : '#8d5344';
        g.fillRect(x + off + 1, y + 1, bw - 2, bh - 2);
      }
    }
  } else {
    g.fillStyle = '#8b8983';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(36,32,28,.4)';
    g.lineWidth = 2;
    for (let x = 0; x <= w; x += 36) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); }
    for (let y = 0; y <= h; y += 52) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
    g.fillStyle = 'rgba(28,26,22,.4)';
    for (let y = 14; y < h; y += 52) for (let x = 10; x < w; x += 36) g.fillRect(x, y, 3, 3);
  }
  g.fillStyle = brick ? 'rgba(28,14,10,.32)' : 'rgba(18,16,14,.26)';
  for (let i = 0; i < 16; i++) {
    const x = (hash(i + 21) * (w - 4)) | 0;
    const y = (hash(i + 44) * h * 0.75) | 0;
    g.fillRect(x, y, 2 + (hash(i + 2) * 3) | 0, 16 + (hash(i + 8) * 46) | 0);
  }
  eachWindow(w, h, (win) => {
    g.fillStyle = brick ? 'rgba(18,8,6,.6)' : 'rgba(16,14,12,.55)';
    g.fillRect(0, win.fy, w, 5);
    g.fillStyle = 'rgba(255,255,255,.16)';
    g.fillRect(0, win.fy + 5, w, 2);
    g.fillStyle = '#101218';
    g.fillRect(win.wx - 5, win.wy - 5, win.ww + 10, win.wh + 12);
    g.fillStyle = brick ? '#6a4034' : '#4a463e';
    g.fillRect(win.wx - 5, win.wy + win.wh + 5, win.ww + 10, 6);
    const roll = hash(win.seed);
    const lit = roll > 0.46;
    const shattered = !lit && hash(win.seed + 6) > 0.38;
    const boarded = !lit && !shattered && hash(win.seed + 8) > 0.58;
    g.fillStyle = !lit ? '#0c0e14' : roll > 0.84 ? '#ffb15a' : roll > 0.64 ? '#f4e2bc' : '#7eb6d4';
    g.fillRect(win.wx, win.wy, win.ww, win.wh);
    g.fillStyle = 'rgba(0,0,0,.38)';
    g.fillRect(win.wx, win.wy, 4, win.wh);
    g.fillRect(win.wx, win.wy, win.ww, 4);
    g.fillStyle = 'rgba(8,10,14,.92)';
    g.fillRect(win.wx + win.ww * 0.5 - 1, win.wy, 2, win.wh);
    g.fillRect(win.wx, win.wy + win.wh * 0.46, win.ww, 2);
    if (shattered) {
      g.strokeStyle = 'rgba(214,224,232,.7)';
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(win.wx + 3, win.wy + 3); g.lineTo(win.wx + win.ww - 3, win.wy + win.wh - 3);
      g.moveTo(win.wx + win.ww * 0.25, win.wy + 2); g.lineTo(win.wx + win.ww - 2, win.wy + win.wh * 0.55);
      g.stroke();
    }
    if (boarded) {
      g.fillStyle = '#6b4e34';
      for (let b = 2; b < win.wh - 2; b += 6) g.fillRect(win.wx, win.wy + b, win.ww, 3);
    }
  });
  for (let i = 0; i < 360; i++) {
    g.fillStyle = hash(i + 90) > 0.5 ? 'rgba(255,255,255,.05)' : 'rgba(0,0,0,.09)';
    g.fillRect((hash(i + 3) * w) | 0, (hash(i + 9) * h) | 0, 2, 2);
  }
}
function paintGlow(g, w, h) {
  g.fillStyle = '#000';
  g.fillRect(0, 0, w, h);
  eachWindow(w, h, (win) => {
    const roll = hash(win.seed);
    if (roll <= 0.46) return;
    g.fillStyle = roll > 0.84 ? '#ffb15a' : roll > 0.64 ? '#f4e2bc' : '#8ec4e4';
    g.fillRect(win.wx + 3, win.wy + 3, win.ww - 6, win.wh - 6);
  });
}
function scaleFacade(mat) {
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace('#include <uv_vertex>', `#include <uv_vertex>
        #ifdef USE_INSTANCING
          vec2 _sc = vec2(max(0.35, length(instanceMatrix[0].xyz)) * 0.2, max(0.35, length(instanceMatrix[1].xyz)) * 0.085);
          #ifdef USE_MAP
            vMapUv *= _sc;
          #endif
          #ifdef USE_EMISSIVEMAP
            vEmissiveMapUv *= _sc;
          #endif
        #endif`);
  };
}

function paintDeck(g, w, h) {
  g.fillStyle = '#5c656e';
  g.fillRect(0, 0, w, h);
  for (let i = 0; i < 4200; i++) {
    g.fillStyle = hash(i) > 0.5 ? 'rgba(255,255,255,.055)' : 'rgba(0,0,0,.16)';
    g.fillRect((hash(i + 3) * w) | 0, (hash(i + 9) * h) | 0, 2, 2);
  }
  g.fillStyle = 'rgba(18,18,20,.4)';
  for (let i = 0; i < 7; i++) g.fillRect(hash(i + 40) * (w - 50), hash(i + 51) * (h - 40), 16 + hash(i) * 36, 8 + hash(i + 2) * 18);
  g.strokeStyle = 'rgba(0,0,0,.4)';
  g.lineWidth = 1;
  for (let i = 0; i < 5; i++) {
    g.beginPath();
    let x = hash(i + 70) * w, y = hash(i + 81) * h * 0.5;
    g.moveTo(x, y);
    for (let k = 0; k < 4; k++) { x += (hash(i * 9 + k) - 0.5) * 36; y += 14 + hash(i + k) * 22; g.lineTo(x, y); }
    g.stroke();
  }
  g.fillStyle = 'rgba(0,0,0,.28)';
  for (let y = 0; y < h; y += 96) g.fillRect(0, y, w, 5);
  g.fillStyle = '#efe6d4';
  for (let y = 18; y < h; y += 72) g.fillRect(w / 2 - 5, y, 10, 30);
  g.fillStyle = '#e0b04a';
  g.fillRect(10, 0, 7, h);
  g.fillRect(w - 17, 0, 7, h);
  g.fillStyle = 'rgba(255,255,255,.05)';
  g.fillRect(0, 0, 16, h);
  g.fillRect(w - 16, 0, 16, h);
}

function paintCrate(g, w, h) {
  g.fillStyle = '#8d5a2b';
  g.fillRect(0, 0, w, h);
  for (let i = 0; i < 5; i++) {
    g.fillStyle = i % 2 ? '#c48445' : '#a86b32';
    g.fillRect(7, 8 + i * 22, w - 14, 16);
  }
  g.fillStyle = '#5c3716';
  g.fillRect(0, 0, w, 7); g.fillRect(0, h - 7, w, 7);
  g.fillRect(0, 0, 7, h); g.fillRect(w - 7, 0, 7, h);
  g.strokeStyle = '#4a2c10';
  g.lineWidth = 5;
  g.beginPath(); g.moveTo(16, 16); g.lineTo(w - 16, h - 16); g.moveTo(w - 16, 16); g.lineTo(16, h - 16); g.stroke();
}

function paintBarrel(g, w, h) {
  g.fillStyle = '#a32e28';
  g.fillRect(0, 0, w, h);
  g.fillStyle = 'rgba(0,0,0,.2)';
  for (let x = 0; x < w; x += 14) g.fillRect(x, 0, 2, h);
  g.fillStyle = '#3e434c';
  g.fillRect(0, 8, w, 10);
  g.fillRect(0, h * 0.46, w, 10);
  g.fillRect(0, h - 18, w, 10);
  g.fillStyle = '#f2d56a';
  g.fillRect(0, h * 0.68, w, 7);
}
function radialTex(inner, outer) {
  return canvasTex(64, 64, (g) => {
    const r = g.createRadialGradient(32, 32, 2, 32, 32, 32);
    r.addColorStop(0, inner); r.addColorStop(1, outer);
    g.fillStyle = r; g.fillRect(0, 0, 64, 64);
  });
}

function makeLabel(w, h) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, sizeAttenuation: true });
  const spr = new THREE.Sprite(mat);
  spr.visible = false;
  return { c, ctx, tex, mat, spr, key: '' };
}

function boostedMat(boost, additive, opacity) {
  return new THREE.ShaderMaterial({
    transparent: !!additive,
    depthWrite: !additive,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    toneMapped: false,
    uniforms: { uBoost: { value: boost }, uOp: { value: opacity } },
    vertexShader: `
      varying vec3 vCol;
      void main() {
        vCol = instanceColor;
        vec4 mv = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      uniform float uBoost, uOp;
      varying vec3 vCol;
      void main() { gl_FragColor = vec4(vCol * uBoost, uOp); }`,
  });
}

const QUAD_VS = `
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

function buildRig() {
  const root = new THREE.Group();
  const box = new THREE.BoxGeometry(1, 1, 1);
  const mesh = () => new THREE.Mesh(box);
  const torso = mesh(), head = mesh(), face = mesh(), gun = mesh();
  const armL = new THREE.Group(), armR = new THREE.Group(), legL = new THREE.Group(), legR = new THREE.Group();
  const armLm = mesh(), armRm = mesh(), legLm = mesh(), legRm = mesh();
  armL.add(armLm); armR.add(armRm, gun); legL.add(legLm); legR.add(legRm);
  root.add(torso, head, face, armL, armR, legL, legR);
  return { root, torso, head, face, gun, armL, armR, legL, legR, armLm, armRm, legLm, legRm };
}

function layoutRig(rig, o) {
  const legH = 0.72, armH = 0.44;
  const sw = Math.sin(o.phase);
  rig.legL.position.set(-0.11 * o.spread, legH, 0);
  rig.legR.position.set(0.11 * o.spread, legH, 0);
  rig.legL.rotation.set(sw * o.swing, 0, 0);
  rig.legR.rotation.set(-sw * o.swing, 0, 0);
  rig.legLm.scale.set(0.15, legH, 0.17); rig.legLm.position.set(0, -legH / 2, 0);
  rig.legRm.scale.set(0.15, legH, 0.17); rig.legRm.position.set(0, -legH / 2, 0);
  const shoulder = legH + o.th * 0.82;
  rig.armL.position.set(-o.tw * 0.64, shoulder, 0);
  rig.armR.position.set(o.tw * 0.64, shoulder, 0);
  rig.armL.rotation.set(o.arm - sw * o.swing * 0.8, 0, 0.08);
  rig.armR.rotation.set(o.arm + sw * o.swing * 0.55, 0, -0.08);
  rig.armLm.scale.set(0.12, armH, 0.12); rig.armLm.position.set(0, -armH / 2, 0);
  rig.armRm.scale.set(0.12, armH, 0.12); armRmPos(rig, armH);
  rig.torso.scale.set(o.tw, o.th, o.td);
  rig.torso.position.set(0, legH + o.th / 2, 0);
  const headS = o.head;
  const headY = legH + o.th + headS * 0.28;
  rig.head.scale.set(headS, headS * 0.92, headS);
  rig.head.position.set(0, headY, 0);
  rig.face.scale.set(o.fw, o.fh, o.fd);
  rig.face.position.set(0, headY - headS * 0.08, -(headS * 0.52));
  rig.gun.scale.set(o.gw, o.gh, Math.max(0.02, o.gd));
  rig.gun.position.set(0.04, -armH * 0.92, -Math.max(0.05, o.gd) * 0.45);
  const bob = Math.abs(sw) * 0.05 * o.sc;
  rig.root.position.set(o.x, o.y + bob, o.z);
  rig.root.scale.setScalar(o.sc);
  rig.root.up.set(0, 1, 0);
  rig.root.lookAt(o.lx, o.y + bob + 0.15, o.lz);
  rig.root.rotateX((o.lean || 0) + (o.dead || 0));
  rig.root.updateMatrixWorld(true);
}
function armRmPos(rig, armH) { rig.armRm.position.set(0, -armH / 2, 0); }

export function createWorld(canvas) {
  const attrs = { alpha: false, antialias: false, powerPreference: 'high-performance', stencil: false, failIfMajorPerformanceCaveat: false };
  const gl = canvas.getContext('webgl2', attrs) || canvas.getContext('webgl', attrs);
  if (!gl) throw new Error('WebGL unavailable');
  return new World3D(canvas, gl);
}

class World3D {
  constructor(canvas, gl) {
    this.canvas = canvas;
    this.reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.tierName = this.pickTier();
    this.tier = TIERS[this.tierName];
    this.badF = 0; this.goodF = 0; this.fpsAcc = 0; this.lockUntil = 0;
    this.time = 0; this.now = performance.now(); this.lastGT = 0;
    this.intro = 0; this.hordeT = 0; this.hordeDone = new Set(); this.bossCine = false; this.bossDieT = 0;
    this.camX = 0; this.curPos = new THREE.Vector3(0, 6, 9); this.curLook = new THREE.Vector3(0, 1, -8);
    this.nearZ = 0; this.air = []; this.dead = []; this.shown = new Map(); this.fontGen = 0;
    this.muzzlePos = [];
    const q = new URLSearchParams(location.search);
    const rev = q.get('review');
    this.review = (!window.PORTAL || q.get('qa') === '1') && (rev === 'run' || rev === 'death') ? rev : '';
    this.renderer = new THREE.WebGLRenderer({ canvas, context: gl, antialias: false, alpha: false, powerPreference: 'high-performance' });
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.shadowMap.enabled = this.tier.shadow > 0;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setClearColor(0x000000, 1);
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(52, 1, 0.25, 280);
    this.scene.add(this.camera);
    this.unit = new THREE.BoxGeometry(1, 1, 1);
    this.flat = new THREE.PlaneGeometry(1, 1); this.flat.rotateX(-Math.PI / 2);
    this.vert = new THREE.PlaneGeometry(1, 1);
    this.cyl = new THREE.CylinderGeometry(0.05, 0.05, 1, 5);
    this.buildMaterials();
    this.buildScene();
    this.buildPost();
    this.rig = buildRig();
    this.bossRig = buildRig();
    this.dressBoss();
    this.scene.add(this.bossRig.root);
    this.cast = null;
    loadCast(this.scene).then(c => { this.cast = c; }).catch(e => console.warn('characters', e));
    this.resize();
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { this.fontGen++; });
  }

  pickTier() {
    const mem = navigator.deviceMemory || 4;
    const cores = navigator.hardwareConcurrency || 4;
    const mobile = (typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches) || Math.min(screen.width || 800, screen.height || 800) < 820;
    if (mem <= 2 || cores <= 2) return 'low';
    if (mobile) return 'medium';
    return 'high';
  }

  buildMaterials() {
    const std = (rough, metal, extra) => new THREE.MeshStandardMaterial(Object.assign({ color: 0xffffff, roughness: rough, metalness: metal }, extra));
    this.mat = {
      skin: std(0.72, 0.02),
      cloth: std(0.78, 0.02),
      helm: std(0.45, 0.2),
      gun: std(0.4, 0.65),
      pants: std(0.8, 0.02),
      eye: new THREE.MeshStandardMaterial({ color: 0xff2a2a, emissive: 0xff1a1a, emissiveIntensity: 1.4, roughness: 0.35 }),
      zcloth: std(0.86, 0.02),
      zskin: std(0.8, 0.02),
      deck: null,
      steel: new THREE.MeshStandardMaterial({ color: 0xd04530, roughness: 0.48, metalness: 0.28 }),
      cable: new THREE.MeshStandardMaterial({ color: 0x2a2a2a, roughness: 0.45, metalness: 0.55 }),
      car: std(0.6, 0.35),
      crate: std(0.84, 0.02),
      barrel: std(0.5, 0.2),
      spike: std(0.55, 0.4),
    };
    const aniso = Math.min(8, this.renderer.capabilities.getMaxAnisotropy() || 8);
    const glow = canvasTex(256, 384, paintGlow, true);
    glow.anisotropy = aniso;
    const facade = (brick) => {
      const map = canvasTex(256, 384, (g, w, h) => paintWall(g, w, h, brick), true);
      map.anisotropy = aniso;
      const mat = new THREE.MeshStandardMaterial({
        color: 0xffffff, map, emissive: 0xffffff, emissiveMap: glow, emissiveIntensity: brick ? 1.05 : 0.95,
        roughness: brick ? 0.9 : 0.86, metalness: 0.04,
      });
      scaleFacade(mat);
      return mat;
    };
    this.mat.bldgC = facade(false);
    this.mat.bldgB = facade(true);
    this.mat.bldg = this.mat.bldgC;
    const asphalt = canvasTex(256, 512, paintDeck, true);
    asphalt.anisotropy = aniso;
    this.mat.deck = new THREE.MeshStandardMaterial({ map: asphalt, roughness: 0.92, metalness: 0.04, color: 0xffffff, polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 2 });
    const wood = canvasTex(128, 128, paintCrate, true);
    wood.anisotropy = aniso;
    this.mat.crate = new THREE.MeshStandardMaterial({ map: wood, roughness: 0.84, metalness: 0.02, color: 0xffffff });
    const drum = canvasTex(128, 64, paintBarrel, true);
    drum.anisotropy = aniso;
    this.mat.barrel = new THREE.MeshStandardMaterial({ map: drum, color: 0xffffff, roughness: 0.46, metalness: 0.28, emissive: 0x3a1008, emissiveIntensity: 0.18 });
    this.mat.trim = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.86, metalness: 0.12 });
    this.mat.quay = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.94, metalness: 0.03 });
    this.mat.quayLip = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.82, metalness: 0.05 });
    this.mat.lamp = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
    this.mat.glass = new THREE.MeshStandardMaterial({ color: 0x9fd4e8, roughness: 0.15, metalness: 0.55, emissive: 0x123040, emissiveIntensity: 0.35 });
    this.ringMat = new THREE.MeshBasicMaterial({ map: radialTex('rgba(90,190,255,.55)', 'rgba(40,120,255,0)'), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
    this.blobMat = new THREE.MeshBasicMaterial({ map: canvasTex(64, 64, (g) => {
      const r = g.createRadialGradient(32, 32, 1, 32, 32, 31);
      r.addColorStop(0, 'rgba(0,0,0,.82)');
      r.addColorStop(0.28, 'rgba(0,0,0,.66)');
      r.addColorStop(0.58, 'rgba(0,0,0,.16)');
      r.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = r; g.fillRect(0, 0, 64, 64);
    }), transparent: true, depthWrite: false });
    this.flashMat = new THREE.SpriteMaterial({ map: radialTex('#fff6d0', 'rgba(255,180,40,0)'), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
    this.flameMat = new THREE.SpriteMaterial({ map: radialTex('#ffd27a', 'rgba(255,60,0,0)'), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
  }

  pool(geo, mat, max, shadow) {
    const m = new THREE.InstancedMesh(geo, mat, max);
    m.count = 0; m.frustumCulled = false;
    m.castShadow = !!shadow; m.receiveShadow = !!shadow;
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.setColorAt(0, _white);
    this.scene.add(m);
    return m;
  }

  buildScene() {
    const T = this.tier;
    this.ambient = new THREE.AmbientLight(0xfff4e8, 0.55);
    this.hemi = new THREE.HemisphereLight(0xffe0c0, 0x1a3040, 1.15);
    this.sun = new THREE.DirectionalLight(0xffd0a0, 3.4);
    this.sun.castShadow = T.shadow > 0;
    this.sun.shadow.mapSize.set(T.shadow || 512, T.shadow || 512);
    this.sun.shadow.camera.near = 1; this.sun.shadow.camera.far = 70;
    this.sun.shadow.camera.left = -16; this.sun.shadow.camera.right = 16;
    this.sun.shadow.camera.top = 16; this.sun.shadow.camera.bottom = -16;
    this.sun.shadow.bias = -0.00045; this.sun.shadow.normalBias = 0.07;
    this.scene.add(this.ambient, this.hemi, this.sun, this.sun.target);
    this.fires = [];
    for (let i = 0; i < 4; i++) {
      const l = new THREE.PointLight(0xff6a22, 0, 16, 2);
      this.scene.add(l); this.fires.push(l);
    }
    this.muzzleLight = new THREE.PointLight(0xffe2a0, 0, 8, 2);
    this.scene.add(this.muzzleLight);
    this.scene.fog = new THREE.FogExp2(0xc48462, 0.011);

    const deckGeo = new THREE.PlaneGeometry(ROAD_W, SEG); deckGeo.rotateX(-Math.PI / 2);
    this.deck = this.pool(deckGeo, this.mat.deck, 12, false);
    this.deck.receiveShadow = true; this.deck.castShadow = false;
    this.quay = this.pool(this.unit, this.mat.quay, 24, false);
    this.quayLip = this.pool(this.unit, this.mat.quayLip, 24, false);
    this.steel = this.pool(this.unit, this.mat.steel, 320, true);
    this.cables = this.pool(this.cyl, this.mat.cable, 160, false);

    this.bldgC = this.pool(this.unit, this.mat.bldgC, 32, false);
    this.bldgB = this.pool(this.unit, this.mat.bldgB, 32, false);
    this.bldg = this.bldgC;
    this.roofs = this.pool(new THREE.CylinderGeometry(0.5, 0.5, 1, 8), this.mat.trim, 40, false);
    this.trim = this.pool(this.unit, this.mat.trim, 640, false);
    this.lamps = this.pool(this.unit, this.mat.lamp, 180, false);
    this.signs = this.pool(this.unit, new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }), 40, false);
    this.bSpecs = [];
    for (let i = 0; i < 48; i++) {
      const side = i % 2 ? 1 : -1;
      const row = i % 4;
      this.bSpecs.push({
        i, side, row,
        z0: (i * 17.3) % 240,
        w: 2.6 + hash(i + 1) * 4.2,
        d: 2.6 + hash(i + 2) * 4.4,
        h: 8 + Math.pow(hash(i + 4), 1.15) * 40,
        x: side * (ROAD_W / 2 + 1.5 + row * 3.6 + hash(i + 8) * 1.1),
        kind: hash(i + 3) > 0.46 ? 'brick' : 'concrete',
        tint: hash(i + 3) > 0.46
          ? ['#f3ebe4', '#efe0d4', '#e6d2c4', '#f7f1ea'][i % 4]
          : ['#d5d8dc', '#c9ced4', '#e4e0d8', '#b7bdc4'][i % 4],
        sign: hash(i + 5) > 0.55,
        signCol: ['#39e0ff', '#ff4d6a', '#ffd24a', '#b388ff'][i % 4],
        fire: hash(i + 6) > 0.8,
      });
    }
    this.flames = [];
    for (let i = 0; i < 4; i++) {
      const s = new THREE.Sprite(this.flameMat.clone());
      s.visible = false; this.scene.add(s); this.flames.push(s);
    }

    this.factions = {
      soldier: this.faction(80, { cloth: this.mat.cloth, head: this.mat.helm, face: this.mat.skin, arm: this.mat.cloth, leg: this.mat.pants, gun: this.mat.gun }),
      zombie: this.faction(200, { cloth: this.mat.zcloth, head: this.mat.zskin, face: this.mat.eye, arm: this.mat.zskin, leg: this.mat.pants, gun: this.mat.gun }),
      runner: this.faction(90, { cloth: this.mat.zcloth, head: this.mat.zskin, face: this.mat.eye, arm: this.mat.zskin, leg: this.mat.pants, gun: this.mat.gun }),
      brute: this.faction(36, { cloth: this.mat.zcloth, head: this.mat.zskin, face: this.mat.eye, arm: this.mat.zskin, leg: this.mat.pants, gun: this.mat.gun }),
    };
    this.blobs = this.pool(this.unit, this.mat.zcloth, 160, false);
    this.shadows = this.pool(new THREE.CircleGeometry(0.42, 8), this.blobMat, 280, false);
    this.tracers = this.pool(this.unit, new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }), 240, false);
    this.tracerGlow = this.pool(this.unit, boostedMat(1.6, true, 0.45), 240, false);

    this.gFrame = this.pool(this.unit, boostedMat(2.3, false, 1), 48, false);
    this.gPane = this.pool(this.vert, boostedMat(1.1, true, 0.22), 20, false);
    this.gGlow = this.pool(this.flat, boostedMat(1.4, true, 0.85), 20, false);
    this.gateLabels = [];
    for (let i = 0; i < 16; i++) { const L = makeLabel(256, 160); this.scene.add(L.spr); this.gateLabels.push(L); }
    this.popLabels = [];
    for (let i = 0; i < 28; i++) { const L = makeLabel(256, 128); this.scene.add(L.spr); this.popLabels.push(L); }
    this.badge = makeLabel(256, 128); this.scene.add(this.badge.spr);
    this.propLabels = [];
    for (let i = 0; i < 8; i++) { const L = makeLabel(256, 64); this.scene.add(L.spr); this.propLabels.push(L); }

    this.ring = new THREE.Mesh(new THREE.CircleGeometry(1, 28), this.ringMat);
    this.ring.rotation.x = -Math.PI / 2; this.ring.position.y = 0.05;
    this.scene.add(this.ring);
    this.flashes = [];
    for (let i = 0; i < 8; i++) {
      const s = new THREE.Sprite(this.flashMat.clone()); s.visible = false; this.scene.add(s); this.flashes.push(s);
    }

    this.finish = new THREE.Mesh(new THREE.PlaneGeometry(ROAD_W, 1.1), new THREE.MeshBasicMaterial({
      map: canvasTex(128, 16, (g, w, h) => { for (let i = 0; i < 16; i++) { g.fillStyle = i % 2 ? '#fff' : '#151515'; g.fillRect(i * 8, 0, 8, h); } }),
      toneMapped: false,
    }));
    this.finish.rotation.x = -Math.PI / 2; this.finish.position.y = 0.06;
    this.scene.add(this.finish);

    this.makeProps();
    this.sky = this.makeSky();
    this.water = this.makeWater();
    this.drift = this.makeDrift(320);
    this.sparks = this.makeSparks(480);

    this.colors = {
      good: new THREE.Color('#3ecbff'), bad: new THREE.Color('#ff3b4e'),
      skin: new THREE.Color('#e0b088'), skin2: new THREE.Color('#c68642'),
      z1: new THREE.Color('#7da05a'), z2: new THREE.Color('#6a8f48'), z3: new THREE.Color('#8fb56a'),
      shirt: new THREE.Color('#6b4a32'), runner: new THREE.Color('#8a2a2a'), brute: new THREE.Color('#3a3158'),
      pants: new THREE.Color('#243044'), gun: new THREE.Color('#1c1e24'),
    };
  }

  faction(max, mats) {
    const sh = true;
    return {
      max,
      torso: this.pool(this.unit, mats.cloth, max, sh),
      head: this.pool(this.unit, mats.head, max, sh),
      face: this.pool(this.unit, mats.face, max, false),
      arm: this.pool(this.unit, mats.arm, max * 2, sh),
      leg: this.pool(this.unit, mats.leg, max * 2, sh),
      gun: this.pool(this.unit, mats.gun, max, false),
    };
  }

  makeProps() {
    const cone = new THREE.ConeGeometry(0.22, 0.7, 5);
    const cyl = new THREE.CylinderGeometry(0.28, 0.32, 0.72, 8);
    this.props = { wreck: [], spikes: [], crate: [], barrel: [] };
    const add = (kind, build, n) => { for (let i = 0; i < n; i++) { const g = build(); g.visible = false; this.scene.add(g); this.props[kind].push(g); } };
    const wheel = new THREE.CylinderGeometry(0.22, 0.22, 0.16, 8);
    wheel.rotateZ(Math.PI / 2);
    const tire = this.mat.gun.clone();
    tire.color.set('#1c1e22');
    let wreckN = 0;
    add('wreck', () => {
      const g = new THREE.Group();
      const paint = this.mat.car.clone();
      paint.color.set(['#8d4038', '#3a4660', '#6a5a3c', '#2c3138'][wreckN++ % 4]);
      paint.roughness = 0.62;
      const body = new THREE.Mesh(this.unit, paint);
      body.scale.set(1.45, 0.48, 2.8); body.position.y = 0.46; body.castShadow = true;
      const cab = new THREE.Mesh(this.unit, paint);
      cab.scale.set(1.15, 0.4, 1.15); cab.position.set(0, 0.88, -0.2); cab.castShadow = true;
      const glass = new THREE.Mesh(this.unit, this.mat.glass);
      glass.scale.set(1.02, 0.26, 0.95); glass.position.set(0, 0.92, -0.22);
      for (const wx of [-0.62, 0.62]) for (const wz of [-0.85, 0.75]) {
        const w = new THREE.Mesh(wheel, tire);
        w.position.set(wx, 0.22, wz); g.add(w);
      }
      g.add(body, cab, glass); g.userData.body = body; return g;
    }, 6);
    add('spikes', () => {
      const g = new THREE.Group();
      for (let i = 0; i < 5; i++) {
        const c = new THREE.Mesh(cone, this.mat.spike);
        c.position.set((i - 2) * 0.28, 0.32, 0); c.castShadow = true; g.add(c);
      }
      return g;
    }, 6);
    add('crate', () => {
      const g = new THREE.Group();
      const m = new THREE.Mesh(this.unit, this.mat.crate.clone());
      m.scale.set(0.72, 0.72, 0.72); m.position.y = 0.36; m.castShadow = true; g.add(m); return g;
    }, 6);
    add('barrel', () => {
      const g = new THREE.Group();
      const m = new THREE.Mesh(cyl, this.mat.barrel.clone());
      m.position.y = 0.36; m.castShadow = true; g.add(m); g.userData.body = m; return g;
    }, 6);
  }

  makeSky() {
    const geo = new THREE.SphereGeometry(300, 24, 16);
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false,
      uniforms: {
        uTop: { value: new THREE.Color('#142033') }, uHor: { value: new THREE.Color('#e7a06a') },
        uSun: { value: new THREE.Color('#ffc48a') }, uSunDir: { value: new THREE.Vector3(0.35, 0.22, -1).normalize() },
        uTime: { value: 0 }, uStars: { value: 0.2 }, uFlash: { value: 0 },
      },
      vertexShader: `varying vec3 vDir; void main(){ vec4 w = modelMatrix * vec4(position,1.0); vDir = position; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: `
        uniform vec3 uTop, uHor, uSun, uSunDir; uniform float uTime, uStars, uFlash;
        varying vec3 vDir;
        float hash2(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
        float noise(vec2 p){ vec2 i=floor(p), f=fract(p); float a=hash2(i), b=hash2(i+vec2(1.0,0.0)), c=hash2(i+vec2(0.0,1.0)), d=hash2(i+vec2(1.0,1.0)); vec2 u=f*f*(3.0-2.0*f); return mix(mix(a,b,u.x), mix(c,d,u.x), u.y); }
        void main(){
          vec3 dir = normalize(vDir);
          float h = dir.y * 0.5 + 0.5;
          vec3 col = mix(uHor, uTop, smoothstep(0.0, 0.55, dir.y));
          float sun = pow(max(dot(dir, normalize(uSunDir)), 0.0), 220.0);
          col += uSun * sun * 1.4;
          col += uSun * pow(max(dot(dir, normalize(uSunDir)), 0.0), 8.0) * 0.25;
          vec2 cuv = dir.xz / max(0.15, dir.y) * 0.35 + vec2(uTime * 0.008, 0.0);
          float cl = noise(cuv) * noise(cuv * 2.1 + 4.0);
          col = mix(col, vec3(1.0, 0.92, 0.86), smoothstep(0.55, 0.82, cl) * smoothstep(0.0, 0.25, dir.y) * 0.55);
          float st = step(0.992, hash2(floor(dir.xy * 180.0)));
          col += st * uStars * smoothstep(0.2, 0.7, dir.y);
          col += uFlash * vec3(0.7, 0.8, 1.0);
          gl_FragColor = vec4(col, 1.0);
        }`,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    this.scene.add(mesh);
    return mesh;
  }

  makeWater() {
    const geo = new THREE.PlaneGeometry(420, 420, 48, 48); geo.rotateX(-Math.PI / 2);
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      uniforms: {
        uTime: { value: 0 }, uDeep: { value: new THREE.Color('#14556e') }, uShallow: { value: new THREE.Color('#8fe4f2') },
        uFog: { value: new THREE.Color('#c48462') }, uSunDir: { value: new THREE.Vector3(0.3, 0.4, -1).normalize() },
      },
      vertexShader: `
        uniform float uTime; varying vec3 vPos; varying vec3 vN;
        float w(vec2 p){ return sin(p.x*0.16+uTime*1.1)*0.22 + cos(p.y*0.13+uTime*0.8)*0.16 + sin((p.x+p.y)*0.21+uTime*1.4)*0.1; }
        void main(){
          vec3 p = position; float h = w(p.xz); p.y += h;
          float dx = w(p.xz+vec2(0.4,0.0)) - h, dz = w(p.xz+vec2(0.0,0.4)) - h;
          vN = normalize(vec3(-dx, 0.4, -dz)); vPos = (modelMatrix * vec4(p,1.0)).xyz;
          gl_Position = projectionMatrix * viewMatrix * vec4(vPos, 1.0);
        }`,
      fragmentShader: `
        uniform vec3 uDeep, uShallow, uFog, uSunDir; varying vec3 vPos; varying vec3 vN;
        void main(){
          vec3 n = normalize(vN);
          float fres = pow(1.0 - max(dot(n, vec3(0.0,1.0,0.0)), 0.0), 2.2);
          vec3 col = mix(uDeep, uShallow, fres);
          float spec = pow(max(dot(reflect(-normalize(uSunDir), n), vec3(0.0,1.0,0.0)), 0.0), 40.0);
          col += spec * 0.85;
          float d = length(vPos.xz);
          col = mix(col, uFog, smoothstep(30.0, 150.0, d));
          gl_FragColor = vec4(col, 0.92);
        }`,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.y = -7.2;
    mesh.frustumCulled = false;
    this.scene.add(mesh);
    return mesh;
  }

  makeDrift(max) {
    const pos = new Float32Array(max * 3), seed = new Float32Array(max);
    for (let i = 0; i < max; i++) {
      pos[i * 3] = (hash(i) - 0.5) * 50;
      pos[i * 3 + 1] = hash(i + 4) * 18;
      pos[i * 3 + 2] = (hash(i + 9) - 0.5) * 70;
      seed[i] = hash(i + 2);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uTime: { value: 0 }, uColor: { value: new THREE.Color('#ffb080') }, uMode: { value: 0 }, uCount: { value: max } },
      vertexShader: `
        attribute float aSeed; uniform float uTime, uMode; varying float vA;
        void main(){
          vec3 p = position;
          float t = uTime * (uMode > 0.5 ? 14.0 : 0.55) + aSeed * 30.0;
          if (uMode > 0.5) { p.y = mod(position.y - t, 22.0) - 1.0; p.x += sin(aSeed * 6.0) * 0.3; }
          else { p.y = mod(position.y + sin(t) * 0.6 + uTime * 0.4, 16.0); p.x += sin(t * 0.6) * 0.4; }
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = (uMode > 0.5 ? 7.0 : 4.5) * (8.0 / max(1.0, -mv.z));
          vA = uMode > 0.5 ? 0.55 : 0.45;
        }`,
      fragmentShader: `
        uniform vec3 uColor; varying float vA;
        void main(){ float d = length(gl_PointCoord-0.5)*2.0; float a = smoothstep(1.0, 0.15, d) * vA; if (a<0.03) discard; gl_FragColor = vec4(uColor, a); }`,
    });
    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false;
    this.scene.add(pts);
    this.driftMax = max;
    return pts;
  }

  makeSparks(max) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(max * 3), 3));
    geo.setAttribute('aColor', new THREE.BufferAttribute(new Float32Array(max * 3), 3));
    geo.setAttribute('aAlpha', new THREE.BufferAttribute(new Float32Array(max), 1));
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `
        attribute vec3 aColor; attribute float aAlpha; varying vec3 vC; varying float vA;
        void main(){ vC=aColor; vA=aAlpha; vec4 mv=modelViewMatrix*vec4(position,1.0); gl_Position=projectionMatrix*mv; gl_PointSize=34.0*aAlpha*(6.0/max(1.0,-mv.z)); }`,
      fragmentShader: `varying vec3 vC; varying float vA; void main(){ float d=length(gl_PointCoord-0.5)*2.0; float a=smoothstep(1.0,0.1,d)*vA; if(a<0.03) discard; gl_FragColor=vec4(vC,a); }`,
    });
    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false; pts.visible = false;
    this.scene.add(pts);
    this.sparkMax = max;
    return pts;
  }

  dressBoss() { this.paintBoss(null); }
  paintBoss(look) {
    const cloth = (look && look.cloth) || '#3a2458';
    const skin = (look && look.skin) || '#6e9b4f';
    const pants = (look && look.pants) || '#241628';
    const r = this.bossRig;
    const paint = (mesh, src, color, em) => {
      mesh.material = src.clone();
      if (color) mesh.material.color.set(color);
      if (em) { mesh.material.emissive = new THREE.Color(em); mesh.material.emissiveIntensity = 0.35; }
      mesh.castShadow = true; mesh.receiveShadow = true;
    };
    paint(r.torso, this.mat.zcloth, cloth, '#1a1020');
    paint(r.head, this.mat.zskin, skin, '#1a3010');
    paint(r.armLm, this.mat.zskin, skin); paint(r.armRm, this.mat.zskin, skin);
    paint(r.legLm, this.mat.pants, pants); paint(r.legRm, this.mat.pants, pants);
    paint(r.face, this.mat.eye, '#ff2a2a', '#ff1a1a');
    paint(r.gun, this.mat.gun, '#1a1a1a');
    r.root.visible = false;
    this._bossKey = look && look.id || '';
  }

  buildPost() {
    const pars = { type: this.renderer.capabilities.isWebGL2 ? THREE.HalfFloatType : THREE.UnsignedByteType, depthBuffer: false };
    this.rt = new THREE.WebGLRenderTarget(2, 2, { depthBuffer: true, samples: this.tier.msaa || 0, type: pars.type });
    this.rtB = new THREE.WebGLRenderTarget(2, 2, pars);
    this.rtH = new THREE.WebGLRenderTarget(2, 2, pars);
    for (const rt of [this.rt, this.rtB, this.rtH]) rt.texture.colorSpace = THREE.LinearSRGBColorSpace;
    this.quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
    this.quadScene = new THREE.Scene(); this.quadScene.add(this.quad);
    this.brightMat = new THREE.ShaderMaterial({
      uniforms: { tDiffuse: { value: null }, uThreshold: { value: 0.8 } },
      vertexShader: QUAD_VS,
      fragmentShader: `uniform sampler2D tDiffuse; uniform float uThreshold; varying vec2 vUv;
        void main(){ vec3 c=texture2D(tDiffuse,vUv).rgb; float l=dot(c,vec3(0.2126,0.7152,0.0722)); gl_FragColor=vec4(c*smoothstep(uThreshold,uThreshold+0.45,l),1.0); }`,
    });
    this.blurMat = new THREE.ShaderMaterial({
      uniforms: { tDiffuse: { value: null }, uDir: { value: new THREE.Vector2(1, 0) } },
      vertexShader: QUAD_VS,
      fragmentShader: `uniform sampler2D tDiffuse; uniform vec2 uDir; varying vec2 vUv;
        void main(){ vec3 c=vec3(0.0); float w[5]; w[0]=0.227; w[1]=0.194; w[2]=0.122; w[3]=0.054; w[4]=0.016;
          c += texture2D(tDiffuse, vUv).rgb * w[0];
          for (int i=1;i<5;i++){ vec2 o=uDir*float(i); c += texture2D(tDiffuse, vUv+o).rgb * w[i]; c += texture2D(tDiffuse, vUv-o).rgb * w[i]; }
          gl_FragColor=vec4(c,1.0); }`,
    });
    this.compMat = new THREE.ShaderMaterial({
      uniforms: {
        tDiffuse: { value: null }, tBloom: { value: null }, uBloom: { value: 0.4 }, uFlash: { value: 0 },
        uFlashCol: { value: new THREE.Color('#fff') }, uVig: { value: 0.2 }, uContrast: { value: 1.2 },
        uSat: { value: 1.1 }, uGrain: { value: 0 }, uTime: { value: 0 }, uAberr: { value: 0 }, uSlow: { value: 0 },
        uLift: { value: new THREE.Color('#9fd0dd') }, uGain: { value: new THREE.Color('#ffd2b0') },
        uTexel: { value: new THREE.Vector2(1 / 1280, 1 / 720) },
      },
      vertexShader: QUAD_VS,
      fragmentShader: `
        uniform sampler2D tDiffuse, tBloom; uniform float uBloom, uFlash, uVig, uContrast, uSat, uGrain, uTime, uAberr, uSlow;
        uniform vec3 uFlashCol, uLift, uGain; uniform vec2 uTexel; varying vec2 vUv;
        float luma(vec3 c){ return dot(c, vec3(0.299, 0.587, 0.114)); }
        void main(){
          vec2 uv=vUv; vec3 c;
          if (uAberr > 0.0002) { vec2 d=(uv-0.5)*uAberr; c.r=texture2D(tDiffuse,uv+d).r; c.g=texture2D(tDiffuse,uv).g; c.b=texture2D(tDiffuse,uv-d).b; }
          else c=texture2D(tDiffuse,uv).rgb;
          vec3 n=texture2D(tDiffuse,uv+vec2(0.0,uTexel.y)).rgb;
          vec3 s=texture2D(tDiffuse,uv-vec2(0.0,uTexel.y)).rgb;
          vec3 e=texture2D(tDiffuse,uv+vec2(uTexel.x,0.0)).rgb;
          vec3 w=texture2D(tDiffuse,uv-vec2(uTexel.x,0.0)).rgb;
          float edge=abs(luma(n)-luma(s))+abs(luma(e)-luma(w));
          vec3 blur=(n+s+e+w)*0.25;
          c += (c-blur) * smoothstep(0.015, 0.2, edge) * 0.7;
          c += texture2D(tBloom, uv).rgb * uBloom;
          c = clamp((c*(2.51*c+0.03))/(c*(2.43*c+0.59)+0.14), 0.0, 1.0);
          c = (c-0.5)*uContrast+0.5;
          float l = dot(c, vec3(0.2126,0.7152,0.0722));
          c = mix(vec3(l), c, uSat);
          c = mix(c * uLift, c * uGain, smoothstep(0.05, 0.75, l));
          c = mix(c, c*vec3(0.75,0.85,1.05), uSlow*0.35);
          float v = smoothstep(0.28, 1.15, length((uv-0.5)*vec2(1.05, 0.9)));
          c *= mix(1.0, 1.0-uVig, v);
          if (uGrain > 0.0) { float g=fract(sin(dot(uv*vec2(uTime*1.7,1.3), vec2(12.9898,78.233)))*43758.5453); c += (g-0.5)*uGrain; }
          c = pow(max(c, 0.0), vec3(0.97)) * 1.02;
          c = mix(c, uFlashCol, clamp(uFlash, 0.0, 0.5));
          gl_FragColor = vec4(clamp(c,0.0,1.0), 1.0);
        }`,
    });
    const px = new Uint8Array([0, 0, 0, 255]);
    this.blackTex = new THREE.DataTexture(px, 1, 1); this.blackTex.needsUpdate = true; this.blackTex.colorSpace = THREE.LinearSRGBColorSpace;
  }

  resize() {
    const w = this.canvas.clientWidth || window.innerWidth || 400;
    const h = this.canvas.clientHeight || window.innerHeight || 700;
    if (w < 2 || h < 2) return;
    const T = this.tier;
    const native = window.devicePixelRatio || 1;
    const dpr = Math.min(Math.max(native, T.dpr), T.dprMax || T.dpr);
    let rw = Math.round(w * dpr), rh = Math.round(h * dpr);
    if (rw > T.cap) { const s = T.cap / rw; rw = Math.round(rw * s); rh = Math.round(rh * s); }
    const msaa = T.msaa || 0;
    if (this.rt.samples !== msaa) { this.rt.samples = msaa; this.rt.dispose(); }
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(rw, rh, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.rt.setSize(rw, rh);
    if (this.compMat) this.compMat.uniforms.uTexel.value.set(1 / rw, 1 / rh);
    const bw = Math.max(2, rw >> 1), bh = Math.max(2, rh >> 1);
    this.rtB.setSize(bw, bh); this.rtH.setSize(bw, bh);
    this.rw = rw; this.rh = rh;
  }

  applyTier(name) {
    if (!TIERS[name] || name === this.tierName && this._tierReady) return;
    this.tierName = name; this.tier = TIERS[name]; this._tierReady = true;
    const sh = this.tier.shadow > 0;
    this.renderer.shadowMap.enabled = sh;
    this.sun.castShadow = sh;
    if (sh) this.sun.shadow.mapSize.set(this.tier.shadow, this.tier.shadow);
    this.resize();
  }

  considerFps(fps, mode) {
    if (mode && mode !== 'auto') { this.applyTier(mode); return; }
    const now = this.time;
    if (fps < 52) { this.badF++; this.goodF = 0; } else if (fps > 58) { this.goodF++; this.badF = 0; } else { this.badF = 0; }
    const order = ['low', 'medium', 'high'];
    const i = order.indexOf(this.tierName);
    if (this.badF >= 2 && i > 0 && now >= this.lockUntil) {
      this.badF = 0; this.lockUntil = now + 8; this.applyTier(order[i - 1]);
    } else if (this.goodF >= 6 && i < 2 && now >= this.lockUntil) {
      this.goodF = 0; this.lockUntil = now + 8; this.applyTier(order[i + 1]);
    }
  }

  xz(x, at, dist) { return { x: (x - ROAD_C) * SCALE, z: -(at - dist) * SCALE }; }
  zOfY(y, game) { return (y - game.PY) * SCALE; }

  setBox(mesh, i, x, y, z, sx, sy, sz, color, rotY, rotX) {
    _dummy.position.set(x, y, z);
    _dummy.rotation.set(rotX || 0, rotY || 0, 0);
    _dummy.scale.set(Math.max(0.02, sx), Math.max(0.02, sy), Math.max(0.02, sz));
    _dummy.updateMatrix();
    mesh.setMatrixAt(i, _dummy.matrix);
    if (color) mesh.setColorAt(i, color);
  }
  commit(mesh, n) {
    mesh.count = n;
    if (n > 0) { mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true; }
  }

  writeRig(fac, index, colors) {
    const r = this.rig;
    const put = (mesh, i, obj, col) => { mesh.setMatrixAt(i, obj.matrixWorld); mesh.setColorAt(i, col); };
    put(fac.torso, index, r.torso, colors.torso);
    put(fac.head, index, r.head, colors.head);
    put(fac.face, index, r.face, colors.face);
    put(fac.arm, index * 2, r.armLm, colors.arm);
    put(fac.arm, index * 2 + 1, r.armRm, colors.arm);
    put(fac.leg, index * 2, r.legLm, colors.leg);
    put(fac.leg, index * 2 + 1, r.legRm, colors.leg);
    put(fac.gun, index, r.gun, colors.gun);
    if (colors.shadow) {
      _dummy.position.set(r.root.position.x, 0.06, r.root.position.z);
      _dummy.rotation.set(-Math.PI / 2, 0, 0);
      _dummy.scale.setScalar(0.55 * (colors.sc || 1));
      _dummy.updateMatrix();
      this.shadows.setMatrixAt(this._sh++, _dummy.matrix);
      this.shadows.setColorAt(this._sh - 1, _white);
    }
  }

  frame(game) {
    const now = performance.now();
    const realDt = Math.min(0.05, (now - this.now) / 1000) || 0.016;
    this.now = now; this.time += realDt;
    const gt = game.t || 0;
    const gdt = Math.min(0.05, Math.max(0, gt - (this.lastGT || gt)));
    this.lastGT = gt;
    const mode = game.gfx || 'auto';
    this.fpsAcc += realDt;
    if (mode !== 'auto') this.applyTier(mode);
    else if (this.fpsAcc >= 1) { this.fpsAcc = 0; this.considerFps(game.fps || 60, 'auto'); }
    if (!this.rw) this.resize();
    if (game.bossLook && this._bossKey !== game.bossLook.id) this.paintBoss(game.bossLook);
    this.applyBiome(game);
    this.updateBridge(game);
    this.updateCity(game);
    this.updateActors(game, gdt, realDt);
    this.updateGates(game);
    this.updateProps(game);
    this.updateTexts(game);
    this.updateFx(game, realDt);
    this.updateCamera(game, realDt);
    this.updateMood(game, realDt);
    this.render(game);
  }

  applyBiome(game) {
    const b = BIOMES[(game.biome | 0) % 4] || BIOMES[0];
    this.biome = b;
    this.scene.fog.color.set(b.fog); this.scene.fog.density = b.fogD;
    this.hemi.color.set(b.hemi); this.hemi.groundColor.set(b.ground);
    this.sun.color.set(b.sun); this.sun.intensity = b.sunI * (this.lightning > 0.2 ? 1.8 : 1);
    this.ambient.intensity = 0.18 + (b.lightning ? 0.05 : 0);
    const sky = this.sky.material.uniforms;
    sky.uTop.value.set(b.skyTop); sky.uHor.value.set(b.fog); sky.uSun.value.set(b.sun);
    sky.uTime.value = this.time; sky.uStars.value = b.stars; sky.uFlash.value = this.lightning || 0;
    const w = this.water.material.uniforms;
    w.uTime.value = this.reduce ? 0 : this.time; w.uDeep.value.set(b.water); w.uShallow.value.set(b.waterSh); w.uFog.value.set(b.fog);
    if (game.dailyPlan && game.dailyPlan.modifier.id === 'fog') {
      this.scene.fog.density = b.fogD * 2.2;
      this.sun.intensity *= 0.72;
    }
    if (b.lightning && !this.reduce && runRandom() < 0.016) this.lightning = 1;
    this.lightning = Math.max(0, (this.lightning || 0) - 0.016 * 4);
    const drift = this.drift.material.uniforms;
    drift.uTime.value = this.time;
    drift.uMode.value = b.rain ? 1 : 0;
    drift.uColor.value.set(b.rain ? '#d5e7ef' : b.fire > 0.6 ? '#ff8a3a' : '#ffc9a0');
    const show = b.rain ? this.tier.rain : Math.round(this.tier.buildings * (b.dust + 0.3));
    this.drift.geometry.setDrawRange(0, Math.min(this.driftMax, show));
    this.compMat.uniforms.uLift.value.set(b.lightning ? '#8fb4c4' : '#b7dbe4');
    this.compMat.uniforms.uGain.value.set(b.fire > 0.7 ? '#ffc2a2' : '#ffe0c4');
  }

  updateBridge(game) {
    const distM = (game.dist || 0) * SCALE;
    const base = Math.floor(distM / SEG) * SEG;
    let di = 0;
    for (let i = 0; i < 10; i++) {
      const D = base + (i - 2) * SEG + SEG / 2;
      this.setBox(this.deck, di++, 0, 0.03 + (i % 2) * 0.01, -(D - distM), 1, 1, 1.012, _white);
    }
    this.commit(this.deck, di);
    let qi = 0;
    const quayColor = _col.set('#6a736e');
    const lipColor = _colB.set('#8f8a80');
    for (let i = 0; i < 8; i++) {
      const D = base + (i - 2) * SEG + SEG / 2;
      const z = -(D - distM);
      for (const side of [-1, 1]) {
        const x = side * (ROAD_W / 2 + 6.55);
        this.setBox(this.quay, qi, x, -3.9, z, 12.7, 7.7, SEG * 0.98, quayColor);
        this.setBox(this.quayLip, qi, x, 0.18, z, 12.7, 0.2, SEG * 0.98, lipColor);
        qi++;
      }
    }
    this.commit(this.quay, qi);
    this.commit(this.quayLip, qi);
    let si = 0;
    const red = _col.set('#e04a38');
    const postStep = 2.5;
    const p0 = Math.floor(distM / postStep) * postStep - postStep;
    for (let i = 0; i < 28 && si < 240; i++) {
      const D = p0 + i * postStep;
      const z = -(D - distM);
      this.setBox(this.steel, si++, -ROAD_W / 2, 0.78, z, 0.1, 1.5, 0.1, red);
      this.setBox(this.steel, si++, ROAD_W / 2, 0.78, z, 0.1, 1.5, 0.1, red);
      this.setBox(this.steel, si++, -ROAD_W / 2, 1.56, z, 0.16, 0.08, 0.16, _colB.set('#f4f1ea'));
      this.setBox(this.steel, si++, ROAD_W / 2, 1.56, z, 0.16, 0.08, 0.16, _colB);
    }
    for (let i = 0; i < 10 && si < 280; i++) {
      const D = base + (i - 2) * SEG + SEG / 2;
      const z = -(D - distM);
      this.setBox(this.steel, si++, -ROAD_W / 2, 1.42, z, 0.08, 0.08, SEG, _col.set('#f2efe8'));
      this.setBox(this.steel, si++, ROAD_W / 2, 1.42, z, 0.08, 0.08, SEG, _col);
      this.setBox(this.steel, si++, -ROAD_W / 2, 0.72, z, 0.06, 0.06, SEG, red);
      this.setBox(this.steel, si++, ROAD_W / 2, 0.72, z, 0.06, 0.06, SEG, red);
      this.setBox(this.steel, si++, -ROAD_W / 2 + 0.15, 0.16, z, 0.28, 0.16, SEG * 0.98, _colB.set('#9a341f'));
      this.setBox(this.steel, si++, ROAD_W / 2 - 0.15, 0.16, z, 0.28, 0.16, SEG * 0.98, _colB);
    }
    const span = 58;
    const t0 = Math.floor(distM / span) * span - span;
    for (let i = 0; i < 5 && si < 216; i++) {
      const D = t0 + i * span;
      const z = -(D - distM);
      const x = ROAD_W / 2 + 0.55;
      this.setBox(this.steel, si++, -x, 4.2, z, 1.2, 23, 1.2, red);
      this.setBox(this.steel, si++, x, 4.2, z, 1.2, 23, 1.2, red);
      this.setBox(this.steel, si++, 0, 14.4, z, ROAD_W + 2.4, 1.05, 1.05, red);
      if (si < 200) {
        this.setBox(this.steel, si++, -x, 15.85, z, 1.7, 0.32, 1.7, _col.set('#d7dbe2'));
        this.setBox(this.steel, si++, x, 15.85, z, 1.7, 0.32, 1.7, _col);
        this.setBox(this.steel, si++, -x, 8.4, z, 1.45, 0.22, 1.45, _col.set('#8e2c22'));
        this.setBox(this.steel, si++, x, 8.4, z, 1.45, 0.22, 1.45, _col);
      }
    }
    let li = 0;
    for (let i = 0; i < 14 && li < 160; i++) {
      const D = p0 + i * postStep * 2;
      const z = -(D - distM);
      if (z > 8 || z < -78) continue;
      for (const side of [-1, 1]) {
        const x = side * (ROAD_W / 2 - 0.08);
        this.setBox(this.lamps, li++, x, 1.15, z, 0.07, 2.15, 0.07, _col.set('#1c1814'));
        this.setBox(this.lamps, li++, x - side * 0.28, 2.18, z, 0.55, 0.06, 0.06, _col.set('#2a241c'));
        this.setBox(this.lamps, li++, x - side * 0.52, 2.08, z, 0.16, 0.1, 0.22, _col.set('#14110e'));
        this.setBox(this.lamps, li++, x - side * 0.52, 2.0, z, 0.1, 0.08, 0.14, _col.set('#ffe1a4'));
      }
    }
    this.commit(this.lamps, li);
    this.commit(this.steel, si);
    let ci = 0;
    const cableY = (u) => 13.6 - Math.sin(u * Math.PI) * 11.1;
    for (let s = 0; s < 4; s++) {
      const sideX = [-(ROAD_W / 2 + 0.15), ROAD_W / 2 + 0.15];
      for (const x of sideX) {
        for (let k = 0; k < 8 && ci < 130; k++) {
          const u0 = k / 8, u1 = (k + 1) / 8;
          const D0 = t0 + s * span + u0 * span, D1 = t0 + s * span + u1 * span;
          _a.set(x, cableY(u0), -(D0 - distM));
          _b.set(x, cableY(u1), -(D1 - distM));
          if (this.setCyl(ci, _a, _b)) ci++;
          if (k % 2 === 0 && ci < 150) {
            _a.set(x, cableY(u0), -(D0 - distM));
            _b.set(x > 0 ? ROAD_W / 2 : -ROAD_W / 2, 1.35, -(D0 - distM));
            if (this.setCyl(ci, _a, _b)) ci++;
          }
        }
      }
    }
    this.commit(this.cables, ci);
    const fz = -((game.finishAt || 3000) - (game.dist || 0)) * SCALE;
    this.finish.position.z = fz;
    this.finish.visible = fz < 8 && fz > -160;
  }

  setCyl(i, a, b) {
    if ((a.z + b.z) * 0.5 > 1.4) return false;
    _dummy.position.copy(a).add(b).multiplyScalar(0.5);
    _dir.copy(b).sub(a);
    const len = Math.max(0.05, _dir.length());
    _dir.multiplyScalar(1 / len);
    _dummy.quaternion.setFromUnitVectors(_up, _dir);
    _dummy.scale.set(0.7, len, 0.7);
    _dummy.updateMatrix();
    this.cables.setMatrixAt(i, _dummy.matrix);
    this.cables.setColorAt(i, _col.set('#4a525c'));
    return true;
  }

  updateCity(game) {
    const distM = (game.dist || 0) * SCALE;
    const span = 240;
    const base = Math.floor(distM / span) * span;
    const cap = this.tier.buildings;
    let nc = 0, nb = 0, sn = 0, fi = 0, tn = 0, rn = 0;
    let visK = 1;
    const trim = (x, y, z, sx, sy, sz, color) => {
      if (tn >= 620 || visK < 0.05) return;
      this.setBox(this.trim, tn++, x, y * visK, z, sx, sy * visK, sz, color);
    };
    for (let i = 0; i < cap; i++) {
      const s = this.bSpecs[i];
      for (const extra of [0, span]) {
        const brick = s.kind === 'brick';
        const mesh = brick ? this.bldgB : this.bldgC;
        const n = brick ? nb : nc;
        if (n >= 32) continue;
        const D = base + (s.z0 % span) + extra - 24;
        const z = -(D - distM);
        // Drop buildings whose near face has reached the camera. A block at the
        // lens becomes a slab cut by the screen edge.
        const nearFace = z + s.d * 0.5;
        if (nearFace > 4.2 || z < -175) continue;
        const vis = nearFace > 1.6 ? clamp((4.2 - nearFace) / 2.6, 0.04, 1) : 1;
        visK = vis;
        _col.set(s.tint);
        this.setBox(mesh, n, s.x, s.h * vis / 2, z, s.w, s.h * vis, s.d, _col);
        if (brick) nb++; else nc++;
        const side = Math.sign(s.x) || 1;
        const face = s.x - side * (s.w * 0.5);
        _col.set(brick ? '#5a4038' : '#5e6568');
        trim(s.x, 0.42, z, s.w * 1.08, 0.84, s.d * 1.08, _col);
        _col.set('#1a1816');
        trim(s.x, s.h + 0.55, z, s.w * 1.02, 0.7, s.d * 1.02, _col);
        _col.set(brick ? '#6e5048' : '#8d9298');
        trim(s.x, s.h + 0.08, z, s.w * 1.1, 0.16, s.d * 1.1, _col);
        trim(s.x, s.h * 0.36, z, s.w * 1.06, 0.12, s.d * 1.06, _col);
        trim(s.x, s.h * 0.68, z, s.w * 1.06, 0.12, s.d * 1.06, _col);
        _col.set('#23262c');
        trim(s.x - s.w * 0.48, s.h * 0.5, z - s.d * 0.48, 0.16, s.h * 0.98, 0.16, _col);
        trim(s.x + s.w * 0.48, s.h * 0.5, z - s.d * 0.48, 0.16, s.h * 0.98, 0.16, _col);
        trim(s.x - s.w * 0.48, s.h * 0.5, z + s.d * 0.48, 0.16, s.h * 0.98, 0.16, _col);
        trim(s.x + s.w * 0.48, s.h * 0.5, z + s.d * 0.48, 0.16, s.h * 0.98, 0.16, _col);
        trim(face - side * 0.22, s.h * 0.42, z, 0.34, 0.08, Math.min(2.4, s.d * 0.62), _col.set('#2a3038'));
        trim(face - side * 0.22, s.h * 0.7, z, 0.34, 0.08, Math.min(2.2, s.d * 0.5), _col);
        const roof = hash(i + 11);
        const ax = s.x + (hash(i + 12) - 0.5) * s.w * 0.4;
        const az = z + (hash(i + 13) - 0.5) * s.d * 0.3;
        if (roof > 0.66 && rn < 36) {
          this.setBox(this.roofs, rn++, ax, (s.h + 1.15) * vis, az, 0.72, 1.35 * vis, 0.72, _col.set('#6a727a'));
          trim(ax, s.h + 1.9, z, 0.95, 0.14, 0.95, _col.set('#3c444c'));
          trim(ax - 0.28, s.h + 0.35, z, 0.08, 0.7, 0.08, _col.set('#2a3036'));
          trim(ax + 0.28, s.h + 0.35, z, 0.08, 0.7, 0.08, _col);
        } else if (roof > 0.34) {
          trim(ax, s.h + 1.35, z, 0.07, 2.3, 0.07, _col.set('#14181c'));
          trim(ax, s.h + 2.15, z, 0.85, 0.05, 0.05, _col);
          trim(ax, s.h + 1.7, z, 0.05, 0.05, 0.55, _col);
        } else {
          trim(s.x + (hash(i + 16) - 0.5) * s.w * 0.25, s.h + 0.7, z, Math.max(0.7, s.w * 0.32), 0.55, Math.max(0.55, s.d * 0.28), _col.set('#3a424c'));
          trim(s.x, s.h + 1.05, z + 0.15, 0.28, 0.28, 0.28, _col.set('#2a3138'));
        }
        if (hash(i + 17) > 0.55) {
          trim(s.x + side * s.w * 0.22, s.h * 0.92, z, s.w * 0.28, s.h * 0.16, s.d * 0.4, _col.set('#14110e'));
        }
        if (s.sign && sn < 36) {
          const sx = face - side * 0.12;
          const sh = 0.55 + hash(i + 4) * 0.45;
          const sw = 1.05 + hash(i + 3) * 0.7;
          const sy = Math.max(3.4, s.h * (0.42 + hash(i + 8) * 0.28));
          this.setBox(this.signs, sn++, sx, sy * vis, z, 0.16, (sh + 0.22) * vis, sw + 0.18, _col.set('#12141a'));
          this.setBox(this.signs, sn++, sx - side * 0.08, sy * vis, z, 0.06, sh * vis, sw, _colB.set(s.signCol));
        }
        if (s.fire && fi < this.tier.fires) {
          this.fires[fi].position.set(s.x, s.h * vis + 0.4, z);
          this.fires[fi].intensity = 18 * (this.biome ? this.biome.fire : 0.4) * (0.75 + Math.sin(this.time * 6 + i) * 0.25);
          const fl = this.flames[fi];
          fl.visible = true;
          fl.position.set(s.x, s.h * vis + 0.8 + Math.sin(this.time * 8 + i) * 0.15, z);
          fl.scale.set(1.8, 2.6, 1);
          fi++;
        }
      }
    }
    this.commit(this.bldgC, nc);
    this.commit(this.bldgB, nb);
    this.commit(this.roofs, rn);
    this.commit(this.trim, tn);
    this.commit(this.signs, sn);
    for (let i = fi; i < 4; i++) { this.fires[i].intensity = 0; this.flames[i].visible = false; }
  }

  updateActors(game, gdt, realDt) {
    const T = this.tier;
    const counts = {};
    for (const k of Object.keys(this.factions)) counts[k] = 0;
    this._sh = 0; this._blob = 0; this.muzzlePos.length = 0; this.nearZ = 0;
    const useCast = !!(this.cast && this.cast.ready);
    const playing = game.state === 'play';
    if (playing && this._prev !== 'play') { this.intro = this.reduce ? 0 : 1.45; this._snap = true; this.hordeDone.clear(); this.bossCine = false; this.bossDieT = 0; }
    this._prev = game.state;
    const px = (game.px - ROAD_C) * SCALE;
    const uniform = _col.set(game.solColor || '#2f6fe0');
    const roles = [
      { tw: 0.44, th: 0.5, gw: 0.07, gh: 0.07, gd: 0.52 },
      { tw: 0.52, th: 0.54, gw: 0.09, gh: 0.09, gd: 0.68 },
      { tw: 0.5, th: 0.48, gw: 0.14, gh: 0.1, gd: 0.34 },
      { tw: 0.42, th: 0.5, gw: 0.06, gh: 0.06, gd: 0.42 },
    ];
    const wname = game.weapon && game.weapon.name;
    if (!useCast && game.squad > 0 && game.state === 'play') {
      const turn = clamp(Math.abs((game.targetX || game.px) - game.px) / 80, 0, 1);
      const spreadK = 1.85 - turn * 0.55 + Math.sin(this.time * 1.6) * 0.04;
      const R = (game.squadR ? game.squadR() : 18) * spreadK;
      const n = Math.min(game.squad, T.soldiers);
      const fac = this.factions.soldier;
      for (let i = 0; i < n && counts.soldier < fac.max; i++) {
        const r = n === 1 ? 0 : (R * 0.22 + R * Math.sqrt(i / n));
        const a = i * 2.399963 + 0.55;
        const gx = game.px + Math.cos(a) * r + Math.sin(gtPhase(game, i)) * 0.8;
        const gz = Math.sin(a) * r * 0.42;
        const role = roles[(wname === 'Shotgun' ? 2 : wname === 'Railgun' ? 1 : i) % 4];
        const sc = 0.92 + (i % 5) * 0.03;
        const vest = uniform.clone();
        if (game.squadTrim) vest.set('#ffd24a');
        if (i % 4 === 1) vest.multiplyScalar(0.78);
        if (i % 4 === 2) vest.offsetHSL(0.02, 0.05, 0);
        if (i % 4 === 3) vest.lerp(_white, 0.28);
        layoutRig(this.rig, {
          x: (gx - ROAD_C) * SCALE, y: 0, z: gz * SCALE, sc, phase: (game.t || 0) * 13 + i, swing: 0.7,
          arm: 0.35, lean: 0.12, spread: 1, tw: role.tw, th: role.th, td: 0.26, head: 0.3,
          fw: i % 4 === 3 ? 0.16 : 0.16, fh: i % 4 === 3 ? 0.16 : 0.1, fd: 0.06,
          gw: role.gw, gh: role.gh, gd: role.gd, lx: (gx - ROAD_C) * SCALE, lz: gz * SCALE - 8,
        });
        const skin = (i % 2 ? this.colors.skin : this.colors.skin2);
        this.writeRig(fac, counts.soldier, {
          torso: vest, head: vest.clone().multiplyScalar(0.72), face: i % 4 === 3 ? _white : skin,
          arm: vest, leg: this.colors.pants, gun: this.colors.gun, shadow: true, sc,
        });
        if (i % 3 === 0) this.muzzlePos.push(this.rig.gun.getWorldPosition(new THREE.Vector3()));
        counts.soldier++;
      }
      const rr = Math.max(0.8, (game.squadR ? game.squadR() : 20) * SCALE * spreadK);
      this.ring.position.x = px; this.ring.position.z = 0.2;
      this.ring.scale.set(rr * 2.4, rr * 2.4, 1);
      this.ringMat.color.set(game.squadTrim ? '#ffcc4d' : '#ffffff');
      this.ring.visible = true;
    } else this.ring.visible = false;

    const seenHorde = new Map();
    let hordeSeg = -1, hordeNear = 99, hordeN = 0;
    const list = game.items || [];
    for (let ii = 0; ii < list.length; ii++) {
      const it = list[ii];
      if (!it || it.k !== 'z' || it.dead) continue;
      const p = this.xz(it.x, it.at, game.dist || 0);
      const ahead = -p.z;
      if (ahead < -2 || ahead > 95) continue;
      if (ahead < 16) this.nearZ++;
      const type = it.type || 'zombie';
      const facName = type === 'runner' ? 'runner' : type === 'brute' ? 'brute' : 'zombie';
      const maxB = T.bodies === 1 ? 1 : Math.min(NB[type] || 1, T.bodies);
      const vis = Math.max(1, Math.ceil(maxB * clamp(it.hp / (it.max || 1), 0, 1)));
      const prev = this.shown.get(it.uid) || vis;
      if (vis < prev) this.burst(p.x, 1, p.z, '#86c45a', 5, 2.2);
      if (it.uid) this.shown.set(it.uid, vis);
      const near = ahead < (T.rigs > 60 ? 34 : 20);
      const cols = this.zombieColors(type, it.v || 0, it.uid || ii);
      for (let b = 0; b < vis && !useCast; b++) {
        const bo = it.bo || [0, 0, 0];
        const ox = bo[b * 3] || 0, oz = bo[b * 3 + 1] || 0;
        const x = p.x + ox * SCALE, z = p.z - oz * SCALE;
        if (near && counts[facName] < this.factions[facName].max && counts[facName] + counts.zombie + counts.runner + counts.brute < T.rigs) {
          const fast = type === 'runner' ? 16 : type === 'brute' ? 7 : 11;
          layoutRig(this.rig, {
            x, y: 0, z, sc: type === 'brute' ? 1.42 : type === 'runner' ? 0.9 : 1,
            phase: (game.t || 0) * fast + (it.wob || 0) + b, swing: type === 'brute' ? 0.4 : type === 'runner' ? 0.95 : 0.62,
            arm: type === 'runner' ? -1.05 : type === 'brute' ? -0.55 : -0.85,
            lean: type === 'runner' ? 0.28 : 0.1, spread: type === 'brute' ? 1.35 : 1,
            tw: type === 'brute' ? 0.62 : 0.46, th: type === 'brute' ? 0.62 : 0.5, td: 0.28,
            head: type === 'brute' ? 0.38 : 0.3, fw: 0.2, fh: 0.07, fd: 0.06,
            gw: 0.02, gh: 0.02, gd: 0.02,
            lx: px, lz: 3,
          });
          const flash = it.flash > 0 ? _white : null;
          this.writeRig(this.factions[facName], counts[facName], {
            torso: flash || cols.shirt, head: flash || cols.skin, face: _white,
            arm: flash || cols.skin, leg: flash || this.colors.pants, gun: this.colors.gun, shadow: ahead < 22, sc: type === 'brute' ? 1.4 : 1,
          });
          counts[facName]++;
        } else if (this._blob < T.blobs) {
          const bob = Math.abs(Math.sin((game.t || 0) * 8 + ii + b)) * 0.08;
          const sc = type === 'brute' ? 1.3 : 0.7;
          this.setBox(this.blobs, this._blob++, x, 0.7 * sc + bob, z, 0.42 * sc, 1.3 * sc, 0.36 * sc, it.flash > 0 ? _white : cols.shirt, 0);
        }
      }
      if (playing && it.seg >= 3 && ahead > 4 && ahead < 24) {
        const c = (seenHorde.get(it.seg) || 0) + 1; seenHorde.set(it.seg, c);
        if (c > hordeN) { hordeN = c; hordeSeg = it.seg; hordeNear = Math.min(hordeNear, ahead); }
      }
    }
    if (playing && hordeSeg >= 0 && hordeN >= 6 && !this.hordeDone.has(hordeSeg) && hordeSeg % 4 === 1) {
      this.hordeDone.add(hordeSeg); this.hordeT = Math.max(this.hordeT, 1.5);
      game.pop(game.px, game.PY - 170, 'HORDE', '#ffb347', 34);
      if (game.punch) game.punch(0.04, 6, 'rgba(255,90,40,.3)');
      try { SFX.horde(); } catch (e) {}
    }
    // deaths: zombies that just died
    for (let ii = 0; ii < list.length; ii++) {
      const it = list[ii];
      if (!it || it.k !== 'z' || !it.dead || !it.uid || this.shown.get('d' + it.uid)) continue;
      this.shown.set('d' + it.uid, 1);
      const p = this.xz(it.x, it.at, game.dist || 0);
      this.dead.push({ type: it.type, x: p.x, z: p.z, t: 0, phase: game.t || 0, v: it.v || 0, uid: it.uid });
      this.burst(p.x, 1.1, p.z, '#9ccc65', it.type === 'brute' ? 16 : 8, it.type === 'brute' ? 4 : 2.4);
      if (this.dead.length > 24) this.dead.shift();
    }
    const dieFor = useCast ? 1.45 : 0.6;
    let di = 0;
    for (const d of this.dead) {
      d.t += gdt || realDt;
      if (d.t > dieFor) continue;
      if (useCast) continue;
      const facName = d.type === 'runner' ? 'runner' : d.type === 'brute' ? 'brute' : 'zombie';
      if (counts[facName] >= this.factions[facName].max) continue;
      const cols = this.zombieColors(d.type, d.v, d.uid);
      layoutRig(this.rig, {
        x: d.x, y: -d.t * 0.7, z: d.z, sc: (d.type === 'brute' ? 1.4 : 1) * (1 - d.t * 0.4),
        phase: d.phase, swing: 0.2, arm: -0.4, lean: 0, dead: Math.min(1.25, d.t * 2.6), spread: 1,
        tw: 0.48, th: 0.5, td: 0.26, head: 0.3, fw: 0.16, fh: 0.06, fd: 0.05, gw: 0.02, gh: 0.02, gd: 0.02,
        lx: d.x, lz: d.z + 4,
      });
      this.writeRig(this.factions[facName], counts[facName], {
        torso: cols.shirt, head: cols.skin, face: _white, arm: cols.skin, leg: this.colors.pants, gun: this.colors.gun, shadow: false, sc: 1,
      });
      counts[facName]++; di++;
    }
    this.dead = this.dead.filter(d => d.t <= dieFor);
    if (useCast) {
      this.updateBoss(game, realDt);
      this._sh = this.cast.sync(game, this, gdt || realDt);
      this.charStats = this.cast.stats;
      for (const k of Object.keys(counts)) counts[k] = 0;
      this._blob = 0;
    }
    for (const k of Object.keys(this.factions)) {
      const f = this.factions[k];
      this.commit(f.torso, counts[k]); this.commit(f.head, counts[k]); this.commit(f.face, counts[k]);
      this.commit(f.arm, counts[k] * 2); this.commit(f.leg, counts[k] * 2); this.commit(f.gun, counts[k]);
    }
    this.commit(this.blobs, this._blob);
    this.commit(this.shadows, this._sh);
    if (!useCast) this.updateBoss(game, realDt);
    // muzzle flashes
    const flashOn = game.muz > 0 && game.state === 'play';
    _col.set(game.flashColor || '#ffe066');
    for (let i = 0; i < this.flashes.length; i++) {
      const s = this.flashes[i];
      const p = this.muzzlePos[i];
      s.visible = !!(flashOn && p);
      if (s.visible) { s.position.copy(p); s.scale.setScalar(0.72 + (i % 3) * 0.1); s.material.color.copy(_col); }
    }
    if (flashOn && this.muzzlePos[0]) {
      this.muzzleLight.position.copy(this.muzzlePos[0]); this.muzzleLight.intensity = 6;
    } else this.muzzleLight.intensity = 0;
  }

  zombieColors(type, v, uid) {
    const skin = [this.colors.z1, this.colors.z2, this.colors.z3][(uid || 0) % 3];
    const shirt = type === 'runner' ? this.colors.runner : type === 'brute' ? this.colors.brute : this.colors.shirt;
    return { skin, shirt };
  }

  updateBoss(game, realDt) {
    const bo = game.boss;
    const rig = this.bossRig;
    if (!bo) { rig.root.visible = false; return; }
    if (this.cast && this.cast.ready) {
      if (bo.dead && !this.bossDieT) {
        this.bossDieT = this.time;
        const p = this.xz(bo.x, bo.at, game.dist || 0);
        this.burst(p.x, 2.2, p.z, '#ffd24a', 22, 5);
        this.burst(p.x, 1.4, p.z, '#6e9b4f', 18, 4);
      }
      if (!bo.dead) this.bossDieT = 0;
      if (bo.active && !bo.dead && !this.bossCine && game.state === 'play') {
        this.bossCine = true; this.hordeT = Math.max(this.hordeT, 1.7);
        game.pop(ROAD_C, game.PY - 190, 'BOSS', '#ff5a4a', 40);
        if (game.punch) game.punch(0.05, 9, 'rgba(180,16,30,.4)');
        try { SFX.boss(); } catch (e) {}
      }
      rig.root.visible = false;
      return;
    }
    if (bo.dead && !this.bossDieT) {
      this.bossDieT = this.time;
      const p = this.xz(bo.x, bo.at, game.dist || 0);
      this.burst(p.x, 2.2, p.z, '#ffd24a', 22, 5);
      this.burst(p.x, 1.4, p.z, '#6e9b4f', 18, 4);
    }
    if (!bo.dead) this.bossDieT = 0;
    const age = this.bossDieT ? this.time - this.bossDieT : 0;
    const show = bo.active && (!bo.dead || age < 0.75);
    rig.root.visible = !!show;
    if (!show) return;
    if (bo.active && !bo.dead && !this.bossCine && game.state === 'play') {
      this.bossCine = true; this.hordeT = Math.max(this.hordeT, 1.7);
      game.pop(ROAD_C, game.PY - 190, 'BOSS', '#ff5a4a', 40);
      if (game.punch) game.punch(0.05, 9, 'rgba(180,16,30,.4)');
      try { SFX.boss(); } catch (e) {}
    }
    const p = this.xz(bo.x, bo.at, game.dist || 0);
    const flash = bo.flash > 0;
    layoutRig(rig, {
      x: p.x, y: bo.dead ? -age * 1.2 : 0, z: p.z, sc: 3.15 * (bo.dead ? 1 - age * 0.25 : 1),
      phase: (game.t || 0) * 3.2, swing: 0.35, arm: -0.4 + Math.sin((game.t || 0) * 2.4) * 0.35,
      lean: 0.08, dead: bo.dead ? age * 1.6 : 0, spread: 1.4,
      tw: 0.7, th: 0.66, td: 0.4, head: 0.42, fw: 0.28, fh: 0.1, fd: 0.08,
      gw: 0.16, gh: 0.12, gd: 0.9, lx: (game.px - ROAD_C) * SCALE, lz: 2,
    });
    if (flash) { rig.torso.material.emissive = rig.torso.material.emissive || new THREE.Color(); rig.torso.material.emissive.set('#ffffff'); rig.torso.material.emissiveIntensity = 0.8; }
    else if (rig.torso.material.emissiveIntensity) { rig.torso.material.emissiveIntensity = 0.05; rig.torso.material.emissive.set('#1a1020'); }
  }

  updateGates(game) {
    if (this.review) {
      this.commit(this.gFrame, 0); this.commit(this.gPane, 0); this.commit(this.gGlow, 0);
      for (const lab of this.gateLabels) lab.spr.visible = false;
      return;
    }
    let fi = 0, pi = 0, gi = 0, li = 0;
    const items = game.items || [];
    for (const it of items) {
      if (!it || it.k !== 'g' || it.dead) continue;
      const p = this.xz(ROAD_C, it.at, game.dist || 0);
      if (p.z > 6 || p.z < -70) continue;
      if (it.done && p.z > 1) continue;
      const style = it.style || 'arch';
      for (const side of ['L', 'R']) {
        if (fi > 40 || li >= this.gateLabels.length) break;
        const o = it[side]; if (!o) continue;
        const good = o.op === '+' || o.op === 'x' || o.op === '↑';
        const col = good ? this.colors.good : this.colors.bad;
        const gx = side === 'L' ? -ROAD_W * 0.25 : ROAD_W * 0.25;
        const gw = ROAD_W * 0.42;
        const gh = style === 'pylon' ? 3.5 : 3.15;
        const bump = it['bump' + side] > 0 ? 1 + it['bump' + side] * 0.12 : 1;
        const x = p.x + gx, z = p.z;
        const flash = it['flash' + side] > 0;
        const c = flash ? _white : col;
        this.setBox(this.gFrame, fi++, x - gw / 2, gh / 2, z, style === 'holo' ? 0.12 : 0.22, gh, 0.22, c);
        this.setBox(this.gFrame, fi++, x + gw / 2, gh / 2, z, style === 'holo' ? 0.12 : 0.22, gh, 0.22, c);
        if (style !== 'pylon') this.setBox(this.gFrame, fi++, x, gh, z, gw, 0.22, 0.24, c);
        _dummy.position.set(x, gh * 0.48, z);
        _dummy.rotation.set(0, 0, 0);
        _dummy.scale.set(gw * 0.9 * bump, gh * 0.72, 1);
        _dummy.updateMatrix();
        this.gPane.setMatrixAt(pi, _dummy.matrix); this.gPane.setColorAt(pi, c); pi++;
        _dummy.position.set(x, 0.07, z);
        _dummy.rotation.set(-Math.PI / 2, 0, 0);
        _dummy.scale.set(gw * 1.05, 2.4, 1);
        _dummy.updateMatrix();
        this.gGlow.setMatrixAt(gi, _dummy.matrix); this.gGlow.setColorAt(gi, col); gi++;
        const lab = this.gateLabels[li++];
        const txt = (o.op === 'x' ? '×' : o.op) + o.v;
        const prog = it['hit' + side] / (game.gateNeed ? game.gateNeed(it, side) : 4);
        const maxed = game.gateMaxed ? game.gateMaxed(it, side) : false;
        const key = txt + '|' + good + '|' + this.fontGen + '|' + (maxed ? 'm' : '') + '|' + (prog * 8 | 0);
        if (lab.key !== key) { paintGate(lab, txt, good, prog, maxed); lab.key = key; }
        lab.spr.visible = true;
        lab.spr.position.set(x, gh * 0.48 + (bump - 1), z + 0.2);
        lab.spr.scale.set(3.6 * bump, 2.15 * bump, 1);
        lab.mat.opacity = it.done ? 0.35 : 1;
      }
    }
    this.commit(this.gFrame, fi); this.commit(this.gPane, pi); this.commit(this.gGlow, gi);
    for (let i = li; i < this.gateLabels.length; i++) this.gateLabels[i].spr.visible = false;
  }

  updateProps(game) {
    if (this.review) {
      for (const k of Object.keys(this.props)) for (const g of this.props[k]) g.visible = false;
      for (const lab of this.propLabels) lab.spr.visible = false;
      return;
    }
    const used = { wreck: 0, spikes: 0, crate: 0, barrel: 0 };
    let li = 0;
    for (const it of game.items || []) {
      if (!it || it.dead) continue;
      const kind = it.k === 'wreck' || it.k === 'spikes' || it.k === 'crate' || it.k === 'barrel' ? it.k : null;
      if (!kind) continue;
      const pool = this.props[kind];
      const n = used[kind];
      if (n >= pool.length) continue;
      const p = this.xz(it.x, it.at, game.dist || 0);
      if (p.z > 8 || p.z < -55) continue;
      const g = pool[n]; used[kind]++;
      g.visible = true; g.position.set(p.x, 0, p.z);
      const flash = it.flash > 0;
      const body = g.userData.body;
      if (body && body.material && body.material.emissive) {
        body.material.emissive.set(flash ? '#ffffff' : kind === 'barrel' ? '#3a1008' : '#000000');
        body.material.emissiveIntensity = flash ? 0.9 : kind === 'barrel' ? 0.35 : 0;
      }
      if ((kind === 'crate' || kind === 'wreck' || kind === 'spikes') && li < this.propLabels.length) {
        const lab = this.propLabels[li++];
        const txt = kind === 'crate' ? ((game.weapon && it.pick) ? it.pick : 'GEAR') : kind === 'wreck' ? 'WRECK' : 'SPIKES';
        const col = kind === 'crate' ? '#ffd24a' : '#ffb089';
        const key = txt + col + this.fontGen;
        if (lab.key !== key) { paintPlain(lab, txt, col); lab.key = key; }
        lab.spr.visible = true;
        lab.spr.position.set(p.x, kind === 'crate' ? 1.15 : 1.35, p.z);
        lab.spr.scale.set(1.8, 0.55, 1);
      }
    }
    for (const k of Object.keys(used)) for (let i = used[k]; i < this.props[k].length; i++) this.props[k][i].visible = false;
    for (let i = li; i < this.propLabels.length; i++) this.propLabels[i].spr.visible = false;
  }

  updateTexts(game) {
    if (this.review) {
      this.badge.spr.visible = false;
      for (const lab of this.popLabels) lab.spr.visible = false;
      return;
    }
    const n = game.squad || 0;
    const key = 'b' + n + ':' + this.fontGen;
    if (this.badge.key !== key) { paintBadge(this.badge, n); this.badge.key = key; }
    this.badge.spr.visible = n > 0 && game.state === 'play';
    const px = (game.px - ROAD_C) * SCALE;
    this.badge.spr.position.set(px, 2.15, 0.85);
    const bw = 1.15 + String(Math.floor(n)).length * 0.38;
    this.badge.spr.scale.set(bw, bw * 0.5, 1);
    let i = 0;
    for (const p of game.pops || []) {
      if (i >= this.popLabels.length) break;
      const lab = this.popLabels[i++];
      const k = p.txt + '|' + p.col + '|' + this.fontGen;
      if (lab.key !== k) { paintPlain(lab, p.txt, p.col || '#fff'); lab.key = k; }
      lab.spr.visible = true;
      const x = (p.x - ROAD_C) * SCALE;
      const z = (p.y - game.PY) * SCALE;
      const y = 1.7 + (p.oy || 0) * 0.012 + Math.min(0.35, p.t) * 0.5;
      lab.spr.position.set(x, y, z);
      const sc = Math.max(0.6, (p.size || 18) / 26);
      lab.spr.scale.set(2.2 * sc, 1.05 * sc, 1);
      lab.mat.opacity = 1 - Math.max(0, (p.t - 0.55) / 0.45);
    }
    for (; i < this.popLabels.length; i++) this.popLabels[i].spr.visible = false;
  }

  updateFx(game, dt) {
    for (const s of this.air) { s.t += dt; s.vy -= 8 * dt; s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt; }
    this.air = this.air.filter(s => s.t < s.life && s.y > -1);
    const pos = this.sparks.geometry.attributes.position.array;
    const col = this.sparks.geometry.attributes.aColor.array;
    const al = this.sparks.geometry.attributes.aAlpha.array;
    let n = 0;
    const push = (x, y, z, color, a) => {
      if (n >= this.sparkMax) return;
      pos[n * 3] = x; pos[n * 3 + 1] = y; pos[n * 3 + 2] = z;
      _col.set(color || '#fff');
      col[n * 3] = _col.r; col[n * 3 + 1] = _col.g; col[n * 3 + 2] = _col.b;
      al[n] = a; n++;
    };
    for (const s of this.air) push(s.x, s.y, s.z, s.color, 1 - s.t / s.life);
    for (const p of game.parts || []) {
      const x = (p.x - ROAD_C) * SCALE;
      const z = (p.y - game.PY) * SCALE;
      push(x, 0.35 + (1 - p.t / p.life) * 0.4, z, p.col, 1 - p.t / p.life);
    }
    this.sparks.geometry.setDrawRange(0, n);
    this.sparks.geometry.attributes.position.needsUpdate = true;
    this.sparks.geometry.attributes.aColor.needsUpdate = true;
    this.sparks.geometry.attributes.aAlpha.needsUpdate = true;
    this.sparks.visible = n > 0;
    // tracers
    let ti = 0;
    const colT = game.tracerCol ? game.tracerCol() : '#ffe066';
    _col.set(typeof colT === 'string' ? colT : '#ffe066');
    for (const b of game.bullets || []) {
      if (ti >= 220) break;
      const x = (b.x - ROAD_C) * SCALE;
      const z = (b.y - game.PY) * SCALE;
      const dx = b.vx * SCALE, dz = b.vy * SCALE;
      const len = Math.max(0.25, Math.hypot(dx, dz) * 0.03);
      _dir.set(dx, 0, dz);
      const l = _dir.length() || 1; _dir.multiplyScalar(1 / l);
      _dummy.position.set(x, 1.15, z).addScaledVector(_dir, -len * 0.5);
      _dummy.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), _dir);
      _dummy.scale.set(0.045, 0.045, len);
      _dummy.updateMatrix();
      this.tracers.setMatrixAt(ti, _dummy.matrix); this.tracers.setColorAt(ti, _col);
      _dummy.scale.set(0.14, 0.14, len);
      _dummy.updateMatrix();
      this.tracerGlow.setMatrixAt(ti, _dummy.matrix); this.tracerGlow.setColorAt(ti, _col);
      ti++;
    }
    this.commit(this.tracers, ti); this.commit(this.tracerGlow, ti);
    this.water.position.z = this.camera.position.z - 20;
    this.sky.position.copy(this.camera.position);
    this.drift.position.set(this.camX, 0, this.camera.position.z - 6);
  }

  burst(x, y, z, color, n, speed) {
    const cap = this.tierName === 'low' ? 80 : 200;
    for (let i = 0; i < n && this.air.length < cap; i++) {
      const a = runRandom() * 6.28;
      const s = speed * (0.3 + runRandom());
      this.air.push({ x, y, z, vx: Math.cos(a) * s, vy: 1 + runRandom() * speed, vz: Math.sin(a) * s, life: 0.28 + runRandom() * 0.35, t: 0, color });
    }
  }

  updateCamera(game, dt) {
    const px = (game.px - ROAD_C) * SCALE;
    const follow = 1 - Math.pow(0.02, dt);
    this.camX += (px - this.camX) * follow;
    if (this.intro > 0) this.intro = Math.max(0, this.intro - dt);
    if (this.hordeT > 0) this.hordeT = Math.max(0, this.hordeT - dt);
    const k = this.intro > 0 ? this.intro / 1.45 : 0;
    const h = this.hordeT > 0 ? this.hordeT / 1.5 : 0;
    const boss = game.boss && game.boss.active && !game.boss.dead;
    const slow = (game.slowMo || 0) > 0;
    const aspect = this.camera.aspect || 1;
    const wide = aspect >= 1.15;
    const tall = aspect < 0.9;
    const chaseY = (wide ? 2.42 : tall ? 2.75 : 2.48) + h * 0.7 + (boss ? 0.55 : 0) + (slow ? 0.18 : 0);
    const chaseZ = (wide ? 4.15 : tall ? 5.15 : 4.35) + h * 0.8 + (boss ? 0.8 : 0);
    const lookZ = (wide ? -4.35 : -6.0) - h * 1.6 - (boss ? 1.8 : 0);
    const lookY = wide ? 0.62 : 0.82;
    const menu = game.state !== 'play';
    let desired, look;
    if (menu && this.intro <= 0) {
      const bob = this.reduce ? 0 : Math.sin(this.time * 0.35);
      desired = _a.set(Math.sin(this.time * 0.18) * 0.55, (wide ? 3.15 : 3.9) + bob * 0.18, wide ? 5.7 : 6.9);
      look = _b.set(0, 1.05, wide ? -8.2 : -11);
    } else {
      const e = k * k;
      desired = _a.set(this.camX * 0.92, chaseY * (1 - e) + 14 * e, chaseZ * (1 - e) + 11 * e);
      look = _b.set(this.camX * 0.4 * (1 - e), lookY * (1 - e) + 5 * e, lookZ * (1 - e) - 18 * e);
    }
    const slerp = 1 - Math.pow(0.0008, dt);
    if (this._snap) { this.curPos.copy(desired); this.curLook.copy(look); this._snap = false; }
    this.curPos.lerp(_a, menu ? slerp * 0.35 : slerp);
    this.curLook.lerp(_b, menu ? slerp * 0.35 : slerp);
    // _a/_b were overwritten by lerp sources — copy into locals first
    this.camera.position.copy(this.curPos);
    const sh = (game.shake || 0) * (this.reduce ? 0.004 : 0.014);
    if (sh > 0.001) {
      this.camera.position.x += (runRandom() - 0.5) * sh;
      this.camera.position.y += (runRandom() - 0.5) * sh * 0.65;
    }
    this.camera.lookAt(this.curLook);
    if (this.review) {
      const portrait = this.camera.aspect < 0.95;
      const pos = portrait ? [0, 5.1, 8.2] : [0, 1.9, 11.2];
      const look = portrait ? [0, 0.85, 0.2] : [0.15, 1.15, 0];
      this.camera.position.set(pos[0], pos[1], pos[2]);
      this.camera.lookAt(look[0], look[1], look[2]);
      const fov = portrait ? 50 : 38;
      if (this.camera.fov !== fov) { this.camera.fov = fov; this.camera.updateProjectionMatrix(); }
      this.sun.position.set(2.2, 7.5, 6.5);
      this.sun.target.position.set(0, 1.1, 0);
      this.sun.target.updateMatrixWorld();
      return;
    }
    const steer = ((game.targetX || game.px) - game.px) / 160;
    this.camera.rotateZ(-steer * 0.05);
    const kick = game.gateKick || 0;
    const fov = (wide ? 52 : tall ? 60 : 55) + h * 3.5 + k * 7 + (slow ? -4 : 0) + (boss ? 2.5 : 0) + kick * 7;
    if (Math.abs(this.camera.fov - fov) > 0.2) { this.camera.fov = fov; this.camera.updateProjectionMatrix(); }
    this.sun.position.set(this.camX + 10, 18, this.camera.position.z + 6);
    this.sun.target.position.set(this.camX, 0, this.camera.position.z - 12);
    this.sun.target.updateMatrixWorld();
    const skyU = this.sky.material.uniforms.uSunDir.value;
    skyU.set(0.45, 0.32, -1).normalize();
    this.water.material.uniforms.uSunDir.value.copy(skyU);
  }

  updateMood(game, dt) {
    this.moodAcc = (this.moodAcc || 0) + dt;
    if (this.moodAcc < 0.2) return;
    this.moodAcc = 0;
    const near = this.nearZ || 0;
    const boss = !!(game.boss && game.boss.active && !game.boss.dead);
    const intensity = clamp(0.16 + near / 16 + (boss ? 0.42 : 0) + (game.dash ? 0.18 : 0) + Math.min(0.2, (game.squad || 0) / 180), 0, 1);
    const danger = (game.squad || 0) < 6 ? 1 : near > 7 ? 0.6 : 0.12;
    setMood({
      intensity, biome: (game.biome | 0) % 4, boss, dash: !!game.dash, danger,
      playing: game.state === 'play', slow: (game.slowMo || 0) > 0,
    });
  }

  render(game) {
    const u = this.compMat.uniforms;
    u.uTime.value = this.time;
    u.uBloom.value = this.tier.bloom;
    u.uGrain.value = this.reduce ? 0 : this.tier.grain;
    u.uVig.value = 0.22 + ((game.slowMo || 0) > 0 ? 0.1 : 0);
    u.uSlow.value = (game.slowMo || 0) > 0 ? 1 : 0;
    u.uAberr.value = Math.min(0.012, (game.shake || 0) * 0.00045);
    u.uFlash.value = Math.min(0.5, game.flashA || 0);
    const fc = String(game.flashC || '#ffffff').replace(/rgba?\(([^,]+),([^,]+),([^,\)]+).*/, 'rgb($1,$2,$3)');
    try { u.uFlashCol.value.set(fc); } catch (e) { u.uFlashCol.value.set('#ffffff'); }
    this.renderer.setRenderTarget(this.rt);
    this.renderer.render(this.scene, this.camera);
    this.frameStats = { draws: this.renderer.info.render.calls, tris: this.renderer.info.render.triangles, tier: this.tierName };
    if (this.tier.bloom > 0) {
      this.quad.material = this.brightMat;
      this.brightMat.uniforms.tDiffuse.value = this.rt.texture;
      this.renderer.setRenderTarget(this.rtB);
      this.renderer.render(this.quadScene, this.quadCam);
      this.quad.material = this.blurMat;
      this.blurMat.uniforms.tDiffuse.value = this.rtB.texture;
      this.blurMat.uniforms.uDir.value.set(1.4 / this.rtB.width, 0);
      this.renderer.setRenderTarget(this.rtH);
      this.renderer.render(this.quadScene, this.quadCam);
      this.blurMat.uniforms.tDiffuse.value = this.rtH.texture;
      this.blurMat.uniforms.uDir.value.set(0, 1.4 / this.rtH.height);
      this.renderer.setRenderTarget(this.rtB);
      this.renderer.render(this.quadScene, this.quadCam);
      u.tBloom.value = this.rtB.texture;
    } else u.tBloom.value = this.blackTex;
    u.tDiffuse.value = this.rt.texture;
    this.quad.material = this.compMat;
    this.renderer.setRenderTarget(null);
    this.renderer.render(this.quadScene, this.quadCam);
    const note = document.getElementById('gfxNote');
    const settings = document.getElementById('settings');
    if (note && settings && settings.classList.contains('on')) {
      const mode = game.gfx || 'auto';
      note.textContent = (mode === 'auto' ? 'Auto · ' : '') + this.tierName + ' · ' + Math.round(game.fps || 0) + ' fps';
    }
  }

  // CSS pixel on the canvas. Points in front of the camera have negative view-space z.
  projectPoint(x, y, z) {
    if (!this._proj) this._proj = new THREE.Vector3();
    this.camera.updateMatrixWorld();
    const e = this.camera.matrixWorldInverse.elements;
    const cz = e[2] * x + e[6] * y + e[10] * z + e[14];
    const v = this._proj.set(x, y, z).project(this.camera);
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: rect.left + (v.x * 0.5 + 0.5) * rect.width,
      y: rect.top + (-v.y * 0.5 + 0.5) * rect.height,
      behind: cz >= -0.2,
    };
  }

  draw(game) {
    try { this.frame(game); }
    catch (e) { this.errN = (this.errN || 0) + 1; if (this.errN <= 4) console.error(e); }
  }
}

function gtPhase(game, i) { return (game.t || 0) * 3 + i; }

function paintGate(lab, txt, good, prog, maxed) {
  const { ctx, c, tex } = lab; const w = c.width, h = c.height;
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = good ? 'rgba(4,28,48,.45)' : 'rgba(48,6,12,.45)';
  ctx.fillRect(w * 0.08, h * 0.08, w * 0.84, h * 0.62);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = '700 86px "Russo One", Impact, sans-serif';
  ctx.lineWidth = 12; ctx.strokeStyle = good ? '#04283a' : '#4a0610';
  ctx.strokeText(txt, w / 2, h * 0.36); ctx.fillStyle = '#fff'; ctx.fillText(txt, w / 2, h * 0.36);
  const bw = w * 0.62, bh = 16, bx = (w - bw) / 2, by = h * 0.74;
  ctx.fillStyle = 'rgba(0,0,0,.6)'; ctx.fillRect(bx, by, bw, bh);
  ctx.fillStyle = maxed ? '#ffd84a' : '#7CFF3A';
  ctx.fillRect(bx, by, maxed ? bw : Math.max(8, bw * clamp(prog, 0, 1)), bh);
  if (maxed) { ctx.font = '700 16px Outfit, sans-serif'; ctx.fillStyle = '#2a1a00'; ctx.fillText('MAX', w / 2, by + bh / 2 + 1); }
  tex.needsUpdate = true;
}
function paintPlain(lab, txt, col) {
  const { ctx, c, tex } = lab; const w = c.width, h = c.height;
  ctx.clearRect(0, 0, w, h);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = '700 64px "Russo One", Impact, sans-serif';
  ctx.lineWidth = 10; ctx.strokeStyle = 'rgba(0,0,0,.85)';
  ctx.strokeText(txt, w / 2, h / 2); ctx.fillStyle = col || '#fff'; ctx.fillText(txt, w / 2, h / 2);
  tex.needsUpdate = true;
}
function paintBadge(lab, n) {
  const { ctx, c, tex } = lab; const w = c.width, h = c.height;
  ctx.clearRect(0, 0, w, h);
  round(ctx, 8, 18, w - 16, h - 36, 28); ctx.fillStyle = '#062a5c'; ctx.fill();
  round(ctx, 14, 24, w - 28, h - 48, 24);
  const g = ctx.createLinearGradient(0, 24, 0, h - 24);
  g.addColorStop(0, '#6ec4ff'); g.addColorStop(0.5, '#1f7be0'); g.addColorStop(1, '#0d4eab');
  ctx.fillStyle = g; ctx.fill();
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = '700 64px "Russo One", Impact, sans-serif';
  ctx.lineWidth = 8; ctx.strokeStyle = '#062a5c';
  ctx.strokeText(String(Math.floor(n)), w / 2 + 8, h / 2 + 2);
  ctx.fillStyle = '#fff'; ctx.fillText(String(Math.floor(n)), w / 2 + 8, h / 2 + 2);
  tex.needsUpdate = true;
}
function round(ctx, x, y, w, h, r) {
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(x, y, w, h, r);
  else ctx.rect(x, y, w, h);
}
