// Deadspan — zombie bridge runner. Plain canvas, no dependencies. v2: sprite art with pseudo-3D perspective,
// falls back to the procedural shapes below if an image fails to load.
import { AUTOPLAY } from './config.js';
import { IMG, BG, pick } from './assets.js?v8';
import { haptic as haptic0 } from './platform.js';
import { SFX as SFX0 } from './audio.js?v5';
import { createWorld } from './render3d.js?v10';
import { runRandom, setRunRng, setAudioRng } from './daily.js?v1';
import { applyCoachGates } from './coach.js?v1';
// SIM: silent fast-forward used by the fairness check (no sound, haptics or end-of-run callbacks)
let SIM = false; const NOOP = () => {};
const SFX = new Proxy(SFX0, { get: (o, k) => SIM ? NOOP : o[k] });
const haptic = k => { if (!SIM) haptic0(k); };

const W = 400;
const ROAD_L = 48, ROAD_R = 352, ROAD_C = 200, HALF = ROAD_C - ROAD_L;
// perspective: depth constant, road half-width per px below the vanishing point, vanishing point height in bg art
const D = 400, K = 0.39, VPY = 0.332, BGW = 540, BGH = 960;
const ZH = { zombie: 66, runner: 62, brute: 104 }; // world heights (near-front ~1.4x a soldier)
const NB = { zombie: 5, runner: 3, brute: 1 };     // visual bodies per gameplay zombie (crowd look; logic unchanged)
const BOSS_H = 520, SOL_H = 47;
// v4 spacing: road between a gate pair and the crowd behind it, and between a crowd and the next gate
const GAP_GATE = [430, 150], GAP_CROWD = [360, 120], LEN_K = 1.3, HP_K = 2.4;
// shots needed to tick a gate by one step (× and ÷ take longer)
function bodies(type) { const n = NB[type], o = []; for (let k = 0; k < n; k++) { const a = k * 2.4 + runRandom() * 0.8, r = n === 1 || k === 0 ? 0 : 15 + runRandom() * 12; o.push(Math.cos(a) * r * 1.25, Math.sin(a) * r * 0.8, runRandom() * 6); } return o; }
const ZIMG = { zombie: ['zombie1', 'zombie2'], runner: ['runner'], brute: ['brute'] };
function rr(c, x, y, w, h, r) { c.beginPath(); if (c.roundRect) c.roundRect(x, y, w, h, r); else c.rect(x, y, w, h); }
const REDUCE = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const rnd = (a, b) => a + runRandom() * (b - a);
let UID = 1;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
function mulberry(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
export const fmt = n => n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e4 ? (n / 1e3).toFixed(1) + 'k' : String(Math.floor(n));

// ---------- procedural sprites (cached offscreen) ----------
function mk(w, h, draw, s = 2) { const c = document.createElement('canvas'); c.width = w * s; c.height = h * s; const x = c.getContext('2d'); x.scale(s, s); draw(x); return c; }
function circ(x, cx, cy, r, col) { x.fillStyle = col; x.beginPath(); x.arc(cx, cy, r, 0, Math.PI * 2); x.fill(); }
const SPR = {};
function buildSprites() {
  SPR.soldier = mk(20, 26, x => {
    x.fillStyle = 'rgba(0,0,0,.35)'; x.beginPath(); x.ellipse(10, 23, 7, 3, 0, 0, 7); x.fill();
    x.fillStyle = '#2b3a55'; x.fillRect(5, 12, 10, 10);            // body
    x.fillStyle = '#3f8cff'; x.fillRect(5, 12, 10, 4);            // vest
    x.fillStyle = '#222'; x.fillRect(13, 2, 3, 12);               // rifle
    circ(x, 10, 9, 5, '#f1c27d');                                 // head
    x.fillStyle = '#3c5a2c'; x.beginPath(); x.arc(10, 8, 5.6, Math.PI, 0); x.fill(); // helmet
  });
  const zombie = (skin, shirt, size) => mk(size, size * 1.25, x => {
    const s = size / 24;
    x.scale(s, s);
    x.fillStyle = 'rgba(0,0,0,.35)'; x.beginPath(); x.ellipse(12, 27, 8, 3, 0, 0, 7); x.fill();
    x.fillStyle = shirt; x.fillRect(6, 13, 12, 12);
    x.fillStyle = skin; x.fillRect(2, 15, 4, 9); x.fillRect(18, 15, 4, 9); // arms reaching
    circ(x, 12, 9, 6.5, skin);
    x.fillStyle = '#ff2a2a'; x.fillRect(8, 8, 3, 2.5); x.fillRect(13.5, 8, 3, 2.5);
    x.fillStyle = '#1a1a1a'; x.fillRect(9, 12.5, 6, 1.5);
  });
  SPR.zombie = zombie('#7fb069', '#6b4f3a', 24);
  SPR.runner = zombie('#a3c45a', '#8a2b2b', 22);
  SPR.brute = zombie('#5d8a4a', '#3b3b55', 40);
  SPR.boss = mk(110, 120, x => {
    x.fillStyle = 'rgba(0,0,0,.4)'; x.beginPath(); x.ellipse(55, 112, 45, 8, 0, 0, 7); x.fill();
    x.fillStyle = '#4a2f5e'; x.fillRect(20, 50, 70, 55);
    x.fillStyle = '#6e9b4f'; x.fillRect(2, 55, 20, 45); x.fillRect(88, 55, 20, 45);
    circ(x, 55, 36, 30, '#6e9b4f');
    x.fillStyle = '#ffde3b'; x.fillRect(38, 28, 10, 7); x.fillRect(62, 28, 10, 7);
    x.fillStyle = '#2a0f0f'; x.fillRect(40, 47, 30, 7);
    x.fillStyle = '#eee'; for (let i = 0; i < 5; i++) x.fillRect(41 + i * 6, 47, 3, 3);
    x.fillStyle = '#8b1e1e'; x.fillRect(30, 60, 50, 6);
  });
  SPR.shadow = mk(64, 24, x => { const g = x.createRadialGradient(32, 32, 2, 32, 32, 32); g.addColorStop(0, 'rgba(0,0,0,.55)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.scale(1, 24 / 64); x.beginPath(); x.arc(32, 32, 32, 0, 7); x.fill(); }, 1);
  SPR.crate = mk(34, 34, x => {
    x.fillStyle = '#9a6b34'; x.fillRect(1, 1, 32, 32); x.strokeStyle = '#5b3c19'; x.lineWidth = 3; x.strokeRect(2.5, 2.5, 29, 29);
    x.beginPath(); x.moveTo(3, 3); x.lineTo(31, 31); x.moveTo(31, 3); x.lineTo(3, 31); x.stroke();
  });
  SPR.barrel = mk(26, 32, x => {
    x.fillStyle = '#c0392b'; x.fillRect(2, 2, 22, 28); x.fillStyle = '#922b21'; x.fillRect(2, 8, 22, 3); x.fillRect(2, 21, 22, 3);
    x.fillStyle = '#ffd54a'; x.beginPath(); x.moveTo(13, 11); x.lineTo(18, 19); x.lineTo(8, 19); x.fill();
  });
}

const WEAPONS = {
  RIFLE: { name: 'Rifle', rate: 1, spread: 0, pierce: 1, col: '#ffe066' },
  SMG: { name: 'SMG', rate: 1.9, spread: 0.05, pierce: 1, col: '#9cf' },
  SHOTGUN: { name: 'Shotgun', rate: 0.8, spread: 0.32, pierce: 1, col: '#ffa94d', multi: 3 },
  RAIL: { name: 'Railgun', rate: 0.9, spread: 0, pierce: 4, col: '#d0a0ff' },
};
const PICKUPS = ['SMG', 'SHOTGUN', 'RAIL'];

export const ENDLESS = { SQUAD_CAP: 150, LV_PER_WAVE: 0.6, COIN_K: 0.5, WAVE_COINS: 3, DASH: 2.8 };
export function levelInfo(L) { return { boss: L % 5 === 0, length: Math.round((2600 + Math.min(L, 30) * 140) * LEN_K) }; }

// Chapter flavour on the levels that already exist. Boss every 5th, then a rotating span.
const THEME_IDS = ['gates', 'rush', 'hazard', 'brute'];
const THEME_NAMES = { gates: 'Gate span', rush: 'Runner rush', hazard: 'Hazard span', brute: 'Brute pack', boss: 'Boss span', endless: 'Endless' };
const BOSSES = [
  { id: 'bridge', name: 'BRIDGE BOSS', cloth: '#3a2458', skin: '#6e9b4f', pants: '#241628' },
  { id: 'iron', name: 'IRON BRUTE', cloth: '#4a4e55', skin: '#8a9a62', pants: '#2a2c30' },
  { id: 'pyre', name: 'PYRE LORD', cloth: '#6a2414', skin: '#d47848', pants: '#3a140e' },
  { id: 'frost', name: 'FROST GIANT', cloth: '#1a4a5a', skin: '#b7e0d4', pants: '#102830' },
];
export function themeId(L) { return L % 5 === 0 ? 'boss' : THEME_IDS[(Math.max(1, L) - 1) % 4]; }
export function themeName(L) { return THEME_NAMES[themeId(L)] || 'Gate span'; }
export function bossLook(L) { return BOSSES[Math.max(0, Math.floor(L / 5) - 1) % BOSSES.length]; }
// A goal on top of the level you were already playing. Coins and pass XP only, never a new mode.
export function missionFor(L) {
  if (L <= 1) return { id: 'clear', title: 'Hold the span', detail: 'Reach the far side', need: 1 };
  const id = themeId(L);
  if (id === 'boss') { const b = bossLook(L); return { id: 'boss', title: b.name, detail: 'Defeat ' + b.name, need: 1 }; }
  if (id === 'rush') return { id: 'kills', title: 'Runner rush', detail: 'Drop 20 zombies', need: 20 };
  if (id === 'brute') return { id: 'squad', title: 'Brute pack', detail: 'Finish with 12 soldiers', need: 12 };
  if (id === 'hazard') return { id: 'clear', title: 'Hazard span', detail: 'Reach the far side', need: 1 };
  return { id: 'arm', title: 'Gate span', detail: 'Smash a weapon crate', need: 1 };
}

export class Game {
  constructor(canvas, hooks) {
    this.cv = canvas; this.hooks = hooks;
    this.gfx = 'auto'; this.biome = 0; this.slowMo = 0; this.view = null;
    try { this.view = createWorld(canvas); } catch (e) { console.warn('3D view unavailable', e); this.view = null; }
    this.ctx = this.view ? null : canvas.getContext('2d', { alpha: false });
    if (!this.view) buildSprites();
    this.H = 720; this.state = 'idle'; this.t = 0; this.shake = 0; this.hitStop = 0; this.flashA = 0; this.flashC = '#fff'; this.steer = 0;
    this.targetX = ROAD_C; this.px = ROAD_C;
    this.coachRun = false; this.coachPace = 1; this.coachEase = false;
    this.parts = []; this.pops = []; this.bullets = []; this.ghosts = []; this.cfly = []; this.dl = []; this.muz = 0; this.fps = 60; this.frames = 0; this.fpsT0 = performance.now(); this.shx = this.shy = 0;
    this.resize(); window.addEventListener('resize', () => this.resize());
    this.bindInput();
    this.last = performance.now();
    this.loop = this.loop.bind(this); requestAnimationFrame(this.loop);
    this.setupLevel(1, 1, {}); this.state = 'idle';
  }
  resize() {
    const vw = window.innerWidth, vh = (window.Telegram && Telegram.WebApp && Telegram.WebApp.viewportStableHeight) || window.innerHeight;
    this.H = clamp(Math.round(vh / vw * W), 620, 900);
    this.PY = this.H - 150;
    const sc = Math.max(W / BGW, this.H / BGH); this.bgW = BGW * sc; this.bgH = BGH * sc; this.bgX = (W - this.bgW) / 2; this.bgY = this.H - this.bgH;
    this.hY = this.bgY + VPY * this.bgH;
    this.s0 = (this.PY - this.hY) * K / HALF;
    if (this.view) {
      this.cv.style.width = '100%'; this.cv.style.height = '100%';
      document.body.classList.add('view3d');
      this.view.resize();
      return;
    }
    document.body.classList.remove('view3d');
    this.dpr = Math.min(window.devicePixelRatio || 1, this.dprCap || 3);
    const scale = Math.min(vw / W, vh / this.H);
    this.cssScale = scale;
    this.cv.style.width = W * scale + 'px'; this.cv.style.height = this.H * scale + 'px';
    this.cv.width = Math.round(W * scale * this.dpr); this.cv.height = Math.round(this.H * scale * this.dpr);
    this.bs = this.cv.width / W;
    this.bg = null;
  }
  bindInput() {
    // Pointer x is the lane. A drag across the frame moves the squad across the bridge, one to one.
    let dragging = false;
    this.held = { l: false, r: false };
    const place = e => {
      const r = this.cv.getBoundingClientRect();
      const nx = (e.clientX - r.left) / Math.max(1, r.width);
      const t = clamp((nx - 0.04) / 0.92, 0, 1);
      this.targetX = ROAD_L + 16 + t * (ROAD_R - ROAD_L - 32);
    };
    this.cv.addEventListener('pointerdown', e => { dragging = true; place(e); this.cv.setPointerCapture && this.cv.setPointerCapture(e.pointerId); });
    this.cv.addEventListener('pointermove', e => { if (dragging) place(e); });
    const up = () => { dragging = false; };
    this.cv.addEventListener('pointerup', up); this.cv.addEventListener('pointercancel', up);
    const steerKey = e => {
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return false;
      const pauseOn = document.getElementById('pauseOv') && document.getElementById('pauseOv').classList.contains('on');
      if (pauseOn || document.querySelector('.modal.on')) return false;
      return true;
    };
    window.addEventListener('keydown', e => {
      if (!steerKey(e)) return;
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') { e.preventDefault(); this.held.l = true; }
      if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') { e.preventDefault(); this.held.r = true; }
    });
    window.addEventListener('keyup', e => {
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') this.held.l = false;
      if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') this.held.r = false;
    });
    window.addEventListener('blur', () => { this.held.l = false; this.held.r = false; });
  }

  // ---------- level generation ----------
  setupLevel(L, startSquad, up, scale = {}) {
    this.L = L; this.up = up; const info = levelInfo(L); this.info = info;
    this.theme = themeId(L); this.mission = missionFor(L); this.armed = false; this.gateKick = 0;
    this.bossLook = this.theme === 'boss' ? bossLook(L) : null;
    this.squad = startSquad; this.peakSquad = startSquad; this.dist = 0; this.coins = 0; this.kills = 0;
    this.weapon = WEAPONS.RIFLE; this.fireCd = 0; this.items = []; this.bullets.length = 0; this.parts.length = 0; this.pops.length = 0; this.ghosts.length = 0; this.cfly.length = 0;
    this.boss = null; this.over = false; this.px = this.targetX = ROAD_C; this.endTimer = 0; this.biteCd = 0;
    this.endless = false; this.coinK = 1; this.waveQ = []; this.wave = 0; this.dash = false; this.dashK = 1;
    this.slowMo = 0; this.biome = ((L - 1) / 4 | 0) % 4;
    const R = mulberry(L * 7919 + 13);
    let at = 320, seg = 0;
    while (at < info.length - 250) {
      const prog = at / info.length;
      if (seg % 2 === 0) { this.items.push(this.makeGates(at, L, R, seg === 0)); }
      else at += this.makeCrowd(at, L, R, prog, seg, scale);
      at += seg % 2 === 0 ? GAP_GATE[0] + R() * GAP_GATE[1] : GAP_CROWD[0] + R() * GAP_CROWD[1]; seg++;
    }
    // QoL: nothing after the final wave on normal levels (boss levels keep their last gate: the boss is the final wave)
    if (!info.boss) while (this.items.length && this.items[this.items.length - 1].k === 'g') this.items.pop();
    if (info.boss) {
      const hp = 260 * Math.pow(1.22, L / 5) * L / 3 * (scale.boss || 1);
      this.boss = { k: 'boss', at: info.length + 140, x: ROAD_C, hp, max: hp, r: 72, sp: 26, flash: 0, active: false };
    }
    this.finishAt = info.length;
  }
  // one zombie crowd (a "wave"); returns the road length it takes up
  makeCrowd(at, L, R, prog, seg, scale = {}) {
    const hpBase = 1.6 * HP_K * Math.pow(1.2, L - 1);
    let n = Math.round(((4 + L * 1.2) * (0.4 + 1.05 * prog) + R() * (2 + L * 0.5) * (0.5 + prog)) * (seg === 1 ? 0.75 : 1)); /* lighter first wave */
    if (this.theme === 'gates') n = Math.max(3, Math.round(n * 0.82));
    if (this.theme === 'brute') n = Math.max(3, Math.round(n * 0.9));
    const rows = Math.ceil(n / 6);
    const keep = Math.max(3, Math.round(n * Math.min(1, Math.sqrt(scale[seg] || 1))));
    const w = { seg, n: 0 };
    for (let i = 0; i < n; i++) {
      const row = Math.floor(i / 6), col = i % 6;
      let type = 'zombie';
      const bruteCut = (L >= 3 && prog > 0.3 ? 0.05 + Math.min(L, 30) * 0.004 : 0) + (this.theme === 'brute' ? 0.16 : 0);
      const runnerCut = (L >= 2 ? 0.18 : 0) + (this.theme === 'rush' ? 0.24 : 0);
      if (bruteCut > 0 && R() < bruteCut) type = 'brute'; else if (runnerCut > 0 && R() < runnerCut) type = 'runner';
      const hp = (type === 'brute' ? hpBase * 9 : type === 'runner' ? hpBase * 0.7 : hpBase) * (scale[seg] || 1);
      if (i < keep) { w.n++; this.items.push({ k: 'z', type, at: at + row * 34 + R() * 14, x: ROAD_L + 26 + col * 50 + R() * 16 - 8, hp, max: hp,
        r: type === 'brute' ? 21 : 15, sp: type === 'runner' ? 70 : type === 'brute' ? 22 : 38, bite: (type === 'brute' ? 4 : 1) * (1 + Math.floor(L / 6)), flash: 0, wob: R() * 6, v: i & 1, bo: bodies(type), shown: NB[type], seg, w, uid: UID++ }); }
    }
    if (w.n) this.waveQ.push(w);
    if (R() < 0.45) { const t = R() < 0.6 ? 'crate' : 'barrel'; this.items.push({ k: t, at: at - 90, x: ROAD_L + 40 + R() * (ROAD_R - ROAD_L - 80), hp: t === 'crate' ? 6 + L * 3.5 : 3 + L, max: t === 'crate' ? 6 + L * 3.5 : 3 + L, r: 16, flash: 0, pick: PICKUPS[Math.floor(R() * PICKUPS.length)] }); }
    if ((this.theme === 'hazard' && seg >= 1) || (seg >= 3 && R() < 0.62)) {
      const kind = R() < 0.55 ? 'wreck' : 'spikes';
      const lane = R() < 0.5 ? -1 : 1;
      const x = clamp(ROAD_C + lane * (58 + R() * 60), ROAD_L + 28, ROAD_R - 28);
      const hp = (kind === 'wreck' ? 7 : 4) + L * 1.4;
      this.items.push({ k: kind, at: at - 130, x, hp, max: hp, r: kind === 'wreck' ? 20 : 14, flash: 0, dmg: kind === 'wreck' ? 2 : 1 });
    }
    return rows * 34;
  }
  // ---------- endless mode ----------
  // Waves never stop. Difficulty is "effective level" Le = 1 + 0.6 per wave (wave 10 ~ level 7, wave 30 ~ level 19,
  // wave 50 ~ level 31) and the squad is capped at 150, so the first waves play like level 1 and it climbs steadily until the squad falls.
  startEndless(startSquad, up, seed = (Math.random() * 1e9) | 0) {
    this.coachRun = false; this.coachPace = 1; this.coachEase = false;
    setRunRng(null); setAudioRng(null);
    this.dailyRun = null; this.dailyPlan = null; this.dailyPractice = false;
    this.setupLevel(1, startSquad, up, {}); this.items.length = 0; this.waveQ.length = 0;
    this.endless = true; this.coinK = ENDLESS.COIN_K; this.finishAt = Infinity; this.info = { boss: false, length: Infinity };
    this.eR = mulberry(seed); this.genAt = 320; this.genSeg = 0; this.waveN = 0; this.L = 1;
    this.mission = null; this.bossLook = null; this.theme = 'endless';
    this.genEndless(); this.state = 'play';
  }
  // Daily is endless with a date seed. The road comes from js/daily.js; juice uses a second stream.
  startDaily(startSquad, up, run, practice) {
    this.coachRun = false; this.coachPace = 1; this.coachEase = false;
    setRunRng(run.vfx); setAudioRng(run.audio);
    this.setupLevel(1, startSquad, up, {}); this.items.length = 0; this.waveQ.length = 0; this.boss = null;
    this.endless = true; this.dailyRun = run; this.dailyPlan = run.plan; this.dailyPractice = !!practice;
    this.coinK = ENDLESS.COIN_K; this.finishAt = Infinity; this.info = { boss: false, length: Infinity };
    this.wave = 0; this.L = 1;
    this.mission = null; this.bossLook = null; this.theme = 'endless';
    this._takeDaily(run.pull({ dist: 0 }));
    if (run.plan.modifier.id === 'fog') this.biome = 2;
    this.state = 'play';
  }
  _takeDaily(list) {
    for (const it of list) {
      if (it.k === 'boss') {
        if (!this.boss || this.boss.dead) this.boss = { k: 'boss', at: it.at, x: it.x || ROAD_C, hp: it.hp, max: it.hp, r: 72, sp: 26, flash: 0, active: false };
        continue;
      }
      this.items.push(it);
      if (it.w && this.waveQ.indexOf(it.w) < 0) this.waveQ.push(it.w);
    }
  }
  endlessLevel(waveN) { return 1 + waveN * ENDLESS.LV_PER_WAVE; }
  genEndless() {
    if (this.dailyRun) {
      this._takeDaily(this.dailyRun.pull({ dist: this.dist }));
      this.L = Math.max(1, Math.floor(this.endlessLevel(this.wave)));
      return;
    }
    const R = this.eR;
    while (this.genAt < this.dist + 1900) {
      const Le = this.endlessLevel(this.waveN), Li = Math.max(1, Math.floor(Le));
      if (this.genSeg % 2 === 0) this.items.push(this.makeGates(this.genAt, Li, R, this.genSeg === 0));
      else { this.genAt += this.makeCrowd(this.genAt, Le, R, 0.55, this.genSeg === 1 ? 1 : 3); this.waveN++; }
      this.genAt += this.genSeg % 2 === 0 ? GAP_GATE[0] + R() * GAP_GATE[1] : GAP_CROWD[0] + R() * GAP_CROWD[1]; this.genSeg++;
    }
    this.L = Math.max(1, Math.floor(this.endlessLevel(this.wave)));
  }
  makeGates(at, L, R, friendly) {
    const good = () => { const r = R(); if (r < 0.4) return { op: '+', v: Math.round(3 + R() * (4 + L * 1.5)) }; if (r < 0.68) return { op: 'x', v: R() < 0.8 ? 2 : 3 }; if (r < 0.84) return { op: '↑', v: Math.round(2 + R() * (2 + L * 0.45)) }; return { op: '+', v: Math.round(6 + L * 2) }; };
    const bad = () => { const r = R(); if (r < 0.6) return { op: '-', v: Math.round(2 + R() * (3 + L)) }; return { op: '÷', v: 2 }; };
    let a = good(), b = !friendly && R() < 0.55 ? bad() : good();
    if (this.theme === 'gates' && (b.op === '-' || b.op === '÷') && R() < 0.55) b = good();
    if (R() < 0.5) [a, b] = [b, a];
    const style = ['arch', 'pylon', 'holo'][Math.floor(R() * 3)];
    return { k: 'g', at, L: a, R: b, done: false, hitL: 0, hitR: 0, need: Math.round(3 + Math.min(L, 20) * 0.35), cap: 12 + L * 2, flashL: 0, flashR: 0, bumpL: 0, bumpR: 0, style };
  }

  start(L, startSquad, up) {
    setRunRng(null); setAudioRng(null);
    this.dailyRun = null; this.dailyPlan = null; this.dailyPractice = false;
    const ease = !!this.coachEase;
    this.coachEase = false; this.coachRun = false; this.coachPace = 1;
    this.setupLevel(L, startSquad, up, this.fairScale(L, startSquad, up));
    if (ease) applyCoachGates(this.items);
    this.state = 'play';
  }
  // Fairness check: fast-forward the whole level with a weaker-than-real player (best gate choice, 62% damage).
  // If that player dies, soften the crowd that killed it and try again, so an opening is never impossible for the squad you have.
  fairScale(L, startSquad, up) {
    const key = L + '|' + startSquad + '|' + JSON.stringify(up || {}); this._fairCache = this._fairCache || {};
    if (this._fairCache[key]) return (this.fairness = this._fairCache[key]);
    const scale = {}; SIM = true; this.fairLog = []; const save = { t: this.t, shake: this.shake };
    try {
      let okRuns = 0;
      // Keep going until a weaker squad survives twice (12 was not enough on late boss levels).
      for (let pass = 0; pass < 36; pass++) {
        this.setupLevel(L, startSquad, up, scale); this.state = 'play'; this._hc = 0.62; this.lastSeg = -1;
        let t = 0; const end = this.finishAt + 1;
        while (this.state === 'play' && this.dist < end && t < 150) { this.autopilot(); this.update(1 / 30); t += 1 / 30; }
        if (window.__fairDebug) this.fairLog = (this.fairLog || []).concat([pass + ':' + this.state + ':' + this.squad + ':' + this.lastSeg + ':' + (this.dist / this.finishAt).toFixed(2)]);
        if (!(this.state === 'end' && this.squad <= 0) || this.lastSeg === -1) { if (++okRuns >= 2) break; continue; } // must survive twice in a row
        okRuns = 0;
        const ls = this.lastSeg; scale[ls] = (scale[ls] || 1) * 0.65;
        if (ls !== 'boss') for (let k = ls + 2; k < 60; k += 2) scale[k] = (scale[k] || 1) * 0.88; // later waves ease a little too
        else scale[ls] = scale[ls] * 0.85;
      }
    } catch (e) { console.warn('fairness check', e); }
    SIM = false; this._hc = 1; this.t = save.t; this.shake = save.shake; this.fairness = scale; this._fairCache[key] = scale;
    return scale;
  }
  pause(v) { if (this.state === 'play' && v) this.state = 'paused'; else if (this.state === 'paused' && !v) { this.state = 'play'; this.last = performance.now(); } }

  // ---------- cosmetics (visual only) ----------
  tracerCol() { const t = this.cos && this.cos.tracer; return !t ? this.weapon.col : t === 'rainbow' ? `hsl(${(this.t * 240) % 360 | 0},100%,65%)` : t; }
  killCol(i) { const k = this.cos && this.cos.kill; return k ? k[(runRandom() * k.length) | 0] : i ? '#9b1c1c' : '#6fbf4f'; }

  // ---------- helpers ----------
  sy(at) { return this.PY - (at - this.dist); }
  squadR() { return 10 + Math.sqrt(Math.min(this.squad, 400)) * 4.2; }
  pop(x, y, txt, col = '#fff', size = 18) { if (this.pops.length > 40) this.pops.shift(); this.pops.push({ x, y, txt, col, size, t: 0 }); }
  burst(x, y, col, n = 8, sp = 160, grav = 0) { for (let i = 0; i < n && this.parts.length < 320; i++) { const a = runRandom() * 6.283, s = rnd(sp * 0.3, sp); this.parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: rnd(0.3, 0.7), t: 0, col, r: rnd(1.6, 3.8), grav }); } }
  addShake(v) { this.shake = Math.min(18, this.shake + v); }
  // Short freeze + shake + a tinted flash. Skipped during the fairness sim so timing stays identical.
  punch(stop, shake, color) {
    if (SIM) return;
    if (!REDUCE) {
      this.hitStop = Math.min(0.07, (this.hitStop || 0) + stop);
      if (color) { this.flashC = color; this.flashA = Math.min(0.42, (this.flashA || 0) + 0.22); }
    }
    if (shake) this.addShake(REDUCE ? Math.min(shake, 3) : shake);
  }

  gateNeed(g, side) { const o = g[side]; return Math.ceil(g.need * (o.op === 'x' ? 5 : o.op === '÷' ? 3 : 1)); }
  gateMaxed(g, side) { const o = g[side]; return (o.op === 'x' ? (o.grown || 0) >= 1 : (o.grown || 0) >= g.cap); }
  shootGate(g, side, x, y) {
    g['flash' + side] = 0.06; g.lastHit = this.t;
    if (this.parts.length < 300) this.parts.push({ x, y: y + 2, vx: rnd(-60, 60), vy: rnd(20, 90), life: 0.25, t: 0, col: '#fff6c0', r: 1.6 });
    if (this.gateMaxed(g, side)) return;
    SFX.tick();
    if (++g['hit' + side] < this.gateNeed(g, side)) return;
    g['hit' + side] = 0; const o = g[side]; o.grown = (o.grown || 0) + 1; let lab = '+1';
    if (o.op === '+') o.v++;
    else if (o.op === '-') { o.v--; lab = ''; if (o.v <= 0) { o.op = '+'; o.v = 1; lab = 'FLIP!'; } }
    else if (o.op === 'x') { o.v++; lab = '×' + o.v + '!'; }
    else if (o.op === '↑') { o.v++; lab = '↑' + o.v; }
    else { o.op = '-'; o.v = 2; o.grown = 0; lab = 'BROKEN!'; }
    g['bump' + side] = 0.3; SFX.coin(); haptic('light');
    if (!lab) return; const px = (side === 'L' ? ROAD_L : ROAD_C) + HALF / 2, pp = g['pp' + side];
    if (lab === '+1' && pp && pp.t < 0.75 && this.pops.includes(pp)) { pp.n++; pp.txt = '+' + pp.n; pp.t = 0.08; return; } // merge into one running "+N"
    this.pop(px, y, lab, '#7CFC00', 22); const np = this.pops[this.pops.length - 1]; np.oy = 105; np.n = 1; np.fixed = true; np.g = g; g['pp' + side] = np;
  }
  applyGate(g, side) {
    const o = g[side]; const before = this.squad; let s = this.squad;
    if (o.op === '+') s += o.v; else if (o.op === '-') s -= o.v; else if (o.op === 'x') s *= o.v; else if (o.op === '↑') s += o.v + Math.ceil(s * 0.15); else s = Math.floor(s / o.v);
    s = Math.max(1, Math.min(s, this.endless ? ENDLESS.SQUAD_CAP : 9999)); /* endless: capped so firepower can't snowball past the scaling horde */ this.squad = s; /* a red gate hurts but never wipes you out on its own */ this.peakSquad = Math.max(this.peakSquad, s);
    const goodG = s >= before;
    this.pop(this.px, this.PY - 40, (o.op === 'x' ? '×' : o.op) + o.v, goodG ? '#7CFC00' : '#ff4d4d', 34);
    this.burst(this.px, this.PY - 10, goodG ? '#7CFC00' : '#ff4d4d', 18, 240);
    if (goodG) { SFX.gateGood(); haptic('medium'); this.punch(0.02, 3); this.gateKick = Math.max(this.gateKick || 0, 0.42); } else { SFX.gateBad(); haptic('warning'); this.punch(0.045, 8, 'rgba(255,50,50,.45)'); this.gateKick = Math.min(this.gateKick || 0, -0.28); }
    if (!SIM && goodG && (o.op === 'x' || o.op === '↑' || s >= before + Math.max(8, before * 0.75))) this.slowMo = Math.max(this.slowMo || 0, o.op === 'x' && o.v >= 3 ? 0.72 : 0.46);
    if (this.squad <= 0) this.lose();
  }
  zgone(it) { if (it.dead) return; it.dead = true; if (it.w) it.w.n--; }
  killItem(it) {
    if (it.dead) return; this.zgone(it);
    if (it.k === 'z') {
      this.kills++; const c = (it.type === 'brute' ? 4 : 1) + Math.floor(this.L / 4); this.coins += c * this.coinK;
      const zn = ZIMG[it.type][it.v % ZIMG[it.type].length]; if (this.ghosts.length < 30) this.ghosts.push({ n: zn, fb: it.type, x: it.x + (it.bo ? it.bo[0] : 0), y: this.sy(it.at) + (it.bo ? it.bo[1] : 0), h: ZH[it.type], t: 0 });
      if (this.cfly.length < 24) { this.P(it.x, this.sy(it.at)); this.cfly.push({ x: this._x, y: this._y - 20 * this._s, t: rnd(-0.05, 0) }); }
      this.burst(it.x, this.sy(it.at), this.killCol(0), it.type === 'brute' ? 22 : 9, it.type === 'brute' ? 260 : 170, it.type === 'brute' ? 380 : 0);
      this.burst(it.x, this.sy(it.at), this.killCol(1), 5, 120);
      if (it.type === 'brute') { this.punch(0.04, 6); this.pop(it.x, this.sy(it.at) - 20, '+' + c, '#ffd43b', 20); SFX.boom(); } else SFX.kill();
    } else if (it.k === 'crate') {
      const w = WEAPONS[it.pick]; this.weapon = w; SFX.power(); haptic('medium');
      this.armed = true; this.punch(0.025, 3); this.pop(it.x, this.sy(it.at) - 10, w.name.toUpperCase() + '!', w.col, 28); this.burst(it.x, this.sy(it.at), '#c8913f', 16, 220, 200);
      this.hooks.onWeapon && this.hooks.onWeapon(w.name);
    } else if (it.k === 'barrel') {
      const bx = it.x, by = this.sy(it.at); SFX.boom(); haptic('heavy'); this.punch(0.05, 11, 'rgba(255,150,40,.45)');
      this.burst(bx, by, '#ff9f1a', 26, 320, 480); this.burst(bx, by, '#ffe066', 12, 200, 220); this.burst(bx, by, '#555', 8, 120, 360);
      this.pop(bx, by - 10, 'BOOM!', '#ff9f1a', 30);
      for (const z of this.items) if (!z.dead && z.k === 'z') { const dy = this.sy(z.at) - by, dx = z.x - bx; if (dx * dx + dy * dy < 110 * 110) { z.hp -= 40 + this.L * 12; if (z.hp <= 0) this.killItem(z); } }
    } else if (it.k === 'wreck' || it.k === 'spikes') {
      const bx = it.x, by = this.sy(it.at);
      if (it.k === 'wreck') SFX.boom(); else SFX.hit();
      this.punch(it.k === 'wreck' ? 0.04 : 0.02, it.k === 'wreck' ? 8 : 4, 'rgba(255,150,40,.35)');
      this.burst(bx, by, it.k === 'wreck' ? '#ff9f1a' : '#e8e8e8', it.k === 'wreck' ? 16 : 8, 220, 180);
      this.pop(bx, by - 10, it.k === 'wreck' ? 'CRASH!' : 'SNAP!', '#ffb347', 22);
    }
  }
  missionState(won) {
    if (this.endless || !this.mission) return null;
    const m = this.mission;
    let ok = false;
    if (m.id === 'clear' || m.id === 'boss') ok = !!won;
    else if (m.id === 'squad') ok = !!won && this.squad >= m.need;
    else if (m.id === 'kills') ok = this.kills >= m.need;
    else if (m.id === 'arm') ok = !!this.armed;
    const bonus = ok && won ? 20 + this.L * 6 : 0;
    return { id: m.id, title: m.title, detail: m.detail, ok, bonus };
  }
  lose() { if (this.over) return; this.over = true; this.state = 'end'; if (SIM) return; SFX.lose(); haptic('error'); this.punch(0.06, 13, 'rgba(180,16,16,.5)'); const end = { win: false, endless: this.endless, wave: this.wave, dist: this.dist, L: this.L, coins: Math.floor(this.coins), kills: this.kills, peak: this.peakSquad, progress: Math.min(1, this.dist / this.finishAt), mission: this.missionState(false), theme: this.theme }; if (this.dailyPlan) { end.daily = true; end.practice = !!this.dailyPractice; end.dailyNumber = this.dailyPlan.number; end.modifier = this.dailyPlan.modifier.name; end.date = this.dailyPlan.key; } setTimeout(() => this.hooks.onEnd(end), 700); }
  win() { if (this.over) return; this.over = true; this.state = 'end'; if (SIM) return; if (this.info && this.info.boss) this.slowMo = Math.max(this.slowMo || 0, 0.8); SFX.win(); haptic('success'); this.punch(0.03, 5, 'rgba(255,214,80,.28)'); const mission = this.missionState(true); const bonus = 30 + this.L * 10 + (this.info.boss ? 100 + this.L * 15 : 0) + Math.floor(this.squad / 2) + (mission && mission.bonus || 0); this.coins += bonus; const bn = (this.cos && this.cos.banner) || {}; this.pop(ROAD_C, this.PY - 120, bn.t || 'CLEARED!', bn.c || '#ffd43b', 40); if (mission && mission.ok) this.pop(ROAD_C, this.PY - 78, 'GOAL MET', '#b6f56a', 26); this.burst(ROAD_C, this.PY - 60, '#ffd43b', 36, 300, 180); this.coins = Math.floor(this.coins); setTimeout(() => this.hooks.onEnd({ win: true, L: this.L, coins: this.coins, bonus, kills: this.kills, peak: this.peakSquad, squad: this.squad, progress: 1, mission, theme: this.theme }), 900); }

  // ---------- update ----------
  update(dt) {
    this.t += dt;
    for (const p of this.parts) { p.t += dt; if (p.grav) p.vy += p.grav * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 0.92; p.vy *= 0.92; }
    this.parts = this.parts.filter(p => p.t < p.life);
    for (const p of this.pops) { p.t += dt; if (!p.fixed) p.y -= 40 * dt; else { p.oy += 30 * dt; if (p.g) p.y = this.sy(p.g.at); } }
    for (const g of this.ghosts) g.t += dt; if (this.ghosts.length) this.ghosts = this.ghosts.filter(g => g.t < 0.22);
    for (const f of this.cfly) f.t += dt; if (this.cfly.length) this.cfly = this.cfly.filter(f => f.t < 0.7);
    if (this.muz > 0) this.muz -= dt;
    this.pops = this.pops.filter(p => p.t < 1);
    this.shake *= Math.pow(0.08, dt);
    if (this.flashA > 0) this.flashA = Math.max(0, this.flashA - dt * 2.2);
    if (this.state !== 'play') return;
    if (this.endless) {
      this.biome = (this.wave / 8 | 0) % 4;
      if (this.dailyPlan) {
        this.biome = (this.dailyPlan.biome0 + (this.wave / 8 | 0)) % 4;
        if (this.dailyPlan.modifier.id === 'fog') this.biome = 2;
      }
    }

    if (AUTOPLAY) this.autopilot();
    if (this.steer) this.targetX = clamp(this.targetX + this.steer * 560 * dt, ROAD_L + 14, ROAD_R - 14);
    if (this.held && this.held.l) this.targetX = clamp(this.targetX - 640 * dt, ROAD_L + 14, ROAD_R - 14);
    if (this.held && this.held.r) this.targetX = clamp(this.targetX + 640 * dt, ROAD_L + 14, ROAD_R - 14);
    this.px += (this.targetX - this.px) * Math.min(1, dt * 36);
    if (this.gateKick) this.gateKick *= Math.pow(0.04, dt);

    // scroll; stop before boss
    let speed = 125 + Math.min(this.L, 20) * 2;
    if (this.dailyPlan && this.dailyPlan.modifier.id === 'fast') speed *= 1.34;
    // Opening pace for the first-run coach only. Daily and challenge never set coachRun.
    if (!SIM && this.coachRun && this.coachPace > 0 && this.coachPace < 1) speed *= this.coachPace;
    if (this.boss) { const bossY = this.sy(this.boss.at); if (bossY > -130) this.boss.active = true; if (bossY > 120) speed = 0; }
    // waves: a wave is cleared when every zombie in it is gone
    while (this.waveQ.length && this.waveQ[0].n <= 0) { this.waveQ.shift(); this.wave++;
      if (this.endless) { this.coins += ENDLESS.WAVE_COINS; if (this.wave % 5 === 0) { this.pop(ROAD_C, this.PY - 150, 'WAVE ' + this.wave + '!', '#ffd43b', 30); SFX.power(); } }
      else if (!SIM) { this.pop(ROAD_C, this.PY - 150, 'WAVE ' + this.wave + ' CLEAR', '#ffe7a3', 26); SFX.power(); } }
    if (this.endless) this.genEndless();
    // QoL: final wave down on a normal level -> sprint to the line (no gates, pickups or damage left)
    else if (!this.boss && !this.dash && !this.waveQ.length && !this.items.some(i => !i.dead && i.k === 'g' && !i.done)) {
      this.dash = true;
      for (const i of this.items) if (!i.dead && (i.k === 'crate' || i.k === 'barrel' || i.k === 'wreck' || i.k === 'spikes')) { i.dead = true; this.burst(i.x, this.sy(i.at), '#c8913f', 8, 140); }
      this.pop(ROAD_C, this.PY - 130, 'RUN FOR THE LINE!', '#7CFC00', 26); SFX.power(); haptic('light');
    }
    if (this.dash) { this.dashK = Math.min(ENDLESS.DASH, this.dashK + dt * 2.6); speed *= this.dashK; this.targetX += (ROAD_C - this.targetX) * Math.min(1, dt * 1.5); }
    this.dist += speed * dt;

    // firing
    const up = this.up; const w = this.weapon;
    const interval = 0.26 / (1 + 0.12 * (up.rate || 0)) / w.rate;
    const dmg = (1 + 0.2 * (up.dmg || 0)) * (w === WEAPONS.SHOTGUN ? 0.75 : w === WEAPONS.RAIL ? 1.6 : 1) * (this._hc || 1);
    this.fireCd -= dt;
    // catch up on every volley that was due this frame (low-fps phones used to lose shots)
    for (let volley = 0; this.fireCd <= 0 && this.squad > 0 && volley < 5; volley++) {
      this.fireCd += interval; if (volley === 4) this.fireCd = Math.max(this.fireCd, 0);
      const shooters = Math.min(this.squad, 12); const per = dmg * Math.pow(this.squad / shooters, 0.5);
      const R = this.squadR(); const multi = w.multi || 1;
      for (let i = 0; i < shooters; i++) {
        const ox = shooters === 1 ? 0 : (i / (shooters - 1) - 0.5) * R * 1.6;
        for (let m = 0; m < multi; m++) {
          const a = -Math.PI / 2 + (multi > 1 ? (m - (multi - 1) / 2) * w.spread : rnd(-w.spread, w.spread));
          const j = runRandom() * 26; this.bullets.push({ py: this.PY - 14, x: this.px + ox, y: this.PY - 14 - j, vx: Math.cos(a) * 760, vy: Math.sin(a) * 760, d: per, p: w.pierce, col: w.col, hit: null });
        }
      }
      SFX.shoot(); this.muz = 0.05;
    }

    // bullets: swept collision (segment from last position) so nothing tunnels at low frame rates
    const top = -60, sd = speed * dt;
    const vis = []; for (const it of this.items) { if (it.dead || it.done && it.k === 'g') continue; const y = this.sy(it.at); if (y >= top - 10 && y <= this.H) vis.push(it); }
    for (const b of this.bullets) {
      const x0 = b.x, y0 = b.py !== undefined ? b.py : b.y; b.py = undefined;
      b.x += b.vx * dt; b.y += b.vy * dt;
      const ex = b.x - x0, ey = b.y - y0, el = ex * ex + ey * ey || 1;
      for (const it of vis) {
        if (it.dead || it.done && it.k === 'g') continue;
        const y = this.sy(it.at);
        if (it.k === 'g') {
          // the gate line moved down by sd this frame; did the bullet cross it?
          if (y0 - (y - sd) >= -3 && b.y - y <= 3) {
            const k = clamp((y - y0) / (ey || -1), 0, 1), cx = x0 + ex * k;
            if (cx >= ROAD_L - 2 && cx <= ROAD_R + 2) { this.shootGate(it, cx < ROAD_C ? 'L' : 'R', cx, y); b.dead = true; break; }
          }
          continue;
        }
        if (b.hit === it) continue;
        // closest point on the bullet's path this frame
        const k = clamp(((it.x - x0) * ex + (y - y0) * ey) / el, 0, 1), dx = x0 + ex * k - it.x, dy = y0 + ey * k - y;
        if (dx * dx + dy * dy < (it.r + 4) * (it.r + 4)) {
          it.hp -= b.d; it.flash = 0.08; b.hit = it; SFX.hit();
          if (!SIM && this.parts.length < 280 && runRandom() < 0.4) this.burst(b.x, b.y, '#fff1c4', 2, 90);
          if (it.hp <= 0) this.killItem(it);
          else it.flash = Math.max(it.flash || 0, 0.14);
          if (--b.p <= 0) { b.dead = true; break; }
        }
      }
      if (!b.dead && this.boss && this.boss.active && !this.boss.dead) {
        const bo = this.boss, y = this.sy(bo.at); const k = clamp(((bo.x - x0) * ex + (y - y0) * ey) / el, 0, 1), dx = x0 + ex * k - bo.x, dy = y0 + ey * k - y;
        if (dx * dx + dy * dy < bo.r * bo.r) { bo.hp -= b.d; bo.flash = 0.06; b.dead = true; if (runRandom() < 0.15) this.burst(b.x, b.y, '#6e9b4f', 2, 90);
          if (bo.hp <= 0) { bo.dead = true; this.punch(0.065, 16, 'rgba(255,214,80,.5)'); haptic('heavy'); SFX.boom(); this.burst(bo.x, y, '#6e9b4f', 48, 380, 220); this.ghosts.push({ n: 'boss', fb: 'boss', x: bo.x, y, h: BOSS_H, t: 0 }); this.burst(bo.x, y, '#ffde3b', 24, 260, 160); this.kills++; if (this.endless) { this.coins += 15; this.pop(bo.x, y - 30, 'BOSS DOWN!', '#ffd43b', 34); this.boss = null; } else this.win(); } }
      }
      if (b.y < top || b.x < 0 || b.x > W) b.dead = true;
    }
    this.bullets = this.bullets.filter(b => !b.dead);

    // items: zombies walk, gates trigger, collisions
    const sr = this.squadR();
    for (const it of this.items) {
      if (it.dead) continue;
      if (it.flash > 0) it.flash -= dt;
      const y = this.sy(it.at);
      if (it.k === 'z') {
        if (y > -40) { it.at -= it.sp * dt; it.x += clamp(this.px - it.x, -1, 1) * it.sp * 0.35 * dt; it.x = clamp(it.x, ROAD_L + 8, ROAD_R - 8); }
        if (Math.abs(y - this.PY) < sr * 0.7 + it.r && Math.abs(it.x - this.px) < sr + it.r) {
          this.zgone(it); this.lastSeg = it.seg; this.squad = Math.max(0, this.squad - it.bite); SFX.bite(); haptic('rigid'); this.punch(0.028, Math.min(8, it.bite * 2.2), 'rgba(255,40,40,.35)');
          this.pop(this.px + rnd(-20, 20), this.PY - 30, '-' + it.bite, '#ff4d4d', 22); this.burst(this.px, this.PY, '#c0392b', 8, 160);
          if (this.squad <= 0) { this.lose(); return; }
        } else if (y > this.H + 40) this.zgone(it);
      } else if (it.k === 'g') {
        if (it.flashL > 0) it.flashL -= dt; if (it.flashR > 0) it.flashR -= dt; if (it.bumpL > 0) it.bumpL -= dt; if (it.bumpR > 0) it.bumpR -= dt;
        if (!it.done && y >= this.PY) { it.done = true; this.applyGate(it, this.px < ROAD_C ? 'L' : 'R'); if (this.over) return; }
        if (y > this.H + 60) it.dead = true;
      } else {
        if (Math.abs(y - this.PY) < sr * 0.6 + it.r && Math.abs(it.x - this.px) < sr * 0.8 + it.r) { // ran into it
          if ((it.k === 'barrel' || it.k === 'wreck' || it.k === 'spikes') && !this.dash) {
            const dmg = it.dmg || (it.k === 'barrel' ? 3 : 1);
            this.killItem(it); this.squad = Math.max(0, this.squad - dmg); this.pop(this.px, this.PY - 30, '-' + dmg, '#ff4d4d', 22);
            if (this.squad <= 0) { this.lose(); return; }
          } else { it.dead = true; this.burst(it.x, y, '#c8913f', 10, 160); }
        } else if (y > this.H + 40) it.dead = true;
      }
    }
    if (this.items.length > 200 || (this.endless && this.items.length > 80 && this.items[0].dead)) this.items = this.items.filter(i => !i.dead);

    // boss
    const bo = this.boss;
    if (bo && bo.active && !bo.dead) {
      if (bo.flash > 0) bo.flash -= dt;
      bo.x += Math.sin(this.t * 0.9) * 30 * dt;
      const y = this.sy(bo.at);
      if (y < this.PY - sr - 40) bo.at -= bo.sp * dt;
      else { this.biteCd -= dt; if (this.biteCd <= 0) { this.biteCd = 0.35; this.lastSeg = 'boss'; const b = Math.max(1, Math.ceil(this.squad * 0.08)); this.squad -= b; SFX.bite(); haptic('heavy'); this.punch(0.035, 6, 'rgba(255,40,40,.35)'); this.pop(this.px, this.PY - 40, '-' + b, '#ff4d4d', 24); if (this.squad <= 0) { this.squad = 0; this.lose(); return; } } }
    } else if (!this.boss && this.dist >= this.finishAt) this.win();
  }

  autopilot() {
    // simple bot for screenshots / X clips: dodge wrecks, pick the better upcoming gate, otherwise hug the biggest threat.
    let threat = null, threatY = -1e9;
    for (const it of this.items) {
      if (it.dead || (it.k !== 'barrel' && it.k !== 'wreck' && it.k !== 'spikes')) continue;
      const y = this.sy(it.at);
      if (y > this.PY || y < this.PY - 200) continue;
      if (Math.abs(this.px - it.x) < it.r + this.squadR() + 10 && y > threatY) { threat = it; threatY = y; }
    }
    if (threat) { this.targetX = clamp(threat.x >= ROAD_C ? ROAD_L + 34 : ROAD_R - 34, ROAD_L + 18, ROAD_R - 18); return; }
    let best = null;
    for (const it of this.items) { if (it.dead || it.k !== 'g' || it.done) continue; const y = this.sy(it.at); if (y < this.PY && y > -200) { best = it; break; } }
    if (best) {
      const val = o => o.op === '+' ? this.squad + o.v : o.op === '↑' ? this.squad + o.v + Math.ceil(this.squad * 0.15) : o.op === '-' ? this.squad - o.v : o.op === 'x' ? this.squad * o.v : this.squad / o.v;
      this.targetX = val(best.L) >= val(best.R) ? ROAD_C - 70 : ROAD_C + 70;
    } else {
      let zx = 0, n = 0; for (const it of this.items) if (!it.dead && it.k === 'z') { const y = this.sy(it.at); if (y > 0 && y < this.PY) { zx += it.x; n++; } }
      this.targetX = n ? clamp(zx / n, ROAD_L + 30, ROAD_R - 30) : ROAD_C + Math.sin(this.t) * 60;
    }
  }

  // ---------- render (v2: sprites + perspective) ----------
  // project world point (x, screen-space world y) -> this._x, this._y, this._s
  P(x, wy) { let z = this.PY - wy; if (z < -D * 0.7) z = -D * 0.7; const s = this.s0 * D / (D + z); this._s = s; this._x = ROAD_C + (x - ROAD_C) * s; this._y = this.hY + HALF * s / K; }
  base() { const b = this.bs; this.ctx.setTransform(b, 0, 0, b, b * this.shx, b * this.shy); }
  // draw a sprite anchored at its feet. name = IMG key, fb = procedural fallback canvas
  spr(name, fb, X, Y, h, rot = 0, sq = 0, flash = 0, alpha = 1) {
    const c = this.ctx, e = IMG[name], b = this.bs; let img, w;
    if (e) { img = pick(e, h * b); w = h * e.aspect; } else if (fb) { img = fb; w = h * fb.width / fb.height; } else return 0;
    const co = Math.cos(rot), si = Math.sin(rot), sx = 1 + sq, sy = 1 - sq;
    c.setTransform(b * co * sx, b * si * sx, -b * si * sy, b * co * sy, b * (X + this.shx), b * (Y + this.shy));
    if (alpha < 1) c.globalAlpha = alpha;
    c.drawImage(img, -w / 2, -h, w, h);
    if (flash > 0) { c.globalAlpha = Math.min(1, flash * 14) * 0.9 * alpha; c.drawImage(e && e.white ? pick(e, h * b, true) : img, -w / 2, -h, w, h); }
    c.globalAlpha = 1;
    return w;
  }
  drawBg(c) {
    const H = this.H, b = this.bs;
    if (!this.bg || this.bgHas !== !!BG) {
      this.bgHas = !!BG;
      const cv = document.createElement('canvas'); cv.width = this.cv.width; cv.height = this.cv.height; const x = cv.getContext('2d'); x.scale(b, b);
      if (BG) x.drawImage(BG, this.bgX, this.bgY, this.bgW, this.bgH);
      else {
        const g = x.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#3a5f8a'); g.addColorStop(0.4, '#1e4f7a'); g.addColorStop(1, '#0d2a44'); x.fillStyle = g; x.fillRect(0, 0, W, H);
        x.fillStyle = '#3d3d44'; x.beginPath(); x.moveTo(ROAD_C, this.hY); x.lineTo(ROAD_C + HALF * 3, this.hY + HALF * 3 / K); x.lineTo(ROAD_C - HALF * 3, this.hY + HALF * 3 / K); x.fill();
      }
      // gritty grade: warm smoke haze near the skyline + vignette
      const hz = x.createLinearGradient(0, this.hY - 80, 0, this.hY + 60); hz.addColorStop(0, 'rgba(70,40,30,0)'); hz.addColorStop(0.6, 'rgba(70,45,35,.18)'); hz.addColorStop(1, 'rgba(70,45,35,0)'); x.fillStyle = hz; x.fillRect(0, this.hY - 80, W, 140);
      const v = x.createRadialGradient(W / 2, H * 0.55, H * 0.25, W / 2, H * 0.55, H * 0.75); v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(10,5,0,.45)'); x.fillStyle = v; x.fillRect(0, 0, W, H);
      this.bg = cv;
    }
    c.setTransform(1, 0, 0, 1, b * this.shx, b * this.shy); c.drawImage(this.bg, 0, 0); this.base();
    // scrolling road detail so the deck moves: centre dashes + expansion joints, in perspective
    const step = 70, far = this.PY + 80; const m0 = Math.floor(this.dist / step);
    c.fillStyle = 'rgba(255,255,255,.55)';
    for (let m = m0; m < m0 + Math.ceil(far / step) + 2; m++) {
      const wy = this.PY - (m * step - this.dist); if (wy > H + 300) continue;
      this.P(ROAD_C, wy); const x1 = this._x, y1 = this._y, s1 = this._s; if (y1 < this.hY + 2) continue;
      this.P(ROAD_C, wy - 32); const y2 = this._y, s2 = this._s;
      c.beginPath(); c.moveTo(x1 - 3 * s1, y1); c.lineTo(x1 + 3 * s1, y1); c.lineTo(x1 + 3 * s2, y2); c.lineTo(x1 - 3 * s2, y2); c.fill();
      if (m % 3 === 0) { c.fillStyle = 'rgba(0,0,0,.28)'; c.fillRect(ROAD_C - HALF * s1, y1, HALF * 2 * s1, Math.max(1, 2.2 * s1)); c.fillStyle = 'rgba(255,255,255,.08)'; c.fillRect(ROAD_C - HALF * s1, y1 + 2.2 * s1, HALF * 2 * s1, Math.max(0.5, s1)); c.fillStyle = 'rgba(255,255,255,.55)'; }
    }
    // finish line
    if (!this.boss) { const fy = this.sy(this.finishAt); if (fy > -60 && fy < H + 100) { for (let j = 0; j < 2; j++) { this.P(ROAD_C, fy + j * 12); const ya = this._y, sa = this._s; this.P(ROAD_C, fy + j * 12 + 12); const yb = this._y; for (let i = 0; i < 16; i++) { c.fillStyle = (i + j) % 2 ? '#fff' : '#111'; c.fillRect(ROAD_C + (ROAD_L + i * 19 - ROAD_C) * sa, ya, 19 * sa + 0.5, yb - ya + 0.5); } } } }
  }
  drawGate(it, y) {
    const c = this.ctx; const fade = this.farFade(y); if (fade <= 0) return;
    for (const side of ['L', 'R']) {
      const o = it[side]; const good = o.op === '+' || o.op === 'x';
      const cx = (side === 'L' ? ROAD_L : ROAD_C) + HALF / 2; this.P(cx, y); const X = this._x, Y = this._y, s = this._s;
      const pw = (HALF - 6) * s, ph = pw * 0.6; const a = (it.done ? Math.max(0, 0.3 - (y - this.PY) / 150) : 1) * fade; if (a <= 0.01) continue;
      const e = IMG[good ? 'gate_blue' : 'gate_red'];
      this.base(); c.globalAlpha = a;
      if (e) c.drawImage(pick(e, ph * this.bs), X - pw / 2, Y - ph, pw, ph);
      else { c.fillStyle = good ? 'rgba(60,140,255,.5)' : 'rgba(231,76,60,.5)'; c.fillRect(X - pw / 2, Y - ph, pw, ph); c.strokeStyle = '#ccd'; c.lineWidth = 4 * s; c.strokeRect(X - pw / 2, Y - ph, pw, ph); }
      if (it['flash' + side] > 0) { c.globalCompositeOperation = 'lighter'; c.globalAlpha = a * 0.6; c.fillStyle = good ? '#4aa3ff' : '#ff4a4a'; c.fillRect(X - pw * 0.42, Y - ph * 0.85, pw * 0.84, ph * 0.7); c.globalCompositeOperation = 'source-over'; }
      // glowing number + people icon
      const txt = (o.op === 'x' ? '×' : o.op) + o.v; const bump = it['bump' + side] > 0 ? 1 + it['bump' + side] * 1.6 : 1; const fs = Math.max(9, 30 * s * bump) | 0;
      c.font = `900 ${fs}px system-ui,sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle';
      const iconH = fs * 0.95, tw = c.measureText(txt).width, tot = tw + iconH * 0.62, tx = X - tot / 2 + iconH * 0.62 + tw / 2, ty = Y - ph * 0.5;
      c.globalAlpha = a;
      c.shadowColor = good ? '#38b6ff' : '#ff3030'; c.shadowBlur = 14 * s * this.bs;
      c.lineWidth = Math.max(2, 5 * s); c.strokeStyle = good ? '#0b3d91' : '#7a0a0a'; c.strokeText(txt, tx, ty);
      c.fillStyle = '#fff'; c.fillText(txt, tx, ty); c.shadowBlur = 0;
      this.spr(this.solKey || 'soldier', SPR.soldier, X - tot / 2 + iconH * 0.3, ty + iconH * 0.5, iconH, 0, 0, 0, a);
      if (!it.done) { // shot progress: fills with every hit, ticks the number when full
        const bw = pw * 0.6, bh = Math.max(3, 9 * s), bx = X - bw / 2, by = ty + fs * 0.5; const mx = this.gateMaxed(it, side);
        c.globalAlpha = a; c.fillStyle = 'rgba(5,10,20,.75)'; rr(c, bx - 1, by - 1, bw + 2, bh + 2, bh); c.fill();
        c.fillStyle = mx ? '#ffd84a' : '#7CFC00'; rr(c, bx, by, mx ? bw : Math.max(bh, bw * it['hit' + side] / this.gateNeed(it, side)), bh, bh / 2); c.fill();
        if (mx && s > 0.5) { c.font = `900 ${Math.max(7, 9 * s) | 0}px system-ui`; c.fillStyle = '#2a1a00'; c.fillText('MAX', X, by + bh / 2 + 0.5); } }
      this.base(); c.globalAlpha = 1;
    }
  }
  farFade(wy) { const z = this.PY - wy, zmax = this.PY + 50; return z < zmax - 90 ? 1 : Math.max(0, (zmax - z) / 90); }
  render() {
    if (this.view) {
      try { this.view.draw(this); }
      catch (e) { this._viewErr = (this._viewErr || 0) + 1; if (this._viewErr <= 3) console.error(e); }
      return;
    }
    this.render2d();
  }
  render2d() {
    const c = this.ctx, H = this.H;
    this.shx = (runRandom() - 0.5) * this.shake; this.shy = (runRandom() - 0.5) * this.shake;
    this.base(); c.imageSmoothingEnabled = true;
    this.drawBg(c);
    // collect visible world entities, draw far -> near
    const dl = this.dl; dl.length = 0;
    for (const it of this.items) { if (it.dead) continue; const y = this.sy(it.at); if (y < -60 || y > H + 60) continue; it.yy = y; dl.push(it); }
    const bo = this.boss; if (bo && !bo.dead) { const y = this.sy(bo.at); if (y > -130) { bo.yy = y; dl.push(bo); } }
    dl.sort((a, b) => a.yy - b.yy);
    // shadows pass (one transform, cheap)
    this.base();
    for (const it of dl) { if (it.k === 'g') continue; this.P(it.x, it.yy); const w = (it.k === 'boss' ? 340 : it.k === 'z' ? (it.type === 'brute' ? 74 : NB[it.type] > 1 ? 90 : 44) : 40) * this._s; c.globalAlpha = this.farFade(it.yy); c.drawImage(SPR.shadow, this._x - w / 2, this._y - w * 0.16, w, w * 0.32); }
    c.globalAlpha = 1;
    const t = this.t; this.bodyDraws = 0;
    for (const it of dl) {
      const y = it.yy;
      if (it.k === 'g') { this.drawGate(it, y); continue; }
      this.P(it.x, y); const X = this._x, Y = this._y, s = this._s, fade = this.farFade(y);
      if (it.k === 'z') {
        const sp = it.type === 'runner' ? 14 : it.type === 'brute' ? 6 : 9;
        const h = ZH[it.type] * s, imgs = ZIMG[it.type], nb = NB[it.type];
        const vis = Math.max(1, Math.ceil(nb * Math.max(0, it.hp) / it.max));
        if (vis < it.shown) { // a body in the cluster drops: small pop
          for (let k = vis; k < it.shown; k++) { const bx = it.x + it.bo[k * 3], by = y + it.bo[k * 3 + 1]; if (this.ghosts.length < 30) this.ghosts.push({ n: imgs[(it.v + k) % imgs.length], fb: it.type, x: bx, y: by, h: ZH[it.type], t: 0 }); this.burst(bx, by, '#6fbf4f', 4, 130); }
          it.shown = vis;
        }
        const cheap = s < this.s0 * 0.42 || this.bodyDraws > 300; // far-back crowd: no tilt/squash, skip extra bodies when over budget
        for (let k = vis - 1; k >= 0; k--) {
          if (k > 0 && this.bodyDraws > 420) break;
          const ox = it.bo[k * 3], oz = it.bo[k * 3 + 1], ph = t * sp + it.wob + it.bo[k * 3 + 2];
          this.P(it.x + ox, y + oz); const bX = this._x, bY = this._y, bs2 = this._s, bh = ZH[it.type] * bs2;
          const n = imgs[(it.v + k) % imgs.length]; this.bodyDraws++;
          if (cheap) this.spr(n, SPR[it.type], bX, bY, bh, 0, 0, it.flash, fade);
          else this.spr(n, SPR[it.type], bX, bY - Math.abs(Math.sin(ph)) * 2.5 * bs2, bh, Math.sin(ph) * 0.09, Math.sin(ph * 2) * 0.04, it.flash, fade);
        }
        if (it.type === 'brute' && it.hp < it.max) { this.base(); const bw = 36 * s; c.fillStyle = '#300'; c.fillRect(X - bw / 2, Y - h - 6 * s, bw, 4 * s); c.fillStyle = '#ff4d4d'; c.fillRect(X - bw / 2, Y - h - 6 * s, bw * it.hp / it.max, 4 * s); }
      } else if (it.k === 'boss') {
        const sc = 1 + Math.sin(t * 4) * 0.03, h = BOSS_H * s * sc;
        this.spr('boss', SPR.boss, X, Y, h, Math.sin(t * 2) * 0.05, Math.sin(t * 4) * 0.03, it.flash, 1);
      } else {
        const isC = it.k === 'crate', isW = it.k === 'wreck', h = (isC || isW ? 48 : 44) * s;
        this.spr(isC || isW ? 'crate' : 'barrel', isC || isW ? SPR.crate : SPR.barrel, X, Y, h, 0, 0, it.flash, fade);
        this.base();
        if (isC) { const w = WEAPONS[it.pick]; c.font = `900 ${Math.max(8, 13 * s) | 0}px system-ui`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineWidth = 3; c.strokeStyle = '#000a'; c.strokeText(w.name.toUpperCase(), X, Y - h - 9 * s); c.fillStyle = w.col; c.fillText(w.name.toUpperCase(), X, Y - h - 9 * s);
          const bw = 32 * s; c.fillStyle = '#222'; c.fillRect(X - bw / 2, Y + 3 * s, bw, 4 * s); c.fillStyle = '#ffd43b'; c.fillRect(X - bw / 2, Y + 3 * s, bw * Math.max(0, it.hp) / it.max, 4 * s); }
      }
    }
    // death pops (white silhouette expanding + fading)
    for (const g of this.ghosts) { this.P(g.x, g.y); const k = g.t / 0.22; this.spr(g.n, SPR[g.fb], this._x, this._y, g.h * this._s * (1 + k * 0.5), 0, 0, 1, 1 - k); }
    // bullets: two batched strokes (glow + core), additive
    this.base();
    if (this.bullets.length) {
      c.globalCompositeOperation = 'lighter'; c.lineCap = 'round'; c.beginPath();
      for (const b of this.bullets) { const by = b.y; this.P(b.x, by); c.moveTo(this._x, this._y - 10 * this._s); this.P(b.x - b.vx * 0.022, by - b.vy * 0.022); c.lineTo(this._x, this._y - 10 * this._s); }
      c.strokeStyle = this.tracerCol(); c.globalAlpha = 0.35; c.lineWidth = 4.5; c.stroke();
      c.strokeStyle = this.tracerCol(); c.globalAlpha = 1; c.lineWidth = 1.6; c.stroke();
      c.globalCompositeOperation = 'source-over';
    }
    // squad: sandbag wall, turret, soldiers
    if (this.squad > 0) {
      const R = this.squadR(); const n = Math.min(this.squad, 60);
      this.P(this.px, this.PY - R * 0.55 - 12); const sw = Math.max(120, R * 2.7) * this._s;
      const se = IMG.sandbags; this.base();
      if (se) c.drawImage(pick(se, sw / se.aspect * this.bs), this._x - sw / 2, this._y - sw / se.aspect * 0.8, sw, sw / se.aspect);
      else { c.fillStyle = '#b8935a'; c.fillRect(this._x - sw / 2, this._y - 14, sw, 16); }
      this.P(this.px, this.PY - R * 0.55 + 2); const tx = this._x, ty = this._y, ts = this._s, th = 66 * ts;
      const recoil = this.muz > 0 ? 2 * ts : 0;
      this.spr('turret', null, tx, ty + recoil, th);
      if (!IMG.turret) { this.base(); c.fillStyle = '#2f6fe0'; c.beginPath(); c.arc(tx, ty - th * 0.3, th * 0.3, 0, 7); c.fill(); c.fillRect(tx - 5, ty - th, 10, th * 0.6); }
      { this.P(this.px, this.PY + 14); const gw = (R * 2.6 + 50) * this._s, gy = this._y; const g = c.createRadialGradient(this._x, gy, 4, this._x, gy, gw / 2);
        g.addColorStop(0, 'rgba(80,170,255,.45)'); g.addColorStop(0.7, 'rgba(40,120,255,.18)'); g.addColorStop(1, 'rgba(40,120,255,0)');
        c.save(); c.translate(this._x, gy); c.scale(1, 0.38); c.translate(-this._x, -gy); c.fillStyle = g; c.beginPath(); c.arc(this._x, gy, gw / 2, 0, 7); c.fill(); c.restore(); }
      const pts = this._pts || (this._pts = []); pts.length = 0;
      for (let i = 0; i < n; i++) {
        const r = n === 1 ? 0 : (R * 0.3 + R * Math.sqrt(i / n) * 1.0), a = i * 2.39996 + 0.6;
        let wx = this.px + Math.cos(a) * r, wy = this.PY + 6 + Math.abs(Math.sin(a)) * r * 0.55;
        if (n === 1) { wx = this.px + 24; }
        pts.push(wx, wy, i);
      }
      // near soldiers last
      const order = this._ord || (this._ord = []); order.length = 0; for (let i = 0; i < n; i++) order.push(i);
      order.sort((a, b) => pts[a * 3 + 1] - pts[b * 3 + 1]);
      const fl = this.muz > 0;
      for (const i of order) {
        this.P(pts[i * 3], pts[i * 3 + 1]); const h = SOL_H * this._s, bob = Math.sin(t * 14 + i) * 0.8 * this._s;
        const w = this.spr(this.solKey || 'soldier', SPR.soldier, this._x, this._y + bob, h);
        if (this.squadTrim && w) { this.base(); c.strokeStyle = '#f5c542'; c.lineWidth = Math.max(2, 3 * this._s); c.strokeRect(this._x - w * 0.35, this._y - h * 0.72, w * 0.7, h * 0.18); }
        if (fl && i % 3 === 0 && IMG.flash) { this.base(); c.globalCompositeOperation = 'lighter'; const fz = 14 * this._s; c.drawImage(pick(IMG[this.flashKey] || IMG.flash, fz * this.bs), this._x + w * 0.32 - fz / 2, this._y - h * 0.82 - fz / 2, fz, fz); c.globalCompositeOperation = 'source-over'; }
      }
      if (fl) { this.base(); c.globalCompositeOperation = 'lighter'; const fz = 34 * ts; if (IMG.flash) c.drawImage(pick(IMG[this.flashKey] || IMG.flash, fz * this.bs), tx - fz / 2, ty - th - fz * 0.55, fz, fz); else { c.fillStyle = '#ffe066'; c.beginPath(); c.arc(tx, ty - th, fz / 3, 0, 7); c.fill(); } c.globalCompositeOperation = 'source-over'; }
      // squad count badge (glossy)
      this.base(); this.P(this.px, this.PY + R * 0.55 + 30); const by = Math.min(this._y, H - 24);
      c.font = '900 22px system-ui,sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
      const txt = fmt(this.squad), bw = 30 + txt.length * 13, bx = this.px - bw / 2;
      const gr = c.createLinearGradient(0, by - 15, 0, by + 15); gr.addColorStop(0, '#5ab8ff'); gr.addColorStop(0.5, '#1f7be0'); gr.addColorStop(1, '#0f4fa8');
      c.fillStyle = '#062a5c'; rr(c, bx - 2, by - 16, bw + 4, 34, 15); c.fill();
      c.fillStyle = gr; rr(c, bx, by - 15, bw, 30, 13); c.fill();
      c.fillStyle = 'rgba(255,255,255,.35)'; rr(c, bx + 4, by - 13, bw - 8, 10, 6); c.fill();
      c.lineWidth = 4; c.strokeStyle = '#062a5c'; c.strokeText(txt, this.px + 6, by + 1); c.fillStyle = '#fff'; c.fillText(txt, this.px + 6, by + 1);
      this.spr(this.solKey || 'soldier', SPR.soldier, bx + 13, by + 10, 20); this.base();
    }
    // particles (projected)
    for (const p of this.parts) { this.P(p.x, p.y); const r = p.r * this._s * 1.3; c.globalAlpha = 1 - p.t / p.life; c.fillStyle = p.col; c.fillRect(this._x - r, this._y - r - 12 * this._s, r * 2, r * 2); }
    c.globalAlpha = 1;
    // coins flying to the HUD
    for (const f of this.cfly) { if (f.t < 0) continue; const k = Math.min(1, f.t / 0.7), e = k * k * (3 - 2 * k); const x = f.x + (W - 56 - f.x) * e, y = f.y + (22 - f.y) * e - Math.sin(k * Math.PI) * 50; this.spr('coin', null, x, y + 9, 18 - 6 * k); }
    this.base();
    // boss HP bar
    if (bo && !bo.dead && bo.yy > -130) {
      const bw = ROAD_R - ROAD_L - 20, bx = ROAD_L + 10, by = 128;
      c.fillStyle = '#1a0505'; rr(c, bx - 3, by - 3, bw + 6, 20, 9); c.fill();
      const g = c.createLinearGradient(0, by, 0, by + 14); g.addColorStop(0, '#ff7a6b'); g.addColorStop(1, '#c0261a');
      c.fillStyle = g; rr(c, bx, by, Math.max(6, bw * Math.max(0, bo.hp) / bo.max), 14, 7); c.fill();
      c.font = '900 14px system-ui'; c.textAlign = 'center'; c.lineWidth = 4; c.strokeStyle = '#000'; c.strokeText('☠ BRIDGE BOSS', ROAD_C, by - 12); c.fillStyle = '#fff'; c.fillText('☠ BRIDGE BOSS', ROAD_C, by - 12);
    }
    // number pops
    c.textAlign = 'center'; c.textBaseline = 'middle';
    for (const p of this.pops) {
      this.P(p.x, p.y); const ds = clamp(this._s, 0.7, 1.3); if (p.oy) this._y -= p.oy * this._s;
      const k = p.t < 0.12 ? p.t / 0.12 : 1; const sz = p.size * ds * (0.6 + 0.6 * k - 0.2 * Math.max(0, p.t - 0.12));
      c.globalAlpha = 1 - Math.max(0, p.t - 0.6) / 0.4; c.font = `900 ${sz | 0}px system-ui,sans-serif`;
      c.lineWidth = 6; c.strokeStyle = 'rgba(0,0,0,.8)'; c.strokeText(p.txt, this._x, this._y); c.fillStyle = p.col; c.fillText(p.txt, this._x, this._y);
    }
    c.globalAlpha = 1;
    if (this.flashA > 0) {
      this.base(); c.globalAlpha = Math.min(0.42, this.flashA); c.fillStyle = this.flashC || '#fff';
      c.fillRect(-30, -30, W + 60, H + 60); c.globalAlpha = 1;
    }
  }
  loop(now) {
    let dt = Math.min(0.05, (now - this.last) / 1000); this.last = now;
    if (this.hitStop > 0) { const cut = Math.min(this.hitStop, dt); this.hitStop -= cut; dt -= cut; }
    if (this.slowMo > 0 && dt > 0) { const use = Math.min(this.slowMo, dt); this.slowMo -= use; dt = use * 0.36 + (dt - use); }
    try { if (dt > 0) this.update(dt); this.render(); } catch (e) { console.error(e); }
    this.frames++; if (now - this.fpsT0 >= 1000) { this.fps = this.frames * 1000 / (now - this.fpsT0); this.frames = 0; this.fpsT0 = now;
      if (!this.view && this.state === 'play' && this.fps < 40 && this.dpr > 2) { this._slow = (this._slow || 0) + 1; if (this._slow >= 3) { this.dprCap = 2; this.resize(); } } else this._slow = 0; }
    if (this.hooks.onTick && this.state === 'play') this.hooks.onTick(this);
    requestAnimationFrame(this.loop);
  }
}
