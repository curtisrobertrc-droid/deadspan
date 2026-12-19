import { CFG, AUTOPLAY, DEVOK } from './config.js';
import { initPortal, IS_PORTAL, TARGET, gameplay, loadingDone, PortalAds, onAdMute, onAdPause, portalScore, happytime } from './portal.js?v3';
import { tg, initPlatform, inTelegram, loadLocal, loadCloud, save, haptic, startParam, shareInvite, shareContent, copyInvite, inviteLink, challengeLink, userId } from './platform.js?v4';
import { Ads } from './ads.js';
import { Payments } from './payments.js';
import { setSound, setAdMute, setFocusMute, setSfxVolume, setMusicVolume, unlockAudio, startMusic, SFX } from './audio.js?v5';
onAdMute(setAdMute);
await initPortal();
import { Game, fmt, levelInfo, ENDLESS, themeName } from './game.js?v22';
import { createCoach, readSeen, shouldShowCoach } from './coach.js?v1';
import { isArcadeContext, detectPlatform, loadWordBank, loadProfile, saveProfile, currentWords, ensureNickname, nicknameOf, AVATARS, scoreOf, fmtScore, recordLocal, fetchScores, submitScore, notifyParent, isoWeek, parseWords } from './arcade.js?v3';
import { londonKey, planFor, createRun, firstSpawns, loadDaily, saveDaily, beginAttempt, commitScored, currentStreak, coinRoom, noteCoins } from './daily.js?v1';
import { clampScore, challengeText, parseChallengeParam, isListNickname, uniqueNicknameForScore, bannerText, rankOnBoard, drawScoreCard, scoreCardFile, channelHref } from './challenge.js?v1';
import { loadAssets } from './assets.js?v8';
import { createMeta } from './meta.js?v14';
import { CATALOG, CATS, applyTo } from './catalog.js?v9';

initPlatform();
const $ = s => document.querySelector(s);
const DEF = { v: 1, level: 1, coins: 0, best: 0, up: { rate: 0, dmg: 0, squad: 0 }, daily: { last: '', streak: 0 }, runs: 0, sound: true, sfx: 80, music: 45, refClaimed: false, created: Date.now() };
let S = Object.assign({}, DEF, loadLocal() || {}); S.up = Object.assign({}, DEF.up, S.up); S.daily = Object.assign({}, DEF.daily, S.daily);
const persist = () => save(S);
loadCloud().then(c => { if (c && (c.level > S.level || (c.level === S.level && c.coins > S.coins))) { const ref = S.referrer, pend = S.refPending, paid = S.refInviteePaid; S = Object.assign({}, DEF, c); S.up = Object.assign({}, DEF.up, c.up); S.daily = Object.assign({}, DEF.daily, c.daily); if (ref && !S.referrer) { S.referrer = ref; S.refPending = S.refPending || pend; S.refInviteePaid = S.refInviteePaid || paid; } persist(); applyAudio(); refresh(); if (typeof meta !== "undefined") meta.reapply(); } });
function applyAudio() {
  setSound(S.sound !== false);
  setSfxVolume((S.sfx ?? 80) / 100);
  setMusicVolume((S.music ?? 45) / 100);
  const mute = $('#btnMute'); if (mute) mute.textContent = S.sound === false ? 'UNMUTE' : 'MUTE';
  const icon = $('#btnSound'); if (icon) icon.textContent = S.sound === false ? '🔇' : '🔊';
}
applyAudio();
const ARCADE = isArcadeContext();
if (ARCADE) document.body.classList.add('arcade');

// Store the referrer locally. A challenge link (ch_<score>_<id>) keeps the same coin bonus as ref_<id>.
const launchParam = startParam();
const challenge = parseChallengeParam(launchParam);
{
  const me = String(userId() || '');
  let ref = '';
  if (challenge && challenge.ref) ref = challenge.ref;
  else if (launchParam && /^ref_\d{1,15}$/.test(launchParam)) ref = launchParam.slice(4);
  if (ref && ref !== me && !S.referrer) { S.referrer = ref; persist(); }
}

const UPS = [
  { id: 'rate', name: 'Fire rate', icon: '⚡', desc: '+12% shots per second', base: 40, g: 1.5, max: 30 },
  { id: 'dmg', name: 'Damage', icon: '💥', desc: '+20% bullet damage', base: 50, g: 1.55, max: 30 },
  { id: 'squad', name: 'Starting squad', icon: '🪖', desc: '+1 soldier at the start', base: 60, g: 1.6, max: 25 },
];
const cost = u => Math.round(u.base * Math.pow(u.g, S.up[u.id]));
const startSquad = () => 1 + S.up.squad;
// ---- Endless mode economy: coins are halved per kill (game.js), +3 per wave, then capped per run and per day so it
// never beats grinding the campaign. Run cap ~ 60% of what clearing your current campaign level pays.
const fmtDist = d => (d >= 10000 ? (d / 10000).toFixed(1) + ' km' : Math.floor(d / 10) + ' m');
const endlessDay = () => { const k = today(); if (!S.endless || S.endless.day !== k) S.endless = Object.assign({ best: 0, bestDist: 0, runs: 0 }, S.endless || {}, { day: k, dayCoins: 0 }); return S.endless; };
const endlessRunCap = () => 80 + S.level * 22;
const endlessRoom = () => { const e = endlessDay(); return Math.max(0, Math.min(endlessRunCap(), endlessRunCap() * 3 - e.dayCoins)); };
let mode = 'campaign';

const game = new Game($('#cv'), {
  onTick: g => {
    coach.tick(g);
    const squadN = $('#hudSquadN');
    if (squadN && squadN.textContent !== String(g.squad || 0)) {
      squadN.textContent = String(g.squad || 0);
      squadN.parentElement.classList.remove('pop');
      void squadN.parentElement.offsetWidth;
      squadN.parentElement.classList.add('pop');
    }
    const goal = $('#hudGoal');
    if (goal) {
      const text = g.state === 'play' && g.mission && !g.endless ? 'GOAL · ' + g.mission.detail
        : g.state === 'play' && g.endless && !g.dailyPlan ? 'ENDLESS · survive the next wave'
        : '';
      goal.hidden = !text;
      if (text) goal.textContent = text;
    }
    const bb = $('#bossBar');
    if (bb) {
      const on = g.boss && g.boss.active && !g.boss.dead;
      bb.hidden = !on;
      if (on) {
        const fill = $('#bossBarFill'); if (fill) fill.style.width = (100 * Math.max(0, g.boss.hp / g.boss.max)).toFixed(1) + '%';
        const name = bb.querySelector('b'); if (name) name.textContent = (g.bossLook && g.bossLook.name) || 'BRIDGE BOSS';
      }
    }
    const practice = $('#hudPractice'), mod = $('#hudMod');
    if (g.dailyPlan) {
      $('#hudLevel').textContent = `Daily #${g.dailyPlan.number}`;
      if (mod) { mod.hidden = false; mod.textContent = g.dailyPlan.modifier.name; }
      if (practice) practice.hidden = !g.dailyPractice;
      $('#hudCoins').textContent = fmt(S.coins + Math.min(Math.floor(g.coins), g.dailyCoinRoom0 || 0) - (g.banked || 0));
      $('#hudBar').style.width = ((g.wave % 10) * 10) + '%';
      return;
    }
    if (mod) mod.hidden = true;
    if (practice) practice.hidden = true;
    if (g.endless) {
      $('#hudLevel').textContent = `∞ WAVE ${g.wave + 1} · ${fmtDist(g.dist)}`;
      $('#hudCoins').textContent = fmt(S.coins + Math.min(Math.floor(g.coins), g.endlessRoom0 || 0) - (g.banked || 0));
      $('#hudBar').style.width = ((g.wave % 10) * 10) + '%';
      return;
    }
    $('#hudLevel').textContent = 'LEVEL ' + g.L + (g.info.boss ? ' · BOSS' : '');
    $('#hudCoins').textContent = fmt(S.coins + g.coins - (g.banked || 0));
    $('#hudBar').style.width = (Math.min(1, g.dist / g.finishAt) * 100).toFixed(1) + '%';
  },
  onWeapon: name => { $('#hudWeapon').textContent = name; },
  onEnd: res => showResult(res),
});
if (DEVOK) window.__game = game; // for automated screenshot tests
const coach = createCoach(() => game);
let coachReplay = false;
{
  const g = new URLSearchParams(location.search).get('gfx');
  if (g === 'low' || g === 'medium' || g === 'high' || g === 'auto') S.gfx = g;
  game.gfx = S.gfx || 'auto';
}
function paintGfx() {
  const mode = S.gfx || 'auto';
  for (const b of document.querySelectorAll('#gfxRow button')) b.classList.toggle('on', b.dataset.gfx === mode);
}
paintGfx();
for (const b of document.querySelectorAll('#gfxRow button')) b.onclick = () => { S.gfx = b.dataset.gfx; game.gfx = S.gfx; persist(); paintGfx(); };

