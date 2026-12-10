// Telegram WebApp wrapper + persistence (localStorage, mirrored to Telegram CloudStorage when available).
import { store } from './portal.js?v3';
import { challengeParam } from './challenge.js?v1';
const W = window.Telegram && window.Telegram.WebApp;
export const tg = W || null;
export const inTelegram = !!(W && W.initData);
const DEFAULT_BOT = 'DeadspanGameBot';

export function initPlatform() {
  if (!tg) return;
  try {
    tg.ready();
    tg.expand();
    if (tg.isVersionAtLeast && tg.isVersionAtLeast('7.7') && tg.disableVerticalSwipes) tg.disableVerticalSwipes();
    if (tg.isVersionAtLeast && tg.isVersionAtLeast('6.1')) {
      tg.setHeaderColor && tg.setHeaderColor('#14121c');
      tg.setBackgroundColor && tg.setBackgroundColor('#14121c');
    }
  } catch (e) { console.warn('tg init', e); }
}

export function userId() {
  try { return (tg && tg.initDataUnsafe && tg.initDataUnsafe.user && tg.initDataUnsafe.user.id) || null; } catch (e) { return null; }
}
export function startParam() {
  try {
    const p = tg && tg.initDataUnsafe && tg.initDataUnsafe.start_param;
    if (p) return String(p);
    const q = new URLSearchParams(location.search);
    const fromQuery = q.get('startapp') || q.get('tgWebAppStartParam');
    if (fromQuery) return fromQuery;
    const hash = new URLSearchParams((location.hash || '').replace(/^#/, ''));
    return hash.get('tgWebAppStartParam') || null;
  } catch (e) { return null; }
}

let lastHap = 0;
export function haptic(kind = 'light') {
  const now = performance.now();
  if (now - lastHap < 60) return; lastHap = now;
  try {
    if (inTelegram && tg.HapticFeedback) {
      if (kind === 'success' || kind === 'error' || kind === 'warning') tg.HapticFeedback.notificationOccurred(kind);
      else tg.HapticFeedback.impactOccurred(kind);
    } else if (navigator.vibrate && kind !== 'light' && (!navigator.userActivation || navigator.userActivation.hasBeenActive)) navigator.vibrate(kind === 'heavy' ? 30 : 12);
  } catch (e) {}
}

const KEY = 'deadspan_save_v1';
const cloudOk = () => inTelegram && tg.CloudStorage && tg.isVersionAtLeast && tg.isVersionAtLeast('6.9');

export function loadLocal() {
  try { return JSON.parse(store.get(KEY) || 'null'); } catch (e) { return null; }
}
export function loadCloud() {
  return new Promise(res => {
    if (!cloudOk()) return res(null);
    try { tg.CloudStorage.getItem(KEY, (err, v) => { if (err || !v) return res(null); try { res(JSON.parse(v)); } catch (e) { res(null); } }); }
    catch (e) { res(null); }
  });
}
let cloudTimer = null;
export function save(data) {
  const s = JSON.stringify(data);
  store.set(KEY, s);
  if (cloudOk()) {
    clearTimeout(cloudTimer);
    cloudTimer = setTimeout(() => { try { tg.CloudStorage.setItem(KEY, s, () => {}); } catch (e) {} }, 800);
  }
}

export function inviteLink(botUsername) {
  const bot = botUsername || DEFAULT_BOT;
  const uid = userId();
  return uid ? `https://t.me/${bot}?startapp=ref_${uid}` : `https://t.me/${bot}?startapp`;
}

// t.me/DeadspanGameBot?startapp=ch_<score>_<refid>. Outside Telegram the ref id is 0.
export function challengeLink(botUsername, score, refId) {
  const bot = botUsername || DEFAULT_BOT;
  const ref = refId != null ? refId : userId();
  return `https://t.me/${bot}?startapp=${challengeParam(score, ref == null ? '0' : ref)}`;
}

function canShareMessage() {
  if (!inTelegram || !tg || typeof tg.shareMessage !== 'function') return false;
  try {
    if (typeof tg.isVersionAtLeast === 'function' && !tg.isVersionAtLeast('8.0')) return false;
  } catch (e) {}
  return true;
}

async function copyText(s) {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) { await navigator.clipboard.writeText(s); return true; }
  } catch (e) {}
  try {
    const ta = document.createElement('textarea');
    ta.value = s; ta.setAttribute('readonly', ''); ta.style.cssText = 'position:fixed;left:-9999px';
    document.body.appendChild(ta); ta.select(); const ok = document.execCommand('copy'); ta.remove(); return !!ok;
  } catch (e) { return false; }
}

// Share a link. In Telegram: WebApp.shareMessage when a prepared id is supported, otherwise the t.me share sheet.
// Outside Telegram: navigator.share (with an optional file), then copy the link. A dismissed sheet is not a fallback.
export async function shareContent({ link, text, title, file, preparedId } = {}) {
  const safeText = String(text || '');
  const safeLink = String(link || '');
  const safeTitle = title || 'Deadspan';
  if (preparedId && canShareMessage()) {
    try {
      const sent = await new Promise(res => {
        try { tg.shareMessage(String(preparedId), ok => res(!!ok)); }
        catch (e) { res(null); }
      });
      if (sent === true) return { ok: true, method: 'shareMessage', link: safeLink };
      if (sent === false) return { ok: false, method: 'shareMessage', aborted: true, link: safeLink };
    } catch (e) {}
  }
  const shareUrl = `https://t.me/share/url?url=${encodeURIComponent(safeLink)}&text=${encodeURIComponent(safeText)}`;
  if (inTelegram && tg && typeof tg.openTelegramLink === 'function') {
    try { tg.openTelegramLink(shareUrl); return { ok: true, method: 'telegram', link: safeLink }; } catch (e) {}
  }
  if (!inTelegram && typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    const payload = { title: safeTitle, text: safeText, url: safeLink };
    if (file) {
      try {
        if (typeof navigator.canShare !== 'function' || navigator.canShare({ files: [file] })) payload.files = [file];
      } catch (e) {}
    }
    try {
      await navigator.share(payload);
      return { ok: true, method: 'share', link: safeLink };
    } catch (e) {
      if (e && e.name === 'AbortError') return { ok: false, method: 'share', aborted: true, link: safeLink };
      if (payload.files) {
        try {
          await navigator.share({ title: safeTitle, text: safeText, url: safeLink });
          return { ok: true, method: 'share', link: safeLink };
        } catch (e2) {
          if (e2 && e2.name === 'AbortError') return { ok: false, method: 'share', aborted: true, link: safeLink };
        }
      }
    }
  }
  const copied = await copyText(safeText ? `${safeText}\n${safeLink}` : safeLink);
  return { ok: copied, method: 'copy', link: safeLink };
}

export async function shareInvite(botUsername, text, opts = {}) {
  return shareContent({ link: inviteLink(botUsername), text, title: opts.title, preparedId: opts.preparedId });
}

export async function copyInvite(botUsername, text) {
  const link = inviteLink(botUsername);
  const copied = await copyText(text ? `${text}\n${link}` : link);
  return { ok: copied, method: 'copy', link };
}
