// Score-card JPEG for Telegram shareMessage. Drawn from numbers only:
// score, best and an optional weekly rank. No nicknames and no caller-supplied text.

const CARD_W = 640;
const CARD_H = 360;

const FONT = {
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
  C: ['01111', '10000', '10000', '10000', '10000', '10000', '01111'],
  D: ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
  G: ['01110', '10001', '10000', '10111', '10001', '10001', '01110'],
  H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
  I: ['11111', '00100', '00100', '00100', '00100', '00100', '11111'],
  J: ['00111', '00010', '00010', '00010', '10010', '10010', '01100'],
  K: ['10001', '10010', '10100', '11000', '10100', '10010', '10001'],
  L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
  N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
  O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
  Q: ['01110', '10001', '10001', '10001', '10101', '10010', '01101'],
  R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
  T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  U: ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
  V: ['10001', '10001', '10001', '10001', '10001', '01010', '00100'],
  W: ['10001', '10001', '10001', '10101', '10101', '10101', '01010'],
  X: ['10001', '10001', '01010', '00100', '01010', '10001', '10001'],
  Y: ['10001', '10001', '01010', '00100', '00100', '00100', '00100'],
  Z: ['11111', '00001', '00010', '00100', '01000', '10000', '11111'],
  0: ['01110', '10001', '10011', '10101', '11001', '10001', '01110'],
  1: ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  2: ['01110', '10001', '00001', '00010', '00100', '01000', '11111'],
  3: ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
  4: ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  5: ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  6: ['01110', '10000', '10000', '11110', '10001', '10001', '01110'],
  7: ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  8: ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  9: ['01110', '10001', '10001', '01111', '00001', '00001', '01110'],
  '#': ['01010', '01010', '11111', '01010', '11111', '01010', '01010'],
  ',': ['00000', '00000', '00000', '00000', '00110', '00100', '01000'],
  ' ': ['00000', '00000', '00000', '00000', '00000', '00000', '00000'],
};