// cosmetics, daily shop, season pass, leaderboards (cosmetic only; see js/meta.js)
const net = {
  enabled: () => !!(CFG.LEADERBOARDS && CFG.BACKEND_URL && inTelegram),
  configured: () => !!(CFG.LEADERBOARDS && CFG.BACKEND_URL),
  post: (path, body) => fetch(CFG.BACKEND_URL + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.assign({ initData: tg.initData }, body)) }).then(r => r.json()),
};
const CAT_BY_ID = Object.fromEntries(CATALOG.map(i => [i.id, i]));
const meta = createMeta({ portal: IS_PORTAL, getS: () => S, persist, game: 'deadspan', catalog: CATALOG, cats: CATS, toast: m => toast(m), fmt, sfx: () => SFX.coin(),
  apply: eq => applyTo(game, eq, CAT_BY_ID), net, refresh: () => refresh(), onRender: () => requestAnimationFrame(fitFrames), modes: [['campaign', '🌉 Campaign'], ['endless', '∞ Endless']],
  metricLabel: (v, m) => m === 'endless' ? `Wave ${Math.floor(v / 10000)} · ${fmtDist((v % 10000) * 10)}` : `Lv ${Math.floor(v / 10000)} · ${fmt(v % 10000)} pts` });
if (DEVOK) window.__meta = meta;

let revived = false;
let lastWin = false, lastReviveOffer = -1e9, heldByAd = false;
// An ad pauses only from its own before-ad callback, and only unpauses if this break was the one that paused.
onAdPause(on => {
  if (on) { if (game.state === 'play') { game.pause(true); heldByAd = true; } }
  else if (heldByAd) { heldByAd = false; if (game.state === 'paused') game.pause(false); if (TARGET === 'y8') syncHostFocus(); }
});
async function y8GameOver() {
  if (TARGET !== 'y8' || ARCADE) return;
  try { await PortalAds.interstitial('game-over'); } catch (e) {}
}
function applyTrim() { game.squadTrim = !!loadDaily().trim; }
applyTrim();
async function play(m) {
  const daily = m === 'daily';
  mode = daily ? 'daily' : m === 'endless' ? 'endless' : 'campaign';
  const replay = coachReplay;
  coachReplay = false;
  const showCoach = shouldShowCoach({ seen: readSeen(), mode, challenge: !!challenge, replay });
  unlockAudio(); startMusic(); haptic('medium'); revived = false;
  if (IS_PORTAL) await PortalAds.beforePlay({ afterWin: lastWin });
  show('hud'); $('#hudWeapon').textContent = 'Rifle';
  game.banked = 0;
  applyTrim();
  game.coachRun = false; game.coachPace = 1; game.coachEase = false;
  if (daily) {
    const key = londonKey();
    const state = loadDaily();
    const attempt = beginAttempt(state, key);
    saveDaily(state);
    const run = createRun(key);
    game.dailyCoinRoom0 = coinRoom(state, key, S.level);
    game.startDaily(startSquad(), S.up, run, attempt.practice);
  } else if (mode === 'endless') { endlessDay(); game.endlessRoom0 = endlessRoom(); game.startEndless(startSquad(), S.up); }
  else { game.coachEase = showCoach; game.start(S.level, startSquad(), S.up); }
  game.runT0 = game.t;
  if (showCoach) coach.begin();
  else coach.dismiss();
  gameplay(true);
}

function fitFrames() {
  const panels = [];
  const menu = document.querySelector('#menu.on');
  if (menu) panels.push(menu);
  const card = document.querySelector('#result.on .card');
  if (card) panels.push(card);
  document.querySelectorAll('.modal.on .sheet').forEach(el => panels.push(el));
  const pause = document.querySelector('#pauseOv.on .pauseCard');
  if (pause) panels.push(pause);
  for (const el of panels) {
    const modal = el.classList.contains('sheet') || el.classList.contains('pauseCard') || el.classList.contains('card');
    if (modal) { el.style.maxHeight = 'none'; el.style.overflow = 'visible'; el.style.animation = 'none'; }
    el.style.zoom = '';
    const parent = el.parentElement || document.body;
    const availH = Math.max(1, (el.id === 'menu' ? el.clientHeight : parent.clientHeight) - (el.id === 'menu' ? 0 : 8));
    const availW = Math.max(1, (el.id === 'menu' ? el.clientWidth : parent.clientWidth) - (el.id === 'menu' ? 0 : 8));
    const h = el.scrollHeight, w = Math.max(el.offsetWidth, el.scrollWidth);
    const s = Math.min(1, availH / Math.max(1, h), availW / Math.max(1, w));
    if (s < 0.985) el.style.zoom = Math.max(0.45, s).toFixed(3);
    if (parent.classList.contains('modal') || parent.id === 'pauseOv' || parent.id === 'result') {
      parent.style.alignItems = 'center';
      parent.style.justifyContent = 'center';
    }
  }
}
function show(id) {
  for (const el of document.querySelectorAll('.screen')) el.classList.toggle('on', el.id === id);
  document.body.classList.toggle('playing', id === 'hud');
  if (id !== 'hud') { const po = $('#pauseOv'); if (po) po.classList.remove('on'); game.steer = 0; coach.dismiss(); }
  requestAnimationFrame(fitFrames);
}
window.addEventListener('resize', () => requestAnimationFrame(fitFrames));
document.addEventListener('click', () => requestAnimationFrame(fitFrames));
function replayCoach() {
  const settings = $('#settings'); if (settings) settings.classList.remove('on');
  if ($('#hud').classList.contains('on') && (game.state === 'play' || game.state === 'paused')) {
    toast('How to play is on the menu.');
    return;
  }
  if (challenge) { coach.preview(); return; }
  coachReplay = true;
  play();
}
function presentScore(r) {
  const score = scoreOf(r);
  const runMs = Math.max(0, Math.round((game.t - (game.runT0 || game.t)) * 1000));
  const local = recordLocal(r.endless ? 'endless' : 'campaign', score);
  const n = $('#resScoreN'); if (n) n.textContent = fmtScore(score);
  const rb = $('#resBest');
  rb.style.display = '';
  rb.textContent = score > 0 && local.isBest ? 'NEW BEST' : 'Best ' + fmtScore(local.all);
  const block = $('#resScore'); if (block) block.classList.toggle('fresh', !!(score > 0 && local.isBest));
  if (score > 0) {
    notifyParent(score);
    submitScore({ score, runMs }).then(res => {
      if (res && res.rank) noteSubmitRank(score, res.rank);
    }).catch(() => {});
    primeRank(score);
  }
  return { score, best: local.all || 0 };
}
function adsOn() { return !ARCADE && Ads.available(); }
if (DEVOK) window.__fps = () => game.fps;
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('on'), 2600); }

