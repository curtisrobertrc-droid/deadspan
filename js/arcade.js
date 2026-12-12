// Shared Deadspan Arcade leaderboard client.
// Nicknames are chosen from word lists only — there is no free-text field.
// A failed request never throws into gameplay and nothing is queued for later.
import { ARCADE_API } from './config.js';
import { takeRank } from './challenge.js?v1';

const KEY = 'deadspan_arcade_profile_v1';
export const AVATARS = ['🪖', '🌉', '🦅', '🦊', '🐻', '🌙', '⭐', '🎯'];

// Used when /api/nickname-words cannot be reached. Same adjective + noun shape.
export const FALLBACK_WORDS = {
  adjectives: ['Swift', 'Brave', 'Calm', 'Bright', 'Lucky', 'Bold', 'Quiet', 'Merry', 'Fuzzy', 'Mighty', 'Gentle', 'Cosmic', 'Golden', 'Tiny', 'Happy', 'Noble', 'Rapid', 'Sunny', 'Steady', 'Wild', 'Clever', 'Jolly', 'Silent', 'Proud'],
  nouns: ['Raven', 'Bridge', 'Comet', 'Badger', 'Pilot', 'Lantern', 'Falcon', 'River', 'Scout', 'Maple', 'Rocket', 'Pebble', 'Otter', 'Beacon', 'Cinder', 'Harbor', 'Sparrow', 'Moose', 'Quartz', 'Willow', 'Nimbus', 'Anchor', 'Fox', 'Drift'],
};

const WORD_OK = /^[\p{L}\p{N}][\p{L}\p{N} '’-]{0,31}$/u;
let wordBank = null;

function api(path) {
  return String(ARCADE_API || '').replace(/\/$/, '') + path;
}

function fetchTimeout(url, opts, ms) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  return fetch(url, Object.assign({}, opts, { signal: ctrl.signal })).finally(() => clearTimeout(t));
}

async function readJson(r) {
  try { return await r.json(); } catch (e) { return null; }
}

function asWords(v) {
  if (!Array.isArray(v)) return [];
  const out = [];
  for (const item of v) {
    const s = typeof item === 'string' ? item.trim() : (item && typeof item === 'object' ? String(item.word || item.text || '').trim() : '');
    if (s && WORD_OK.test(s)) out.push(s);
  }
  return [...new Set(out)];
}

export function parseWords(data) {
  if (!data || typeof data !== 'object') return null;
  let src = data.words && typeof data.words === 'object' && !Array.isArray(data.words) ? data.words : data;
  let adj = asWords(src.adjectives || src.adjective || src.adj);
  let noun = asWords(src.nouns || src.noun);
  if ((!adj.length || !noun.length) && Array.isArray(data.lists)) {
    for (const list of data.lists) {
      if (!list || typeof list !== 'object') continue;
      const name = String(list.name || list.id || '').toLowerCase();
      const words = asWords(list.words || list.items);
      if (/adj/.test(name)) adj = words;
      else if (/noun/.test(name)) noun = words;
    }
  }
  if (adj.length < 2 || noun.length < 2) return null;
  return { adjectives: adj, nouns: noun, source: 'remote' };
}

export function currentWords() {
  return wordBank || { adjectives: FALLBACK_WORDS.adjectives.slice(), nouns: FALLBACK_WORDS.nouns.slice(), source: 'fallback' };
}

function blankProfile() {
  return {
    adj: '', noun: '', avatar: AVATARS[0],
    campaign: { all: 0, week: 0, wk: '' },
    endless: { all: 0, week: 0, wk: '' },
    bestAll: 0, bestWeek: 0, bestWk: '',
  };
}

