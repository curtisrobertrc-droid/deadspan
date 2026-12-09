// Challenge-a-friend links and the score card.
// Names shown for a challenge come only from the shared leaderboard word lists.
// Nothing here reads or draws free text from another player.

export function clampScore(n) {
  const v = Math.floor(Number(n));
  if (!Number.isFinite(v) || v < 0) return 0;
  return v > 999999999 ? 999999999 : v;
}

export function formatScore(n) {
  return String(clampScore(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

// Exact sentence shared with the score card. Digits only, no player-typed words.
export function challengeText(score) {
  return `I scored ${formatScore(score)} in Deadspan, beat me`;
}

// ch_<score>_<refid>. ref 0 means there is no referrer (web players have no Telegram id).
export function challengeParam(score, refId) {
  const s = clampScore(score);
  const ref = String(refId == null || refId === '' ? '0' : refId);
  const safe = /^\d{1,15}$/.test(ref) ? ref : '0';
  return `ch_${s}_${safe}`;
}

export function parseChallengeParam(p) {
  if (typeof p !== 'string') return null;
  const m = /^ch_(\d{1,9})_(\d{1,15})$/.exec(p.trim());
  if (!m) return null;
  const ref = m[2] === '0' ? '' : m[2];
  return { score: Number(m[1]), ref };
}

// A nickname is safe to show only when it is exactly two words from the loaded lists.
export function isListNickname(name, words) {
  if (!words || !Array.isArray(words.adjectives) || !Array.isArray(words.nouns)) return false;
  if (typeof name !== 'string') return false;
  const parts = name.trim().split(/\s+/);
  if (parts.length !== 2) return false;
  if (parts[0].length > 32 || parts[1].length > 32) return false;
  return words.adjectives.includes(parts[0]) && words.nouns.includes(parts[1]);
}

// One list-nickname for this score, or null when nobody matches or two names tie.
export function uniqueNicknameForScore(entries, score, words) {
  if (!Array.isArray(entries)) return null;
  const want = clampScore(score);
  const names = new Set();
  for (const e of entries) {
    if (!e || typeof e !== 'object') continue;
    if (clampScore(e.score) !== want) continue;
    if (!isListNickname(e.nickname, words)) continue;
    names.add(String(e.nickname).trim());
    if (names.size > 1) return null;
  }
  if (names.size !== 1) return null;
  return [...names][0];
}

export function bannerText(score, name, words) {
  const n = formatScore(score);
  if (name && isListNickname(name, words)) {
    const who = /s$/i.test(name) ? `${name}'` : `${name}'s`;
    return `Beat ${who} score of ${n}`;
  }
  return `Beat this score of ${n}`;
}

// 1-based place on a weekly board, only for our own list nickname. Never reads other fields.
export function rankOnBoard(entries, nickname, words) {
  if (!isListNickname(nickname, words) || !Array.isArray(entries)) return null;
  const want = nickname.trim();
  for (let i = 0; i < entries.length; i++) {
    const e = entries[i];
    if (e && typeof e.nickname === 'string' && e.nickname.trim() === want) return i + 1;
  }
  return null;
}

// Only an https t.me link is shown. Anything else, including an empty flag, stays hidden.
export function channelHref(url) {
  const s = String(url || '').trim();
  if (!/^https:\/\/t\.me\/[A-Za-z0-9_]{3,32}\/?$/.test(s)) return '';
  return s.replace(/\/$/, '');
}

export function takeRank(data) {
  if (!data || typeof data !== 'object') return null;
  const raw = [data.weekRank, data.rank, data.me && data.me.rank, data.entry && data.entry.rank, data.you && data.you.rank];
  for (const c of raw) {
    const n = typeof c === 'string' && /^\d{1,7}$/.test(c) ? Number(c) : c;
    if (typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= 1000000) return n;
  }
  return null;
}

const CARD_W = 640;
const CARD_H = 360;

function roundRect(g, x, y, w, h, r) {
  const rad = Math.max(0, Math.min(r, w / 2, h / 2));
  g.beginPath();
  g.moveTo(x + rad, y);
  g.arcTo(x + w, y, x + w, y + h, rad);
  g.arcTo(x + w, y + h, x, y + h, rad);
  g.arcTo(x, y + h, x, y, rad);
  g.arcTo(x, y, x + w, y, rad);
  g.closePath();
}

// Procedural mark in the same shapes as assets/icon.svg, so the card never depends on a font file.
function drawMark(g, x, y, s) {
  g.save();
  g.translate(x, y);
  roundRect(g, 0, 0, s, s, s * 0.22);
  g.fillStyle = '#14121c';
  g.fill();
  g.fillStyle = '#5c6370';
  g.fillRect(s * 0.22, 0, s * 0.56, s);
  g.fillStyle = '#8a8a92';
  g.fillRect(s * 0.46, s * 0.08, s * 0.08, s * 0.22);
  g.fillRect(s * 0.46, s * 0.4, s * 0.08, s * 0.2);
  g.beginPath();
  g.arc(s * 0.5, s * 0.78, s * 0.16, 0, Math.PI * 2);
  g.fillStyle = '#f1c27d';
  g.fill();
  g.beginPath();
  g.arc(s * 0.5, s * 0.78, s * 0.16, 0, Math.PI, false);
  g.fillStyle = '#3c5a2c';
  g.fill();
  g.beginPath();
  g.arc(s * 0.5, s * 0.26, s * 0.16, 0, Math.PI * 2);
  g.fillStyle = '#7fb069';
  g.fill();
  g.fillStyle = '#ff2222';
  g.fillRect(s * 0.4, s * 0.2, s * 0.07, s * 0.07);
  g.fillRect(s * 0.53, s * 0.2, s * 0.07, s * 0.07);
  g.restore();
}

export function drawScoreCard(canvas, info) {
  const score = clampScore(info && info.score);
  const best = Math.max(score, clampScore(info && info.best));
  const rank = info && Number.isInteger(info.rank) && info.rank >= 1 && info.rank <= 1000000 ? info.rank : null;
  canvas.width = CARD_W;
  canvas.height = CARD_H;
  const g = canvas.getContext('2d');
  const sky = g.createLinearGradient(0, 0, 0, CARD_H);
  sky.addColorStop(0, '#1d4f80');
  sky.addColorStop(0.55, '#143455');
  sky.addColorStop(1, '#0c1a2e');
  g.fillStyle = sky;
  g.fillRect(0, 0, CARD_W, CARD_H);
  g.fillStyle = '#8be04e';
  g.fillRect(0, 0, CARD_W, 10);

  drawMark(g, 36, 28, 78);
  g.textAlign = 'left';
  g.textBaseline = 'alphabetic';
  g.font = '900 54px system-ui, Segoe UI, sans-serif';
  g.fillStyle = '#ffffff';
  g.fillText('DEAD', 132, 78);
  const deadW = g.measureText('DEAD').width;
  g.fillStyle = '#8be04e';
  g.fillText('SPAN', 132 + deadW, 78);
  g.font = '800 16px system-ui, Segoe UI, sans-serif';
  g.fillStyle = '#c5d4ea';
  g.fillText('HOLD THE BRIDGE', 134, 106);

  g.textAlign = 'center';
  g.font = '800 18px system-ui, Segoe UI, sans-serif';
  g.fillStyle = '#9fb4d0';
  g.fillText('SCORE', CARD_W / 2, 158);
  g.font = '900 84px system-ui, Segoe UI, sans-serif';
  g.fillStyle = '#ffd84a';
  g.fillText(formatScore(score), CARD_W / 2, 242);

  const pills = [`BEST  ${formatScore(best)}`];
  if (rank) pills.push(`THIS WEEK  #${rank}`);
  g.font = '800 22px system-ui, Segoe UI, sans-serif';
  const widths = pills.map(t => g.measureText(t).width + 36);
  const gap = 16;
  let x = (CARD_W - widths.reduce((a, b) => a + b, 0) - gap * (pills.length - 1)) / 2;
  pills.forEach((t, i) => {
    const w = widths[i];
    roundRect(g, x, 278, w, 46, 23);
    g.fillStyle = 'rgba(8,16,32,0.72)';
    g.fill();
    g.lineWidth = 2;
    g.strokeStyle = i === 1 ? '#e0a800' : 'rgba(255,255,255,0.18)';
    g.stroke();
    g.fillStyle = i === 1 ? '#ffe7a3' : '#ffffff';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(t, x + w / 2, 302);
    x += w + gap;
  });
  g.textAlign = 'left';
  g.textBaseline = 'alphabetic';
  return { score, best, rank, width: CARD_W, height: CARD_H };
}

export async function scoreCardFile(info) {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  drawScoreCard(canvas, info);
  const blob = await new Promise(res => canvas.toBlob(b => res(b), 'image/png'));
  if (!blob) return null;
  try { return new File([blob], 'deadspan-score.png', { type: 'image/png' }); }
  catch (e) { return null; }
}
