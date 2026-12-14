// Portal layer: one codebase for Telegram, CrazyGames, Poki, Y8 and plain web (itch.io).
// The target is set by the portal build (window.PORTAL). The GitHub Pages / Telegram / itch
// build leaves it unset, so those builds never load a third-party ad SDK.
export const TARGET = window.PORTAL || 'telegram';
export const IS_PORTAL = TARGET !== 'telegram';
const ADS_ON = window.PORTAL_ADS !== false;
// Filled by tools/build_y8.py (window.Y8_APP_ID / window.Y8_GAME_ID). Empty until Deadspan has a Y8 listing.
// showAd is not called while either value is blank.
const Y8_APP_ID = window.Y8_APP_ID || '';
const Y8_GAME_ID = window.Y8_GAME_ID || '';
let cg = null, poki = null, y8sdk = null, playing = false, inAd = false, plays = 0;
let muteHook = () => {}, pauseHook = () => {}, adMuted = false, sdkMuted = false;
const applyMute = () => { try { muteHook(adMuted || sdkMuted); } catch (e) {} };
const log = []; if (new URLSearchParams(location.search).get('qa') === '1') window.__portalEv = log; // QA only
const ev = n => { log.push(n); if (log.length > 200) log.shift(); };
export function onAdMute(fn) { muteHook = fn; applyMute(); }
// Pause and mute together, and only from the ad callbacks. A skipped break never calls these,
// so the game must not be paused before showAd() — a skipped break would leave it paused.
export function onAdPause(fn) { pauseHook = fn; }

const timeout = (p, ms) => Promise.race([p, new Promise(r => setTimeout(r, ms))]);
let portalReady = null;
export function initPortal() {
  if (!portalReady) portalReady = doInit();
  return portalReady;
}
function y8IdsSet() { return !!(Y8_APP_ID && Y8_GAME_ID); }
function initY8() {
  // No listing yet: do not call the SDK. The script may still be on the page.
  if (!y8IdsSet()) return Promise.resolve();
  // The SDK script is async and only present in the Y8 build. Either half can win the race:
  // listen for y8sdk.ready, and ask the SDK to emit it again if it already loaded.
  return new Promise((resolve) => {
    let settled = false;
    const finish = () => { if (!settled) { settled = true; resolve(); } };
    const arm = () => {
      try {
        if (y8sdk || !window.y8 || typeof window.y8.sdk !== 'function') return;
        const sdk = window.y8.sdk();
        sdk.init(
          { appId: Y8_APP_ID, autoLogin: true },
          { gameId: Y8_GAME_ID, preloadAdBreaks: 'on', sound: 'on', onReady: () => ev('y8ready') }
        );
        try { sdk.onAuth((user, error) => { if (error) console.warn('Y8 auth', error); }); } catch (e) {}
        y8sdk = sdk;
        ev('y8init');
        finish();
      } catch (e) { console.warn('Y8 SDK init failed', e); finish(); }
    };
    window.addEventListener('y8sdk.ready', arm);
    try { if (window.y8 && window.y8.emitReadyEvent) window.y8.emitReadyEvent(); } catch (e) {}
    // A late script can still arm via the listener. Don't block the game on the CDN.
    setTimeout(finish, 4000);
  });
}
async function doInit() {
  if (TARGET === 'y8') await initY8();
  if (TARGET === 'crazygames' && window.CrazyGames && window.CrazyGames.SDK) {
    try { await timeout(window.CrazyGames.SDK.init(), 5000); const s = window.CrazyGames.SDK; if (s.environment && s.environment !== 'disabled') cg = s; } catch (e) { console.warn('CrazyGames SDK init failed', e); }
    try { cg && cg.game.loadingStart(); } catch (e) {}
    // CrazyGames "muteAudio" setting overrides the in-game sound toggle (Full Launch requirement)
    try {
      if (cg && cg.game.settings) { sdkMuted = !!cg.game.settings.muteAudio; applyMute(); }
      cg && cg.game.addSettingsChangeListener && cg.game.addSettingsChangeListener(s => { sdkMuted = !!(s && s.muteAudio); ev('muteAudio:' + sdkMuted); applyMute(); });
    } catch (e) {}
  }
  if (TARGET === 'poki' && window.PokiSDK) {
    // Poki: if init fails (e.g. adblock) the game must still load; the SDK calls stay safe no-ops.
    try { await timeout(window.PokiSDK.init(), 5000); } catch (e) { console.warn('Poki SDK init failed, continuing', e); }
    poki = window.PokiSDK;
  }
  if (IS_PORTAL) {
    document.body.classList.add('portal', 'portal-' + TARGET);
    // keep arrow keys / space / wheel from scrolling the host page
    window.addEventListener('keydown', e => { if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) e.preventDefault(); });
    window.addEventListener('wheel', e => e.preventDefault(), { passive: false });
  }
}

