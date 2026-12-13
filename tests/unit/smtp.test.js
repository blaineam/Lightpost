import assert from 'node:assert/strict';
import test from 'node:test';
import { sendMail } from '../../edge/notify.js';
import { bareAddress, buildMessage, defaultConnect, headerValue, sendSmtp } from '../../edge/smtp.js';

const enc = new TextEncoder();
const dec = new TextDecoder();
const CONFIG = { host: 'smtp.example.test', port: 587, security: 'starttls', user: 'smtp-user', password: 'smtp-pass' };
const MAIL = { from: 'Lightpost <notices@example.org>', to: 'owner@example.com', subject: 'Your site', text: 'Hello.\nLine two.\n.\nDot line' };

/** A scripted SMTP server. `rules` override the reply to any command by its prefix (DATAEND = the reply after the message). */
function tlsServer(rules = {}) {
  const log = { connects: [], commands: [], data: '', startTls: 0, closed: false };
  let tls = false;
  const pair = () => {
    let controller;
    let partial = '';
    let inData = false;
    const say = (text) => controller.enqueue(enc.encode(text));
    const readable = new ReadableStream({ start(c) { controller = c; } });
    const writable = new WritableStream({ write(chunk) {
      partial += dec.decode(chunk);
      for (;;) {
        if (inData) {
          const end = partial.indexOf('\r\n.\r\n');
          if (end < 0) return;
          log.data = partial.slice(0, end + 2);
          partial = partial.slice(end + 5);
          inData = false;
          say(rules.DATAEND ?? '250 2.0.0 queued\r\n');
          continue;
        }
        const at = partial.indexOf('\r\n');
        if (at < 0) return;
        const line = partial.slice(0, at);
        partial = partial.slice(at + 2);
        log.commands.push(`${tls ? 'tls:' : ''}${line}`);
        const key = Object.keys(rules).find((k) => k !== 'DATAEND' && line.startsWith(k));
        if (key) say(rules[key]);
        else if (line.startsWith('EHLO')) say('250-smtp.example.test\r\n250-STARTTLS\r\n250 AUTH PLAIN LOGIN\r\n');
        else if (line === 'STARTTLS') say('220 ready\r\n');
        else if (line.startsWith('AUTH PLAIN')) say('235 ok\r\n');
        else if (line.startsWith('MAIL FROM') || line.startsWith('RCPT TO')) say('250 ok\r\n');
        else if (line === 'DATA') { inData = true; say('354 go\r\n'); }
        else if (line === 'QUIT') say('221 bye\r\n');
      }
    } });
    return { readable, writable, say };
  };
  const first = pair();
  const connect = async (options, settings) => {
    log.connects.push({ options, settings });
    first.say('220 hello\r\n');
    return { readable: first.readable, writable: first.writable, close: async () => { log.closed = true; }, startTls: () => { log.startTls++; tls = true; return { ...pair(), close: async () => { log.closed = true; } }; } };
  };
  return { connect, log };
}

test('addresses and headers: the bare address, plain ASCII kept, non-ASCII as short encoded words, no line breaks', () => {
  assert.equal(bareAddress('Lightpost <notices@example.org>'), 'notices@example.org');
  assert.equal(bareAddress('notices@example.org'), 'notices@example.org');
  assert.equal(headerValue('Plain subject'), 'Plain subject');
  const encoded = headerValue('Ihre Website wurde gelöscht — bitte prüfen Sie das');
  assert.ok(encoded.split('\r\n ').length > 2);
  for (const word of encoded.split('\r\n ')) assert.match(word, /^=\?UTF-8\?B\?[A-Za-z0-9+/=]+\?=$/);
  assert.ok(encoded.split('\r\n ').every((w) => w.length <= 75));
  assert.ok(!headerValue('a\r\nBcc: x@example.com').includes('\r\nBcc'));
});

