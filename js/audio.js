// Tiny WebAudio synth — no audio files. SFX and a short music loop share one context.
import { audioRandom } from './daily.js?v1';
let ctx = null, master = null, sfxBus = null, musicBus = null;
let userOn = true, adMuted = false, focusMuted = false, sfxVol = 0.8, musicVol = 0.45;
let musicTimer = null, bar = 0;

function clamp01(v) { v = +v; return v < 0 ? 0 : v > 1 ? 1 : v; }

function applyGains() {
  if (!master || !ctx) return;
  const now = ctx.currentTime;
  master.gain.setTargetAtTime((adMuted || focusMuted) ? 0 : 1, now, 0.015);
  sfxBus.gain.setTargetAtTime(userOn ? 0.25 * sfxVol : 0, now, 0.015);
  musicBus.gain.setTargetAtTime(userOn ? 0.2 * musicVol : 0, now, 0.03);
}

export function setSound(v) { userOn = !!v; applyGains(); if (userOn && musicVol > 0.001) startMusic(); }
export function setSfxVolume(v) { sfxVol = clamp01(v); applyGains(); }
export function setMusicVolume(v) { musicVol = clamp01(v); applyGains(); if (userOn && musicVol > 0.001) startMusic(); }
export function setAdMute(m) { adMuted = !!m; applyGains(); }
// Tab hide / iframe blur. Separate from the ad mute so a focus change cannot unmute an ad.
export function setFocusMute(m) { focusMuted = !!m; applyGains(); }