// Saves: CrazyGames Data module (synced to the player's CrazyGames account) when available, otherwise localStorage.
export const store = {
  get(k) { try { if (cg && cg.data) { const v = cg.data.getItem(k); if (v != null) return v; } } catch (e) {} try { return localStorage.getItem(k); } catch (e) { return null; } },
  set(k, v) { try { if (cg && cg.data) cg.data.setItem(k, v); } catch (e) {} try { localStorage.setItem(k, v); } catch (e) {} },
};

export function loadingDone() {
  ev('loadingDone');
  try { cg && cg.game.loadingStop(); } catch (e) {}
  try { poki && poki.gameLoadingFinished(); } catch (e) {}
}
// gameplayStart/Stop, de-duplicated (Poki rejects two starts or two stops in a row) and never during an ad.
export function gameplay(on) {
  if (on === playing || inAd) return; playing = on; ev(on ? 'gameplayStart' : 'gameplayStop');
  try { cg && (on ? cg.game.gameplayStart() : cg.game.gameplayStop()); } catch (e) {}
  try { poki && (on ? poki.gameplayStart() : poki.gameplayStop()); } catch (e) {}
}

// Celebration on the portal page (CrazyGames confetti) for special moments only: boss down, new endless best.
export function happytime() { ev('happytime'); try { cg && cg.game.happytime(); } catch (e) {} }

// Full-screen input blocker + mute + pause while an ad plays.
// adEnd is safe when no ad was shown: it only unpauses a game this break actually paused.
function adBegin() { ev('adStart'); inAd = true; adMuted = true; applyMute(); try { pauseHook(true); } catch (e) {} let b = document.getElementById('adBlock'); if (!b) { b = document.createElement('div'); b.id = 'adBlock'; b.style.cssText = 'position:fixed;inset:0;z-index:9999;background:transparent'; document.body.appendChild(b); } b.style.display = 'block'; }
function adEnd() { ev('adEnd'); inAd = false; adMuted = false; applyMute(); try { pauseHook(false); } catch (e) {} const b = document.getElementById('adBlock'); if (b) b.style.display = 'none'; }

