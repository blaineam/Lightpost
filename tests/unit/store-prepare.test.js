import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';

import { classify, clean, explain, facts, factLines, prepare, reasonLines, redact, settings } from '../../helper-msix/store/prepare.mjs';

const GUID_A = '11111111-2222-4333-8444-555555555555';
const GUID_B = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
const SECRET = 'q8T~Zk3VnSecretValueThatMustNeverShow_1';
const ENV = { STORE_TENANT_ID: ` ${GUID_A}\n`, STORE_SELLER_ID: '1234567890 ', STORE_CLIENT_ID: GUID_B, STORE_CLIENT_SECRET: ` ${SECRET}\r\n` };

test('settings are cleaned, and the facts hold lengths and true/false only', () => {
  assert.equal(clean(' a b\n c '), 'abc');
  assert.equal(clean(undefined), '');
  const s = settings(ENV);
  assert.deepEqual(s, { tenant: GUID_A, seller: '1234567890', client: GUID_B, secret: SECRET });
  const f = facts(s);
  assert.deepEqual(f, { tenantLength: 36, sellerLength: 10, clientLength: 36, secretLength: SECRET.length, tenantIsGuid: true, clientIsGuid: true, sellerIsDigits: true, secretLooksLikeGuid: false });
  const text = factLines(f).join('\n');
  for (const value of [GUID_A, GUID_B, SECRET, '1234567890']) assert.ok(!text.includes(value), 'no value is printed');
  assert.match(text, /Client secret: 39 characters, looks like a GUID.*: false/);
  assert.equal(facts(settings({ STORE_CLIENT_SECRET: GUID_A })).secretLooksLikeGuid, true);
  assert.equal(facts(settings({})).sellerIsDigits, false);
});

test('redact blanks every secret value, also URL-encoded, and leaves short or empty ones alone', () => {
  assert.equal(redact(`a ${SECRET} b ${encodeURIComponent(SECRET)}`, [SECRET, '']), 'a *** b ***');
  assert.equal(redact('x yz', ['x']), 'x yz');
  assert.equal(redact(undefined, [SECRET]), '');
});

test('the failure is told apart: Microsoft refused, or the settings are not valid', () => {
  assert.equal(classify('fail: Really failed to auth'), 'auth');
  assert.equal(classify('AADSTS7000215: Invalid client secret provided'), 'auth');
  assert.equal(classify("Ops, something doesn't seem to be right!"), 'config');
  assert.equal(classify('AADSTS90002: Tenant not found'), 'config');
  assert.equal(classify('the network fell over'), 'unknown');
  const good = facts(settings(ENV));
  assert.match(explain('auth', good), /Microsoft refused the Partner Center sign-in.*Value \(not the Secret ID\)/);
  assert.match(explain('config', good), /settings are not valid/);
  assert.match(explain('unknown', good), /did not say whether Microsoft refused it/);
  const bad = facts(settings({ STORE_TENANT_ID: 'x', STORE_SELLER_ID: 'abc', STORE_CLIENT_ID: 'y', STORE_CLIENT_SECRET: GUID_A }));
  const message = explain('config', bad);
  for (const slip of ['tenant ID is not a GUID', 'client ID is not a GUID', 'seller ID is not only digits', 'Secret ID']) assert.ok(message.includes(slip), slip);
  assert.match(explain('auth', facts(settings({}))), /client secret is empty/);
  assert.ok(!explain('auth', good).includes('Seen in the settings'), 'nothing odd, nothing said');
});

test('the service’s reason is kept, with secrets blanked out, and a fallback shows the last lines', () => {
  const output = `Testing configuration...\nfail: Microsoft.Store.Auth[0]\n   Message: AADSTS7000215 secret ${SECRET} is wrong\nunrelated\n`;
  const lines = reasonLines(output, [SECRET]);
  assert.ok(lines.some((l) => l.includes('AADSTS7000215') && l.includes('***')));
  assert.ok(!lines.join('\n').includes(SECRET));
  assert.deepEqual(reasonLines('one\ntwo', []), ['one', 'two']);
  assert.equal(reasonLines('x'.repeat(1000) + ' error', []).at(0).length, 400);
});

test('prepare signs in with the cleaned values, and on failure explains without ever printing a secret', () => {
  const calls = [];
  const lines = [];
  const run = (stdout, status, extra = {}) => (command, args) => { calls.push([command, args]); return { status, stdout, stderr: '', ...extra }; };
  assert.equal(prepare({ env: ENV, spawn: run('ok', 0), log: (t) => lines.push(t) }), 0);
  assert.deepEqual(calls[0], ['msstore', ['reconfigure', '--tenantId', GUID_A, '--sellerId', '1234567890', '--clientId', GUID_B, '--clientSecret', SECRET, '-v']]);
  assert.equal(lines.at(-1), 'Signed in to Partner Center.');

  for (const [stdout, expected] of [['fail: Really failed to auth', /Microsoft refused/], ["Ops, something doesn't seem to be right!", /settings are not valid/], ['odd', /did not say/]]) {
    const out = [];
    assert.equal(prepare({ env: ENV, spawn: run(`${stdout} ${SECRET}`, 1, { stderr: `echo ${GUID_B}` }), log: (t) => out.push(t) }), 1);
    const all = out.join('\n');
    assert.match(all, /::error::/);
    assert.match(all, expected);
    for (const value of [SECRET, GUID_A, GUID_B, '1234567890']) assert.ok(!all.includes(value), 'no secret value in the log');
  }
  const missing = [];
  assert.equal(prepare({ env: {}, spawn: () => ({ status: null, error: new Error('spawn msstore ENOENT') }), log: (t) => missing.push(t) }), 1);
  assert.ok(missing.join('\n').includes('ENOENT'));
  assert.equal(prepare({ env: ENV, spawn: () => ({ status: 1 }), log: () => {} }), 1, 'no output at all is still a clear failure');
});

test('the workflow runs the script, and the secrets stay in the environment', async () => {
  const workflow = await readFile(new URL('../../.github/workflows/helper.yml', import.meta.url), 'utf8');
  assert.match(workflow, /node helper-msix\/store\/prepare\.mjs/);
  assert.ok(!/msstore reconfigure/.test(workflow), 'the workflow no longer puts secrets on a command line');
  assert.ok(!/echo[^\n]*STORE_(TENANT|SELLER|CLIENT)/.test(workflow), 'nothing echoes a secret');
});
