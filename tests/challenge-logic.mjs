// Logic for challenge links, safe nicknames, and the worker score-card JPEG.
// Run: node tests/challenge-logic.mjs
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import worker, { startMessage } from '../backend/worker.js';
import { challengeShareSpec, cardJpegForQuery, renderScoreCardJpeg } from '../backend/scorecard.js';
import {
  clampScore, formatScore, challengeText, challengeParam, parseChallengeParam,
  isListNickname, uniqueNicknameForScore, bannerText, rankOnBoard, takeRank, channelHref,
} from '../js/challenge.js';

const words = { adjectives: ['Swift', 'Brave', 'Icy'], nouns: ['Raven', 'Bridge', 'Pebble'] };

assert.equal(challengeText(12345), 'I scored 12,345 in Deadspan, beat me');
assert.equal(challengeText(-4), 'I scored 0 in Deadspan, beat me');
assert.equal(formatScore(1000000), '1,000,000');
assert.equal(clampScore(1.9), 1);
assert.equal(challengeParam(12345, 4242), 'ch_12345_4242');
assert.equal(challengeParam(12345, null), 'ch_12345_0');
assert.equal(challengeParam(12345, 'nope'), 'ch_12345_0');
assert.equal(challengeParam(-8, 3), 'ch_0_3');

assert.deepEqual(parseChallengeParam('ch_12345_4242'), { score: 12345, ref: '4242' });
assert.deepEqual(parseChallengeParam('ch_99_0'), { score: 99, ref: '' });
assert.deepEqual(parseChallengeParam('  ch_1_2 '), { score: 1, ref: '2' });
for (const bad of [null, 5, {}, '', 'ref_12', 'ch__1', 'ch_1_', 'ch_1_2_3', 'ch_1234567890_1', 'ch_1_1234567890123456', 'ch_1_<script>', 'ch_1_2 extra']) {
  assert.equal(parseChallengeParam(bad), null, String(bad));
}

assert.equal(isListNickname('Icy Pebble', words), true);
assert.equal(isListNickname('Icy  Pebble', words), true);
assert.equal(isListNickname('icy Pebble', words), false);
assert.equal(isListNickname('Haxxor Kid', words), false);
assert.equal(isListNickname('Icy Pebble<script>', words), false);
assert.equal(isListNickname('Icy', words), false);
assert.equal(isListNickname('Swift Raven extra', words), false);

const entries = [
  { nickname: 'Brave Bridge', score: 40000, avatar: '⭐', platform: 'web' },
  { nickname: 'Haxxor Kid', score: 12345, avatar: '<img>', platform: 'telegram' },
  { nickname: 'Icy Pebble', score: 12345, platform: 'web' },
  { nickname: 'Not A Name', score: 50 },
];
assert.equal(uniqueNicknameForScore(entries, 12345, words), 'Icy Pebble');
assert.equal(uniqueNicknameForScore(entries, 50, words), null);
assert.equal(uniqueNicknameForScore([
  { nickname: 'Icy Pebble', score: 10 },
  { nickname: 'Brave Bridge', score: 10 },
], 10, words), null);
assert.equal(bannerText(12345, 'Icy Pebble', words), "Beat Icy Pebble's score of 12,345");
assert.equal(bannerText(12345, 'Haxxor Kid', words), 'Beat this score of 12,345');
assert.equal(bannerText(9, null, words), 'Beat this score of 9');
assert.equal(bannerText(8, 'Swift Moss', { adjectives: ['Swift'], nouns: ['Moss'] }), "Beat Swift Moss' score of 8");

assert.equal(rankOnBoard(entries, 'Brave Bridge', words), 1);
assert.equal(rankOnBoard(entries, 'Icy Pebble', words), 3);
assert.equal(rankOnBoard(entries, 'Haxxor Kid', words), null);
assert.equal(takeRank({ rank: 4 }), 4);
assert.equal(takeRank({ me: { rank: 12 } }), 12);
assert.equal(takeRank({ nickname: 'Haxxor Kid', rank: 'nope' }), null);
assert.equal(takeRank({ rank: 0 }), null);

