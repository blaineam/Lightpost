// What the Helper does for an owner, in order. It takes the two outside services
// as arguments so it runs the same in tests as for real.

import { DNS_PROBLEMS, DNS_STEPS, checkDomain, cleanHost, detectProvider, dnsRecords, isApex } from '../studio/js/domain.js';

export class SetupError extends Error {
  constructor(message, code = '') {
    super(message);
    this.name = 'SetupError';
    this.code = code;
  }
}

const same = (a, b) => a.type === b.type && a.name === b.name && a.content.toLowerCase() === b.content.toLowerCase();

/** The records as Cloudflare stores them: full names, no "@". */
export function wantedRecords(host, owner) {
  return dnsRecords(host, owner).map((r) => ({
    type: r.type,
    name: r.name === '@' ? host : isApex(host) ? `${r.name}.${host}` : host,
    content: r.value,
  }));
}

const SUGGEST = ['com', 'net', 'org', 'co', 'io'];
const CONTACT_FIELDS = ['firstName', 'lastName', 'email', 'phone', 'street', 'city', 'postalCode', 'country'];
const FIELD_WORDS = { firstName: 'first name', lastName: 'last name', email: 'email', phone: 'phone', street: 'street address', city: 'city', postalCode: 'postal code', country: 'country' };

/** The name typed and a few other endings for it, with whether each is free and its price for a year. */
export async function searchDomains(cloudflare, input) {
  const first = cleanHost(input);
  const label = (first || String(input ?? '').toLowerCase().replace(/^www\./, '').split('.')[0]).replace(/[^a-z0-9-]/g, '');
  const names = [...new Set([first, ...SUGGEST.map((t) => cleanHost(`${label}.${t}`))].filter(Boolean))].slice(0, 6);
  if (!names.length) throw new SetupError('Type the name you want, like rosasbakery.com.', 'search');
  const [account] = await cloudflare.accounts();
  if (!account) throw new SetupError('The token cannot see a Cloudflare account. Make a new one with the button.', 'account');
  return cloudflare.check(account.id, names);
}

/** The registrant details the registry requires, trimmed, or an error naming what is missing. */
export function cleanContact(input) {
  const contact = {};
  for (const field of CONTACT_FIELDS) contact[field] = String(input?.[field] ?? '').trim().slice(0, 120);
  contact.state = String(input?.state ?? '').trim().slice(0, 60);
  contact.organization = String(input?.organization ?? '').trim().slice(0, 120);
  const missing = CONTACT_FIELDS.filter((f) => !contact[f]);
  if (missing.length) throw new SetupError(`Domain registration needs your ${missing.map((f) => FIELD_WORDS[f]).join(', ')}.`, 'contact');
  if (!/^[A-Za-z]{2}$/.test(contact.country)) throw new SetupError('Use a two-letter country code, like US.', 'contact');
  contact.country = contact.country.toUpperCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact.email)) throw new SetupError('Domain registration needs a working email address.', 'contact');
  return contact;
}

/**
 * Put a GitHub Pages website on the owner's own domain.
 *
 * With a Cloudflare client the DNS is written for them. Without one (the usual
 * case: the domain is at GoDaddy, Namecheap and so on) the owner is shown the
 * records and the provider's own settings page, and this waits and checks until
 * they are in place. Either way it finishes the secure address itself.
 *
 * Resolves with { status, url, editUrl, nameservers? } where status is 'live',
 * 'waiting-nameservers', 'waiting-dns' or 'waiting-certificate'; every waiting
 * state can simply be finished by running the Helper again.
 */
