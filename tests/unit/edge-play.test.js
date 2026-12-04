import assert from 'node:assert/strict';
import { test } from 'node:test';

import { MIGRATIONS } from '../../edge/migrations.js';
import { LIMITS, handle, sha256 } from '../../edge/worker.js';
import { fakeD1, sqliteD1 } from '../edge-fakes.js';

const SITE = 'https://rosa.example';
const KEY = `lp_${'k'.repeat(43)}`;
const NOW = Date.UTC(2026, 11, 2, 12, 0, 0);

let DatabaseSync = null;
try { ({ DatabaseSync } = await import('node:sqlite')); } catch { /* an older Node: only the fake runs */ }
const databases = [['fake D1', () => fakeD1()], ...(DatabaseSync ? [['real SQLite', () => sqliteD1(DatabaseSync, MIGRATIONS)]] : [])];

for (const [label, makeDb] of databases) {
  async function setup(extra = {}) {
    const env = { DB: makeDb(), SALT: 'salt', ADMIN_KEY_HASH: await sha256(KEY), SITE_ORIGINS: SITE, ...extra };
    const sent = [];
    const fetch = async (url, init) => { sent.push({ url, body: JSON.parse(init.body) }); return new Response('{}'); };
    const call = (method, path, { body, origin = SITE, key, ip = '203.0.113.7' } = {}) => handle(new Request(`https://edge.example${path}`, {
      method,
      headers: { ...(origin && { origin }), ...(key && { authorization: `Bearer ${key}` }), 'cf-connecting-ip': ip, 'user-agent': 'Mozilla/5.0', 'content-type': 'application/json' },
      ...(body !== undefined && { body: JSON.stringify(body) }),
    }), env, {}, { now: NOW, fetch });
    const admin = (method, path) => call(method, path, { key: KEY, origin: null });
    return { env, call, admin, sent };
  }
  const vote = (voter, choices = ['0']) => ({ kind: 'poll', voter, answers: { c: choices } });

  test(`${label}: a poll keeps one vote for each browser and counts live`, async () => {
    const { call } = await setup();
    assert.equal((await call('POST', '/p/lunch', { body: vote('browser-aaaaaaaa', ['0', '2']) })).status, 201);
    assert.equal((await call('POST', '/p/lunch', { body: vote('browser-bbbbbbbb', ['2']) })).status, 201);
    const again = await call('POST', '/p/lunch', { body: vote('browser-aaaaaaaa', ['1']) });
    assert.equal(again.status, 200);
    assert.deepEqual(await again.json(), { ok: true, duplicate: true });
    // The same note on another poll is a different voter.
    assert.equal((await call('POST', '/p/other', { body: vote('browser-aaaaaaaa') })).status, 201);
    const results = await (await call('GET', '/p/lunch/results')).json();
    assert.deepEqual(results, { total: 2, counts: { 0: 1, 2: 2 } });
    assert.deepEqual(await (await call('GET', '/p/nothing/results')).json(), { total: 0, counts: {} });
    // Without a note of their own, a vote is kept for the day.
    assert.equal((await call('POST', '/p/lunch', { body: { kind: 'poll', answers: { c: ['1'] } } })).status, 201);
    assert.equal((await call('POST', '/p/lunch', { body: { kind: 'poll', answers: { c: ['1'] } } })).status, 200);
  });

  test(`${label}: bad answers, robots and other websites are turned away`, async () => {
    const { call } = await setup();
    const bad = async (body) => assert.equal((await call('POST', '/p/x', { body })).status, 400, JSON.stringify(body));
    await bad({ kind: 'nonsense', answers: {} });
    await bad({ kind: 'poll', answers: {} });
    await bad({ kind: 'poll', answers: { c: [] } });
    await bad({ kind: 'poll', answers: { c: ['a'] } });
    await bad({ kind: 'poll', answers: { c: ['1', '1'] } });
    await bad({ kind: 'poll', answers: { c: Array.from({ length: 13 }, (_, i) => String(i)) } });
    await bad({ kind: 'quiz', answers: [] });
    await bad({ kind: 'quiz', answers: 0 });
    await bad({ kind: 'quiz', answers: { 'no good': 'x' } });
    await bad({ kind: 'quiz', answers: Object.fromEntries(Array.from({ length: 61 }, (_, i) => [`q${i}`, 'a'])) });
    await bad({ kind: 'quiz', answers: { q1: Array.from({ length: 31 }, () => 'a') } });
    await bad({ kind: 'quiz', answers: { q1: { deep: 1 } } });
    await bad({ kind: 'quiz', answers: { q1: 'a' }, score: 1.5 });
    await bad({ kind: 'quiz', answers: { q1: 'a' }, score: -1 });
    await bad({ kind: 'quiz', answers: { q1: 'a' }, max: 'ten' });
    await bad({ kind: 'quiz', answers: { q1: 'a' }, result: 'x'.repeat(101) });
    assert.equal((await call('POST', '/p/bad id', { body: vote('browser-aaaaaaaa') })).status, 404);
    assert.equal((await call('POST', '/p/x', { body: vote('browser-aaaaaaaa'), origin: 'https://evil.example' })).status, 403);
    const trapped = await call('POST', '/p/x', { body: { ...vote('browser-aaaaaaaa'), _hp: 'gotcha' } });
    assert.equal(trapped.status, 200);
    assert.deepEqual(await (await call('GET', '/p/x/results')).json(), { total: 0, counts: {} });
    assert.equal((await call('GET', '/p/x/results', { origin: 'https://evil.example' })).status, 403);
  });

  test(`${label}: a quiz keeps a top-scores board of the names visitors chose`, async () => {
    const { call } = await setup();
    const play = (n, nick, score, extra = {}) => call('POST', '/p/quiz', { body: { kind: 'quiz', voter: `browser-${n}${n}${n}${n}${n}${n}${n}`, answers: { q1: '1', ...(nick !== undefined && { nick }) }, score, max: 5, ...extra } });
    for (const [n, nick, score] of [[1, 'Rosa', 3], [2, 'Ted', 5], [3, undefined, 4], [4, '  Zoe  <b>x</b> ', 5], [5, '', 5], [6, ['Al'], 5]]) assert.equal((await play(n, nick, score)).status, 201);
    assert.equal((await call('POST', '/p/quiz', { body: { kind: 'survey', voter: 'browser-77777777', answers: { q1: 'a', nick: 'Sam' } } })).status, 201);
    const top = await (await call('GET', '/p/quiz/top')).json();
    assert.deepEqual(top.items, [{ nick: 'Ted', score: 5, max: 5 }, { nick: 'Zoe bx/b', score: 5, max: 5 }, { nick: 'Rosa', score: 3, max: 5 }]);
    assert.equal((await play(8, 'Cheat', 9)).status, 400);
    assert.deepEqual(await (await call('GET', '/p/other/top')).json(), { items: [] });
    assert.equal((await call('GET', '/p/quiz/top', { origin: 'https://evil.example' })).status, 403);
    // one name can come off the board while its answer and score stay
    const listed = await (await call('GET', '/admin/play/quiz', { key: KEY, origin: null })).json();
    const ted = listed.items.find((i) => i.answers.nick === 'Ted');
    assert.equal((await call('DELETE', `/admin/play/quiz/${ted.id}/name`, { key: KEY, origin: null })).status, 200);
    assert.equal((await call('DELETE', '/admin/play/quiz/999999/name', { key: KEY, origin: null })).status, 404);
    assert.equal((await call('DELETE', `/admin/play/quiz/${ted.id}/name`)).status, 401);
    assert.deepEqual((await (await call('GET', '/p/quiz/top')).json()).items.map((i) => i.nick), ['Zoe bx/b', 'Rosa']);
    assert.equal((await (await call('GET', '/admin/play/quiz', { key: KEY, origin: null })).json()).total, 7);
    // the owner can empty the board without losing a single answer or score
    assert.equal((await call('DELETE', '/admin/play/quiz/board', { key: KEY, origin: null })).status, 200);
    assert.equal((await call('DELETE', '/admin/play/quiz/board')).status, 401);
    assert.deepEqual((await (await call('GET', '/p/quiz/top')).json()).items, []);
    const kept = await (await call('GET', '/admin/play/quiz', { key: KEY, origin: null })).json();
    assert.equal(kept.total, 7);
    assert.ok(kept.items.every((i) => i.answers.nick === undefined));
  });

  test(`${label}: too many answers from one place are slowed down`, async () => {
    const { call } = await setup();
    for (let i = 0; i < LIMITS.play; i++) assert.equal((await call('POST', '/p/spam', { body: { kind: 'survey', answers: { q1: String(i) } } })).status, 201);
    const slowed = await call('POST', '/p/spam', { body: { kind: 'survey', answers: { q1: 'x' } } });
    assert.equal(slowed.status, 429);
    assert.ok(Number(slowed.headers.get('retry-after')) > 0);
    // Someone else is not held up.
    assert.equal((await call('POST', '/p/spam', { body: { kind: 'survey', answers: { q1: 'x' } }, ip: '198.51.100.2' })).status, 201);
    for (let i = 0; i < LIMITS.playRead; i++) await call('GET', '/p/spam/results');
    assert.equal((await call('GET', '/p/spam/results')).status, 429);
  });

  test(`${label}: surveys and quizzes are kept, listed, exported and deleted by the owner`, async () => {
    const { call, admin, sent } = await setup({ WEBHOOK_URL: 'https://hooks.example/x' });
    await call('POST', '/p/feedback', { body: { kind: 'survey', answers: { q1: '4', q2: ['Red', 'Blue'], q3: '=HYPERLINK("x")', q4: 5 } } });
    await call('POST', '/p/trivia', { body: { kind: 'quiz', answers: { q1: '1' }, score: 3, max: 5, result: 'Well done' } });
    await call('POST', '/p/trivia', { body: { kind: 'quiz', answers: { q1: '0' }, score: 1, max: 5, result: 'Good try' } });
    assert.deepEqual(sent.map((s) => s.body.type), ['survey']);
    assert.equal(sent[0].body.playId, 'feedback');

    assert.equal((await call('GET', '/admin/play')).status, 401);
    const index = await (await admin('GET', '/admin/play')).json();
    assert.deepEqual(index.items.map((i) => [i.playId, i.kind, i.total]).sort(), [['feedback', 'survey', 1], ['trivia', 'quiz', 2]]);

    const one = await (await admin('GET', '/admin/play/trivia')).json();
    assert.equal(one.total, 2);
    assert.deepEqual(one.items.map((i) => [i.score, i.max, i.result]), [[1, 5, 'Good try'], [3, 5, 'Well done']]);
    assert.equal((await (await admin('GET', '/admin/play/trivia?limit=1')).json()).items.length, 1);

    const csv = await (await admin('GET', '/admin/export/play?playId=feedback')).text();
    assert.match(csv, /^id,received,kind,q1,q2,q3,q4,score,out of,result\r\n/);
    assert.match(csv, /,survey,4,Red; Blue,"'=HYPERLINK\(""x""\)",5,,,\r\n/);
    assert.equal((await admin('GET', '/admin/export/play')).status, 200);

    const first = one.items[0];
    assert.equal((await admin('DELETE', `/admin/play/trivia/${first.id}`)).status, 200);
    assert.equal((await admin('DELETE', `/admin/play/trivia/${first.id}`)).status, 404);
    assert.equal((await (await admin('GET', '/admin/play/trivia')).json()).total, 1);
    assert.equal((await admin('DELETE', '/admin/play/trivia')).status, 200);
    assert.equal((await (await admin('GET', '/admin/play/trivia')).json()).total, 0);
  });

  test(`${label}: removing or clearing poll votes keeps the live totals right`, async () => {
    const { call, admin } = await setup();
    await call('POST', '/p/lunch', { body: vote('browser-aaaaaaaa', ['0', '1']) });
    await call('POST', '/p/lunch', { body: vote('browser-bbbbbbbb', ['1']) });
    const listed = await (await admin('GET', '/admin/play/lunch')).json();
    const mine = listed.items.find((i) => i.answers.c.length === 2);
    await admin('DELETE', `/admin/play/lunch/${mine.id}`);
    assert.deepEqual(await (await call('GET', '/p/lunch/results')).json(), { total: 1, counts: { 0: 0, 1: 1 } });
    // A person whose vote was removed may vote again.
    assert.equal((await call('POST', '/p/lunch', { body: vote('browser-aaaaaaaa', ['0']) })).status, 201);
    await admin('DELETE', '/admin/play/lunch');
    assert.deepEqual(await (await call('GET', '/p/lunch/results')).json(), { total: 0, counts: {} });
  });
}