function today() { const d = new Date(); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); }
function yesterday() { const d = new Date(Date.now() - 864e5); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); }
const dailyReady = () => S.daily.last !== today();
const dailyAmount = () => { const st = S.daily.last === yesterday() ? S.daily.streak + 1 : 1; return { st, amt: 100 + (Math.min(st, 7) - 1) * 50 + (st % 7 === 0 ? 300 : 0) + S.level * 5 }; };

function refresh() {
  $('#menuLevel').textContent = S.level;
  $('#menuCoins').textContent = fmt(S.coins);
  const bossIn = 5 - (S.level % 5 || 5);
  $('#menuBoss').textContent = levelInfo(S.level).boss ? '☠ ' + themeName(S.level) : `${themeName(S.level)} · boss in ${bossIn}`;
  const build = $('#menuBuild');
  if (build) build.textContent = `Start with ${startSquad()} · fire Lv ${S.up.rate} · damage Lv ${S.up.dmg}`;
  $('#dailyDot').style.display = dailyReady() ? 'block' : 'none';
  if (typeof meta !== 'undefined') $('#passDot').style.display = meta.claimable() ? 'block' : 'none';
  const icon = $('#btnSound'); if (icon) icon.textContent = S.sound === false ? '🔇' : '🔊';
  { const e = endlessDay();   const eb = $('#endlessBest'); if (eb) eb.textContent = e.best ? `Best: wave ${e.best} · ${fmtDist(e.bestDist)}` : 'Waves never stop. How far can you get?'; }
  paintDailyCard();
  syncChallengeButtons();
  $('#shopCoins').textContent = fmt(S.coins);
  const list = $('#upList'); list.innerHTML = '';
  for (const u of UPS) {
    const lv = S.up[u.id], c = cost(u), maxed = lv >= u.max;
    const row = document.createElement('div'); row.className = 'up';
    row.innerHTML = `<div class="ic">${u.icon}</div><div class="t"><b>${u.name}</b> <span class="lv">Lv ${lv}</span><br><small>${u.desc}</small></div><button class="buy" ${maxed || S.coins < c ? 'disabled' : ''}>${maxed ? 'MAX' : '🪙 ' + fmt(c)}</button>`;
    row.querySelector('button').onclick = () => { if (S.coins < c || maxed) return; S.coins -= c; S.up[u.id]++; persist(); SFX.coin(); haptic('light'); refresh(); };
    list.appendChild(row);
  }
  const st = $('#starList'); st.innerHTML = '';
  for (const p of CFG.STAR_PRODUCTS) {
    const row = document.createElement('div'); row.className = 'up';
    row.innerHTML = `<div class="ic">⭐</div><div class="t"><b>${p.title}</b><br><small>${p.desc || ''} · cosmetic only, fixed contents</small></div><button class="buy star">${p.stars} ⭐</button>`;
    row.querySelector('button').onclick = async () => {
      if (!Payments.enabled()) return toast('Telegram Stars shop opens soon!');
      const r = await Payments.buy(p.sku);
      if (r.ok) { applyGrant(r.grant); toast('Thanks! Unlocked.'); } else if (r.reason !== 'cancelled') toast('Purchase not completed.');
    };
    st.appendChild(row);
  }
}

function renderMore() {
  const mg = $('#moreGames'); if (!mg || IS_PORTAL) return; mg.innerHTML = '';
  for (const g of CFG.MORE_GAMES || []) { const a = document.createElement('a'); a.className = 'more'; a.href = g.url; a.innerHTML = `<img src="${g.icon}" alt=""><span><span class="k">MORE GAMES</span><br><b>${g.name}</b><small>${g.tag}</small></span>`; mg.appendChild(a); }
}
function renderChannel() {
  const a = $('#channelLink'); if (!a) return;
  const url = !IS_PORTAL && channelHref(CFG.CHANNEL_URL);
  if (!url) { a.hidden = true; a.removeAttribute('href'); return; }
  a.href = url;
  a.target = '_blank';
  a.hidden = false;
  a.onclick = e => {
    if (inTelegram && tg && typeof tg.openTelegramLink === 'function') {
      e.preventDefault();
      try { tg.openTelegramLink(url); } catch (err) {}
    }
  };
}
renderMore();
renderChannel();

function hideDailyEnd() {
  const modeEl = $('#resMode'); if (modeEl) { modeEl.hidden = true; modeEl.textContent = ''; modeEl.className = 'resmode'; }
  const rank = $('#resRank'); if (rank) { rank.hidden = true; rank.textContent = ''; }
  const board = $('#resBoard'); if (board) { board.hidden = true; board.replaceChildren(); }
  const cap = $('#resScore span'); if (cap) cap.textContent = 'SCORE';
}
function paintDailyCard() {
  const title = $('#dailyRunTitle'), sub = $('#dailyRunSub');
  if (!title || !sub) return;
  const key = londonKey();
  const plan = planFor(key);
  const state = loadDaily();
  const played = !!(state.days[key] && state.days[key].used);
  const streak = currentStreak(state, key);
  title.textContent = `Daily #${plan.number}`;
  const bits = [plan.modifier.name];
  if (streak) bits.push(`streak ${streak}`);
  if (state.trim) bits.push('squad trim');
  bits.push(played ? 'practice open' : 'one scored run');
  sub.textContent = bits.join(' · ');
  const btn = $('#btnDailyRun');
  if (btn) btn.title = plan.modifier.blurb;
}
async function showResult(r) {
  hideDailyEnd();
  if (r.daily) return showDailyResult(r);
  if (r.endless) return showEndlessResult(r);
  S.runs++; gameplay(false); lastWin = r.win;
  const box = $('#result');
  $('#resTitle').textContent = r.win ? (levelInfo(r.L).boss ? 'BOSS DOWN!' : 'BRIDGE CLEARED!') : 'OVERRUN!';
  $('#resTitle').className = r.win ? 'win' : 'lose';
  if (r.win && levelInfo(r.L).boss) happytime();
  const goalBit = r.mission ? (r.mission.ok ? ` · Goal complete${r.mission.bonus ? ' +' + r.mission.bonus : ''}` : ' · Goal missed') : '';
  $('#resSub').textContent = (r.win ? `Level ${r.L} · ${r.kills} zombies · peak squad ${fmt(r.peak)}` : `Level ${r.L} · ${Math.round(r.progress * 100)}% across · ${r.kills} zombies`) + goalBit;
  $('#resCoins').textContent = '+' + fmt(r.coins);
  const shown = presentScore(r);
  // bank coins straight away (closing the app on this screen used to lose them); a revive only banks the new coins
  const earned = Math.max(0, r.coins - (game.banked || 0)); game.banked = r.coins;
  // season XP + personal best / leaderboard (score = levels cleared x10000 + run points)
  meta.addXp(r.kills * 0.6 + (r.win ? 40 + r.L * 2 : 10) + (r.mission && r.mission.ok ? 24 + r.L * 3 : 0));
  const cleared = r.win ? r.L : r.L - 1, pts = Math.min(9999, r.kills * 3 + (r.peak || 0));
  if (cleared > 0 && IS_PORTAL) portalScore(cleared * 10000 + pts);
  if (cleared > 0) meta.recordRun(cleared * 10000 + pts, cleared, { kills: r.kills, win: r.win, dur: Math.round(game.t - (game.runT0 || 0)), ref: refBy() });
  S.coins += earned; if (r.win) { S.level = Math.max(S.level, r.L + 1); S.best = Math.max(S.best, r.L); } persist(); refresh();
  let doubled = false; const collect = mult => { if (mult > 1 && !doubled) { doubled = true; S.coins += earned * (mult - 1); persist(); refresh(); } };
  const adBtn = $('#btnDouble'), revBtn = $('#btnRevive');
  adBtn.style.display = adsOn() && earned > 0 ? '' : 'none';
  // portals: don't offer a revive ad on every death (CrazyGames rule), at most one offer every 3 minutes
  const offerRevive = !r.win && !revived && adsOn() && (!IS_PORTAL || performance.now() - lastReviveOffer > 180000);
  if (offerRevive && IS_PORTAL) lastReviveOffer = performance.now();
  revBtn.style.display = offerRevive ? '' : 'none';
  adBtn.onclick = async () => { adBtn.disabled = true; const ok = await Ads.showRewarded('double-coins'); adBtn.disabled = false; if (ok) { collect(2); SFX.coin(); toast(`Doubled! +${fmt(earned * 2)} coins`); adBtn.style.display = 'none'; $('#resCoins').textContent = '+' + fmt(earned * 2); } else toast('No ad available right now'); };
  revBtn.onclick = async () => { revBtn.disabled = true; const ok = await Ads.showRewarded('revive'); revBtn.disabled = false; if (ok) { revived = true; lastWin = false; show('hud'); game.revive(); gameplay(true); } else toast('No ad available right now'); };
  $('#btnNext').textContent = r.win ? `NEXT: LEVEL ${r.L + 1} ▶` : 'PLAY AGAIN';
  $('#btnNext').onclick = () => { collect(1); play(); };
  $('#btnMenu').onclick = () => { collect(1); refresh(); show('menu'); };
  const ranks = $('#btnResRanks'); if (ranks) ranks.onclick = () => openBoard();
  offerChallenge(shown.score, shown.best);
  const clearedNow = r.win ? r.L : r.L - 1;
  if (S.referrer && clearedNow >= 1) { S.refPending = true; persist(); }
  syncInvites(Math.max(0, clearedNow));
  await y8GameOver();
  show('result');
  if (AUTOPLAY) setTimeout(() => $('#btnNext').click(), 2500);
}

