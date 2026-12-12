// Daily seeded endless. One Europe/London civil day, one scored run, the same road for every player.
// The numeric seed is the hash of the London date string. Spawns, gates, pickups, areas and boss
// timing all come from that seed. A second stream covers juice (shake, sparks, bullet scatter) and
// a third covers synthesised noise, so mute and particles cannot reshuffle the road.
// Normal endless never calls this module.

export const DAILY_KEY = 'deadspan.daily.v1';
export const DAILY_EPOCH = '2026-01-01';
export const STREAK_TRIM = 3;

export const MODIFIERS = [
  { id: 'fog', name: 'Fog Night', blurb: 'The river disappears. The horde does not.' },
  { id: 'double', name: 'Double Gates', blurb: 'Every choice comes in pairs.' },
  { id: 'horde', name: 'Heavy Horde', blurb: 'They packed the bridge.' },
  { id: 'fast', name: 'Fast Bridge', blurb: 'The deck runs hot.' },
];

const ROAD_L = 48, ROAD_R = 352, ROAD_C = 200;
const GAP_GATE = [430, 150], GAP_CROWD = [360, 120], HP_K = 2.4;
const PICKUPS = ['SMG', 'SHOTGUN', 'RAIL'];
const NB = { zombie: 5, runner: 3, brute: 1 };
const pad = n => String(n).padStart(2, '0');

let runRng = null;
let audioRng = null;

export function setRunRng(fn) { runRng = fn || null; }
export function setAudioRng(fn) { audioRng = fn || null; }
export function runRandom() { return runRng ? runRng() : Math.random(); }
export function audioRandom() { return audioRng ? audioRng() : Math.random(); }

