// First-run coach. A seen flag lives in localStorage under its own key.
// Daily runs and challenge-link runs never start it, and it never writes a score.
export const COACH_SEEN_KEY = 'deadspan.coach.seen';

const SCALE = 0.03;
const ROAD_L = 48, ROAD_R = 352, ROAD_C = 200;
const ROAD_W = (ROAD_R - ROAD_L) * SCALE;
const HALF = ROAD_C - ROAD_L;

const STEP1_SEC = 3.25;
const STEP3_SEC = 5.4;
const memory = new Map();

function memoryStore() {
  return {
    getItem: k => memory.has(k) ? memory.get(k) : null,
    setItem: (k, v) => { memory.set(k, String(v)); },
  };
}

// Prefer the given store, then localStorage, then an in-memory map. Never throws.
export function openCoachStore(storage) {
  if (storage) return storage;
  try {
    if (typeof localStorage === 'undefined') return memoryStore();
    const probe = '__deadspan_coach_probe__';
    localStorage.setItem(probe, '1');
    localStorage.removeItem(probe);
    return localStorage;
  } catch (e) {
    return memoryStore();
  }
}

export function readSeen(storage) {
  try {
    return openCoachStore(storage).getItem(COACH_SEEN_KEY) === '1';
  } catch (e) {
    return false;
  }
}

export function writeSeen(storage) {
  try {
    openCoachStore(storage).setItem(COACH_SEEN_KEY, '1');
    return true;
  } catch (e) {
    try { memoryStore().setItem(COACH_SEEN_KEY, '1'); } catch (e2) {}
    return false;
  }
}

// The automatic coach is the first normal campaign run only.
// A menu replay can show it again, still never on daily or a challenge link.
export function shouldShowCoach({ seen = false, mode = 'campaign', challenge = false, replay = false } = {}) {
  if (mode !== 'campaign') return false;
  if (challenge) return false;
  if (replay) return true;
  return !seen;
}

export function gateWorth(op, squad) {
  const s = Math.max(1, Number(squad) || 1);
  if (!op || typeof op !== 'object') return -Infinity;
  const v = Number(op.v) || 0;
  if (op.op === '+') return s + v;
  if (op.op === 'x' || op.op === '×') return s * v;
  if (op.op === '↑') return s + v + Math.ceil(s * 0.15);
  if (op.op === '-') return s - v;
  if (op.op === '÷' || op.op === '/') return v ? s / v : s;
  return s;
}

export function biggerSide(gate, squad = 1) {
  if (!gate) return 'R';
  return gateWorth(gate.R, squad) >= gateWorth(gate.L, squad) ? 'R' : 'L';
}

// The opening pair becomes an obvious choice. Later gates, crowds and the seed stay as they were.
export function applyCoachGates(items) {
  if (!Array.isArray(items)) return false;
  const g = items.find(it => it && it.k === 'g' && !it.dead && !it.done);
  if (!g) return false;
  g.L = { op: '+', v: 2 };
  g.R = { op: '+', v: 10 };
  g.hitL = 0;
  g.hitR = 0;
  g.flashL = 0;
  g.flashR = 0;
  return true;
}

export function firstOpenGate(items) {
  if (!Array.isArray(items)) return null;
  return items.find(it => it && it.k === 'g' && !it.dead && !it.done) || null;
}

function gateWorld(gate, side, dist) {
  const z = -((gate.at || 0) - dist) * SCALE;
  const gx = side === 'L' ? -ROAD_W * 0.25 : ROAD_W * 0.25;
  const gh = (gate.style === 'pylon' ? 3.5 : 3.15) * 0.48;
  return { x: gx, y: gh, z };
}

function screenOfGate(game, gate, side) {
  if (!game || !gate) return null;
  const view = game.view;
  if (view && typeof view.projectPoint === 'function') {
    const w = gateWorld(gate, side, game.dist || 0);
    const p = view.projectPoint(w.x, w.y, w.z);
    if (!p || p.behind) return null;
    return p;
  }
  if (typeof game.P !== 'function' || typeof game.sy !== 'function' || !game.cv) return null;
  const cx = (side === 'L' ? ROAD_L : ROAD_C) + HALF / 2;
  game.P(cx, game.sy(gate.at));
  const rect = game.cv.getBoundingClientRect();
  const H = game.H || 720;
  return {
    x: rect.left + (game._x / 400) * rect.width,
    y: rect.top + (game._y / H) * rect.height,
    behind: false,
  };
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(x, y, w, h, r);
  else ctx.rect(x, y, w, h);
}