test('the message is base64 text with the headers a mail client needs, and nothing a body can inject', () => {
  const m = buildMessage({ ...MAIL, date: new Date('2026-12-13T10:00:00Z'), id: 'abc' });
  assert.match(m, /^From: Lightpost <notices@example\.org>\r\nTo: owner@example\.com\r\nSubject: Your site\r\nDate: Sun, 13 Dec 2026 10:00:00 GMT\r\nMessage-ID: <abc@example\.org>\r\nMIME-Version: 1\.0\r\nContent-Type: text\/plain; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n/);
  const body = m.split('\r\n\r\n')[1].replace(/\r\n/g, '');
  assert.equal(Buffer.from(body, 'base64').toString('utf8'), 'Hello.\r\nLine two.\r\n.\r\nDot line');
  assert.ok(m.split('\r\n').every((l) => l.length <= 78));
  assert.equal(buildMessage({ ...MAIL, text: '', from: 'nobody' }).includes('Message-ID: <'), true);
});

test('the whole conversation: STARTTLS, a second EHLO inside TLS, AUTH PLAIN, envelope, data, quit', async () => {
  const { connect, log } = tlsServer();
  await sendSmtp(CONFIG, MAIL, { connect });
  assert.deepEqual(log.connects[0].options, { hostname: 'smtp.example.test', port: 587 });
  assert.equal(log.connects[0].settings.secureTransport, 'starttls');
  assert.deepEqual(log.commands, ['EHLO lightpost.local', 'STARTTLS', 'tls:EHLO lightpost.local', `tls:AUTH PLAIN ${Buffer.from('\0smtp-user\0smtp-pass').toString('base64')}`, 'tls:MAIL FROM:<notices@example.org>', 'tls:RCPT TO:<owner@example.com>', 'tls:DATA', 'tls:QUIT']);
  assert.equal(log.startTls, 1);
  assert.match(log.data, /^From: Lightpost <notices@example\.org>\r\n/);
  assert.equal(log.closed, true);
});

test('implicit TLS skips STARTTLS and the credentials are never in the thrown error', async () => {
  const { connect, log } = tlsServer({ 'MAIL FROM': '550 5.7.1 sender rejected\r\n' });
  await assert.rejects(sendSmtp({ ...CONFIG, port: 465, security: 'tls' }, MAIL, { connect }), (e) => e.message === 'smtp_550' && !/smtp-pass|smtp-user/.test(e.message));
  assert.equal(log.connects[0].settings.secureTransport, 'on');
  assert.equal(log.startTls, 0);
  assert.ok(!log.commands.includes('STARTTLS'));
});

test('every refusal stops with its code: bad login, no recipient, data refused, multi-line replies read to the end', async () => {
  for (const [rule, code] of [[{ 'AUTH PLAIN': '535-5.7.8 bad\r\n535 5.7.8 credentials\r\n' }, 'smtp_535'], [{ 'RCPT TO': '554 no\r\n' }, 'smtp_554'], [{ DATAEND: '451 try later\r\n' }, 'smtp_451'], [{ STARTTLS: '454 tls not available\r\n' }, 'smtp_454']]) {
    await assert.rejects(sendSmtp(CONFIG, MAIL, { connect: tlsServer(rule).connect }), { message: code });
  }
});

test('a dropped connection and a silent server both end in an error, not a hang', async () => {
  const closing = async () => ({ readable: new ReadableStream({ start(c) { c.close(); } }), writable: new WritableStream(), close: async () => {} });
  await assert.rejects(sendSmtp(CONFIG, MAIL, { connect: closing }), { message: 'smtp_closed' });
  const silent = async () => ({ readable: new ReadableStream({ start() {} }), writable: new WritableStream(), close: async () => {} });
  await assert.rejects(sendSmtp(CONFIG, MAIL, { connect: silent, timeoutMs: 20 }), { message: 'smtp_timeout' });
});

