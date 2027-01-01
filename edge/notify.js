// Email notices: an owner may add an address for notices, confirm it, and then hear by email about takedowns,
// restores and domain problems. It is optional, used for nothing else, and removed whenever they ask.
//
// Mail goes out through an SMTP relay such as Amazon SES (SMTP_HOST, SMTP_PORT, SMTP_SECURITY, SMTP_USER, SMTP_PASSWORD,
// NOTICE_MAIL_FROM; edge/smtp.js) or, without SMTP settings, any provider that accepts one JSON request: NOTICE_MAIL_URL,
// NOTICE_MAIL_KEY (a bearer key) and NOTICE_MAIL_FROM. Nothing is sent without those, and a notice that cannot be sent is kept and tried again each day
// for two weeks. A notice says what happened and where to look; it never carries a report's contents or who made it.

import { limited } from './accounts.js';
import { safeError, sendSmtp } from './smtp.js';
import { noticeMail } from '../engine/notice-mail.js';
import { base64url, sha256 } from './worker.js';

const KEEP_MS = 14 * 24 * 60 * 60 * 1000;
const BATCH = 50;
const DAY_MINUTES = 24 * 60;
/** Confirmation mails in one day: from one account, and to one address from all accounts. */
const PER_ACCOUNT_DAY = 10;
const PER_ADDRESS_DAY = 3;
const EMAIL = /^[^\s@<>(),;:"\\]{1,64}@[^\s@<>(),;:"\\]{1,190}\.[^\s@<>(),;:"\\.]{2,63}$/;
const json = (status, data) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
const smtpReady = (env) => Boolean(env.SMTP_HOST && env.SMTP_USER && env.SMTP_PASSWORD && env.NOTICE_MAIL_FROM);
export const mailReady = (env) => smtpReady(env) || Boolean(env.NOTICE_MAIL_URL && env.NOTICE_MAIL_KEY && env.NOTICE_MAIL_FROM);
const editorUrl = (env) => env.EDITOR_URL ?? 'https://wemiller.com/tools/lightpost/studio/';

/** 'ok', 'unconfigured' or 'failed'. */
export async function sendMail(env, to, subject, text, fetch = globalThis.fetch, smtp = sendSmtp) {
  if (!mailReady(env)) return 'unconfigured';
  try {
    if (smtpReady(env)) {
      await smtp({ host: env.SMTP_HOST, port: env.SMTP_PORT ?? 587, security: env.SMTP_SECURITY === 'tls' ? 'tls' : 'starttls', user: env.SMTP_USER, password: env.SMTP_PASSWORD }, { from: env.NOTICE_MAIL_FROM, to, subject, text });
      return 'ok';
    }
    const res = await fetch(env.NOTICE_MAIL_URL, { method: 'POST', headers: { authorization: `Bearer ${env.NOTICE_MAIL_KEY}`, 'content-type': 'application/json' }, body: JSON.stringify({ from: env.NOTICE_MAIL_FROM, to, subject, text }) });
    return res.ok ? 'ok' : 'failed';
  } catch { return 'failed'; }
}

export const masked = (email) => email.replace(/^(.).*(@.*)$/, '$1•••$2');

/** Send what is waiting to confirmed addresses. Anything unsent after two weeks is dropped. */
export async function deliverNotices(env, now, fetch = globalThis.fetch) {
  const out = { sent: 0, waiting: 0 };
  await env.CONTROL.prepare("UPDATE outbox SET state = 'expired' WHERE state = 'pending' AND created < ?").bind(now - KEEP_MS).run();
  const rows = (await env.CONTROL.prepare("SELECT o.id, o.kind, o.payload, c.email, c.lang, c.verified FROM outbox o LEFT JOIN notice_contacts c ON c.user_id = o.user_id WHERE o.state = 'pending' ORDER BY o.id LIMIT ?").bind(BATCH).all()).results;
  for (const row of rows) {
    if (!row.verified) {
      await env.CONTROL.prepare("UPDATE outbox SET state = 'skipped' WHERE id = ?").bind(row.id).run();
      continue;
    }
    const { subject, text } = noticeMail(row.kind, row.lang, { ...JSON.parse(row.payload), editor: editorUrl(env) });
    const result = await sendMail(env, row.email, subject, text, fetch);
    if (result === 'ok') {
      await env.CONTROL.prepare("UPDATE outbox SET state = 'sent', payload = '{}' WHERE id = ?").bind(row.id).run();
      out.sent += 1;
    } else out.waiting += 1;
  }
  return out;
}

/** Tell a site's owner, if they asked to be told: queue the notice and try to send it at once. */
export async function notify(env, siteId, kind, payload, now, fetch = globalThis.fetch) {
  const owner = await env.CONTROL.prepare('SELECT c.user_id FROM site_owners o JOIN notice_contacts c ON c.user_id = o.user_id AND c.verified = 1 WHERE o.site_id = ?').bind(siteId).first();
  if (!owner) return false;
  const site = await env.CONTROL.prepare('SELECT name FROM sites WHERE site_id = ?').bind(siteId).first();
  await env.CONTROL.prepare('INSERT INTO outbox (user_id, kind, payload, created) VALUES (?, ?, ?, ?)').bind(owner.user_id, kind, JSON.stringify({ site: site?.name || siteId, ...payload }), now).run();
  await deliverNotices(env, now, fetch);
  return true;
}

/** GET /notice/confirm?t=… from the confirmation email. */
export async function confirmEmail(request, env, url) {
  const page = (status, text) => new Response(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Lightpost</title><p style="font:16px system-ui;max-width:30rem;margin:3rem auto;padding:0 1rem">${text}</p>`, { status, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });
  const token = url.searchParams.get('t') ?? '';
  const done = token.length >= 20 ? await env.CONTROL.prepare('UPDATE notice_contacts SET verified = 1 WHERE token_hash = ? AND verified = 0').bind(await sha256(token)).run() : { meta: { changes: 0 } };
  return done.meta.changes === 1 ? page(200, 'Thank you. This address will now get Lightpost notices. You can remove it any time in the editor.') : page(400, 'This link is not valid any more.');
}

/** /account/email for the signed-in owner (the account router has already checked who they are). */
export async function emailRoutes(request, env, user, now, fetch = globalThis.fetch) {
  const contact = await env.CONTROL.prepare('SELECT email, lang, verified FROM notice_contacts WHERE user_id = ?').bind(user).first();
  if (request.method === 'GET') return json(200, contact ? { email: masked(contact.email), verified: Boolean(contact.verified) } : { email: null, verified: false });
  if (request.method === 'DELETE') {
    await env.CONTROL.prepare('DELETE FROM notice_contacts WHERE user_id = ?').bind(user).run();
    await env.CONTROL.prepare("UPDATE outbox SET state = 'skipped', payload = '{}' WHERE user_id = ? AND state = 'pending'").bind(user).run();
    return json(200, { removed: true });
  }
  if (request.method !== 'POST') return json(404, { error: 'not_found' });
  if (!mailReady(env)) return json(503, { error: 'mail_not_configured' });
  let body = {};
  try { body = await request.json(); } catch { /* empty */ }
  const email = String(body?.email ?? '').trim();
  if (email.length > 254 || !EMAIL.test(email)) return json(400, { error: 'invalid_email' });
  if (await limited(env, request, 'email', 3, now, user)) return json(429, { error: 'slow_down' });
  if (await limited(env, request, 'email-day', PER_ACCOUNT_DAY, now, user, DAY_MINUTES)) return json(429, { error: 'slow_down' });
  if (await limited(env, request, 'email-to', PER_ADDRESS_DAY, now, await sha256(`email|${email.toLowerCase()}`), DAY_MINUTES)) return json(429, { error: 'slow_down' });
  const lang = String(body.lang ?? 'en').slice(0, 12);
  const token = base64url(crypto.getRandomValues(new Uint8Array(24)));
  await env.CONTROL.prepare('INSERT INTO notice_contacts (user_id, email, lang, token_hash, verified, created) VALUES (?, ?, ?, ?, 0, ?) ON CONFLICT(user_id) DO UPDATE SET email = excluded.email, lang = excluded.lang, token_hash = excluded.token_hash, verified = 0').bind(user, email, lang, await sha256(token), now).run();
  const link = `https://${env.PLATFORM_HOST}/notice/confirm?t=${token}`;
  const { subject, text } = noticeMail('confirm', lang, { link, editor: editorUrl(env) });
  if ((await sendMail(env, email, subject, text, fetch)) !== 'ok') return json(502, { error: 'mail_failed' });
  return json(202, { email: masked(email), verified: false });
}

/**
 * POST /platform/mail-test { to } (platform key only): sends ONE test message with the Worker's own mail settings and says
 * how it went, with the server's reply code on a refusal (never a credential). For checking the sender address after setup.
 */
export async function mailTest(request, env, smtp = sendSmtp, fetch = globalThis.fetch) {
  let body = {};
  try { body = await request.json(); } catch { /* empty */ }
  const to = String(body?.to ?? '').trim();
  if (!EMAIL.test(to)) return json(400, { error: 'invalid_address' });
  if (!mailReady(env)) return json(200, { result: 'unconfigured' });
  const subject = 'Lightpost mail test';
  const text = 'This is a test message from the Lightpost Hosted service. Nothing to do.';
  if (!smtpReady(env)) return json(200, { via: 'json', result: await sendMail(env, to, subject, text, fetch) });
  try {
    await smtp({ host: env.SMTP_HOST, port: env.SMTP_PORT ?? 587, security: env.SMTP_SECURITY === 'tls' ? 'tls' : 'starttls', user: env.SMTP_USER, password: env.SMTP_PASSWORD }, { from: env.NOTICE_MAIL_FROM, to, subject, text });
    return json(200, { via: 'smtp', result: 'ok', from: env.NOTICE_MAIL_FROM });
  } catch (error) {
    const reply = /^smtp_[a-z0-9]+$/.test(error?.message);
    return json(200, { via: 'smtp', result: 'failed', reason: reply ? error.message : 'smtp_error', phase: error?.phase ?? 'unknown', ...(!reply && { detail: safeError(error, [env.SMTP_USER, env.SMTP_PASSWORD]) }), from: env.NOTICE_MAIL_FROM });
  }
}