function drawHand(ctx, x, y, alpha, scale, rot) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot || 0);
  ctx.scale(scale, scale);
  ctx.globalAlpha = alpha;
  ctx.lineJoin = 'round';
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#0a0f18';
  ctx.fillStyle = 'rgba(8, 16, 28, 0.28)';
  ctx.beginPath();
  ctx.ellipse(2, 28, 22, 7, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = alpha > 0.7 ? '#f7fbff' : 'rgba(247,251,255,0.96)';
  ctx.strokeStyle = '#10141c';
  ctx.lineWidth = 3.5;
  // Fingers, back of the hand toward the player, so a sideways drag reads at a glance.
  const fingers = [[-20, -46, 12, 28], [-6, -52, 12, 32], [8, -50, 12, 30], [20, -42, 11, 24]];
  for (const [fx, fy, fw, fh] of fingers) {
    roundRect(ctx, fx, fy, fw, fh, 7);
    ctx.fill();
    ctx.stroke();
  }
  roundRect(ctx, -26, -24, 58, 46, 18);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.45)';
  roundRect(ctx, -16, -16, 36, 10, 5);
  ctx.fill();
  // Thumb on the left, wrist below. Both stay blunt so the hand is not a pointer.
  ctx.fillStyle = alpha > 0.7 ? '#f7fbff' : 'rgba(247,251,255,0.96)';
  ctx.beginPath();
  ctx.ellipse(-30, 6, 11, 16, -0.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  roundRect(ctx, -16, 16, 36, 16, 8);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function drawArrow(ctx, x1, y1, x2, y2, time) {
  const dx = x2 - x1, dy = y2 - y1;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len, uy = dy / len;
  const bob = Math.sin(time * 5) * 5;
  const endX = x2 - ux * 28;
  const endY = y2 - uy * 28;
  const startX = x1 + ux * 8;
  const startY = y1 + uy * 8 + bob;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#0a0f18';
  ctx.lineWidth = 12;
  ctx.beginPath();
  ctx.moveTo(startX, startY);
  ctx.lineTo(endX, endY);
  ctx.stroke();
  const grad = ctx.createLinearGradient(startX, startY, endX, endY);
  grad.addColorStop(0, '#fff1a8');
  grad.addColorStop(1, '#f0b429');
  ctx.strokeStyle = grad;
  ctx.lineWidth = 6;
  ctx.stroke();
  const ang = Math.atan2(endY - startY, endX - startX);
  ctx.translate(endX, endY);
  ctx.rotate(ang);
  ctx.beginPath();
  ctx.moveTo(18, 0);
  ctx.lineTo(-12, 13);
  ctx.lineTo(-4, 0);
  ctx.lineTo(-12, -13);
  ctx.closePath();
  ctx.fillStyle = '#ffd36b';
  ctx.strokeStyle = '#0a0f18';
  ctx.lineWidth = 3;
  ctx.fill();
  ctx.stroke();
  ctx.restore();
  const u = (time * 0.9) % 1;
  ctx.save();
  ctx.beginPath();
  ctx.arc(x2, y2, 16 + u * 26, 0, Math.PI * 2);
  ctx.strokeStyle = `rgba(255, 211, 107, ${0.85 * (1 - u)})`;
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(x2, y2, 10, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255, 211, 107, 0.22)';
  ctx.fill();
  ctx.restore();
}

function drawFakeGates(ctx, w, h) {
  const y = h * 0.36;
  const panels = [
    { x: w * 0.30, label: '+2', hot: false },
    { x: w * 0.70, label: '+10', hot: true },
  ];
  for (const p of panels) {
    ctx.save();
    ctx.translate(p.x, y);
    ctx.fillStyle = p.hot ? 'rgba(56, 182, 255, 0.28)' : 'rgba(56, 140, 200, 0.16)';
    ctx.strokeStyle = p.hot ? '#ffd36b' : '#7ec8e8';
    ctx.lineWidth = p.hot ? 4 : 3;
    roundRect(ctx, -52, -36, 104, 72, 12);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.font = '900 28px Outfit, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#0a0f18';
    ctx.strokeText(p.label, 0, 2);
    ctx.fillText(p.label, 0, 2);
    ctx.restore();
  }
  return { x: w * 0.70, y };
}

const COPY = {
  hand: ['Drag to steer', 'Slide left or right. Your squad follows and fires on its own.'],
  gate: ['Pick the bigger gate', 'Run through the higher number.'],
  tip: ['Shoot and smash', 'Shoot gates to raise their numbers. Smash crates for weapons.'],
};

export function createCoach(getGame) {
  const root = typeof document !== 'undefined' ? document.getElementById('coach') : null;
  if (!root) {
    return { begin() {}, preview() {}, dismiss() {}, tick() {}, running: false };
  }
  const fx = document.getElementById('coachFx');
  const title = document.getElementById('coachTitle');
  const body = document.getElementById('coachBody');
  const aim = document.getElementById('coachAim');
  const card = document.getElementById('coachCard');
  const ctx = fx.getContext('2d');
  let running = false;
  let preview = false;
  let step = '';
  let stepT = 0;
  let stepClock = 0;
  let opening = null;
  let lastTarget = null;
  let raf = 0;
  const reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = fx.clientWidth || window.innerWidth;
    const h = fx.clientHeight || window.innerHeight;
    fx.width = Math.max(1, Math.round(w * dpr));
    fx.height = Math.max(1, Math.round(h * dpr));
    fx._dpr = dpr;
  }

  function setStep(next) {
    step = next;
    stepT = 0;
    lastTarget = null;
    root.dataset.step = next;
    document.body.dataset.coachStep = next;
    const copy = COPY[next] || COPY.hand;
    if (title) title.textContent = copy[0];
    if (body) body.textContent = copy[1];
    const aimText = document.getElementById('coachAimText');
    if (aimText) aimText.textContent = 'Pick the bigger gate';
    if (aim) aim.hidden = next !== 'gate';
    if (card) card.hidden = next === 'gate';
  }

  function paceFor(game) {
    if (!running || preview || !game) return;
    if (game.dailyPlan || game.dailyRun) {
      game.coachPace = 1;
      game.coachRun = false;
      return;
    }
    game.coachRun = true;
    game.coachPace = step === 'hand' ? 0.34 : step === 'gate' ? 0.4 : 1;
  }

  function localPoint(pt) {
    const r = fx.getBoundingClientRect();
    return { x: pt.x - r.left, y: pt.y - r.top };
  }

  function paint(now) {
    if (!running) return;
    resize();
    const dpr = fx._dpr || 1;
    const w = fx.width / dpr;
    const h = fx.height / dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const time = now / 1000;
    if (step === 'hand') paintHand(w, h, time);
    else if (step === 'gate') paintGate(w, h, time);
  }

  function paintHand(w, h, time) {
    const span = Math.min(92, w * 0.22);
    const baseX = w * 0.5;
    const baseY = Math.min(h * 0.78, h - 132);
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 211, 107, 0.35)';
    ctx.lineWidth = 2;
    ctx.setLineDash([5, 7]);
    ctx.beginPath();
    ctx.moveTo(baseX - span, baseY + 36);
    ctx.lineTo(baseX + span, baseY + 36);
    ctx.stroke();
    ctx.restore();
    const phase = reduce ? 0.72 : (time / 1.35) % 1;
    for (let i = 0; i < 4; i++) {
      const u = i / 3;
      const along = Math.abs(u - phase);
      const alpha = i === 3 ? 0.22 : 0.18 + (1 - along) * 0.15;
      drawHand(ctx, baseX + (u - 0.5) * 2 * span, baseY + 8, Math.min(0.55, alpha), 0.92);
    }
    const x = baseX + (phase - 0.5) * 2 * span;
    const rot = reduce ? 0 : Math.sin(time * 4.6) * 0.08;
    drawHand(ctx, x, baseY, 0.96, 1, rot);
  }

  function placeAim(px, py, w, h) {
    if (!aim) return { x: px, y: py + 70 };
    aim.hidden = false;
    const chipW = aim.offsetWidth || 220;
    const chipH = aim.offsetHeight || 64;
    let left = px - chipW * 0.5;
    left = Math.max(10, Math.min(w - chipW - 10, left));
    let top = py + 96;
    if (top + chipH > h - 118) top = Math.max(126, py - chipH - 84);
    aim.style.left = left + 'px';
    aim.style.top = top + 'px';
    return { x: left + chipW * 0.5, y: top < py ? top + chipH - 2 : top + 2 };
  }

  function paintGate(w, h, time) {
    const game = getGame && getGame();
    let target = null;
    if (!preview && game && opening && !opening.done) {
      const side = biggerSide(opening, game.squad || 1);
      const pt = screenOfGate(game, opening, side);
      if (pt) target = localPoint(pt);
      else if (lastTarget) target = lastTarget;
    }
    if (!target) {
      if (preview) {
        const hot = drawFakeGates(ctx, w, h);
        target = { x: hot.x, y: hot.y };
      } else target = { x: w * 0.68, y: h * 0.34 };
    }
    lastTarget = target;
    target.x = Math.max(28, Math.min(w - 28, target.x));
    target.y = Math.max(70, Math.min(h - 40, target.y));
    const from = placeAim(target.x, target.y, w, h);
    if (Math.hypot(target.x - from.x, target.y - from.y) > 24) drawArrow(ctx, from.x, from.y, target.x, target.y, time);
  }

  function frame(now) {
    if (!running) return;
    if (preview) {
      const dt = stepClock ? Math.min(0.05, (now - stepClock) / 1000) : 0;
      stepClock = now;
      advance(dt, null);
    }
    paint(now);
    raf = requestAnimationFrame(frame);
  }

  function advance(dt, game) {
    stepT += dt;
    if (step === 'hand') {
      if (opening && opening.done) { setStep('tip'); return; }
      const moved = game && Math.abs((game.targetX || 200) - 200) > 36;
      if ((moved && stepT > 1.15) || stepT >= STEP1_SEC) setStep('gate');
    } else if (step === 'gate') {
      const passed = !!(opening && opening.done);
      if (passed || stepT > 6.5 || (preview && stepT > 3.4)) setStep('tip');
    } else if (step === 'tip' && stepT >= (preview ? 3.6 : STEP3_SEC)) {
      dismiss();
    }
  }

  function begin() {
    preview = false;
    running = true;
    root.hidden = false;
    root.classList.remove('block');
    const game = getGame && getGame();
    opening = game ? firstOpenGate(game.items) : null;
    writeSeen();
    setStep('hand');
    stepClock = 0;
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(frame);
    paceFor(game);
  }

  function startPreview() {
    const game = getGame && getGame();
    if (game && (game.state === 'play' || game.state === 'paused')) return;
    preview = true;
    opening = null;
    running = true;
    root.hidden = false;
    root.classList.add('block');
    setStep('hand');
    stepClock = 0;
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(frame);
  }

  function dismiss() {
    running = false;
    preview = false;
    opening = null;
    step = '';
    cancelAnimationFrame(raf);
    root.hidden = true;
    root.classList.remove('block');
    root.dataset.step = '';
    document.body.dataset.coachStep = '';
    if (aim) aim.hidden = true;
    if (card) card.hidden = false;
    const game = getGame && getGame();
    if (game) {
      game.coachPace = 1;
      game.coachRun = false;
    }
  }

  function tick(game) {
    if (!running || preview) return;
    if (!game || game.dailyPlan || game.dailyRun) {
      dismiss();
      return;
    }
    paceFor(game);
    const now = performance.now();
    const dt = stepClock ? Math.min(0.05, (now - stepClock) / 1000) : 0.016;
    stepClock = now;
    advance(dt, game);
  }

  for (const id of ['coachSkip', 'coachSkip2']) {
    const btn = document.getElementById(id);
    if (btn) btn.addEventListener('click', e => { e.stopPropagation(); e.preventDefault(); dismiss(); });
  }
  window.addEventListener('resize', () => { if (running) resize(); });

  return {
    begin,
    preview: startPreview,
    dismiss,
    tick,
    get running() { return running; },
    get step() { return step; },
  };
}