// Endless results: separate best (waves + distance), capped coins, own leaderboard board ('endless' mode on /score and /lb)
async function showEndlessResult(r) {
  S.runs++; gameplay(false); lastWin = false;
  const e = endlessDay();
  const total = Math.min(Math.floor(r.coins), game.endlessRoom0 || 0); // whole run incl. before a revive, capped
  const earned = Math.max(0, total - (game.banked || 0)); game.banked = (game.banked || 0) + earned;
  e.dayCoins += earned; e.runs++;
  const isBest = r.wave > e.best || (r.wave === e.best && r.dist > e.bestDist);
  if (isBest) { e.best = r.wave; e.bestDist = Math.floor(r.dist); if (r.wave >= 3) happytime(); }
  meta.addXp(Math.min(120, r.kills * 0.4 + r.wave * 3));
  if (r.wave >= 1) meta.recordRun(r.wave * 10000 + Math.min(9999, Math.floor(r.dist / 10)), r.wave, { mode: 'endless', kills: r.kills, win: false, dur: Math.round(game.t - (game.runT0 || 0)) });
  S.coins += earned; persist(); refresh();
  $('#resTitle').textContent = 'RUN OVER!'; $('#resTitle').className = 'lose';
  $('#resSub').textContent = `Endless · wave ${r.wave} · ${fmtDist(r.dist)} · ${r.kills} zombies`;
  $('#resCoins').textContent = '+' + fmt(game.banked);
  const shownE = presentScore(r);
  const rb = $('#resBest'); rb.style.display = '';
  rb.textContent = (isBest ? 'NEW BEST · ' : 'Best ') + `wave ${e.best} · ${fmtDist(e.bestDist)}`;
  if (endlessRoom() <= 0) rb.textContent += ' · daily endless coins reached (campaign still pays)';
  let doubled = false; const adBtn = $('#btnDouble'), revBtn = $('#btnRevive');
  adBtn.style.display = adsOn() && earned > 0 ? '' : 'none';
  adBtn.onclick = async () => { adBtn.disabled = true; const ok = await Ads.showRewarded('double-coins'); adBtn.disabled = false; if (ok && !doubled) { doubled = true; S.coins += earned; persist(); refresh(); SFX.coin(); toast(`Doubled! +${fmt(earned * 2)} coins`); adBtn.style.display = 'none'; $('#resCoins').textContent = '+' + fmt(game.banked + earned); } else if (!ok) toast('No ad available right now'); };
  const offerRevive = !revived && adsOn() && (!IS_PORTAL || performance.now() - lastReviveOffer > 180000);
  if (offerRevive && IS_PORTAL) lastReviveOffer = performance.now();
  revBtn.style.display = offerRevive ? '' : 'none';
  revBtn.onclick = async () => { revBtn.disabled = true; const ok = await Ads.showRewarded('revive'); revBtn.disabled = false; if (ok) { revived = true; show('hud'); game.revive(); gameplay(true); } else toast('No ad available right now'); };
  $('#btnNext').textContent = 'PLAY AGAIN';
  $('#btnNext').onclick = () => play('endless');
  $('#btnMenu').onclick = () => { refresh(); show('menu'); };
  const ranksE = $('#btnResRanks'); if (ranksE) ranksE.onclick = () => openBoard();
  offerChallenge(shownE.score, shownE.best);
  await y8GameOver();
  show('result');
  if (AUTOPLAY) setTimeout(() => $('#btnNext').click(), 2500);
}