export function loadProfile() {
  let p = null;
  try { p = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { p = null; }
  const base = blankProfile();
  if (!p || typeof p !== 'object') return base;
  p.campaign = Object.assign({}, base.campaign, p.campaign);
  p.endless = Object.assign({}, base.endless, p.endless);
  if (!AVATARS.includes(p.avatar)) p.avatar = AVATARS[0];
  p.bestAll = Math.max(0, p.bestAll | 0);
  p.bestWeek = Math.max(0, p.bestWeek | 0);
  p.bestWk = typeof p.bestWk === 'string' ? p.bestWk : '';
  p.adj = typeof p.adj === 'string' ? p.adj : '';
  p.noun = typeof p.noun === 'string' ? p.noun : '';
  return p;
}

export function saveProfile(p) {
  try { localStorage.setItem(KEY, JSON.stringify(p)); } catch (e) {}
}

function pick(list) { return list[Math.floor(Math.random() * list.length)]; }

// Keeps the saved pair only when both words are still in the active lists.
export function ensureNickname() {
  const w = currentWords();
  const p = loadProfile();
  let changed = false;
  if (!w.adjectives.includes(p.adj)) { p.adj = pick(w.adjectives); changed = true; }
  if (!w.nouns.includes(p.noun)) { p.noun = pick(w.nouns); changed = true; }
  if (!AVATARS.includes(p.avatar)) { p.avatar = AVATARS[0]; changed = true; }
  if (changed) saveProfile(p);
  return p;
}

export function nicknameOf(p = loadProfile()) {
  return `${p.adj} ${p.noun}`.trim();
}

export async function loadWordBank() {
  try {
    const r = await fetchTimeout(api('/api/nickname-words'), {}, 4000);
    if (r && r.ok) {
      const parsed = parseWords(await readJson(r));
      if (parsed) wordBank = parsed;
    }
  } catch (e) { /* offline: keep the built-in lists */ }
  if (!wordBank) wordBank = { adjectives: FALLBACK_WORDS.adjectives.slice(), nouns: FALLBACK_WORDS.nouns.slice(), source: 'fallback' };
  return ensureNickname();
}

export function isoWeek(d = new Date()) {
  const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const day = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - day);
  const y0 = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  const w = Math.ceil(((t - y0) / 864e5 + 1) / 7);
  return t.getUTCFullYear() + '-W' + String(w).padStart(2, '0');
}

// Same integer the in-game records already use: level (or wave) in the high digits, points in the low four.
export function scoreOf(r) {
  if (!r) return 0;
  if (r.endless) {
    const wave = Math.max(0, r.wave | 0);
    const dist = Math.min(9999, Math.max(0, Math.floor((+r.dist || 0) / 10)));
    return wave * 10000 + dist;
  }
  const L = r.L | 0;
  const cleared = r.win ? L : Math.max(0, L - 1);
  const pts = Math.min(9999, Math.max(0, (r.kills | 0) * 3 + (r.peak | 0)));
  return cleared * 10000 + pts;
}

export function fmtScore(n) {
  const v = Math.floor(Number(n) || 0);
  try { return v.toLocaleString('en-US'); } catch (e) { return String(v); }
}

export function recordLocal(mode, score) {
  const s = Math.round(Number(score) || 0);
  const p = loadProfile();
  const key = mode === 'endless' ? 'endless' : 'campaign';
  const b = p[key];
  const wk = isoWeek();
  if (b.wk !== wk) { b.wk = wk; b.week = 0; }
  if (p.bestWk !== wk) { p.bestWk = wk; p.bestWeek = 0; }
  const isBest = s > 0 && s > (b.all || 0);
  if (s > (b.all || 0)) b.all = s;
  if (s > (b.week || 0)) b.week = s;
  if (s > (p.bestAll || 0)) p.bestAll = s;
  if (s > (p.bestWeek || 0)) p.bestWeek = s;
  saveProfile(p);
  return { isBest, all: b.all || 0, week: b.week || 0, profile: p };
}

function hostOf(url) {
  try { return new URL(url, 'https://local.invalid').hostname.toLowerCase(); } catch (e) { return ''; }
}
function isItch(host) { return /(^|\.)itch\.(io|zone)$/.test(host); }
function isY8(host) { return /(^|\.)y8\.com$/.test(host); }
function arcadeHost(s) { return /deadspan-arcade/i.test(s || ''); }

