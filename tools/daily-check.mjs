// Daily seed, spawn determinism, London day numbers, and one scored attempt per day.
// Run: node tools/daily-check.mjs
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  DAILY_EPOCH, DAILY_KEY, STREAK_TRIM, firstSpawns, spawnSignature, planFor, dailyNumber,
  londonKey, prevLondonKey, hashSeed, beginAttempt, commitScored, currentStreak,
  loadDaily, saveDaily, blankDaily,
} from '../js/daily.js';

let failed = 0;
function check(name, ok, detail) {
  if (ok) console.log('ok  ' + name);
  else { failed++; console.log('FAIL ' + name + (detail ? ' — ' + detail : '')); }
}

function memory() {
  const m = {};
  return {
    getItem: k => Object.prototype.hasOwnProperty.call(m, k) ? m[k] : null,
    setItem: (k, v) => { m[k] = String(v); },
  };
}

const dates = ['2026-12-12', '2026-12-13'];
const logs = {};
for (const key of dates) {
  const a = firstSpawns(key, 200);
  const b = firstSpawns(key, 200);
  logs[key] = { seed: a.plan.seed, modifier: a.plan.modifier.name, bossEvery: a.plan.bossEvery, n: a.events.length };
  check(key + ' seed is the date hash', a.plan.seed === hashSeed(key) && a.plan.key === key);
  check(key + ' same seed twice', a.plan.seed === b.plan.seed && a.plan.seed === planFor(key).seed);
  check(key + ' 200 spawn events', a.events.length === 200 && b.events.length === 200);
  const sigA = spawnSignature(a.events);
  const sigB = spawnSignature(b.events);
  check(key + ' identical first 200 spawns', sigA === sigB && sigA.length > 100);
  const bosses = [];
  const deep = firstSpawns(key, 800);
  deep.events.forEach((ev, i) => { if (ev.k === 'boss' && !bosses.length) bosses.push({ i, wave: ev.wave, at: ev.at, hp: ev.hp }); });
  const deep2 = firstSpawns(key, 800);
  const boss2 = deep2.events.find(ev => ev.k === 'boss');
  check(key + ' boss timing stable', bosses.length === 1 && boss2 && boss2.wave === bosses[0].wave && boss2.at === bosses[0].at && boss2.hp === bosses[0].hp, JSON.stringify(bosses[0]));
  check(key + ' boss wave is seeded in range', bosses[0] && bosses[0].wave === a.plan.bossEvery && bosses[0].wave >= 6 && bosses[0].wave <= 9);
  check(key + ' modifier from the list', ['Fog Night', 'Double Gates', 'Heavy Horde', 'Fast Bridge'].includes(a.plan.modifier.name));
}
check('dates differ', spawnSignature(firstSpawns(dates[0], 200).events) !== spawnSignature(firstSpawns(dates[1], 200).events));
check('modifier or seed differs across those dates', logs[dates[0]].seed !== logs[dates[1]].seed);

check('number 1 is epoch', dailyNumber(DAILY_EPOCH) === 1 && dailyNumber('2026-01-01') === 1);
check('12 Dec 2026 is 346', dailyNumber('2026-12-12') === 346);
check('prev day', prevLondonKey('2026-12-12') === '2026-12-11');
check('next year', dailyNumber('2027-01-01') === 366);

const winterEvening = londonKey(new Date('2026-12-12T23:30:00Z'));
const winterMorning = londonKey(new Date('2026-12-12T00:30:00Z'));
const summerEvening = londonKey(new Date('2026-07-04T23:30:00Z'));
const summerBefore = londonKey(new Date('2026-07-04T22:30:00Z'));
const beforeBst = londonKey(new Date('2026-03-29T00:30:00Z'));
const afterBst = londonKey(new Date('2026-03-29T01:30:00Z'));
const beforeGmt = londonKey(new Date('2026-10-25T00:30:00Z'));
const afterGmt = londonKey(new Date('2026-10-25T01:30:00Z'));
check('London winter evening is still that date', winterEvening === '2026-12-12', winterEvening);
check('London winter after midnight UTC', winterMorning === '2026-12-12', winterMorning);
check('London summer evening is the next morning', summerEvening === '2026-07-05', summerEvening);
check('London summer an hour earlier is still the same date', summerBefore === '2026-07-04', summerBefore);
check('before the March clock change', beforeBst === '2026-03-29', beforeBst);
check('after the March clock change', afterBst === '2026-03-29', afterBst);
check('before the October clock change', beforeGmt === '2026-10-25', beforeGmt);
check('after the October clock change', afterGmt === '2026-10-25', afterGmt);

