// Abuse protection for the public report form (POST /report). Anyone may report, with no account, so the form is
// the one place a bot or a grudge can reach the people who run the platform. The layers, cheapest first:
//
//   - a small body limit and a per-minute pace per visitor (in moderation.js, before anything is read)
//   - a hidden field real people never fill (bots that do get a normal-looking answer and nothing is stored)
//   - a form token the page carries: signed, at least 3 seconds old, at most 2 hours old
//   - Cloudflare Turnstile when TURNSTILE_SECRET and TURNSTILE_SITE_KEY are set (a failed lookup lets the report through)
//   - a daily cap per visitor, an hourly cap for the whole form, a daily cap per reported site, and exact repeats collapsed
//
// Child-safety reports are never held up by the challenge, the token, the hidden field or the per-site cap: a real
// reporter must always get through. They still have the pace and a (larger) daily cap per visitor, because a flood of
// fake ones would bury the real ones, and they are read first. The visitor's address is only ever a hashed, expiring
// counter in the rate table; reports never store it.

import { limited } from './accounts.js';
import { base64url } from './worker.js';

export const MAX_BODY = 16 * 1024;
export const MIN_FORM_MS = 3000;
export const MAX_FORM_MS = 2 * 60 * 60 * 1000;
const DAY = 1440;
const encoder = new TextEncoder();

const mac = async (env, text) => {
  const key = await crypto.subtle.importKey('raw', encoder.encode(`report-form|${env.PLATFORM_KEY_HASH}`), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return base64url(new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode(text))));
};

/** The token a freshly loaded form carries. */
export const formToken = async (env, now) => `${now}.${await mac(env, String(now))}`;

/** 'ok', 'early' (sent faster than a person can), 'expired' or 'invalid'. */
export async function checkFormToken(env, token, now) {
  const [issued, signature, extra] = String(token ?? '').split('.');
  if (extra !== undefined || !/^\d{10,16}$/.test(issued ?? '') || signature !== (await mac(env, issued))) return 'invalid';
  const age = now - Number(issued);
  if (age < MIN_FORM_MS) return 'early';
  return age > MAX_FORM_MS ? 'expired' : 'ok';
}

/** The request body as text, or null when it is larger than the limit (read in pieces, so a missing length cannot get around it). */
export async function readCapped(request, max = MAX_BODY) {
  if (Number(request.headers.get('content-length')) > max) return null;
  if (!request.body) return '';
  const reader = request.body.getReader();
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) { await reader.cancel(); return null; }
    chunks.push(value);
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const chunk of chunks) { all.set(chunk, at); at += chunk.byteLength; }
  return new TextDecoder().decode(all);
}

export const challengeOn = (env) => Boolean(env.TURNSTILE_SECRET && env.TURNSTILE_SITE_KEY);

/** True when the challenge was passed, or when Cloudflare could not be asked (an outage must not stop a legal report). */
export async function challengePassed(env, token, ip, fetch = globalThis.fetch) {
  if (!challengeOn(env)) return true;
  if (typeof token !== 'string' || !token || token.length > 2048) return false;
  let result;
  try {
    const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ secret: env.TURNSTILE_SECRET, response: token, ...(ip && ip !== 'unknown' && { remoteip: ip }) }),
    });
    if (!res.ok) return true;
    result = await res.json();
  } catch { return true; }
  if (!result?.success) return false;
  // The widget must have been solved on our own form, not copied onto another site.
  return !env.PLATFORM_HOST || !result.hostname || result.hostname === env.PLATFORM_HOST || result.hostname === 'example.com';
}

const number = (value, fallback) => (Number(value) > 0 ? Number(value) : fallback);

/** The first limit that is used up, as a reply for the form, or null. */
export async function overLimits(env, request, now, { host, child }) {
  const ip = request.headers.get('cf-connecting-ip') ?? 'unknown';
  const perDay = number(env.REPORT_RATE_PER_DAY, 30) * (child ? 3 : 1);
  if (await limited(env, request, 'report-day', perDay, now, ip, DAY)) return { status: 429, error: 'slow_down' };
  if (child) return null;
  if (await limited(env, request, 'report-all', number(env.REPORT_GLOBAL_PER_HOUR, 300), now, 'everyone', 60)) return { status: 503, error: 'busy' };
  if (await limited(env, request, 'report-host', number(env.REPORT_HOST_PER_DAY, 25), now, host, DAY)) return { status: 202, error: null };
  return null;
}