function envOf(env) {
  return {
    host: (env && env.host != null ? env.host : location.hostname).toLowerCase(),
    search: env && env.search != null ? env.search : location.search,
    referrer: env && env.referrer != null ? env.referrer : (typeof document !== 'undefined' ? document.referrer : ''),
    framed: env && env.framed != null ? env.framed : (typeof window !== 'undefined' && window.parent !== window),
    tg: env && Object.prototype.hasOwnProperty.call(env, 'tg') ? env.tg : (typeof window !== 'undefined' && window.Telegram && window.Telegram.WebApp),
    parentHref: env && env.parentHref != null ? env.parentHref : parentHref(),
  };
}
function parentHref() {
  if (typeof window === 'undefined' || window.parent === window) return '';
  try { return window.parent.location.href || ''; } catch (e) { return ''; }
}
function telegramOn(tg) {
  if (!tg) return false;
  if (typeof tg.initData === 'string' && tg.initData.length > 0) return true;
  try { if (tg.initDataUnsafe && tg.initDataUnsafe.user) return true; } catch (e) {}
  return false;
}

// True when this page should behave as the arcade embed (hide invite + watch-ad buttons).
export function isArcadeContext(env) {
  const e = envOf(env);
  if (new URLSearchParams(e.search).get('arcade') === '1') return true;
  if (arcadeHost(e.referrer) || arcadeHost(e.parentHref)) return true;
  return false;
}

export function detectPlatform(env) {
  const e = envOf(env);
  if (isArcadeContext(e)) return 'arcade';
  if (telegramOn(e.tg)) return 'telegram';
  const refHost = hostOf(e.referrer);
  if (isItch(e.host) || isItch(refHost)) return 'itch';
  if (isY8(e.host) || isY8(refHost)) return 'y8';
  return 'web';
}

export async function fetchScores(period, limit = 20, date) {
  const per = period === 'all' ? 'all' : period === 'day' ? 'day' : 'week';
  const cap = Math.min(50, Math.max(1, limit | 0));
  let path = `/api/scores?game=deadspan&period=${per}&limit=${cap}`;
  if (per === 'day') {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date || ''))) return null;
    path += `&date=${date}`;
  }
  try {
    const r = await fetchTimeout(api(path), {}, 4000);
    if (!r || !r.ok) return null;
    const data = await readJson(r);
    if (!data || !Array.isArray(data.entries)) return null;
    return { entries: data.entries.slice(0, cap), weekKey: data.weekKey || '', period: data.period || per, date: data.date || '' };
  } catch (e) { return null; }
}

// Fire once. No retry queue — a dead network must not affect the next run.
export async function submitScore({ score, runMs, period, date }) {
  const s = Math.round(Number(score));
  if (!Number.isFinite(s) || s <= 0) return { ok: false, reason: 'score' };
  const p = ensureNickname();
  const nickname = nicknameOf(p);
  if (!nickname) return { ok: false, reason: 'nick' };
  const body = {
    game: 'deadspan',
    nickname,
    score: s,
    platform: detectPlatform(),
    runMs: Math.max(0, Math.round(Number(runMs) || 0)),
  };
  if (p.avatar) body.avatar = p.avatar;
  if (period === 'day' && /^\d{4}-\d{2}-\d{2}$/.test(String(date || ''))) {
    body.period = 'day';
    body.date = String(date);
  }
  try {
    const r = await fetchTimeout(api('/api/scores'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }, 4000);
    if (!r || !r.ok) return { ok: false, reason: 'http' };
    const data = await readJson(r);
    const rank = takeRank(data);
    return rank ? { ok: true, rank } : { ok: true };
  } catch (e) { return { ok: false, reason: 'offline' }; }
}

export function notifyParent(score) {
  if (typeof window === 'undefined' || window.parent === window) return false;
  if (!isArcadeContext()) return false;
  const s = Math.round(Number(score));
  if (!Number.isFinite(s)) return false;
  try { window.parent.postMessage({ type: 'deadspan-arcade:score', score: s }, '*'); return true; }
  catch (e) { return false; }
}
