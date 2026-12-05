#!/usr/bin/env node
// Signs the `msstore` tool in to Partner Center from the four STORE_* secrets, and says plainly
// what went wrong when it cannot. The secrets arrive in the environment only. Nothing here ever
// prints one: it prints lengths and true/false answers, and whatever msstore says with every secret
// value blanked out.
//
//   STORE_TENANT_ID=… STORE_SELLER_ID=… STORE_CLIENT_ID=… STORE_CLIENT_SECRET=… node helper-msix/store/prepare.mjs

import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A value as it should be sent: a stray space or line break from pasting is dropped. */
export const clean = (value) => String(value ?? '').replace(/\s+/g, '');

/** The four values, cleaned. */
export const settings = (env) => ({
  tenant: clean(env.STORE_TENANT_ID),
  seller: clean(env.STORE_SELLER_ID),
  client: clean(env.STORE_CLIENT_ID),
  secret: clean(env.STORE_CLIENT_SECRET),
});

/** The numbers 0 to 100 as fixed text, built without any value from the settings. */
const NUMBERS = Array.from({ length: 101 }, (_, i) => `${i}`);

/** What can be said about the settings without revealing them: yes/no and a length, never a value. */
export function facts({ tenant, seller, client, secret }) {
  return {
    tenantLength: tenant.length,
    sellerLength: seller.length,
    clientLength: client.length,
    secretLength: secret.length,
    tenantIsGuid: GUID.test(tenant),
    clientIsGuid: GUID.test(client),
    sellerIsDigits: /^\d+$/.test(seller),
    // An Entra secret has a Value (the one to save) and a Secret ID (a GUID). Saving the ID is a common slip.
    secretLooksLikeGuid: GUID.test(secret),
  };
}

// What reaches the log is only ever chosen from fixed text: a yes or no picked by a condition, and a length
// looked up in a fixed table (100 means "100 or more"). No string made from a setting is printed.
const yesNo = (flag) => (flag ? 'yes' : 'no');
const lengthText = (length) => NUMBERS[Math.min(length, 100)];

/** The facts as lines for the log. */
export const factLines = (f) => [
  `Tenant ID: ${lengthText(f.tenantLength)} characters, looks like a GUID: ${yesNo(f.tenantIsGuid)}`,
  `Seller ID: ${lengthText(f.sellerLength)} characters, digits only: ${yesNo(f.sellerIsDigits)}`,
  `Client ID: ${lengthText(f.clientLength)} characters, looks like a GUID: ${yesNo(f.clientIsGuid)}`,
  `Client secret: ${lengthText(f.secretLength)} characters, looks like a GUID (the Secret ID, not the Value): ${yesNo(f.secretLooksLikeGuid)}`,
];

/** Text with every secret value (and its URL-encoded form) blanked out. */
export function redact(text, values) {
  let out = String(text ?? '');
  for (const value of values.filter((v) => v.length >= 4)) {
    for (const form of new Set([value, encodeURIComponent(value)])) out = out.split(form).join('***');
  }
  return out;
}

const RUNNER = /DllNotFoundException|Unable to load shared library|cannot open shared object|libsecret|org\.freedesktop\.secrets|DBusException|keyring|Secret Service/i;