test('sendMail uses SMTP when it is set (default port 587, starttls), wins over the JSON provider, and reports failure as failed', async () => {
  const calls = [];
  const env = { SMTP_HOST: 'h.example', SMTP_USER: 'u', SMTP_PASSWORD: 'p', NOTICE_MAIL_FROM: 'f@example.org', NOTICE_MAIL_URL: 'https://mail.example/send', NOTICE_MAIL_KEY: 'k' };
  const ok = async (config, message) => { calls.push({ config, message }); };
  assert.equal(await sendMail(env, 'a@example.com', 's', 't', async () => { throw new Error('no fetch'); }, ok), 'ok');
  assert.deepEqual(calls[0], { config: { host: 'h.example', port: 587, security: 'starttls', user: 'u', password: 'p' }, message: { from: 'f@example.org', to: 'a@example.com', subject: 's', text: 't' } });
  await sendMail({ ...env, SMTP_PORT: '465', SMTP_SECURITY: 'tls' }, 'a@example.com', 's', 't', undefined, ok);
  assert.deepEqual([calls[1].config.port, calls[1].config.security], ['465', 'tls']);
  assert.equal(await sendMail(env, 'a@example.com', 's', 't', undefined, async () => { throw new Error('smtp_535'); }), 'failed');
  assert.equal(await sendMail({ SMTP_HOST: 'h', SMTP_USER: 'u', SMTP_PASSWORD: 'p' }, 'a@example.com', 's', 't'), 'unconfigured');
});

test('without SMTP settings the JSON provider still works', async () => {
  let seen;
  const env = { NOTICE_MAIL_URL: 'https://mail.example/send', NOTICE_MAIL_KEY: 'k', NOTICE_MAIL_FROM: 'f@example.org' };
  assert.equal(await sendMail(env, 'a@example.com', 's', 't', async (url, init) => { seen = { url, init }; return new Response('{}'); }), 'ok');
  assert.equal(seen.init.headers.authorization, 'Bearer k');
});

test('the real connector is the Workers socket module (not present under Node, so it fails here rather than silently)', async () => {
  await assert.rejects(defaultConnect({ hostname: 'h', port: 587 }, {}), /cloudflare:/);
});

import { mailTest } from '../../edge/notify.js';
import hosted from '../../edge/hosted.js';

const post = (body) => new Request('https://p.example/platform/mail-test', { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body) });
const SMTP_ENV = { SMTP_HOST: 'h.example', SMTP_USER: 'u', SMTP_PASSWORD: 'secret-pass', NOTICE_MAIL_FROM: 'Lightpost <notices@example.org>' };

test('the mail test sends one message, names the sender, and reports a refusal by its code without any credential', async () => {
  const sent = [];
  const ok = await (await mailTest(post({ to: 'me@example.com' }), SMTP_ENV, async (c, m) => { sent.push(m); })).json();
  assert.deepEqual(ok, { via: 'smtp', result: 'ok', from: 'Lightpost <notices@example.org>' });
  assert.equal(sent.length, 1);
  const refused = await (await mailTest(post({ to: 'me@example.com' }), SMTP_ENV, async () => { throw new Error('smtp_554'); })).json();
  assert.deepEqual([refused.result, refused.reason], ['failed', 'smtp_554']);
  const odd = await (await mailTest(post({ to: 'me@example.com' }), SMTP_ENV, async () => { throw new Error('connect to h.example failed secret-pass'); })).json();
  assert.equal(odd.reason, 'smtp_error');
  assert.ok(!JSON.stringify([ok, refused, odd]).includes('secret-pass'));
});

test('the mail test checks the address, says when mail is off, and also covers the JSON provider', async () => {
  assert.equal((await mailTest(post({ to: 'nope' }), SMTP_ENV)).status, 400);
  assert.equal((await mailTest(post('not json'), SMTP_ENV)).status, 400);
  assert.deepEqual(await (await mailTest(post({ to: 'me@example.com' }), {})).json(), { result: 'unconfigured' });
  const env = { NOTICE_MAIL_URL: 'https://mail.example/send', NOTICE_MAIL_KEY: 'k', NOTICE_MAIL_FROM: 'f@example.org' };
  assert.deepEqual(await (await mailTest(post({ to: 'me@example.com' }), env, undefined, async () => new Response('{}'))).json(), { via: 'json', result: 'ok' });
});