function rowEl(rank, name, avatar, score, me) {
  const row = document.createElement('div');
  row.className = 'lbr' + (me ? ' me' : '');
  const rk = document.createElement('span'); rk.className = 'rk'; rk.textContent = rank ? String(rank) : '·';
  const nm = document.createElement('span'); nm.className = 'nm';
  const who = document.createElement('span'); who.textContent = (avatar ? avatar + ' ' : '') + (name || 'Player');
  nm.appendChild(who);
  const sc = document.createElement('b'); sc.textContent = fmtScore(score);
  row.append(rk, nm, sc);
  return row;
}
async function paintDailyBoard(key, youScore, postedRank) {
  const board = $('#resBoard'), rankEl = $('#resRank');
  if (!board) return;
  board.hidden = false;
  board.replaceChildren();
  const head = document.createElement('p'); head.className = 'note'; head.textContent = `Daily board · ${key}`;
  board.appendChild(head);
  const data = await fetchScores('day', 10, key);
  const p = ensureNickname();
  const mineName = nicknameOf(p);
  if (!data) {
    const note = document.createElement('p'); note.className = 'note';
    note.textContent = 'Daily board is offline. Your score is saved on this device.';
    board.appendChild(note);
    if (youScore > 0) board.appendChild(rowEl(postedRank, mineName, p.avatar, youScore, true));
    if (rankEl) {
      rankEl.hidden = false;
      rankEl.textContent = postedRank ? `Daily rank #${postedRank}` : 'Daily rank unavailable';
    }
    return;
  }
  const entries = data.entries.slice(0, 10);
  if (!entries.length) {
    const empty = document.createElement('p'); empty.className = 'note';
    empty.textContent = 'No daily scores yet. A scored run can be first.';
    board.appendChild(empty);
  }
  let seen = false;
  entries.forEach((e, i) => {
    if (!e || typeof e !== 'object') return;
    const me = e.nickname === mineName;
    if (me) seen = true;
    board.appendChild(rowEl(i + 1, e.nickname || 'Player', e.avatar || '', e.score, me));
  });
  let rank = postedRank || null;
  if (!rank && seen) {
    const i = entries.findIndex(e => e && e.nickname === mineName);
    if (i >= 0) rank = i + 1;
  }
  if (youScore > 0 && !seen) board.appendChild(rowEl(rank, mineName, p.avatar, youScore, true));
  if (rankEl) {
    rankEl.hidden = false;
    rankEl.textContent = rank ? `Daily rank #${rank}` : (youScore > 0 ? 'Outside the top 10' : 'Daily rank unavailable');
  }
}
async function showDailyResult(r, opt = {}) {
  const preview = !!(opt && opt.preview);
  if (!preview) { S.runs++; gameplay(false); lastWin = false; }
  const key = r.date || londonKey();
  const state = loadDaily();
  const practice = !!r.practice;
  let earned = 0;
  if (!preview) {
    const room = game.dailyCoinRoom0 || 0;
    const total = Math.min(Math.floor(r.coins), room);
    earned = Math.max(0, total - (game.banked || 0));
    game.banked = (game.banked || 0) + earned;
    noteCoins(state, key, earned);
    if (!practice) {
      const score = scoreOf(Object.assign({ endless: true }, r));
      const done = commitScored(state, key, { score, wave: r.wave, dist: r.dist });
      if (done.trim) game.squadTrim = true;
      r._score = score;
      r._committed = done.ok;
    }
    S.coins += earned;
    saveDaily(state);
    persist();
    refresh();
  }
  const plan = planFor(key);
  const score = preview ? (r.score | 0) : (practice ? (state.days[key] && state.days[key].score) || 0 : (r._score || scoreOf(Object.assign({ endless: true }, r))));
  $('#resTitle').textContent = `Daily #${plan.number}`;
  $('#resTitle').className = practice ? 'lose' : 'win';
  $('#resSub').textContent = `${plan.modifier.name} · wave ${r.wave} · ${fmtDist(r.dist)} · ${r.kills} zombies`;
  const modeEl = $('#resMode');
  if (modeEl) {
    modeEl.hidden = false;
    modeEl.className = 'resmode ' + (practice ? 'practice' : 'scored');
    modeEl.textContent = practice ? 'PRACTICE - not scored' : 'SCORED';
  }
  $('#resCoins').textContent = '+' + fmt(preview ? (r.coins || 0) : (game.banked || earned));
  const n = $('#resScoreN'); if (n) n.textContent = fmtScore(practice ? scoreOf(Object.assign({ endless: true }, r)) : score);
  const cap = $('#resScore span'); if (cap) cap.textContent = practice ? 'THIS RUN' : 'SCORE';
  const rb = $('#resBest'); rb.style.display = '';
  const day = state.days[key];
  rb.textContent = practice
    ? 'PRACTICE - not scored'
    : (day && day.scored ? `Scored · wave ${day.wave} · ${fmtDist(day.dist)}` : 'Scored');
  const block = $('#resScore'); if (block) block.classList.toggle('fresh', !practice);
  const adBtn = $('#btnDouble'), revBtn = $('#btnRevive');
  adBtn.style.display = !preview && adsOn() && earned > 0 ? '' : 'none';
  let doubled = false;
  adBtn.onclick = async () => { adBtn.disabled = true; const ok = await Ads.showRewarded('double-coins'); adBtn.disabled = false; if (ok && !doubled) { doubled = true; S.coins += earned; persist(); refresh(); SFX.coin(); toast(`Doubled! +${fmt(earned * 2)} coins`); adBtn.style.display = 'none'; $('#resCoins').textContent = '+' + fmt((game.banked || 0) + earned); } else if (!ok) toast('No ad available right now'); };
  const offerRevive = !preview && !practice && !revived && adsOn() && (!IS_PORTAL || performance.now() - lastReviveOffer > 180000);
  if (offerRevive && IS_PORTAL) lastReviveOffer = performance.now();
  revBtn.style.display = offerRevive ? '' : 'none';
  revBtn.onclick = async () => { revBtn.disabled = true; const ok = await Ads.showRewarded('revive'); revBtn.disabled = false; if (ok) { revived = true; show('hud'); game.revive(); gameplay(true); } else toast('No ad available right now'); };
  $('#btnNext').textContent = practice ? 'PRACTICE AGAIN' : 'PRACTICE RUN';
  $('#btnNext').onclick = () => play('daily');
  $('#btnMenu').onclick = () => { refresh(); show('menu'); };
  const ranksE = $('#btnResRanks'); if (ranksE) ranksE.onclick = () => openBoard();
  const shownScore = practice ? 0 : score;
  if (!preview && !practice && shownScore > 0) {
    const runMs = Math.max(0, Math.round((game.t - (game.runT0 || game.t)) * 1000));
    submitScore({ score: shownScore, runMs, period: 'day', date: key }).then(res => {
      paintDailyBoard(key, shownScore, res && res.rank);
    }).catch(() => paintDailyBoard(key, shownScore, null));
  } else {
    const you = practice ? ((day && day.scored && day.score) || 0) : shownScore;
    paintDailyBoard(key, you, null);
  }
  const share = $('#btnShareScore'); if (share) share.style.display = 'none';
  if (!preview) await y8GameOver();
  show('result');
}

Game.prototype.revive = function () {
  this.over = false; this.squad = Math.max(5, Math.round(this.peakSquad * 0.3)); this.state = 'play'; this.last = performance.now();
  for (const it of this.items) if (it.k === 'z' && !it.dead) { const y = this.sy(it.at); if (y > this.PY - 260) this.zgone(it); }
  if (this.boss && !this.boss.dead) this.boss.at = this.dist + 330;
  this.pop(200, this.PY - 80, 'REVIVED!', '#4dabf7', 34); this.burst(this.px, this.PY, '#4dabf7', 30, 260);
};

// daily reward modal
function openDaily() {
  const { st, amt } = dailyAmount();
  const done = dailyReady() ? (st - 1) % 7 : ((S.daily.streak - 1) % 7) + 1;
  $('#dailyDays').innerHTML = Array.from({ length: 7 }, (_, i) => `<div class="day ${i < done ? 'got' : ''} ${dailyReady() && i === done ? 'now' : ''}">D${i + 1}</div>`).join('');
  $('#dailyAmt').textContent = dailyReady() ? `🪙 ${fmt(amt)}` : 'Come back tomorrow!';
  $('#btnClaim').style.display = dailyReady() ? '' : 'none';
  $('#btnClaim2').style.display = dailyReady() && adsOn() ? '' : 'none';
  const claim = mult => { S.coins += amt * mult; S.daily = { last: today(), streak: st }; persist(); refresh(); SFX.coin(); haptic('success'); toast(`+${fmt(amt * mult)} coins · ${st}-day streak`); $('#daily').classList.remove('on'); };
  $('#btnClaim').onclick = () => claim(1);
  $('#btnClaim2').onclick = async () => { const ok = await Ads.showRewarded('daily-double'); if (ok) claim(2); else toast('No ad available right now'); };
  $('#daily').classList.add('on');
}