// One break at a time. The promise settles when the break is over (ad watched, skipped or failed),
// not when it is requested. Callers can hold a result screen on it without pausing early.
let y8Chain = Promise.resolve();
function y8Show(type, name, reward) {
  const run = () => new Promise((resolve) => {
    if (!y8sdk || !y8IdsSet()) return resolve(false);
    let settled = false, viewed = false, began = false;
    const fin = () => { if (settled) return; settled = true; clearTimeout(timer); if (began) adEnd(); resolve(viewed); };
    const timer = setTimeout(fin, 120000);
    try {
      ev('y8show:' + type + ':' + name);
      const opts = {
        type, name,
        beforeAd: () => { began = true; adBegin(); },
        afterAd: () => { if (began) adEnd(); began = false; },
        adViewed: () => { viewed = true; },
        adDismissed: () => { viewed = false; },
        adBreakDone: (info) => {
          const status = info && info.breakStatus;
          ev('y8done:' + (status || ''));
          if (status === 'viewed') viewed = true;
          else if (status === 'dismissed') viewed = false;
          fin();
        },
      };
      // The player already chose the reward in our UI. Show the ad as soon as it is ready,
      // and grant only when breakStatus / adViewed says it was watched through.
      if (reward) opts.beforeReward = (showAdFn) => { try { showAdFn(); } catch (e) { fin(); } };
      const p = y8sdk.showAd(opts);
      if (p && typeof p.catch === 'function') p.catch((e) => { console.warn('Y8 ad', e); fin(); });
    } catch (e) { console.warn('Y8 ad', e); fin(); }
  });
  const queued = y8Chain.then(run, run);
  y8Chain = queued.then(() => {}, () => {});
  return queued;
}
const cgAd = type => new Promise(res => {
  let done = false; const fin = ok => { if (done) return; done = true; adEnd(); res(ok); };
  try {
    ev('requestAd:' + type); cg.ad.requestAd(type, { adStarted: () => adBegin(), adFinished: () => fin(true), adError: e => { console.warn('ad error', e); fin(false); } });
  } catch (e) { fin(false); }
});

export const PortalAds = {
  // only meaningful when IS_PORTAL
  available() { return ADS_ON && (!!cg || !!poki || (!!y8sdk && y8IdsSet())); },
  async rewarded(name) {
    if (!ADS_ON) return false;
    if (y8sdk && y8IdsSet()) return y8Show('reward', name || 'reward', true);
    if (cg) { gameplay(false); return cgAd('rewarded'); }
    if (poki) {
      gameplay(false); ev('rewardedBreak'); adBegin();
      try { return !!(await poki.rewardedBreak(() => {})); } catch (e) { return false; } finally { adEnd(); }
    }
    return false;
  },
  // Y8 interstitial at a natural break. No-op on every other build, and no-op until the listing ids are set.
  async interstitial(name) {
    if (!ADS_ON || !y8sdk || !y8IdsSet()) return false;
    await y8Show('next', name || 'next', false);
    return true;
  },
  // Called right before gameplay resumes after the player chose to continue.
  // CrazyGames: midgame only at a natural break after a cleared level (never combined with a rewarded continue).
  // Poki: commercialBreak before every gameplayStart except the first one of the session.
  async beforePlay({ afterWin = false } = {}) {
    plays++;
    if (!ADS_ON) return;
    if (cg && afterWin) { await cgAd('midgame'); return; }
    if (poki && plays > 1) { ev('commercialBreak'); adBegin(); try { await poki.commercialBreak(() => {}); } catch (e) {} finally { adEnd(); } }
  },
};

// CrazyGames leaderboard (invite-only; one board per game; weekly seasons run by CrazyGames).
// Inert until build_portals.py is run with CG_LB_KEY_<GAME> (the 32-byte base64 encryption key from the CrazyGames dev portal).
export async function portalScore(score) {
  if (!cg || !window.CG_LB_KEY || !cg.user || !cg.user.submitScore) return;
  try {
    const iv = crypto.getRandomValues(new Uint8Array(12)), alg = { name: 'AES-GCM', iv };
    const key = await crypto.subtle.importKey('raw', Uint8Array.from(atob(window.CG_LB_KEY), c => c.charCodeAt(0)), alg, false, ['encrypt']);
    const enc = new Uint8Array(await crypto.subtle.encrypt(alg, key, new TextEncoder().encode(String(score))));
    const all = new Uint8Array(iv.length + enc.length); all.set(iv); all.set(enc, iv.length);
    cg.user.submitScore({ encryptedScore: btoa(String.fromCharCode(...all)), score }); ev('submitScore');
  } catch (e) { /* never let a leaderboard error touch gameplay */ }
}