export function mulberry(seed) {
  let s = seed | 0;
  return () => {
    s = s + 0x6D2B79F5 | 0;
    let t = Math.imul(s ^ s >>> 15, 1 | s);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

export function hashSeed(text) {
  let h = 2166136261;
  const s = String(text);
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function zonedParts(date) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/London',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const g = type => parts.find(p => p.type === type).value;
  return { year: +g('year'), month: +g('month'), day: +g('day'), hour: +g('hour') % 24 };
}

export function londonKey(now = new Date()) {
  const p = zonedParts(now instanceof Date ? now : new Date(now));
  return `${p.year}-${pad(p.month)}-${pad(p.day)}`;
}

function utcNoon(key) {
  const [y, m, d] = String(key).split('-').map(Number);
  return Date.UTC(y, m - 1, d, 12);
}

export function dailyNumber(key) {
  return Math.round((utcNoon(key) - utcNoon(DAILY_EPOCH)) / 86400000) + 1 | 0;
}

export function prevLondonKey(key) {
  const t = utcNoon(key) - 86400000;
  const d = new Date(t);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

export function planFor(key) {
  const date = String(key || '');
  const seed = hashSeed(date);
  const modifier = MODIFIERS[hashSeed(date + ':mod') % MODIFIERS.length];
  return {
    key: date,
    number: dailyNumber(date),
    seed,
    modifier: { id: modifier.id, name: modifier.name, blurb: modifier.blurb },
    bossEvery: 6 + (hashSeed(date + ':boss') % 4),
    biome0: hashSeed(date + ':area') % 4,
  };
}

function bodies(type, R) {
  const n = NB[type], o = [];
  for (let k = 0; k < n; k++) {
    const a = k * 2.4 + R() * 0.8;
    const r = n === 1 || k === 0 ? 0 : 15 + R() * 12;
    o.push(Math.cos(a) * r * 1.25, Math.sin(a) * r * 0.8, R() * 6);
  }
  return o;
}

function makeGates(at, L, R, friendly) {
  const good = () => {
    const r = R();
    if (r < 0.4) return { op: '+', v: Math.round(3 + R() * (4 + L * 1.5)) };
    if (r < 0.68) return { op: 'x', v: R() < 0.8 ? 2 : 3 };
    if (r < 0.84) return { op: '↑', v: Math.round(2 + R() * (2 + L * 0.45)) };
    return { op: '+', v: Math.round(6 + L * 2) };
  };
  const bad = () => {
    const r = R();
    if (r < 0.6) return { op: '-', v: Math.round(2 + R() * (3 + L)) };
    return { op: '÷', v: 2 };
  };
  let a = good(), b = !friendly && R() < 0.55 ? bad() : good();
  if (R() < 0.5) [a, b] = [b, a];
  const style = ['arch', 'pylon', 'holo'][Math.floor(R() * 3)];
  return {
    k: 'g', at, L: a, R: b, done: false, hitL: 0, hitR: 0,
    need: Math.round(3 + Math.min(L, 20) * 0.35), cap: 12 + L * 2,
    flashL: 0, flashR: 0, bumpL: 0, bumpR: 0, style,
  };
}

function makeCrowd(at, L, R, prog, seg, horde, uid) {
  const hpBase = 1.6 * HP_K * Math.pow(1.2, L - 1);
  let n = Math.round(((4 + L * 1.2) * (0.4 + 1.05 * prog) + R() * (2 + L * 0.5) * (0.5 + prog)) * (seg === 1 ? 0.75 : 1));
  if (horde) n = Math.max(n + 4, Math.round(n * 1.65));
  const rows = Math.ceil(n / 6);
  const w = { seg, n: 0 };
  const made = [];
  const bruteL = horde ? 2 : 3;
  const bruteP = (0.05 + Math.min(L, 30) * 0.004) * (horde ? 2.4 : 1);
  for (let i = 0; i < n; i++) {
    const row = Math.floor(i / 6), col = i % 6;
    let type = 'zombie';
    if (L >= bruteL && prog > 0.3 && R() < bruteP) type = 'brute';
    else if (L >= 2 && R() < 0.18) type = 'runner';
    const hp = type === 'brute' ? hpBase * 9 : type === 'runner' ? hpBase * 0.7 : hpBase;
    w.n++;
    made.push({
      k: 'z', type, at: at + row * 34 + R() * 14,
      x: ROAD_L + 26 + col * 50 + R() * 16 - 8,
      hp, max: hp, r: type === 'brute' ? 21 : 15,
      sp: type === 'runner' ? 70 : type === 'brute' ? 22 : 38,
      bite: (type === 'brute' ? 4 : 1) * (1 + Math.floor(L / 6)),
      flash: 0, wob: R() * 6, v: i & 1, bo: bodies(type, R), shown: NB[type], seg, w, uid: uid.n++,
    });
  }
  if (R() < 0.45) {
    const t = R() < 0.6 ? 'crate' : 'barrel';
    const hp = t === 'crate' ? 6 + L * 3.5 : 3 + L;
    made.push({
      k: t, at: at - 90, x: ROAD_L + 40 + R() * (ROAD_R - ROAD_L - 80),
      hp, max: hp, r: 16, flash: 0, pick: PICKUPS[Math.floor(R() * PICKUPS.length)],
    });
  }
  if (seg >= 3 && R() < 0.62) {
    const kind = R() < 0.55 ? 'wreck' : 'spikes';
    const lane = R() < 0.5 ? -1 : 1;
    const x = Math.max(ROAD_L + 28, Math.min(ROAD_R - 28, ROAD_C + lane * (58 + R() * 60)));
    const hp = (kind === 'wreck' ? 7 : 4) + L * 1.4;
    made.push({ k: kind, at: at - 130, x, hp, max: hp, r: kind === 'wreck' ? 20 : 14, flash: 0, dmg: kind === 'wreck' ? 2 : 1 });
  }
  return { made, rows, wave: w };
}

export function createRun(key) {
  const plan = planFor(key);
  const R = mulberry(plan.seed);
  const uid = { n: 1 };
  let genAt = 320, genSeg = 0, waveN = 0;
  const produced = [];
  let cursor = 0;
  const mod = plan.modifier.id;
  const gapScale = mod === 'fast' ? 0.72 : mod === 'fog' ? 0.86 : 1;

  function generateSegment() {
    const Le = 1 + waveN * 0.6;
    const Li = Math.max(1, Math.floor(Le));
    if (genSeg % 2 === 0) {
      produced.push(makeGates(genAt, Li, R, genSeg === 0));
      if (mod === 'double') {
        genAt += 200 + R() * 70;
        produced.push(makeGates(genAt, Li, R, false));
      }
    } else {
      const crowd = makeCrowd(genAt, Le, R, 0.55, genSeg === 1 ? 1 : 3, mod === 'horde', uid);
      produced.push(...crowd.made);
      genAt += crowd.rows * 34;
      waveN++;
      if (waveN % plan.bossEvery === 0) {
        const hp = Math.round(260 * Math.pow(1.22, waveN / 5) * Math.max(3, waveN) / 3);
        produced.push({ k: 'boss', at: genAt + 160, hp, max: hp, wave: waveN, x: ROAD_C });
      }
    }
    const gap = genSeg % 2 === 0 ? GAP_GATE[0] + R() * GAP_GATE[1] : GAP_CROWD[0] + R() * GAP_CROWD[1];
    genAt += gap * gapScale;
    genSeg++;
  }

  function pull(opt = {}) {
    const count = opt.count | 0;
    const horizon = count ? Infinity : (Number(opt.dist) || 0) + 1900;
    let guard = 0;
    while (guard++ < 20000) {
      if (count && produced.length >= count) break;
      if (!count && genAt >= horizon) break;
      generateSegment();
    }
    const end = count ? Math.min(produced.length, count) : produced.length;
    const slice = produced.slice(cursor, end);
    cursor = end;
    return slice;
  }

  return {
    plan,
    pull,
    vfx: mulberry(plan.seed ^ 0xA5A5A5A5),
    audio: mulberry(plan.seed ^ 0x51ED270B),
  };
}

export function firstSpawns(key, n = 200) {
  const run = createRun(key);
  return { plan: run.plan, events: run.pull({ count: n }) };
}

export function projectEvent(it) {
  if (!it) return null;
  if (it.k === 'g') return { k: 'g', at: it.at, style: it.style, L: it.L.op + it.L.v, R: it.R.op + it.R.v };
  if (it.k === 'z') return { k: 'z', type: it.type, at: it.at, x: it.x, hp: it.hp, seg: it.seg, bo: it.bo };
  if (it.k === 'boss') return { k: 'boss', at: it.at, wave: it.wave, hp: it.hp };
  return { k: it.k, at: it.at, x: it.x, hp: it.hp, pick: it.pick || '', dmg: it.dmg || 0 };
}

export function spawnSignature(events) {
  return JSON.stringify(events.map(projectEvent));
}

function memoryStore() {
  const m = {};
  return {
    getItem: k => Object.prototype.hasOwnProperty.call(m, k) ? m[k] : null,
    setItem: (k, v) => { m[k] = String(v); },
  };
}

function defaultStore() {
  try {
    if (typeof localStorage !== 'undefined') return localStorage;
  } catch (e) { /* private mode */ }
  return memoryStore();
}

export function blankDaily() {
  return { v: 1, days: {}, trim: false, streak: 0, coinDay: '', coinSpent: 0 };
}

function normalize(raw) {
  const base = blankDaily();
  if (!raw || typeof raw !== 'object') return base;
  base.trim = !!raw.trim;
  base.streak = Math.max(0, raw.streak | 0);
  base.coinDay = typeof raw.coinDay === 'string' ? raw.coinDay : '';
  base.coinSpent = Math.max(0, raw.coinSpent | 0);
  if (raw.days && typeof raw.days === 'object') {
    for (const [k, day] of Object.entries(raw.days)) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(k) || !day || typeof day !== 'object') continue;
      base.days[k] = {
        used: !!day.used,
        scored: !!day.scored,
        score: Math.max(0, day.score | 0),
        wave: Math.max(0, day.wave | 0),
        dist: Math.max(0, day.dist | 0),
      };
    }
  }
  return base;
}

export function loadDaily(storage) {
  const s = storage || defaultStore();
  try { return normalize(JSON.parse(s.getItem(DAILY_KEY) || 'null')); }
  catch (e) { return blankDaily(); }
}

export function saveDaily(state, storage) {
  const s = storage || defaultStore();
  try { s.setItem(DAILY_KEY, JSON.stringify(state)); } catch (e) {}
  return state;
}

export function beginAttempt(state, key) {
  const day = state.days[key];
  if (day && day.used) return { practice: true };
  state.days[key] = { used: true, scored: false, score: 0, wave: 0, dist: 0 };
  return { practice: false };
}

export function currentStreak(state, key) {
  let cursor = state.days[key] && state.days[key].scored ? key : prevLondonKey(key);
  let n = 0;
  while (state.days[cursor] && state.days[cursor].scored) {
    n++;
    cursor = prevLondonKey(cursor);
    if (n > 5000) break;
  }
  return n;
}

export function commitScored(state, key, result) {
  const day = state.days[key];
  if (!day || !day.used || day.scored) return { ok: false, streak: currentStreak(state, key), trim: !!state.trim };
  day.scored = true;
  day.score = Math.max(0, result.score | 0);
  day.wave = Math.max(0, result.wave | 0);
  day.dist = Math.max(0, Math.floor(result.dist || 0));
  const streak = currentStreak(state, key);
  state.streak = streak;
  if (streak >= STREAK_TRIM) state.trim = true;
  return { ok: true, streak, trim: !!state.trim };
}

export function coinRoom(state, key, level) {
  const cap = 80 + (level | 0) * 22;
  const spent = state.coinDay === key ? (state.coinSpent | 0) : 0;
  return Math.max(0, Math.min(cap, cap * 3 - spent));
}

export function noteCoins(state, key, amount) {
  const n = Math.max(0, amount | 0);
  if (state.coinDay !== key) { state.coinDay = key; state.coinSpent = 0; }
  state.coinSpent += n;
  return state.coinSpent;
}
