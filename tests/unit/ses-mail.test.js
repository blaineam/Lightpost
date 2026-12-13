import assert from 'node:assert/strict';
import test from 'node:test';
import { sendMail } from '../../edge/notify.js';

const SES = { SES_ACCESS_KEY_ID: 'AKIAEXAMPLE', SES_SECRET_ACCESS_KEY: 'secret-example', SES_REGION: 'us-east-1', NOTICE_MAIL_FROM: 'Lightpost <notices@example.org>' };
const record = (status = 200) => { const calls = []; return { calls, fetch: async (url, init) => { calls.push({ url, init }); return new Response('{}', { status }); } }; };

test('with SES settings a notice goes to the SES v2 send endpoint, signed, in the documented shape', async () => {
  const r = record();
  assert.equal(await sendMail(SES, 'owner@example.com', 'Subject ü', 'Body text', r.fetch), 'ok');
  const { url, init } = r.calls[0];
  assert.equal(url, 'https://email.us-east-1.amazonaws.com/v2/email/outbound-emails');
  assert.equal(init.method, 'POST');
  assert.equal(init.headers['content-type'], 'application/json');
  assert.match(init.headers['x-amz-date'], /^\d{8}T\d{6}Z$/);
  assert.match(init.headers.authorization, /^AWS4-HMAC-SHA256 Credential=AKIAEXAMPLE\/\d{8}\/us-east-1\/ses\/aws4_request, SignedHeaders=content-type;host;x-amz-date, Signature=[0-9a-f]{64}$/);
  assert.deepEqual(JSON.parse(init.body), {
    FromEmailAddress: 'Lightpost <notices@example.org>',
    Destination: { ToAddresses: ['owner@example.com'] },
    Content: { Simple: { Subject: { Data: 'Subject ü', Charset: 'UTF-8' }, Body: { Text: { Data: 'Body text', Charset: 'UTF-8' } } } },
  });
  assert.ok(!JSON.stringify(init).includes('secret-example'));
});

test('SES wins over the generic provider when both are set, and a refusal is reported as failed', async () => {
  const r = record(400);
  const env = { ...SES, NOTICE_MAIL_URL: 'https://mail.example/send', NOTICE_MAIL_KEY: 'k' };
  assert.equal(await sendMail(env, 'a@example.com', 's', 't', r.fetch), 'failed');
  assert.match(r.calls[0].url, /amazonaws\.com/);
  assert.equal(await sendMail(SES, 'a@example.com', 's', 't', async () => { throw new Error('down'); }), 'failed');
});

test('incomplete or odd SES settings send nothing and never build a host from them', async () => {
  const r = record();
  for (const bad of [{ SES_ACCESS_KEY_ID: '' }, { SES_SECRET_ACCESS_KEY: '' }, { SES_REGION: '' }, { SES_REGION: 'x.evil.example/' }, { NOTICE_MAIL_FROM: '' }]) {
    assert.equal(await sendMail({ ...SES, ...bad }, 'a@example.com', 's', 't', r.fetch), 'unconfigured');
  }
  assert.equal(r.calls.length, 0);
});

test('without SES settings the generic bearer-key provider still works', async () => {
  const r = record();
  const env = { NOTICE_MAIL_URL: 'https://mail.example/send', NOTICE_MAIL_KEY: 'k', NOTICE_MAIL_FROM: 'f@example.org' };
  assert.equal(await sendMail(env, 'a@example.com', 's', 't', r.fetch), 'ok');
  assert.equal(r.calls[0].url, 'https://mail.example/send');
  assert.equal(r.calls[0].init.headers.authorization, 'Bearer k');
});