function ac() {
  if (!ctx) {
    try {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      master = ctx.createGain(); master.gain.value = (adMuted || focusMuted) ? 0 : 1; master.connect(ctx.destination);
      sfxBus = ctx.createGain(); sfxBus.gain.value = userOn ? 0.25 * sfxVol : 0; sfxBus.connect(master);
      musicBus = ctx.createGain(); musicBus.gain.value = userOn ? 0.2 * musicVol : 0; musicBus.connect(master);
    } catch (e) { return null; }
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}
export function unlockAudio() { ac(); }

function resumeCtx() { if (ctx && ctx.state === 'suspended') ctx.resume(); }
document.addEventListener('visibilitychange', () => { if (!document.hidden) resumeCtx(); }, { passive: true });
window.addEventListener('focus', resumeCtx);
window.addEventListener('pageshow', resumeCtx);
document.addEventListener('touchend', resumeCtx, { passive: true });
document.addEventListener('pointerdown', () => { unlockAudio(); if (userOn && musicVol > 0.001) startMusic(); }, { passive: true });

const last = {};
function tone(name, f0, f1, dur, type = 'square', vol = 0.3, gap = 40) {
  if (!userOn || sfxVol <= 0.001 || adMuted || focusMuted) return;
  const c = ac(); if (!c) return;
  const t = c.currentTime; if (last[name] && t - last[name] < gap / 1000) return; last[name] = t;
  const o = c.createOscillator(), g = c.createGain();
  o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g); g.connect(sfxBus); o.start(t); o.stop(t + dur + 0.02);
}
function noise(name, dur, vol = 0.4, gap = 60) {
  if (!userOn || sfxVol <= 0.001 || adMuted || focusMuted) return;
  const c = ac(); if (!c) return;
  const t = c.currentTime; if (last[name] && t - last[name] < gap / 1000) return; last[name] = t;
  const b = c.createBuffer(1, Math.floor(c.sampleRate * dur), c.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (audioRandom() * 2 - 1) * (1 - i / d.length) ** 2;
  const s = c.createBufferSource(), g = c.createGain(), f = c.createBiquadFilter();
  f.type = 'lowpass'; f.frequency.value = 900; s.buffer = b; g.gain.value = vol;
  s.connect(f); f.connect(g); g.connect(sfxBus); s.start(t);
}

// Adaptive layers. The drone is always there; pulse, drums and an arp come in as the fight gets hotter.
// Biome shifts the key. Everything is still synthesised — no audio files, no remote fonts of sound.
const SCALES = [
  [220, 261.63, 311.13, 349.23, 392, 466.16],
  [196, 233.08, 261.63, 311.13, 349.23, 392],
  [184.99, 220, 246.94, 293.66, 329.63, 369.99],
  [233.08, 277.18, 311.13, 349.23, 415.3, 466.16],
];
const ROOTS = [55, 49, 46.25, 58.27];
let mood = { intensity: 0.22, biome: 0, boss: false, dash: false, danger: 0, playing: false, slow: false };
let windGain = null, waterGain = null, fireGain = null;

function musicNote(t, f, dur, vol, type) {
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(Math.max(20, f), t);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t + 0.03);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(musicBus); o.start(t); o.stop(t + dur + 0.03);
}
function loopBed(freq) {
  const dur = 1.4;
  const b = ctx.createBuffer(1, Math.floor(ctx.sampleRate * dur), ctx.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = audioRandom() * 2 - 1;
  const s = ctx.createBufferSource(); s.buffer = b; s.loop = true;
  const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = freq;
  const g = ctx.createGain(); g.gain.value = 0;
  s.connect(f); f.connect(g); g.connect(musicBus); s.start();
  return g;
}
function ensureAmbient() {
  if (windGain || !ctx) return;
  windGain = loopBed(680); waterGain = loopBed(380); fireGain = loopBed(1500);
}
export function setMood(m) {
  if (m) mood = m;
  if (!ctx) return;
  ensureAmbient();
  const on = userOn && !adMuted ? musicVol : 0;
  const play = (mood.playing ? 1 : 0.4) * on;
  const now = ctx.currentTime;
  windGain.gain.setTargetAtTime(0.04 * play, now, 0.25);
  const water = (mood.biome === 0 || mood.biome === 2) ? 0.055 : 0.012;
  waterGain.gain.setTargetAtTime(water * play, now, 0.3);
  const fire = mood.biome === 3 ? 0.07 : mood.biome === 1 ? 0.04 : 0.008;
  fireGain.gain.setTargetAtTime(fire * play, now, 0.3);
}
function scheduleStep() {
  if (!ctx || !userOn || adMuted || musicVol <= 0.001 || document.hidden) return;
  const I = Math.max(0, Math.min(1, mood.intensity || 0));
  const scale = SCALES[(mood.biome | 0) % 4];
  const root = ROOTS[(mood.biome | 0) % 4];
  const slow = mood.slow ? 0.75 : 1;
  const t = ctx.currentTime + 0.05;
  musicNote(t, root * (mood.boss ? 0.5 : 1), 1.1, 0.16 * slow, 'sine');
  if (I > 0.18) musicNote(t, root * 2, 0.28, 0.07 * I * slow, 'triangle');
  if (I > 0.38 && bar % 2 === 0) musicNote(t, 130, 0.09, 0.12 * slow, 'sine');
  if (I > 0.48) noise('hat', 0.025, 0.035 * I, 40);
  if (I > 0.55) musicNote(t + 0.16, scale[(bar + (mood.dash ? 2 : 0)) % scale.length], 0.22, 0.07 * slow, 'triangle');
  if (mood.boss || mood.danger > 0.65) musicNote(t, scale[(bar + 5) % scale.length] * 2, 0.45, 0.05 * slow, 'sawtooth');
  if (mood.playing && bar % 2 === 0) noise('step', 0.03, 0.028, 70);
  bar++;
}
export function startMusic() {
  if (musicTimer || musicVol <= 0.001) return;
  if (!ac()) return;
  ensureAmbient();
  const loop = () => {
    scheduleStep();
    const I = mood.intensity || 0;
    const ms = Math.max(240, 460 - I * 150 - (mood.boss ? 40 : 0) - (mood.dash ? 30 : 0));
    musicTimer = setTimeout(loop, ms);
  };
  loop();
}

export const SFX = {
  shoot: () => { tone('shoot', 880, 280, 0.05, 'square', 0.045, 60); noise('shootn', 0.035, 0.06, 40); },
  hit: () => { tone('hit', 320, 110, 0.05, 'triangle', 0.1, 30); noise('hitn', 0.04, 0.07, 28); },
  tick: () => tone('tick', 1400, 1100, 0.03, 'triangle', 0.07, 45),
  kill: () => { tone('kill', 220, 60, 0.12, 'sawtooth', 0.1, 40); noise('killn', 0.08, 0.09, 40); },
  gateGood: () => { tone('g1', 520, 1040, 0.15, 'triangle', 0.3, 0); setTimeout(() => tone('g2', 780, 1560, 0.15, 'triangle', 0.25, 0), 70); },
  gateBad: () => tone('gb', 300, 90, 0.3, 'sawtooth', 0.25, 0),
  boom: () => { noise('boom', 0.45, 0.55, 70); tone('boomm', 90, 36, 0.32, 'sine', 0.18, 70); },
  bite: () => tone('bite', 160, 50, 0.15, 'sawtooth', 0.3, 60),
  power: () => { tone('p1', 400, 800, 0.1, 'square', 0.2, 0); setTimeout(() => tone('p2', 600, 1200, 0.12, 'square', 0.2, 0), 90); },
  coin: () => tone('coin', 1200, 1800, 0.08, 'square', 0.12, 50),
  horde: () => { tone('horde', 98, 48, 0.42, 'sawtooth', 0.16, 250); noise('horden', 0.3, 0.22, 250); },
  boss: () => { tone('boss', 64, 36, 0.55, 'sawtooth', 0.2, 400); setTimeout(() => tone('boss2', 128, 70, 0.28, 'square', 0.1, 0), 140); },
  win: () => [0, 120, 240, 400].forEach((d, i) => setTimeout(() => tone('w' + i, [523, 659, 784, 1046][i], [523, 659, 784, 1046][i] * 1.01, 0.22, 'triangle', 0.3, 0), d)),
  lose: () => [0, 180, 360].forEach((d, i) => setTimeout(() => tone('l' + i, [330, 262, 196][i], [320, 250, 150][i], 0.3, 'sawtooth', 0.2, 0), d)),
};