function applyGrant(c) { if (!c) return; for (const id of c.items || []) meta.grant(id, 'Unlocked'); if (c.premium) meta.premium(true); persist(); refresh(); }
const refBy = () => S.referrer || undefined;
const clearedBest = () => Math.max(S.best || 0, Math.max(0, (S.level || 1) - 1));
async function tryPreparedShare(text) {
  if (!net.enabled()) return null;
  try {
    const r = await Promise.race([
      net.post('/shareprep', { game: 'deadspan', text }),
      new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 1200)),
    ]);
    return r && r.id ? r.id : null;
  } catch (e) { return null; }
}
async function syncInvites(cleared) {
  const cl = Math.max(clearedBest(), cleared || 0);
  if (S.referrer && cl >= 1 && !S.refInviteePaid) { S.refPending = true; persist(); }
  if (!net.enabled()) return null;
  try {
    const r = await net.post('/ref', { game: 'deadspan', ref: S.referrer || undefined, cleared: cl });
    if (!r || r.error) return r;
    let got = 0;
    if (r.bonus && !S.refInviteePaid) { S.coins += r.bonus; S.refInviteePaid = true; S.refPending = false; got += r.bonus; toast(`Invite bonus: +${fmt(r.bonus)} coins!`); }
    if (r.claim) { S.coins += r.claim; got += r.claim; toast(`A friend finished level 1! +${fmt(r.claim)} coins`); }
    S.inviteStats = { invites: r.invites || 0, cleared: r.cleared || 0, earned: r.earned || 0 };
    persist(); if (got) { SFX.coin(); haptic('success'); } refresh(); renderInviteStats();
    return r;
  } catch (e) { return null; }
}
async function doShare(text) {
  const preparedId = await tryPreparedShare(text);
  const res = await shareInvite(CFG.BOT_USERNAME, text, { preparedId, title: CFG.GAME_NAME });
  if (res.aborted) return;
  if (res.method === 'copy' && res.ok) toast('Link copied — send it to a friend!');
  else if (!res.ok) toast('Could not share just now. Try Copy link in Invite.');
}
function savedBest() {
  const p = loadProfile();
  return Math.max(clampScore(p.bestAll), clampScore(p.campaign && p.campaign.all), clampScore(p.endless && p.endless.all));
}
function syncChallengeButtons() {
  const best = savedBest();
  const show = !IS_PORTAL && best > 0;
  for (const id of ['#btnChallenge', '#btnPauseChallenge']) {
    const el = $(id);
    if (el) el.hidden = !show;
  }
  if (show && rankMemo.score == null) primeRank(best);
}
let challengeOffer = null;
let rankMemo = { score: null, rank: null, pending: null, submitScore: null, submitRank: null };
function noteSubmitRank(score, rank) {
  rankMemo.submitScore = score;
  rankMemo.submitRank = rank;
  if (rankMemo.score === score && !rankMemo.rank) rankMemo.rank = rank;
}
function primeRank(score) {
  const s = clampScore(score);
  if (rankMemo.score === s && rankMemo.pending) return rankMemo.pending;
  rankMemo = { score: s, rank: null, pending: null, submitScore: rankMemo.submitScore, submitRank: rankMemo.submitRank };
  rankMemo.pending = (async () => {
    let rank = null;
    try {
      const data = await fetchScores('week', 50);
      rank = rankOnBoard(data && data.entries, nicknameOf(ensureNickname()), currentWords());
    } catch (e) {}
    if (!rank && rankMemo.submitScore === s) rank = rankMemo.submitRank;
    rankMemo.rank = rank || null;
    return rankMemo.rank;
  })();
  return rankMemo.pending;
}
async function rankFor(score, waitMs) {
  const s = clampScore(score);
  if (rankMemo.score !== s) primeRank(s);
  if (rankMemo.rank) return rankMemo.rank;
  if (waitMs && rankMemo.pending) {
    await Promise.race([rankMemo.pending.catch(() => null), new Promise(r => setTimeout(r, waitMs))]);
  }
  return rankMemo.score === s ? rankMemo.rank : null;
}
function offerChallenge(score, best) {
  challengeOffer = { score: clampScore(score), best: Math.max(clampScore(score), clampScore(best)) };
  const shareBtn = $('#btnShareScore');
  if (shareBtn) shareBtn.style.display = IS_PORTAL ? 'none' : '';
  if (challengeOffer.score > 0) primeRank(challengeOffer.score);
  syncChallengeButtons();
}
async function tryPreparedChallenge(score, best, rank, link) {
  if (!net.enabled()) return null;
  const body = { game: 'deadspan', score, best };
  if (Number.isInteger(rank) && rank >= 1) body.rank = rank;
  try {
    const r = await Promise.race([
      net.post('/shareprep', body),
      new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 1500)),
    ]);
    // Old workers return {id} for a ref_ link. Only a kind:'challenge' message carries the ch_ link.
    if (r && r.kind === 'challenge' && r.id && r.link === link) return String(r.id);
    return null;
  } catch (e) { return null; }
}
async function doChallenge(score, best, btn) {
  if (btn) btn.disabled = true;
  try {
    const s = clampScore(score);
    const b = Math.max(s, clampScore(best));
    const text = challengeText(s);
    const link = challengeLink(CFG.BOT_USERNAME, s);
    haptic('light');
    const rank = await rankFor(s, inTelegram ? 700 : 0);
    const preparedId = inTelegram ? await tryPreparedChallenge(s, b, rank, link) : null;
    const file = inTelegram ? null : await scoreCardFile({ score: s, best: b, rank });
    const res = await shareContent({ link, text, title: CFG.GAME_NAME, file, preparedId });
    if (res.aborted) return;
    if (res.method === 'copy' && res.ok) toast('Link copied — send it to a friend!');
    else if (!res.ok) toast('Could not share just now. Try Copy link in Invite.');
  } catch (e) {
    toast('Could not share just now. Try Copy link in Invite.');
  } finally {
    if (btn) btn.disabled = false;
  }
}
async function paintChallengeBanner() {
  const el = $('#challengeBanner');
  const tx = $('#challengeBannerText');
  if (!el || !tx) return;
  if (!challenge) { el.hidden = true; tx.textContent = ''; return; }
  const words = currentWords();
  let name = null;
  try {
    const [week, all] = await Promise.all([fetchScores('week', 50), fetchScores('all', 50)]);
    const fromWeek = uniqueNicknameForScore(week && week.entries, challenge.score, words);
    const fromAll = uniqueNicknameForScore(all && all.entries, challenge.score, words);
    if (fromWeek && fromAll && fromWeek !== fromAll) name = null;
    else name = fromWeek || fromAll || null;
    if (name && !isListNickname(name, words)) name = null;
  } catch (e) { name = null; }
  tx.textContent = bannerText(challenge.score, name, words);
  el.hidden = false;
}
function renderInviteStats() {
  const box = $('#inviteStats'); if (!box) return;
  if (net.enabled() && S.inviteStats) {
    const s = S.inviteStats;
    box.innerHTML = `<div><b class="n">${s.invites || 0}</b> friend${(s.invites === 1) ? '' : 's'} joined</div><div>${s.cleared || 0} finished level 1 · you've earned 🪙 ${fmt(s.earned || 0)}</div>`;
  } else {
    box.innerHTML = `<p class="blurb">Your link works now. Coin rewards (🪙 ${fmt(CFG.REFERRAL_BONUS)} each, once a friend finishes level 1) start when leaderboards go live.${S.refPending ? ' Your own bonus is saved and will be added then.' : ''}</p>`;
  }
}
function openInvite() {
  const el = $('#inviteLink'); if (el) el.textContent = inviteLink(CFG.BOT_USERNAME);
  renderInviteStats();
  $('#invite').classList.add('on');
  syncInvites();
}