const spec = challengeShareSpec(4242, {
  score: 12345,
  best: 1000,
  rank: 4,
  text: '<script>alert(1)</script>',
  nickname: 'Haxxor Kid',
}, 'https://deadspan-bot.example');
assert.equal(spec.text, 'I scored 12,345 in Deadspan, beat me');
assert.equal(spec.link, 'https://t.me/DeadspanGameBot?startapp=ch_12345_4242');
assert.equal(spec.best, 12345);
assert.equal(spec.rank, 4);
assert.ok(spec.photo.startsWith('https://deadspan-bot.example/card.jpg?'));
assert.ok(spec.photo.includes('score=12345'));
assert.ok(!spec.photo.includes('Haxxor'));
assert.ok(!spec.photo.includes('script'));
assert.equal(challengeShareSpec(4242, { text: 'hello' }, 'https://deadspan-bot.example'), null);
assert.equal(challengeShareSpec('nope', { score: 1 }, 'https://deadspan-bot.example'), null);
assert.equal(challengeShareSpec(5, { score: 3, rank: 'first' }, 'https://x.test').rank, null);

const jpeg = cardJpegForQuery(new URLSearchParams('score=12345&best=20000&rank=4&nickname=Haxxor+Kid'));
assert.ok(jpeg && jpeg.length > 1000);
assert.equal(jpeg[0], 0xff);
assert.equal(jpeg[1], 0xd8);
assert.equal(jpeg[jpeg.length - 2], 0xff);
assert.equal(jpeg[jpeg.length - 1], 0xd9);
let sof = null;
for (let i = 0; i < jpeg.length - 8; i++) {
  if (jpeg[i] === 0xff && jpeg[i + 1] === 0xc0) {
    sof = { h: (jpeg[i + 5] << 8) | jpeg[i + 6], w: (jpeg[i + 7] << 8) | jpeg[i + 8] };
    break;
  }
}
assert.deepEqual(sof, { w: 640, h: 360 });
assert.equal(Buffer.from(jpeg).includes(Buffer.from('Haxxor')), false);
assert.equal(cardJpegForQuery(new URLSearchParams('best=1')), null);
assert.equal(cardJpegForQuery(new URLSearchParams('score=1.5')), null);
assert.ok(renderScoreCardJpeg({ score: 0, best: 0, rank: null }).length > 500);

const bad = await worker.fetch(new Request('https://deadspan-bot.example/card.jpg?score=no'));
assert.equal(bad.status, 400);
const ok = await worker.fetch(new Request('https://deadspan-bot.example/card.jpg?score=15000&best=15000&rank=2'));
assert.equal(ok.status, 200);
assert.equal(ok.headers.get('content-type'), 'image/jpeg');
const body = new Uint8Array(await ok.arrayBuffer());
assert.equal(body[0], 0xff);
assert.equal(body[1], 0xd8);
writeFileSync('/tmp/deadspan-card.jpg', body);

const unauth = await worker.fetch(new Request('https://deadspan-bot.example/shareprep', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ score: 1, text: 'hi' }),
}), {});
assert.equal(unauth.status, 401);

const welcome = startMessage('https://curtisrobertrc-droid.github.io/deadspan/', 'ch_12_9');
assert.equal(welcome.text, '🧟 Welcome to Deadspan Arcade!\n\n🌉 Deadspan: hold the bridge against the zombie horde.\n🏰 Outpost: merge turrets and hold the wall until dawn.\n\nBoth free, no sign-up. Pick a game:');
const rows = welcome.reply_markup.inline_keyboard;
assert.equal(rows[0][0].text, '▶ PLAY DEADSPAN');
assert.equal(rows[0][0].web_app.url, 'https://curtisrobertrc-droid.github.io/deadspan/?startapp=ch_12_9');
assert.equal(rows[0][0].url, undefined);
assert.equal(rows[1][0].text, '🏰 PLAY OUTPOST');
assert.equal(rows[1][0].url, 'https://t.me/DeadspanGameBot/outpost');
assert.equal(rows[1][0].web_app, undefined);
const plain = startMessage('https://curtisrobertrc-droid.github.io/deadspan/', '');
assert.equal(plain.reply_markup.inline_keyboard[0][0].web_app.url, 'https://curtisrobertrc-droid.github.io/deadspan/');
assert.equal(channelHref(''), '');
assert.equal(channelHref('https://t.me/DeadspanArcade'), 'https://t.me/DeadspanArcade');
assert.equal(channelHref('https://t.me/DeadspanArcade/'), 'https://t.me/DeadspanArcade');
assert.equal(channelHref('http://t.me/DeadspanArcade'), '');
assert.equal(channelHref('https://evil.example/DeadspanArcade'), '');
assert.equal(channelHref('javascript:alert(1)'), '');

console.log('challenge-logic ok', jpeg.length, 'bytes');
