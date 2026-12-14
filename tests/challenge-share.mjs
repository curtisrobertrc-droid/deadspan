// Headless browser checks with a mocked Telegram.WebApp.
// Run: node tests/challenge-share.mjs
// Needs Google Chrome and puppeteer-core (NODE_PATH or /tmp/ptest/node_modules).
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire('/tmp/ptest/package.json');
const puppeteer = require('puppeteer-core');

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const artifacts = '/opt/cursor/artifacts';
const MIME = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css',
  '.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg',
};

const words = {
  adjectives: ['Swift', 'Brave', 'Icy', 'Calm'],
  nouns: ['Raven', 'Bridge', 'Pebble', 'Scout'],
};
const entries = [
  { nickname: 'Brave Bridge', score: 40000, avatar: '⭐', platform: 'web' },
  { nickname: 'Swift Raven', score: 15000, avatar: '🦅', platform: 'telegram' },
  { nickname: 'Icy Pebble', score: 12345, avatar: '🌙', platform: 'web' },
  { nickname: 'Haxxor Kid', score: 999, avatar: '<img>', platform: 'web' },
  { nickname: 'DROP TABLE', score: 999, avatar: 'x', platform: 'web' },
];
function serve() {
  const server = createServer(async (req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    let rel = decodeURIComponent(url.pathname);
    if (rel.endsWith('/')) rel += 'index.html';
    const file = path.join(root, path.normalize(rel));
    if (!file.startsWith(root)) { res.writeHead(403); res.end(); return; }
    try {
      const buf = await readFile(file);
      res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
      res.end(buf);
    } catch (e) {
      res.writeHead(404); res.end('missing');
    }
  });
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(server)));
}

async function arm(page, hooks) {
  const posts = [];
  page.on('pageerror', err => hooks.errors.push(String(err)));
  await page.setRequestInterception(true);
  page.on('request', req => {
    const url = req.url();
    const cors = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    };
    const respond = (status, contentType, body) => req.respond({ status, contentType, headers: cors, body });
    try {
      if (req.method() === 'OPTIONS') return req.respond({ status: 204, headers: cors });
      if (url.includes('telegram.org')) return respond(200, 'application/javascript', '/* telegram mocked */');
      if (url.includes('adsgram') || url.includes('sad.adsgram.ai')) return req.abort();
      if (url.includes('deadspan-arcade.curtis-robert-rc.workers.dev')) {
        if (url.includes('nickname-words')) return respond(200, 'application/json', JSON.stringify(words));
        if (req.method() === 'POST') return respond(200, 'application/json', JSON.stringify({ ok: true, rank: 2 }));
        return respond(200, 'application/json', JSON.stringify({ game: 'deadspan', period: 'week', weekKey: '2026-W50', entries }));
      }
      if (url.includes('workers.dev')) {
        const raw = req.postData() || '{}';
        let body = {};
        try { body = JSON.parse(raw); } catch (e) {}
        posts.push({ url, body });
        if (url.includes('/shareprep')) {
          if (hooks.shareMode === 'old') return respond(200, 'application/json', JSON.stringify({ id: 'old-1' }));
          const link = `https://t.me/DeadspanGameBot?startapp=ch_${body.score}_555`;
          return respond(200, 'application/json', JSON.stringify({ id: 'prep-1', kind: 'challenge', link }));
        }
        return respond(200, 'application/json', JSON.stringify({ ok: true, rewards: [], bonus: 0, claim: 0, invites: 0, cleared: 0, earned: 0 }));
      }
      return req.continue();
    } catch (e) {
      try { req.abort(); } catch (e2) {}
    }
  });
  return posts;
}

async function bootTelegram(page) {
  await page.evaluateOnNewDocument(() => {
    const start = new URLSearchParams(location.search).get('startapp') || '';
    localStorage.clear();
    localStorage.setItem('deadspan_arcade_profile_v1', JSON.stringify({
      adj: 'Swift', noun: 'Raven', avatar: '🦅',
      campaign: { all: 15000, week: 15000, wk: '2026-W50' },
      endless: { all: 0, week: 0, wk: '' },
      bestAll: 15000, bestWeek: 15000, bestWk: '2026-W50',
    }));
    localStorage.setItem('deadspan_save_v1', JSON.stringify({ v: 1, level: 1, coins: 0, best: 0, up: { rate: 0, dmg: 0, squad: 0 }, daily: { last: '', streak: 0 }, runs: 0, sound: true, sfx: 0, music: 0, refClaimed: false }));
    window.__shares = [];
    const noop = () => {};
    window.Telegram = { WebApp: {
      initData: 'query_id=test&user=%7B%22id%22%3A555%7D&auth_date=1&hash=abc',
      initDataUnsafe: { user: { id: 555, first_name: 'Not Shown' }, start_param: start },
      ready: noop, expand: noop, disableVerticalSwipes: noop,
      setHeaderColor: noop, setBackgroundColor: noop,
      isVersionAtLeast: () => true,
      HapticFeedback: { impactOccurred: noop, notificationOccurred: noop },
      shareMessage(id, cb) { window.__shares.push({ type: 'shareMessage', id }); if (cb) cb(true); },
      openTelegramLink(url) { window.__shares.push({ type: 'telegram', url }); },
    } };
  });
}