/** The sentence about a missing library or keyring, on one line (msstore wraps it over several), secrets blanked out. */
export function runnerDetail(output, values) {
  const text = String(output).replace(/\u001b\[[0-9;]*m/g, '').replace(/\s+/g, ' ');
  const at = text.search(RUNNER);
  return at < 0 ? '' : redact(text.slice(Math.max(0, at - 40), at + 360), values);
}

/** Which kind of failure msstore described: 'runner' (it cannot start here), 'auth' (Microsoft said no), 'config' (the settings are not valid) or 'unknown'. */
export function classify(output) {
  if (RUNNER.test(output)) return 'runner';
  if (/really failed to auth|failed to auth|AADSTS7000215|AADSTS7000222|invalid_client|unauthorized_client|\b401\b/i.test(output)) return 'auth';
  if (/something doesn.t seem to be right|AADSTS90002|AADSTS700016|AADSTS900023|AADSTS90013|invalid (tenant|guid|seller|client)|not a valid|SellerId/i.test(output)) return 'config';
  return 'unknown';
}

/** The lines of msstore's verbose output that carry the service's reason, secrets blanked out. */
export function reasonLines(output, values) {
  const lines = String(output).split('\n').map((l) => l.trim()).filter(Boolean);
  const keep = lines.filter((l) => /fail:|AADSTS|error|exception|message|status|trace id|correlation|doesn.t seem|invalid|denied|unauthori/i.test(l));
  return (keep.length ? keep : lines.slice(-8)).slice(0, 16).map((l) => redact(l, values).slice(0, 400));
}

/** What to tell the owner, with the specific slips the facts show. */
export function explain(kind, f) {
  const slips = [];
  if (!f.tenantIsGuid) slips.push('the tenant ID is not a GUID');
  if (!f.clientIsGuid) slips.push('the client ID is not a GUID');
  if (!f.sellerIsDigits) slips.push('the seller ID is not only digits');
  if (f.secretLooksLikeGuid) slips.push('the client secret looks like a Secret ID; the Value is what to save');
  if (!f.secretLength) slips.push('the client secret is empty');
  const seen = slips.length ? ` Seen in the settings: ${slips.join('; ')}.` : '';
  if (kind === 'runner') {
    return 'msstore could not run on this computer (nothing was submitted, and nothing is wrong with the Partner Center settings): it needs the system keyring libraries (libsecret) and a keyring session, and could not load them. Read the line above that names the library or service. The shared "Send the Helper to the Store" steps install and start them (.github/workflows/store-submit.yml).';
  }
  if (kind === 'auth') {
    return `Microsoft refused the Partner Center sign-in (nothing was submitted). The four values are well formed, so usually STORE_CLIENT_SECRET has expired or is not the secret's Value: make a new secret on the Microsoft Entra app, copy its Value (not the Secret ID) and save it as the STORE_CLIENT_SECRET secret. Check too that the Entra app is added as a user in Partner Center, Account settings, User management.${seen} See docs/DEVELOPING.md.`;
  }
  if (kind === 'config') {
    return `The Partner Center settings are not valid (nothing was submitted): msstore rejected them before Microsoft accepted or refused a sign-in. Check the tenant ID, seller ID and client ID against the app in Partner Center, Account settings, User management.${seen} See docs/DEVELOPING.md.`;
  }
  return `msstore could not sign in to Partner Center and did not say whether Microsoft refused it or the settings are not valid (nothing was submitted). Read the reason above.${seen} Check all four secrets; the most likely is STORE_CLIENT_SECRET (a new secret's Value, not its Secret ID). See docs/DEVELOPING.md.`;
}

/**
 * Sign in. Returns the process exit code.
 * @param {{env: object, spawn?: Function, log?: Function}} deps
 */
export function prepare({ env, spawn = spawnSync, log = console.log }) {
  const values = settings(env);
  const f = facts(values);
  for (const line of factLines(f)) log(line);
  const secrets = [values.secret, values.tenant, values.client, values.seller];
  const result = spawn('msstore', ['reconfigure', '--tenantId', values.tenant, '--sellerId', values.seller, '--clientId', values.client, '--clientSecret', values.secret, '-v'], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  const output = `${result.stdout ?? ''}\n${result.stderr ?? ''}${result.error ? `\n${result.error.message}` : ''}`;
  if (result.status === 0) {
    log('Signed in to Partner Center.');
    return 0;
  }
  log('msstore said:');
  for (const line of reasonLines(output, secrets)) log(`  ${line}`);
  const kind = classify(output);
  if (kind === 'runner') log(`The tool said: ${runnerDetail(output, secrets)}`);
  log(`::error::${explain(kind, f)}`);
  return 1;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) process.exitCode = prepare({ env: process.env });