function group(n) {
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

function intField(v, min, max) {
  if (typeof v === 'string' && /^\d{1,12}$/.test(v)) v = Number(v);
  if (typeof v !== 'number' || !Number.isInteger(v)) return null;
  if (v < min || v > max) return null;
  return v;
}

export function challengeShareSpec(userId, body, origin) {
  const uid = String(userId == null ? '' : userId);
  if (!/^\d{1,15}$/.test(uid)) return null;
  const score = intField(body && body.score, 0, 999999999);
  if (score == null) return null;
  const bestIn = intField(body && body.best, 0, 999999999);
  const best = Math.max(score, bestIn == null ? score : bestIn);
  const rank = intField(body && body.rank, 1, 1000000);
  const text = `I scored ${group(score)} in Deadspan, beat me`;
  const link = `https://t.me/DeadspanGameBot?startapp=ch_${score}_${uid}`;
  const q = new URLSearchParams({ score: String(score), best: String(best) });
  if (rank != null) q.set('rank', String(rank));
  const photo = new URL(`/card.jpg?${q}`, origin).href;
  return { text, link, photo, score, best, rank, width: CARD_W, height: CARD_H };
}

export function cardJpegForQuery(searchParams) {
  const score = intField(searchParams.get('score'), 0, 999999999);
  if (score == null) return null;
  const bestIn = intField(searchParams.get('best'), 0, 999999999);
  const best = Math.max(score, bestIn == null ? score : bestIn);
  const rank = intField(searchParams.get('rank'), 1, 1000000);
  return renderScoreCardJpeg({ score, best, rank });
}

function pix(img, x, y, rgb) {
  if (x < 0 || y < 0 || x >= img.w || y >= img.h) return;
  const i = (y * img.w + x) * 3;
  img.data[i] = rgb[0];
  img.data[i + 1] = rgb[1];
  img.data[i + 2] = rgb[2];
}

function fillRect(img, x, y, w, h, rgb) {
  const x0 = Math.max(0, x | 0);
  const y0 = Math.max(0, y | 0);
  const x1 = Math.min(img.w, (x + w) | 0);
  const y1 = Math.min(img.h, (y + h) | 0);
  for (let yy = y0; yy < y1; yy++) {
    let i = (yy * img.w + x0) * 3;
    for (let xx = x0; xx < x1; xx++) {
      img.data[i++] = rgb[0];
      img.data[i++] = rgb[1];
      img.data[i++] = rgb[2];
    }
  }
}

function fillCircle(img, cx, cy, rad, rgb) {
  const r = rad | 0;
  const r2 = r * r;
  for (let y = -r; y <= r; y++) {
    for (let x = -r; x <= r; x++) if (x * x + y * y <= r2) pix(img, (cx | 0) + x, (cy | 0) + y, rgb);
  }
}

function textWidth(text, scale, gap) {
  return text.length * (5 * scale + gap) - (text.length ? gap : 0);
}

function drawText(img, text, x, y, scale, rgb, gap) {
  const g = gap == null ? scale : gap;
  let cx = x | 0;
  const cy = y | 0;
  for (const ch of String(text)) {
    const rows = FONT[ch] || FONT[' '];
    for (let ry = 0; ry < 7; ry++) {
      const row = rows[ry];
      for (let rx = 0; rx < 5; rx++) {
        if (row[rx] !== '1') continue;
        fillRect(img, cx + rx * scale, cy + ry * scale, scale, scale, rgb);
      }
    }
    cx += 5 * scale + g;
  }
  return cx;
}

function drawMark(img, x, y, s) {
  fillRect(img, x, y, s, s, [20, 18, 28]);
  fillRect(img, x + s * 0.22, y, s * 0.56, s, [92, 99, 112]);
  fillRect(img, x + s * 0.46, y + s * 0.08, s * 0.08, s * 0.2, [138, 138, 146]);
  fillRect(img, x + s * 0.46, y + s * 0.4, s * 0.08, s * 0.18, [138, 138, 146]);
  fillCircle(img, x + s * 0.5, y + s * 0.78, s * 0.13, [241, 194, 125]);
  fillRect(img, x + s * 0.37, y + s * 0.78, s * 0.26, s * 0.13, [60, 90, 44]);
  fillCircle(img, x + s * 0.5, y + s * 0.28, s * 0.14, [127, 176, 105]);
  fillRect(img, x + s * 0.4, y + s * 0.22, s * 0.06, s * 0.06, [255, 34, 34]);
  fillRect(img, x + s * 0.54, y + s * 0.22, s * 0.06, s * 0.06, [255, 34, 34]);
}

export function renderScoreCardJpeg({ score, best, rank }) {
  const s = intField(score, 0, 999999999) || 0;
  const b = Math.max(s, intField(best, 0, 999999999) || 0);
  const rk = intField(rank, 1, 1000000);
  const img = { w: CARD_W, h: CARD_H, data: new Uint8Array(CARD_W * CARD_H * 3) };
  for (let y = 0; y < CARD_H; y++) {
    const t = y / (CARD_H - 1);
    const rgb = [
      (0x1d + (0x0c - 0x1d) * t) | 0,
      (0x4f + (0x1a - 0x4f) * t) | 0,
      (0x80 + (0x2e - 0x80) * t) | 0,
    ];
    fillRect(img, 0, y, CARD_W, 1, rgb);
  }
  fillRect(img, 0, 0, CARD_W, 10, [139, 224, 78]);
  drawMark(img, 36, 28, 78);
  const logoY = 36;
  const logoScale = 6;
  let lx = 132;
  lx = drawText(img, 'DEAD', lx, logoY, logoScale, [255, 255, 255], logoScale);
  drawText(img, 'SPAN', lx, logoY, logoScale, [139, 224, 78], logoScale);
  drawText(img, 'HOLD THE BRIDGE', 134, 96, 2, [197, 212, 234], 2);

  const scoreLabel = 'SCORE';
  drawText(img, scoreLabel, (CARD_W - textWidth(scoreLabel, 3, 3)) / 2, 132, 3, [159, 180, 208], 3);
  const digits = group(s);
  const dw = textWidth(digits, 8, 6);
  drawText(img, digits, (CARD_W - dw) / 2, 162, 8, [255, 216, 74], 6);

  const pills = [`BEST ${group(b)}`];
  if (rk != null) pills.push(`WEEK #${rk}`);
  const scale = 3;
  const gap = 3;
  const padX = 14;
  const widths = pills.map(t => textWidth(t, scale, gap) + padX * 2);
  const between = 18;
  let x = (CARD_W - widths.reduce((a, c) => a + c, 0) - between * (pills.length - 1)) / 2;
  pills.forEach((t, i) => {
    const w = widths[i];
    fillRect(img, x, 268, w, 40, i === 1 ? [58, 42, 12] : [12, 22, 40]);
    fillRect(img, x, 268, w, 3, i === 1 ? [224, 168, 0] : [255, 255, 255]);
    drawText(img, t, x + padX, 278, scale, i === 1 ? [255, 231, 163] : [255, 255, 255], gap);
    x += w + between;
  });
  return encodeJpeg(img.data, CARD_W, CARD_H, 82);
}

// Baseline JPEG, 4:4:4, standard Huffman tables. Enough for a flat UI card.
const ZIGZAG = [
  0, 1, 8, 16, 9, 2, 3, 10, 17, 24, 32, 25, 18, 11, 4, 5,
  12, 19, 26, 33, 40, 48, 41, 34, 27, 20, 13, 6, 7, 14, 21, 28,
  35, 42, 49, 56, 57, 50, 43, 36, 29, 22, 15, 23, 30, 37, 44, 51,
  58, 59, 52, 45, 38, 31, 39, 46, 53, 60, 61, 54, 47, 55, 62, 63,
];

const QY = [
  16, 11, 10, 16, 24, 40, 51, 61, 12, 12, 14, 19, 26, 58, 60, 55,
  14, 13, 16, 24, 40, 57, 69, 56, 14, 17, 22, 29, 51, 87, 80, 62,
  18, 22, 37, 56, 68, 109, 103, 77, 24, 35, 55, 64, 81, 104, 113, 92,
  49, 64, 78, 87, 103, 121, 120, 101, 72, 92, 95, 98, 112, 100, 103, 99,
];
const QC = [
  17, 18, 24, 47, 99, 99, 99, 99, 18, 21, 26, 66, 99, 99, 99, 99,
  24, 26, 56, 99, 99, 99, 99, 99, 47, 66, 99, 99, 99, 99, 99, 99,
  99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99,
  99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99,
];

const DC_L_BITS = [0, 1, 5, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0];
const DC_L_VAL = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
const DC_C_BITS = [0, 3, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0];
const DC_C_VAL = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
const AC_L_BITS = [0, 2, 1, 3, 3, 2, 4, 3, 5, 5, 4, 4, 0, 0, 1, 0x7d];
const AC_L_VAL = [
  0x01, 0x02, 0x03, 0x00, 0x04, 0x11, 0x05, 0x12, 0x21, 0x31, 0x41, 0x06, 0x13, 0x51, 0x61, 0x07,
  0x22, 0x71, 0x14, 0x32, 0x81, 0x91, 0xa1, 0x08, 0x23, 0x42, 0xb1, 0xc1, 0x15, 0x52, 0xd1, 0xf0,
  0x24, 0x33, 0x62, 0x72, 0x82, 0x09, 0x0a, 0x16, 0x17, 0x18, 0x19, 0x1a, 0x25, 0x26, 0x27, 0x28,
  0x29, 0x2a, 0x34, 0x35, 0x36, 0x37, 0x38, 0x39, 0x3a, 0x43, 0x44, 0x45, 0x46, 0x47, 0x48, 0x49,
  0x4a, 0x53, 0x54, 0x55, 0x56, 0x57, 0x58, 0x59, 0x5a, 0x63, 0x64, 0x65, 0x66, 0x67, 0x68, 0x69,
  0x6a, 0x73, 0x74, 0x75, 0x76, 0x77, 0x78, 0x79, 0x7a, 0x83, 0x84, 0x85, 0x86, 0x87, 0x88, 0x89,
  0x8a, 0x92, 0x93, 0x94, 0x95, 0x96, 0x97, 0x98, 0x99, 0x9a, 0xa2, 0xa3, 0xa4, 0xa5, 0xa6, 0xa7,
  0xa8, 0xa9, 0xaa, 0xb2, 0xb3, 0xb4, 0xb5, 0xb6, 0xb7, 0xb8, 0xb9, 0xba, 0xc2, 0xc3, 0xc4, 0xc5,
  0xc6, 0xc7, 0xc8, 0xc9, 0xca, 0xd2, 0xd3, 0xd4, 0xd5, 0xd6, 0xd7, 0xd8, 0xd9, 0xda, 0xe1, 0xe2,
  0xe3, 0xe4, 0xe5, 0xe6, 0xe7, 0xe8, 0xe9, 0xea, 0xf1, 0xf2, 0xf3, 0xf4, 0xf5, 0xf6, 0xf7, 0xf8,
  0xf9, 0xfa,
];
const AC_C_BITS = [0, 2, 1, 2, 4, 4, 3, 4, 7, 5, 4, 4, 0, 1, 2, 0x77];
const AC_C_VAL = [
  0x00, 0x01, 0x02, 0x03, 0x11, 0x04, 0x05, 0x21, 0x31, 0x06, 0x12, 0x41, 0x51, 0x07, 0x61, 0x71,
  0x13, 0x22, 0x32, 0x81, 0x08, 0x14, 0x42, 0x91, 0xa1, 0xb1, 0xc1, 0x09, 0x23, 0x33, 0x52, 0xf0,
  0x15, 0x62, 0x72, 0xd1, 0x0a, 0x16, 0x24, 0x34, 0xe1, 0x25, 0xf1, 0x17, 0x18, 0x19, 0x1a, 0x26,
  0x27, 0x28, 0x29, 0x2a, 0x35, 0x36, 0x37, 0x38, 0x39, 0x3a, 0x43, 0x44, 0x45, 0x46, 0x47, 0x48,
  0x49, 0x4a, 0x53, 0x54, 0x55, 0x56, 0x57, 0x58, 0x59, 0x5a, 0x63, 0x64, 0x65, 0x66, 0x67, 0x68,
  0x69, 0x6a, 0x73, 0x74, 0x75, 0x76, 0x77, 0x78, 0x79, 0x7a, 0x82, 0x83, 0x84, 0x85, 0x86, 0x87,
  0x88, 0x89, 0x8a, 0x92, 0x93, 0x94, 0x95, 0x96, 0x97, 0x98, 0x99, 0x9a, 0xa2, 0xa3, 0xa4, 0xa5,
  0xa6, 0xa7, 0xa8, 0xa9, 0xaa, 0xb2, 0xb3, 0xb4, 0xb5, 0xb6, 0xb7, 0xb8, 0xb9, 0xba, 0xc2, 0xc3,
  0xc4, 0xc5, 0xc6, 0xc7, 0xc8, 0xc9, 0xca, 0xd2, 0xd3, 0xd4, 0xd5, 0xd6, 0xd7, 0xd8, 0xd9, 0xda,
  0xe2, 0xe3, 0xe4, 0xe5, 0xe6, 0xe7, 0xe8, 0xe9, 0xea, 0xf2, 0xf3, 0xf4, 0xf5, 0xf6, 0xf7, 0xf8,
  0xf9, 0xfa,
];

const COS = Array.from({ length: 8 }, () => new Float64Array(8));
for (let u = 0; u < 8; u++) {
  for (let x = 0; x < 8; x++) COS[u][x] = Math.cos(((2 * x + 1) * u * Math.PI) / 16);
}

function buildHuff(counts, symbols) {
  const map = new Map();
  let code = 0;
  let k = 0;
  for (let len = 1; len <= 16; len++) {
    const n = counts[len - 1];
    for (let j = 0; j < n; j++) {
      map.set(symbols[k++], { code, len });
      code++;
    }
    code <<= 1;
  }
  return map;
}

const HUFF_Y_DC = buildHuff(DC_L_BITS, DC_L_VAL);
const HUFF_C_DC = buildHuff(DC_C_BITS, DC_C_VAL);
const HUFF_Y_AC = buildHuff(AC_L_BITS, AC_L_VAL);
const HUFF_C_AC = buildHuff(AC_C_BITS, AC_C_VAL);

function scaleQuant(base, quality) {
  const q = Math.max(1, Math.min(100, quality | 0));
  const scale = q < 50 ? Math.floor(5000 / q) : 200 - q * 2;
  return base.map(v => Math.min(255, Math.max(1, Math.floor((v * scale + 50) / 100))));
}

function dctQuant(block, quant) {
  const tmp = new Float64Array(64);
  for (let y = 0; y < 8; y++) {
    for (let u = 0; u < 8; u++) {
      let sum = 0;
      for (let x = 0; x < 8; x++) sum += block[y * 8 + x] * COS[u][x];
      tmp[y * 8 + u] = sum * (u === 0 ? 0.7071067811865476 : 1);
    }
  }
  const out = new Int16Array(64);
  for (let u = 0; u < 8; u++) {
    for (let v = 0; v < 8; v++) {
      let sum = 0;
      for (let y = 0; y < 8; y++) sum += tmp[y * 8 + u] * COS[v][y];
      const cv = v === 0 ? 0.7071067811865476 : 1;
      const coef = 0.25 * cv * sum;
      let n = coef < 0 ? -Math.round(-coef / quant[v * 8 + u]) : Math.round(coef / quant[v * 8 + u]);
      if (n > 2047) n = 2047;
      else if (n < -2047) n = -2047;
      out[v * 8 + u] = n;
    }
  }
  return out;
}

function encodeJpeg(rgb, width, height, quality) {
  const qy = scaleQuant(QY, quality);
  const qc = scaleQuant(QC, quality);
  const out = [];
  const mark = (a, b) => { out.push(0xff, a); if (b != null) out.push(b); };
  const u16 = n => { out.push((n >> 8) & 255, n & 255); };
  mark(0xd8);
  mark(0xe0);
  u16(16);
  out.push(0x4a, 0x46, 0x49, 0x46, 0x00, 1, 1, 0, 0, 1, 0, 1, 0, 0);
  const writeDqt = (id, table) => {
    mark(0xdb);
    u16(67);
    out.push(id);
    for (let i = 0; i < 64; i++) out.push(table[ZIGZAG[i]]);
  };
  writeDqt(0, qy);
  writeDqt(1, qc);
  mark(0xc0);
  u16(17);
  out.push(8);
  u16(height);
  u16(width);
  out.push(3, 1, 0x11, 0, 2, 0x11, 1, 3, 0x11, 1);
  const writeDht = (cls, id, counts, symbols) => {
    mark(0xc4);
    u16(2 + 1 + 16 + symbols.length);
    out.push((cls << 4) | id);
    for (const c of counts) out.push(c);
    for (const s of symbols) out.push(s);
  };
  writeDht(0, 0, DC_L_BITS, DC_L_VAL);
  writeDht(1, 0, AC_L_BITS, AC_L_VAL);
  writeDht(0, 1, DC_C_BITS, DC_C_VAL);
  writeDht(1, 1, AC_C_BITS, AC_C_VAL);
  mark(0xda);
  u16(12);
  out.push(3, 1, 0x00, 2, 0x11, 3, 0x11, 0, 63, 0);

  let acc = 0;
  let nbits = 0;
  const pushByte = b => {
    out.push(b);
    if (b === 0xff) out.push(0x00);
  };
  const writeBits = (val, len) => {
    if (len <= 0) return;
    const mask = len >= 31 ? 0x7fffffff : (1 << len) - 1;
    acc = acc * (2 ** len) + (val & mask);
    nbits += len;
    while (nbits >= 8) {
      nbits -= 8;
      const div = 2 ** nbits;
      pushByte(Math.floor(acc / div) & 255);
      acc %= div;
    }
  };
  const writeHuff = (table, sym) => {
    const e = table.get(sym);
    if (!e) throw new Error('missing huffman symbol ' + sym);
    writeBits(e.code, e.len);
  };
  const writeCoef = (table, dcTable, zz, pred) => {
    const diff = zz[0] - pred;
    let abs = diff < 0 ? -diff : diff;
    let n = 0;
    while (abs) { n++; abs >>= 1; }
    writeHuff(dcTable, n);
    if (n) writeBits(diff < 0 ? diff - 1 : diff, n);
    let i = 1;
    while (i < 64) {
      let run = 0;
      while (i < 64 && zz[i] === 0) { run++; i++; }
      if (i >= 64) { writeHuff(table, 0x00); break; }
      while (run >= 16) { writeHuff(table, 0xf0); run -= 16; }
      const v = zz[i];
      abs = v < 0 ? -v : v;
      n = 0;
      while (abs) { n++; abs >>= 1; }
      writeHuff(table, (run << 4) | n);
      writeBits(v < 0 ? v - 1 : v, n);
      i++;
    }
    return zz[0];
  };

  const yb = new Float64Array(64);
  const cb = new Float64Array(64);
  const cr = new Float64Array(64);
  let predY = 0;
  let predCb = 0;
  let predCr = 0;
  const blocksX = width >> 3;
  const blocksY = height >> 3;
  for (let by = 0; by < blocksY; by++) {
    for (let bx = 0; bx < blocksX; bx++) {
      for (let j = 0; j < 8; j++) {
        const py = (by << 3) + j;
        for (let i = 0; i < 8; i++) {
          const px = (bx << 3) + i;
          const p = (py * width + px) * 3;
          const r = rgb[p];
          const g = rgb[p + 1];
          const b = rgb[p + 2];
          const k = j * 8 + i;
          yb[k] = 0.299 * r + 0.587 * g + 0.114 * b - 128;
          cb[k] = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b - 128;
          cr[k] = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b - 128;
        }
      }
      const pack = coef => {
        const zz = new Int16Array(64);
        for (let i = 0; i < 64; i++) zz[i] = coef[ZIGZAG[i]];
        return zz;
      };
      predY = writeCoef(HUFF_Y_AC, HUFF_Y_DC, pack(dctQuant(yb, qy)), predY);
      predCb = writeCoef(HUFF_C_AC, HUFF_C_DC, pack(dctQuant(cb, qc)), predCb);
      predCr = writeCoef(HUFF_C_AC, HUFF_C_DC, pack(dctQuant(cr, qc)), predCr);
    }
  }
  if (nbits > 0) {
    const pad = 8 - nbits;
    acc = acc * (2 ** pad) + ((1 << pad) - 1);
    pushByte(acc & 255);
  }
  out.push(0xff, 0xd9);
  return Uint8Array.from(out);
}