export async function setUp({
  cloudflare = null, github, repo, domain, buy = null, replace = false, report = () => {}, guide = () => {},
  wait = (ms) => new Promise((r) => setTimeout(r, ms)), tries = 20, dnsTries = 240, detect = detectProvider, check = checkDomain,
}) {
  const host = cleanHost(domain);
  if (!host) throw new SetupError('Type a domain like rosasbakery.com.', 'domain');
  const owner = String(repo).split('/')[0];
  if (!owner || !String(repo).includes('/')) throw new SetupError('Type your repository like your-name/my-website.', 'repo');
  const done = { url: `https://${host}/`, editUrl: `https://${host}/edit/` };

  if (buy && !cloudflare) throw new SetupError('Buying a domain needs your Cloudflare token.', 'buy');
  const contact = buy ? cleanContact(buy.contact) : null;
  report('Checking your GitHub repository…');
  await github.connect();

  if (buy) {
    const [account] = await cloudflare.accounts();
    if (!account) throw new SetupError('The token cannot see a Cloudflare account. Make a new one with the button.', 'account');
    const [quote] = await cloudflare.check(account.id, [host]);
    if (!quote.available) throw new SetupError('That domain is no longer available. Search again.', 'taken');
    if (quote.cents !== Number(buy.expectCents)) throw new SetupError(`The price is now $${(quote.cents / 100).toFixed(2)} a year, not what you were shown. Check it and try again.`, 'price');
    report(`Buying ${host} for $${(quote.cents / 100).toFixed(2)}, charged by Cloudflare to the card on your Cloudflare account…`);
    await cloudflare.register(account.id, host, contact);
    report('It is yours. Setting it up…');
    // Cloudflare makes the domain's zone itself; give it a moment before adding one by hand.
    for (let i = 0; i < 6 && !(await cloudflare.zone(isApex(host) ? host : host.split('.').slice(1).join('.'))); i++) await wait(5_000);
  }

  if (cloudflare) {
    const zoneName = isApex(host) ? host : host.split('.').slice(1).join('.');
    report('Looking for your domain at Cloudflare…');
    let zone = await cloudflare.zone(zoneName);
    if (!zone) {
      const [account] = await cloudflare.accounts();
      if (!account) throw new SetupError('The token cannot see a Cloudflare account. Make a new one with the button.', 'account');
      zone = await cloudflare.createZone(zoneName, account.id);
      report('Added your domain to Cloudflare.');
    }
    if (zone.status !== 'active') return { status: 'waiting-nameservers', nameservers: zone.name_servers ?? [], ...done };

    report('Turning on free hosting…');
    await github.enableHosting();
    await github.setDomain(host);

    report('Setting up the DNS records…');
    const wanted = wantedRecords(host, owner);
    const names = new Set(wanted.map((r) => r.name));
    const existing = (await cloudflare.records(zone.id)).filter((r) => ['A', 'AAAA', 'CNAME'].includes(r.type) && names.has(r.name));
    const conflicts = existing.filter((r) => !wanted.some((w) => same(w, r)));
    if (conflicts.length && !replace) {
      throw new SetupError(`Your domain already has records that would clash: ${conflicts.map((r) => `${r.type} ${r.name} → ${r.content}`).join('; ')}. Tick “Replace them” to continue.`, 'conflict');
    }
    for (const record of conflicts) await cloudflare.removeRecord(zone.id, record.id);
    for (const record of wanted) if (!existing.some((r) => same(record, r))) await cloudflare.addRecord(zone.id, record);
  } else {
    report('Turning on free hosting…');
    await github.enableHosting();
    await github.setDomain(host);
    const provider = await detect(host);
    guide({ provider, records: dnsRecords(host, owner), steps: DNS_STEPS });
    let seen = '';
    for (let i = 0; ; i++) {
      const found = await check(host, owner);
      if (found.state === 'ready') break;
      if (i >= dnsTries) return { status: 'waiting-dns', ...done };
      if (found.state !== seen) report(DNS_PROBLEMS[found.state] ?? DNS_PROBLEMS.missing);
      seen = found.state;
      await wait(i ? 15_000 : 5_000);
    }
    report('Your records are in place.');
  }

  await github.buildNow().catch(() => {});
  report('Waiting for GitHub to make the security certificate. This can take a few minutes…');
  for (let i = 0; i < tries; i++) {
    await wait(i ? 15_000 : 5_000);
    const hosting = await github.hosting();
    if (hosting.httpsEnforced) return { status: 'live', ...done };
    if (hosting.certificate === 'approved') {
      await github.enforceHttps();
      return { status: 'live', ...done };
    }
  }
  return { status: 'waiting-certificate', ...done };
}