function openSettings() {
  unlockAudio(); startMusic();
  const sx = $('#sfxVol'), mu = $('#musVol');
  if (sx) sx.value = S.sfx ?? 80;
  if (mu) mu.value = S.music ?? 45;
  applyAudio();
  $('#settings').classList.add('on');
}
function paintNick() {
  const p = ensureNickname();
  const name = $('#nickName'), av = $('#nickAvatar');
  if (name) name.textContent = nicknameOf(p);
  if (av) av.textContent = p.avatar || '';
}
let nickPage = 0;
function renderPicker() {
  const box = $('#nickPick'); if (!box) return;
  box.hidden = false; box.replaceChildren();
  const words = currentWords();
  const p = loadProfile();
  const tools = document.createElement('div'); tools.className = 'nicktools';
  const shuffle = document.createElement('button'); shuffle.type = 'button'; shuffle.textContent = 'Shuffle';
  shuffle.onclick = () => {
    const w = currentWords(); const prof = loadProfile();
    prof.adj = w.adjectives[Math.floor(Math.random() * w.adjectives.length)];
    prof.noun = w.nouns[Math.floor(Math.random() * w.nouns.length)];
    saveProfile(prof); paintNick(); renderPicker();
  };
  const done = document.createElement('button'); done.type = 'button'; done.textContent = 'Done';
  done.onclick = () => { box.hidden = true; };
  tools.append(shuffle, done); box.appendChild(tools);
  const avs = document.createElement('div'); avs.className = 'avatars';
  for (const em of AVATARS) {
    const b = document.createElement('button'); b.type = 'button'; b.textContent = em;
    if (em === p.avatar) b.className = 'on';
    b.onclick = () => { const prof = loadProfile(); prof.avatar = em; saveProfile(prof); paintNick(); renderPicker(); };
    avs.appendChild(b);
  }
  box.appendChild(avs);
  const cols = document.createElement('div'); cols.className = 'nickcols';
  const pageSize = 5;
  const pages = Math.max(words.adjectives.length, words.nouns.length);
  const pageCount = Math.max(1, Math.ceil(pages / pageSize));
  nickPage = Math.max(0, Math.min(nickPage, pageCount - 1));
  for (const kind of ['adjectives', 'nouns']) {
    const col = document.createElement('div');
    const slice = words[kind].slice(nickPage * pageSize, nickPage * pageSize + pageSize);
    for (const w of slice) {
      const b = document.createElement('button'); b.type = 'button'; b.textContent = w;
      if (w === p[kind === 'adjectives' ? 'adj' : 'noun']) b.className = 'on';
      b.onclick = () => {
        const prof = loadProfile();
        if (kind === 'adjectives') prof.adj = w; else prof.noun = w;
        saveProfile(prof); paintNick(); renderPicker();
      };
      col.appendChild(b);
    }
    cols.appendChild(col);
  }
  box.appendChild(cols);
  if (pageCount > 1) {
    const more = document.createElement('div'); more.className = 'pager';
    const prev = document.createElement('button'); prev.type = 'button'; prev.textContent = 'Prev'; prev.disabled = nickPage <= 0;
    const mid = document.createElement('button'); mid.type = 'button'; mid.textContent = (nickPage + 1) + ' / ' + pageCount; mid.disabled = true;
    const next = document.createElement('button'); next.type = 'button'; next.textContent = 'Next'; next.disabled = nickPage >= pageCount - 1;
    prev.onclick = () => { nickPage--; renderPicker(); };
    next.onclick = () => { nickPage++; renderPicker(); };
    more.append(prev, mid, next); box.appendChild(more);
  }
  if (words.source === 'fallback') {
    const note = document.createElement('p'); note.className = 'note';
    note.textContent = 'Using the offline word list. Names are still picked from the list, never typed.';
    box.appendChild(note);
  }
}
let boardPeriod = 'week';
async function loadBoard() {
  const list = $('#boardList'), note = $('#boardNote'), you = $('#boardYou');
  if (!list || !you) return;
  const p = loadProfile();
  you.replaceChildren();
  const lab = document.createElement('span');
  lab.textContent = boardPeriod === 'week' ? 'Your best this week' : 'Your best';
  const val = document.createElement('b');
  const showWeek = boardPeriod === 'week';
  const mine = showWeek ? (p.bestWk === isoWeek() ? (p.bestWeek || 0) : 0) : (p.bestAll || 0);
  val.textContent = mine ? fmtScore(mine) : '—';
  you.append(lab, val);
  list.replaceChildren();
  const waiting = document.createElement('p'); waiting.className = 'note'; waiting.textContent = 'Loading…';
  list.appendChild(waiting);
  if (note) note.textContent = '';
  const data = await fetchScores(boardPeriod);
  list.replaceChildren();
  if (!data) {
    if (note) note.textContent = 'Can’t reach the ranks right now. Your best on this device is still here.';
    return;
  }
  if (note) note.textContent = data.weekKey && boardPeriod === 'week' ? 'Week ' + data.weekKey : '';
  if (!data.entries.length) {
    const empty = document.createElement('p'); empty.className = 'note';
    empty.textContent = boardPeriod === 'week' ? 'No scores yet this week. Finish a run to be first.' : 'No scores yet. Finish a run to be first.';
    list.appendChild(empty);
    return;
  }
  const mineName = nicknameOf(p);
  data.entries.slice(0, 5).forEach((e, i) => {
    if (!e || typeof e !== 'object') return;
    const row = document.createElement('div'); row.className = 'lbr' + (e.nickname === mineName ? ' me' : '');
    const rk = document.createElement('span'); rk.className = 'rk'; rk.textContent = String(i + 1);
    const nm = document.createElement('span'); nm.className = 'nm';
    const who = document.createElement('span'); who.textContent = (e.avatar ? e.avatar + ' ' : '') + (e.nickname || 'Player');
    nm.appendChild(who);
    if (e.platform) { const pl = document.createElement('small'); pl.className = 'pl'; pl.textContent = String(e.platform); nm.appendChild(pl); }
    const sc = document.createElement('b'); sc.textContent = fmtScore(e.score);
    row.append(rk, nm, sc); list.appendChild(row);
  });
}
function openBoard() {
  paintNick();
  const pick = $('#nickPick'); if (pick) pick.hidden = true;
  $('#tabWeek').classList.toggle('on', boardPeriod === 'week');
  $('#tabAll').classList.toggle('on', boardPeriod === 'all');
  $('#board').classList.add('on');
  loadBoard();
}
function setPause(v) {
  const pv = $('#pauseOv'); if (!pv) return;
  if (!$('#hud').classList.contains('on')) return;
  if (v && game.state !== 'play') return;
  if (!v && game.state !== 'paused') return;
  game.pause(v); game.steer = 0; pv.classList.toggle('on', v); gameplay(!v);
  if (v) syncChallengeButtons();
}
function bindPad(el, dir) {
  if (!el) return;
  const down = e => { e.preventDefault(); el.setPointerCapture && el.setPointerCapture(e.pointerId); game.steer = dir; unlockAudio(); };
  const up = e => { if (e && e.pointerId != null && el.hasPointerCapture && el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId); if (game.steer === dir) game.steer = 0; };
  el.addEventListener('pointerdown', down);
  el.addEventListener('pointerup', up);
  el.addEventListener('pointercancel', up);
}

