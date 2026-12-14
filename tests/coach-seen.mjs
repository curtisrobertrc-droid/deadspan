// Seen flag, and the rule that daily and challenge runs never start the coach.
// Run: node tests/coach-seen.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  COACH_SEEN_KEY, readSeen, writeSeen, shouldShowCoach, applyCoachGates, biggerSide, gateWorth,
} from '../js/coach.js';

function mem() {
  const m = new Map();
  return {
    getItem: k => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => { m.set(k, String(v)); },
  };
}

const store = mem();
assert.equal(readSeen(store), false);
assert.equal(writeSeen(store), true);
assert.equal(store.getItem(COACH_SEEN_KEY), '1');
assert.equal(readSeen(store), true);

const blocked = {
  getItem() { throw new Error('storage blocked'); },
  setItem() { throw new Error('storage blocked'); },
};
assert.equal(readSeen(blocked), false);
assert.equal(writeSeen(blocked), false);

assert.equal(shouldShowCoach({ seen: false, mode: 'campaign', challenge: false }), true);
assert.equal(shouldShowCoach({ seen: true, mode: 'campaign', challenge: false }), false);
assert.equal(shouldShowCoach({ seen: true, mode: 'campaign', challenge: false, replay: true }), true);
assert.equal(shouldShowCoach({ seen: false, mode: 'daily', challenge: false }), false);
assert.equal(shouldShowCoach({ seen: false, mode: 'daily', challenge: false, replay: true }), false);
assert.equal(shouldShowCoach({ seen: false, mode: 'endless', challenge: false }), false);
assert.equal(shouldShowCoach({ seen: false, mode: 'campaign', challenge: true }), false);
assert.equal(shouldShowCoach({ seen: false, mode: 'campaign', challenge: true, replay: true }), false);

const crowd = { k: 'z', at: 900, hp: 4 };
const later = { k: 'g', at: 1100, L: { op: '-', v: 3 }, R: { op: 'x', v: 2 }, done: false };
const first = { k: 'g', at: 320, L: { op: '÷', v: 2 }, R: { op: '-', v: 4 }, done: false, hitL: 2, hitR: 1 };
const items = [first, crowd, later];
assert.equal(applyCoachGates(items), true);
assert.equal(first.at, 320);
assert.deepEqual(first.L, { op: '+', v: 2 });
assert.deepEqual(first.R, { op: '+', v: 10 });
assert.equal(first.hitL, 0);
assert.equal(biggerSide(first, 1), 'R');
assert.ok(gateWorth(first.R, 1) > gateWorth(first.L, 1));
assert.equal(crowd.hp, 4);
assert.deepEqual(later.L, { op: '-', v: 3 });
assert.equal(applyCoachGates([{ k: 'z' }]), false);

const root = fileURLToPath(new URL('..', import.meta.url));
const gameSrc = readFileSync(new URL('../js/game.js', import.meta.url), 'utf8');
const dailyFn = gameSrc.slice(gameSrc.indexOf('startDaily('), gameSrc.indexOf('startDaily(') + 700);
assert.ok(dailyFn.includes('this.coachPace = 1'));
assert.ok(dailyFn.includes('this.coachEase = false'));
assert.ok(dailyFn.includes('this.coachRun = false'));
assert.equal(dailyFn.includes('applyCoachGates'), false);
const endlessFn = gameSrc.slice(gameSrc.indexOf('startEndless('), gameSrc.indexOf('startEndless(') + 500);
assert.ok(endlessFn.includes('this.coachPace = 1'));
assert.equal(endlessFn.includes('applyCoachGates'), false);

const mainSrc = readFileSync(new URL('../js/main.js', import.meta.url), 'utf8');
const playFn = mainSrc.slice(mainSrc.indexOf('async function play'), mainSrc.indexOf('function show('));
assert.ok(playFn.includes('shouldShowCoach'));
assert.ok(playFn.includes("mode, challenge: !!challenge, replay"));
assert.ok(playFn.indexOf('game.coachEase = false') < playFn.indexOf('game.startDaily'));
assert.ok(playFn.indexOf('game.coachEase = showCoach') > playFn.indexOf('game.startDaily'));

const coachSrc = readFileSync(new URL('../js/coach.js', import.meta.url), 'utf8');
for (const banned of ['submitScore', 'leaderboard', 'gtag', 'analytics', 'fetch(']) {
  assert.equal(coachSrc.includes(banned), false, banned);
}
assert.ok(coachSrc.includes(COACH_SEEN_KEY));
assert.ok(root.endsWith('/'));

console.log('coach checks passed');
