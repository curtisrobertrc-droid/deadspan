// Tiny WebAudio synth — no audio files. SFX and a short music loop share one context.
let ctx = null, master = null, sfxBus = null, musicBus = null;
let userOn = true, adMuted = false, sfxVol = 0.8, musicVol = 0.45;
let musicTimer = null, bar = 0;

function clamp01(v) { v = +v; return v < 0 ? 0 : v > 1 ? 1 : v; }

function applyGains() {
  if (!master || !ctx) return;
  const now = ctx.currentTime;
  master.gain.setTargetAtTime(adMuted ? 0 : 1, now, 0.015);
  sfxBus.gain.setTargetAtTime(userOn ? 0.25 * sfxVol : 0, now, 0.015);
  musicBus.gain.setTargetAtTime(userOn ? 0.2 * musicVol : 0, now, 0.03);
}

export function setSound(v) { userOn = !!v; applyGains(); if (userOn && musicVol > 0.001) startMusic(); }
export function setSfxVolume(v) { sfxVol = clamp01(v); applyGains(); }
export function setMusicVolume(v) { musicVol = clamp01(v); applyGains(); if (userOn && musicVol > 0.001) startMusic(); }
export function setAdMute(m) { adMuted = !!m; applyGains(); }

function ac() {
  if (!ctx) {
    try {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      master = ctx.createGain(); master.gain.value = adMuted ? 0 : 1; master.connect(ctx.destination);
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
  if (!userOn || sfxVol <= 0.001 || adMuted) return;
  const c = ac(); if (!c) return;
  const t = c.currentTime; if (last[name] && t - last[name] < gap / 1000) return; last[name] = t;
  const o = c.createOscillator(), g = c.createGain();
  o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g); g.connect(sfxBus); o.start(t); o.stop(t + dur + 0.02);
}
function noise(name, dur, vol = 0.4, gap = 60) {
  if (!userOn || sfxVol <= 0.001 || adMuted) return;
  const c = ac(); if (!c) return;
  const t = c.currentTime; if (last[name] && t - last[name] < gap / 1000) return; last[name] = t;
  const b = c.createBuffer(1, Math.floor(c.sampleRate * dur), c.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 2;
  const s = c.createBufferSource(), g = c.createGain(), f = c.createBiquadFilter();
  f.type = 'lowpass'; f.frequency.value = 900; s.buffer = b; g.gain.value = vol;
  s.connect(f); f.connect(g); g.connect(sfxBus); s.start(t);
}

// Quiet minor pulse. Scheduled a bar ahead; skipped while muted, ad-muted, or the tab is hidden.
const SCALE = [220, 261.63, 311.13, 349.23, 392, 466.16];
function musicNote(t, f, dur, vol, type) {
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t + 0.04);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(musicBus); o.start(t); o.stop(t + dur + 0.03);
}
function scheduleBar() {
  if (!ctx || !userOn || adMuted || musicVol <= 0.001 || document.hidden) return;
  const t = ctx.currentTime + 0.06;
  musicNote(t, 55, 1.35, 0.22, 'sine');
  musicNote(t, SCALE[bar % SCALE.length], 0.32, 0.11, 'triangle');
  musicNote(t + 0.46, SCALE[(bar + 2) % SCALE.length], 0.32, 0.08, 'triangle');
  musicNote(t + 0.92, SCALE[(bar + 3) % SCALE.length] / 2, 0.4, 0.07, 'sine');
  bar++;
}
export function startMusic() {
  if (musicTimer || musicVol <= 0.001) return;
  if (!ac()) return;
  const loop = () => { scheduleBar(); musicTimer = setTimeout(loop, 1400); };
  loop();
}

export const SFX = {
  shoot: () => tone('shoot', 900, 300, 0.05, 'square', 0.05, 70),
  hit: () => tone('hit', 300, 120, 0.06, 'triangle', 0.12, 35),
  tick: () => tone('tick', 1400, 1100, 0.03, 'triangle', 0.07, 45),
  kill: () => tone('kill', 220, 60, 0.12, 'sawtooth', 0.12, 45),
  gateGood: () => { tone('g1', 520, 1040, 0.15, 'triangle', 0.3, 0); setTimeout(() => tone('g2', 780, 1560, 0.15, 'triangle', 0.25, 0), 70); },
  gateBad: () => tone('gb', 300, 90, 0.3, 'sawtooth', 0.25, 0),
  boom: () => noise('boom', 0.45, 0.6, 80),
  bite: () => tone('bite', 160, 50, 0.15, 'sawtooth', 0.3, 60),
  power: () => { tone('p1', 400, 800, 0.1, 'square', 0.2, 0); setTimeout(() => tone('p2', 600, 1200, 0.12, 'square', 0.2, 0), 90); },
  coin: () => tone('coin', 1200, 1800, 0.08, 'square', 0.12, 50),
  win: () => [0, 120, 240, 400].forEach((d, i) => setTimeout(() => tone('w' + i, [523, 659, 784, 1046][i], [523, 659, 784, 1046][i] * 1.01, 0.22, 'triangle', 0.3, 0), d)),
  lose: () => [0, 180, 360].forEach((d, i) => setTimeout(() => tone('l' + i, [330, 262, 196][i], [320, 250, 150][i], 0.3, 'sawtooth', 0.2, 0), d)),
};