$('#btnStyle').onclick = () => meta.open('daily');
$('#btnPass').onclick = () => meta.open('pass');
$('#btnRanks').onclick = () => openBoard();
$('#btnPlay').onclick = () => play();
$('#btnEndless').onclick = () => play('endless');
const dailyRunBtn = $('#btnDailyRun');
if (dailyRunBtn) dailyRunBtn.onclick = () => play('daily');
$('#btnShop').onclick = () => { refresh(); $('#shop').classList.add('on'); requestAnimationFrame(fitFrames); };
$('#btnDaily').onclick = openDaily;
$('#btnInvite').onclick = () => { if (ARCADE) return; openInvite(); };
const menuChallenge = $('#btnChallenge');
if (menuChallenge) menuChallenge.onclick = () => { const b = savedBest(); if (b > 0) doChallenge(b, b, menuChallenge); };
const pauseChallenge = $('#btnPauseChallenge');
if (pauseChallenge) pauseChallenge.onclick = () => { const b = savedBest(); if (b > 0) doChallenge(b, b, pauseChallenge); };
const scoreShare = $('#btnShareScore');
if (scoreShare) scoreShare.onclick = () => { if (challengeOffer) doChallenge(challengeOffer.score, challengeOffer.best, scoreShare); };
$('#btnShareInvite').onclick = () => doShare(`I'm holding the bridge in Deadspan. Bet you can't beat level ${S.best || S.level}! 🧟`);
$('#btnCopyInvite').onclick = async () => { const r = await copyInvite(CFG.BOT_USERNAME, `I'm holding the bridge in Deadspan. Bet you can't beat my score! 🧟`); toast(r.ok ? 'Link copied — send it to a friend!' : 'Could not copy the link'); };
$('#btnSound').onclick = () => openSettings();
const howBtn = $('#btnHow'); if (howBtn) howBtn.onclick = () => replayCoach();
const howSet = $('#btnHowSettings'); if (howSet) howSet.onclick = () => replayCoach();
$('#btnMute').onclick = () => { S.sound = !S.sound; applyAudio(); persist(); if (S.sound !== false) { unlockAudio(); startMusic(); } };
$('#sfxVol').oninput = () => { S.sfx = +$('#sfxVol').value; if ((S.sfx > 0 || (S.music ?? 0) > 0) && S.sound === false) S.sound = true; applyAudio(); persist(); };
$('#musVol').oninput = () => { S.music = +$('#musVol').value; if ((S.music > 0 || (S.sfx ?? 0) > 0) && S.sound === false) S.sound = true; applyAudio(); persist(); };
$('#btnNick').onclick = () => { const box = $('#nickPick'); if (box && !box.hidden) { box.hidden = true; return; } renderPicker(); };
$('#tabWeek').onclick = () => { boardPeriod = 'week'; $('#tabWeek').classList.add('on'); $('#tabAll').classList.remove('on'); loadBoard(); };
$('#tabAll').onclick = () => { boardPeriod = 'all'; $('#tabAll').classList.add('on'); $('#tabWeek').classList.remove('on'); loadBoard(); };
const seasonBtn = $('#btnSeason');
if (seasonBtn) { seasonBtn.style.display = inTelegram && CFG.LEADERBOARDS ? '' : 'none'; seasonBtn.onclick = () => { $('#board').classList.remove('on'); meta.open('ranks'); }; }
$('#btnPause').onclick = e => { e.stopPropagation(); setPause(true); };
$('#btnResume').onclick = () => setPause(false);
$('#btnPauseSettings').onclick = () => openSettings();
  $('#btnPauseMenu').onclick = () => {
    game.steer = 0;
    const quitDaily = game.dailyPlan && !game.dailyPractice && !game.over && (game.state === 'play' || game.state === 'paused');
    $('#pauseOv').classList.remove('on');
    if (quitDaily) {
      game.state = 'idle';
      showDailyResult({
        win: false, endless: true, daily: true, practice: false,
        wave: game.wave, dist: game.dist, L: game.L, coins: Math.floor(game.coins),
        kills: game.kills, peak: game.peakSquad, date: game.dailyPlan.key,
        modifier: game.dailyPlan.modifier.name, dailyNumber: game.dailyPlan.number,
      });
      return;
    }
    game.state = 'idle'; gameplay(false); refresh(); show('menu');
  };
$('#pauseOv').addEventListener('pointerdown', e => { if (e.target === $('#pauseOv')) setPause(false); });
bindPad($('#padL'), -1); bindPad($('#padR'), 1);
window.addEventListener('keydown', e => {
  if (e.key === 'Escape' || e.key === 'p' || e.key === 'P') {
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
    if ($('#hud').classList.contains('on') && (game.state === 'play' || game.state === 'paused')) { e.preventDefault(); setPause(game.state === 'play'); }
  }
});
for (const b of document.querySelectorAll('[data-close]')) b.onclick = () => b.closest('.modal').classList.remove('on');
function syncHostFocus() {
  if (TARGET !== 'y8' || heldByAd) return;
  const lost = document.hidden || !document.hasFocus();
  setFocusMute(lost);
}
document.addEventListener('visibilitychange', () => {
  if (heldByAd) return;
  const po = document.getElementById('pauseOv');
  if (document.hidden || !(po && po.classList.contains('on'))) game.pause(document.hidden);
  syncHostFocus();
});
if (TARGET === 'y8') {
  window.addEventListener('blur', () => {
    if (heldByAd) return;
    setFocusMute(true);
    if (game.state === 'play') game.pause(true);
  });
  window.addEventListener('focus', () => {
    if (heldByAd || document.hidden) return;
    setFocusMute(false);
    const po = document.getElementById('pauseOv');
    if (game.state === 'paused' && !(po && po.classList.contains('on'))) game.pause(false);
  });
}
if (inTelegram && window.Telegram.WebApp.onEvent) window.Telegram.WebApp.onEvent('viewportChanged', () => game.resize());
if (IS_PORTAL) {
  // no Telegram invites, no Stars shop, no cross-links or outgoing links on web portals
  for (const sel of ['#btnInvite', '#btnShareScore', '#btnChallenge', '#btnPauseChallenge', '#starList', '#moreGames', '#menu footer']) { const el = $(sel); if (el) el.style.display = 'none'; }
  const sl = $('#starList'); if (sl && sl.previousElementSibling && sl.previousElementSibling.tagName === 'H3') sl.previousElementSibling.style.display = 'none';
  for (const b of document.querySelectorAll('button.ad')) b.textContent = b.textContent.replace(/^▶/, '🎬');
}
Ads.preload();
if (!IS_PORTAL) Payments.claim().then(c => { if (c && ((c.items || []).length || c.premium)) { applyGrant(c); toast('Purchase delivered!'); } });
meta.checkRewards();
syncInvites();
refresh();
ensureNickname();
paintNick();
loadWordBank().then(() => { paintNick(); return paintChallengeBanner(); }).catch(() => paintChallengeBanner());
const loadT0 = performance.now();
loadAssets(p => {
  const pct = Math.round(p * 100);
  $('#loadFill').style.width = pct + '%';
  const bar = $('#loadBar'); if (bar) bar.setAttribute('aria-valuenow', String(pct));
  const txt = $('#loadTxt'); if (txt) txt.textContent = p < 1 ? `Loading the horde… ${pct}%` : 'Ready';
}).then(async () => {
  const wait = 380 - (performance.now() - loadT0);
  if (wait > 0) await new Promise(r => setTimeout(r, wait));
  game.bg = null; meta.reapply(); show('menu'); loadingDone();
  const shot = DEVOK ? new URLSearchParams(location.search).get('shot') : '';
  if (AUTOPLAY && !shot) setTimeout(play, 400);
  if (shot === 'run' || shot === 'practice-run') setTimeout(() => play('daily'), 400);
  if (shot === 'scored' || shot === 'practice' || shot === 'board') setTimeout(() => previewDailyEnd(shot), 250);
});
function previewDailyEnd(kind) {
  const key = londonKey();
  const plan = planFor(key);
  const practice = kind === 'practice';
  showDailyResult({
    win: false, endless: true, daily: true, practice,
    wave: 7, dist: 4280, coins: 36, kills: 84, peak: 14,
    date: key, modifier: plan.modifier.name, dailyNumber: plan.number,
    score: 70428,
  }, { preview: true });
}
if (DEVOK) {
  window.__board = { detectPlatform, isArcadeContext, scoreOf, loadProfile, submitScore, notifyParent, fetchScores, parseWords, fmtScore };
  window.__challenge = { parseChallengeParam, challengeText, isListNickname, drawScoreCard, bannerText };
  window.__daily = { londonKey, planFor, firstSpawns, loadDaily, previewDailyEnd };
}