test('the mail test route needs the platform key', async () => {
  const noKey = await hosted.fetch(new Request('https://p.example/platform/mail-test', { method: 'POST', body: '{"to":"me@example.com"}' }), { PLATFORM_HOST: 'p.example', PLATFORM_KEY_HASH: 'x'.repeat(64) }, {});
  assert.equal(noKey.status, 401);
  const key = 'k'.repeat(30);
  const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key)))].map((b) => b.toString(16).padStart(2, '0')).join('');
  const res = await hosted.fetch(new Request('https://p.example/platform/mail-test', { method: 'POST', headers: { authorization: `Bearer ${key}` }, body: '{"to":"me@example.com"}' }), { PLATFORM_HOST: 'p.example', PLATFORM_KEY_HASH: hash, CONTROL: { prepare: () => ({ bind: () => ({ first: async () => null, all: async () => ({ results: [] }), run: async () => ({}) }), first: async () => null, all: async () => ({ results: [] }) }) } }, {});
  assert.deepEqual(await res.json(), { result: 'unconfigured' });
});

import { safeError } from '../../edge/smtp.js';

test('a failure that is not a server reply says where it happened, and the detail never holds the login', async () => {
  const creds = { user: 'AKIAUSER', password: 'p@ss/word+1' };
  const config = { ...CONFIG, ...creds };
  // The connection cannot even be made.
  await assert.rejects(sendSmtp(config, MAIL, { connect: async () => { throw Object.assign(new Error('Network connection lost'), { name: 'TypeError' }); } }), (e) => e.phase === 'connect' && e.message === 'Network connection lost');
  // The upgrade to TLS fails.
  const server = tlsServer();
  const failTls = async (...args) => { const socket = await server.connect(...args); return { ...socket, startTls: () => { throw new Error('startTls refused: AKIAUSER'); } }; };
  await assert.rejects(sendSmtp(config, MAIL, { connect: failTls }), (e) => e.phase === 'tls' && /startTls refused/.test(e.message));
  const text = safeError(new Error(`bad login ${creds.user} ${creds.password} ${Buffer.from(creds.password).toString('base64')}\r\nnext`), [creds.user, creds.password]);
  assert.ok(!/AKIAUSER|p@ss|cEBzcy93b3JkKzE/.test(text));
  assert.match(text, /^Error: bad login \*\*\* \*\*\* \*\*\* next$/);
  assert.equal(safeError('plain string').startsWith('Error: plain string'), true);
  assert.equal(safeError(new Error('x'.repeat(500))).length, 200);
  assert.equal(safeError(undefined).startsWith('Error:'), true);
});

test('the mail test reports the phase and a sanitized detail for an exception, and only the reply code for a refusal', async () => {
  const env = { ...SMTP_ENV, SMTP_USER: 'AKIAUSER', SMTP_PASSWORD: 'secret-pass' };
  const boom = Object.assign(new Error('Connection failed for AKIAUSER secret-pass'), { name: 'TypeError', phase: 'tls' });
  const out = await (await mailTest(post({ to: 'me@example.com' }), env, async () => { throw boom; })).json();
  assert.deepEqual([out.reason, out.phase], ['smtp_error', 'tls']);
  assert.equal(out.detail, 'TypeError: Connection failed for *** ***');
  const refused = await (await mailTest(post({ to: 'me@example.com' }), env, async () => { throw Object.assign(new Error('smtp_535'), { phase: 'auth' }); })).json();
  assert.deepEqual([refused.reason, refused.phase, refused.detail], ['smtp_535', 'auth', undefined]);
  const bare = await (await mailTest(post({ to: 'me@example.com' }), env, async () => { throw 'string'; })).json();
  assert.equal(bare.phase, 'unknown');
});

test('a QUIT that cannot be written and a socket that will not close do not undo a mail that was accepted', async () => {
  const inner = tlsServer();
  const wrap = (socket) => ({
    ...socket,
    writable: { getWriter() { const w = socket.writable.getWriter(); return { releaseLock: () => w.releaseLock(), write: (chunk) => (dec.decode(chunk).startsWith('QUIT') ? Promise.reject(new Error('reset')) : w.write(chunk)) }; } },
    close: () => Promise.reject(new Error('already closed')),
    startTls: () => wrap(socket.startTls()),
  });
  await sendSmtp(CONFIG, MAIL, { connect: async (...args) => wrap(await inner.connect(...args)) });
  assert.match(inner.log.data, /^From: /);
  assert.ok(!inner.log.commands.includes('tls:QUIT'));
});