async function bootWeb(page) {
  await page.evaluateOnNewDocument(() => {
    localStorage.clear();
    localStorage.setItem('deadspan_arcade_profile_v1', JSON.stringify({
      adj: 'Swift', noun: 'Raven', avatar: '🦅',
      campaign: { all: 15000, week: 15000, wk: '2026-W50' },
      endless: { all: 0, week: 0, wk: '' },
      bestAll: 15000, bestWeek: 15000, bestWk: '2026-W50',
    }));
    localStorage.setItem('deadspan_save_v1', JSON.stringify({ v: 1, level: 1, coins: 0, best: 0, up: { rate: 0, dmg: 0, squad: 0 }, daily: { last: '', streak: 0 }, runs: 0, sound: false, sfx: 0, music: 0 }));
    window.__shares = [];
    window.__copied = '';
    const share = async data => {
      const files = [];
      for (const f of data.files || []) files.push({ name: f.name, type: f.type, size: f.size });
      window.__shares.push({ type: 'web', title: data.title, text: data.text, url: data.url, files });
    };
    Object.defineProperty(navigator, 'share', { configurable: true, writable: true, value: share });
    Object.defineProperty(navigator, 'canShare', { configurable: true, writable: true, value: data => !!(data && data.files && data.files.length) });
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async s => { window.__copied = s; } } });
  });
}

async function bootPortal(page) {
  await page.evaluateOnNewDocument(() => {
    window.PORTAL = 'itch';
    localStorage.clear();
    localStorage.setItem('deadspan_arcade_profile_v1', JSON.stringify({
      adj: 'Swift', noun: 'Raven', avatar: '🦅',
      campaign: { all: 15000, week: 15000, wk: '2026-W50' },
      endless: { all: 0, week: 0, wk: '' },
      bestAll: 15000, bestWeek: 15000, bestWk: '2026-W50',
    }));
  });
}

const fail = (msg, extra) => { console.error(msg, extra || ''); process.exitCode = 1; throw new Error(msg); };

const server = await serve();
const origin = `http://127.0.0.1:${server.address().port}`;
const browser = await puppeteer.launch({
  executablePath: '/usr/bin/google-chrome',
  headless: true,
  args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage'],
});