const store = memory();
let state = loadDaily(store);
check('empty store', !state.trim && currentStreak(state, '2026-12-12') === 0);
check('first attempt is scored', beginAttempt(state, '2026-12-12').practice === false);
saveDaily(state, store);
state = loadDaily(store);
check('saved under deadspan.daily.v1', store.getItem(DAILY_KEY) && store.getItem(DAILY_KEY).includes('2026-12-12'));
const first = commitScored(state, '2026-12-12', { score: 12000, wave: 4, dist: 800 });
check('the scored attempt commits once', first.ok && state.days['2026-12-12'].score === 12000 && state.days['2026-12-12'].scored);
check('second attempt the same day is practice', beginAttempt(state, '2026-12-12').practice === true);
check('a later practice result does not replace it', commitScored(state, '2026-12-12', { score: 99999, wave: 9, dist: 10 }).ok === false && state.days['2026-12-12'].score === 12000);
check('next London day is a fresh scored attempt', beginAttempt(state, '2026-12-13').practice === false);
commitScored(state, '2026-12-11', { score: 1, wave: 1, dist: 1 });
check('unstarted day does not commit', state.days['2026-12-11'] == null);

const streakStore = memory();
let streak = blankDaily();
for (const day of ['2026-12-10', '2026-12-11', '2026-12-12']) {
  check(day + ' opens scored', beginAttempt(streak, day).practice === false);
  commitScored(streak, day, { score: 100, wave: 2, dist: 100 });
}
check('three-day streak', currentStreak(streak, '2026-12-12') === 3);
check('three-day streak unlocks trim', streak.trim === true && STREAK_TRIM === 3);
saveDaily(streak, streakStore);
const reloaded = loadDaily(streakStore);
check('trim survives reload', reloaded.trim === true && currentStreak(reloaded, '2026-12-12') === 3);
check('a missed day resets the streak and keeps the trim', (() => {
  beginAttempt(reloaded, '2026-12-14');
  commitScored(reloaded, '2026-12-14', { score: 50, wave: 1, dist: 40 });
  return currentStreak(reloaded, '2026-12-14') === 1 && reloaded.trim === true;
})());

const gameSrc = readFileSync(new URL('../js/game.js', import.meta.url), 'utf8');
const dailySrc = readFileSync(fileURLToPath(new URL('../js/daily.js', import.meta.url)), 'utf8');
const gen = dailySrc.slice(dailySrc.indexOf('export function createRun'), dailySrc.indexOf('export function firstSpawns'));
check('spawner does not call Math.random', !gen.includes('Math.random'));
check('endless seed is still Math.random', gameSrc.includes('seed = (Math.random() * 1e9) | 0'));
const genEndless = gameSrc.slice(gameSrc.indexOf('genEndless()'), gameSrc.indexOf('makeGates(at, L, R, friendly)'));
check('daily pull returns before the endless loop', genEndless.indexOf('this.dailyRun') !== -1 && genEndless.indexOf('this.dailyRun') < genEndless.indexOf('while (this.genAt < this.dist + 1900)'));
check('endless loop still uses its own rng', genEndless.includes('const R = this.eR'));
const arcade = readFileSync(new URL('../js/arcade.js', import.meta.url), 'utf8');
check('day posts add period and date', arcade.includes("body.period = 'day'") && arcade.includes('body.date = String(date)'));
check('week and all still default when period is omitted', arcade.includes("period === 'all' ? 'all' : period === 'day' ? 'day' : 'week'"));

console.log('\nPlans:');
for (const key of dates) console.log(key, 'Daily #' + dailyNumber(key), logs[key]);

if (failed) {
  console.error('\n' + failed + ' failed');
  process.exit(1);
}
console.log('\nall checks passed');