try {
  const tg = await browser.newPage();
  const tgHooks = { errors: [], shareMode: 'challenge' };
  const tgPosts = await arm(tg, tgHooks);
  await bootTelegram(tg);
  await tg.setViewport({ width: 390, height: 844, deviceScaleFactor: 2 });
  await tg.goto(`${origin}/?startapp=ch_12345_4242`, { waitUntil: 'domcontentloaded' });
  await tg.waitForFunction(() => {
    const b = document.querySelector('#challengeBannerText');
    const menu = document.querySelector('#menu');
    return b && menu && menu.classList.contains('on') && b.textContent === "Beat Icy Pebble's score of 12,345";
  }, { timeout: 20000 });
  const bodyText = await tg.evaluate(() => document.body.innerText);
  if (bodyText.includes('Haxxor') || bodyText.includes('DROP TABLE') || bodyText.includes('Not Shown') || bodyText.includes('<img')) {
    fail('free text from another player was shown', bodyText.slice(0, 500));
  }
  const channel = await tg.evaluate(() => {
    const el = document.querySelector('#channelLink');
    return { hidden: !el || el.hidden, href: el ? (el.getAttribute('href') || '') : '' };
  });
  if (!channel.hidden || channel.href) fail('channel link should stay hidden until CHANNEL_URL is set', channel);
  const referred = await tg.evaluate(() => JSON.parse(localStorage.getItem('deadspan_save_v1') || '{}').referrer);
  if (referred !== '4242') fail('challenge link did not keep the referrer', referred);
  const menuBtn = await tg.$eval('#btnChallenge', el => ({ hidden: el.hidden, text: el.textContent }));
  if (menuBtn.hidden || !menuBtn.text.includes('Challenge a friend')) fail('menu challenge button missing', menuBtn);
  await tg.screenshot({ path: path.join(artifacts, 'challenge-banner.png') });

  await tg.click('#btnPlay');
  await tg.waitForSelector('#hud.on', { timeout: 10000 });
  await tg.click('#btnPause');
  await tg.waitForSelector('#pauseOv.on', { timeout: 5000 });
  const pauseHidden = await tg.$eval('#btnPauseChallenge', el => el.hidden);
  if (pauseHidden) fail('pause screen hid the challenge button');
  await tg.click('#btnResume');
  await tg.waitForFunction(() => !document.querySelector('#pauseOv').classList.contains('on'));
  await tg.evaluate(() => window.__game.lose());
  await tg.waitForFunction(() => {
    const btn = document.querySelector('#btnShareScore');
    const on = document.querySelector('#result').classList.contains('on');
    return on && btn && btn.textContent.includes('Challenge a friend') && getComputedStyle(btn).display !== 'none';
  }, { timeout: 10000 });
  await tg.screenshot({ path: path.join(artifacts, 'challenge-gameover-screen.png') });
  const card = await tg.$('#result .card');
  await card.screenshot({ path: path.join(artifacts, 'challenge-gameover.png') });
  await tg.evaluate(() => {
    const c = document.createElement('canvas');
    window.__challenge.drawScoreCard(c, { score: 12345, best: 15000, rank: 2 });
    c.id = 'shotCard';
    c.style.cssText = 'position:fixed;left:0;top:0;z-index:100;width:390px;height:auto';
    document.body.appendChild(c);
  });
  await (await tg.$('#shotCard')).screenshot({ path: path.join(artifacts, 'challenge-card.png') });
  await tg.evaluate(() => document.getElementById('shotCard').remove());

  await tg.click('#btnShareScore');
  await tg.waitForFunction(() => window.__shares.some(s => s.type === 'shareMessage'), { timeout: 8000 });
  const shares = await tg.evaluate(() => window.__shares);
  const prep = tgPosts.filter(p => p.url.includes('/shareprep'));
  if (!prep.length) fail('shareprep was not called');
  const sent = prep[prep.length - 1].body;
  if (sent.text || sent.nickname || sent.name) fail('shareprep sent free text', sent);
  if (!Number.isInteger(sent.score) || sent.score < 1) fail('shareprep score', sent);
  if (sent.best < sent.score) fail('best below score', sent);
  if (sent.rank !== 2) fail('weekly rank was not sent', sent);
  if (shares.find(s => s.type === 'shareMessage').id !== 'prep-1') fail('shareMessage id', shares);
  if (shares.some(s => s.type === 'telegram')) fail('fell through to openTelegramLink after shareMessage', shares);
  const linked = `https://t.me/DeadspanGameBot?startapp=ch_${sent.score}_555`;
  if (tgHooks.errors.length) fail('page errors', tgHooks.errors);

  tgHooks.shareMode = 'old';
  await tg.goto(`${origin}/?startapp=ch_12345_4242`, { waitUntil: 'domcontentloaded' });
  await tg.waitForFunction(() => document.querySelector('#menu').classList.contains('on') && !document.querySelector('#btnChallenge').hidden, { timeout: 20000 });
  await tg.evaluate(() => { window.__shares = []; document.querySelector('#btnChallenge').click(); });
  try {
    await tg.waitForFunction(() => window.__shares.some(s => s.type === 'telegram'), { timeout: 8000 });
  } catch (e) {
    const dump = await tg.evaluate(() => ({
      shares: window.__shares,
      toast: document.querySelector('#toast') && document.querySelector('#toast').textContent,
      hidden: document.querySelector('#btnChallenge').hidden,
      best: JSON.parse(localStorage.getItem('deadspan_arcade_profile_v1') || '{}').bestAll,
    }));
    console.log('OLD SHARE DUMP', JSON.stringify(dump), 'errors', tgHooks.errors, 'posts', JSON.stringify(tgPosts.filter(p => p.url.includes('shareprep'))));
    throw e;
  }
  const oldShares = await tg.evaluate(() => window.__shares);
  if (oldShares.some(s => s.type === 'shareMessage')) fail('old worker id was used', oldShares);
  const shareUrl = new URL(oldShares.find(s => s.type === 'telegram').url);
  const decoded = decodeURIComponent(shareUrl.searchParams.get('url') || '');
  const text = decodeURIComponent(shareUrl.searchParams.get('text') || '');
  if (decoded !== 'https://t.me/DeadspanGameBot?startapp=ch_15000_555') fail('fallback link', decoded);
  if (text !== 'I scored 15,000 in Deadspan, beat me') fail('fallback text', text);

  await tg.goto(`${origin}/?startapp=ref_88`, { waitUntil: 'domcontentloaded' });
  await tg.waitForSelector('#menu.on', { timeout: 20000 });
  const refOnly = await tg.evaluate(() => ({
    hidden: document.querySelector('#challengeBanner').hidden,
    referrer: JSON.parse(localStorage.getItem('deadspan_save_v1') || '{}').referrer,
    text: document.querySelector('#challengeBannerText').textContent,
  }));
  if (!refOnly.hidden || refOnly.text) fail('ref_ link showed a challenge banner', refOnly);
  if (refOnly.referrer !== '88') fail('ref_ bonus referrer missing', refOnly);

  await tg.goto(`${origin}/?startapp=ch_10_555`, { waitUntil: 'domcontentloaded' });
  await tg.waitForFunction(() => document.querySelector('#challengeBannerText').textContent === 'Beat this score of 10', { timeout: 20000 });
  const self = await tg.evaluate(() => JSON.parse(localStorage.getItem('deadspan_save_v1') || '{}').referrer || '');
  if (self === '555') fail('player was referred by themselves');
  if (tgHooks.errors.length) fail('page errors after navigations', tgHooks.errors);

  const web = await browser.newPage();
  const webHooks = { errors: [], shareMode: 'challenge' };
  const webPosts = await arm(web, webHooks);
  await bootWeb(web);
  await web.setViewport({ width: 390, height: 844, deviceScaleFactor: 1 });
  await web.goto(`${origin}/`, { waitUntil: 'domcontentloaded' });
  await web.waitForFunction(() => document.querySelector('#menu').classList.contains('on') && !document.querySelector('#btnChallenge').hidden, { timeout: 20000 });
  await web.evaluate(() => document.querySelector('#btnChallenge').click());
  await web.waitForFunction(() => window.__shares.some(s => s.type === 'web'), { timeout: 8000 });
  const webShare = await web.evaluate(() => window.__shares.find(s => s.type === 'web'));
  if (webShare.text !== 'I scored 15,000 in Deadspan, beat me') fail('web share text', webShare);
  if (webShare.url !== 'https://t.me/DeadspanGameBot?startapp=ch_15000_0') fail('web share link', webShare);
  if (!webShare.files[0] || webShare.files[0].type !== 'image/png' || webShare.files[0].size < 2000) fail('web share file', webShare.files);
  if (webPosts.some(p => p.url.includes('/shareprep'))) fail('web build called shareprep');
  await web.evaluate(() => { delete navigator.share; window.__shares = []; document.querySelector('#btnChallenge').click(); });
  await web.waitForFunction(() => window.__copied && window.__copied.includes('startapp=ch_15000_0'), { timeout: 8000 });
  const copied = await web.evaluate(() => window.__copied);
  if (!copied.startsWith('I scored 15,000 in Deadspan, beat me\n')) fail('copy fallback', copied);
  if (webHooks.errors.length) fail('web page errors', webHooks.errors);

  const portal = await browser.newPage();
  const portalHooks = { errors: [], shareMode: 'challenge' };
  await arm(portal, portalHooks);
  await bootPortal(portal);
  await portal.setViewport({ width: 390, height: 844, deviceScaleFactor: 1 });
  await portal.goto(`${origin}/`, { waitUntil: 'domcontentloaded' });
  await portal.waitForSelector('#menu.on', { timeout: 20000 });
  const portalState = await portal.evaluate(() => ({
    play: getComputedStyle(document.querySelector('#btnPlay')).display,
    challenge: document.querySelector('#btnChallenge').hidden || getComputedStyle(document.querySelector('#btnChallenge')).display === 'none',
    share: getComputedStyle(document.querySelector('#btnShareScore')).display === 'none',
    pause: document.querySelector('#btnPauseChallenge').hidden || getComputedStyle(document.querySelector('#btnPauseChallenge')).display === 'none',
  }));
  if (portalState.play === 'none') fail('portal hid play', portalState);
  if (!portalState.challenge || !portalState.share || !portalState.pause) fail('portal did not hide challenge buttons', portalState);
  if (portalHooks.errors.length) fail('portal page errors', portalHooks.errors);

  console.log('challenge-share ok', { score: sent.score, link: linked, file: webShare.files[0].size });
} finally {
  await browser.close();
  server.close();
}

if (process.exitCode) process.exit(process.exitCode);
