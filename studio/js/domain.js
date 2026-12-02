// Pointing the owner's own domain at their free GitHub Pages website. Nothing here
// talks to a Lightpost server: the records are shown for the owner to add at
// whichever registrar they chose, and a public DNS service is asked whether they
// are in place yet.

const DNS = 'https://cloudflare-dns.com/dns-query';

export const PAGES_IPV4 = ['185.199.108.153', '185.199.109.153', '185.199.110.153', '185.199.111.153'];
export const PAGES_IPV6 = ['2606:50c0:8000::153', '2606:50c0:8001::153', '2606:50c0:8002::153', '2606:50c0:8003::153'];

const SECOND_LEVEL = /^(co|com|org|net|ac|gov|edu)$/;

/** A bare domain from whatever was typed, or '' if it cannot be one. */
export function cleanHost(input) {
  const host = String(input ?? '').trim().toLowerCase().replace(/^[a-z]+:\/\//, '').split(/[/?#]/)[0].replace(/\.$/, '');
  const labels = host.split('.');
  const ok = labels.length >= 2 && labels.every((l) => /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/.test(l)) && /^[a-z]{2,}$/.test(labels.at(-1));
  return ok ? host : '';
}

/** A plain address like rosasbakery.com (or rosasbakery.co.uk), not a sub-address like shop.rosasbakery.com. */
export function isApex(host) {
  const labels = host.split('.');
  return labels.length === 2 || (labels.length === 3 && SECOND_LEVEL.test(labels[1]) && labels[2].length === 2);
}

/** The records to add at the registrar, in the order they are easiest to type in. */
export function dnsRecords(host, owner) {
  const target = `${owner.toLowerCase()}.github.io`;
  if (!isApex(host)) return [{ type: 'CNAME', name: host.split('.')[0], value: target }];
  return [
    ...PAGES_IPV4.map((value) => ({ type: 'A', name: '@', value })),
    ...PAGES_IPV6.map((value) => ({ type: 'AAAA', name: '@', value })),
    { type: 'CNAME', name: 'www', value: target },
  ];
}

async function lookup(name, type, fetch) {
  try {
    const response = await fetch(`${DNS}?${new URLSearchParams({ name, type })}`, { headers: { accept: 'application/dns-json' } });
    if (!response.ok) return null;
    const data = await response.json();
    return (data.Answer ?? []).map((a) => String(a.data).replace(/\.$/, '').toLowerCase());
  } catch {
    return null;
  }
}

/**
 * Are the records in place? 'unknown' when the lookup itself failed, 'missing' when
 * nothing points anywhere yet, 'proxied' when the addresses belong to a proxy instead
 * of GitHub (GitHub cannot make its certificate then), 'ready' when it will work.
 */
export async function checkDomain(host, owner, fetch = globalThis.fetch.bind(globalThis)) {
  const target = `${owner.toLowerCase()}.github.io`;
  if (!isApex(host)) {
    const cname = await lookup(host, 'CNAME', fetch);
    if (cname === null) return { state: 'unknown' };
    if (!cname.length) return { state: 'missing' };
    return { state: cname.includes(target) ? 'ready' : 'wrong', found: cname };
  }
  const [a, www] = await Promise.all([lookup(host, 'A', fetch), lookup(`www.${host}`, 'CNAME', fetch)]);
  if (a === null || www === null) return { state: 'unknown' };
  if (!a.length) return { state: 'missing' };
  const github = a.filter((ip) => PAGES_IPV4.includes(ip));
  if (!github.length) return { state: /^(104\.|172\.6|188\.114)/.test(a[0]) ? 'proxied' : 'wrong', found: a };
  return { state: 'ready', found: a, www: www.includes(target) };
}

/**
 * Where common providers keep their DNS settings, found from the name servers a
 * domain uses. The links open the provider's own sign-in, then its domain list.
 */
export const PROVIDERS = [
  { id: 'cloudflare', match: /\.ns\.cloudflare\.com$/, name: 'Cloudflare', url: 'https://dash.cloudflare.com/', where: 'Choose your domain, then DNS, then Records.' },
  { id: 'godaddy', match: /\.domaincontrol\.com$/, name: 'GoDaddy', url: 'https://dcc.godaddy.com/control/portfolio', where: 'Open your domain, then DNS (or “Manage DNS”).' },
  { id: 'namecheap', match: /\.registrar-servers\.com$/, name: 'Namecheap', url: 'https://ap.www.namecheap.com/domains/list/', where: 'Press Manage next to your domain, then the Advanced DNS tab.' },
  { id: 'squarespace', match: /\.(googledomains|squarespacedns)\.com$/, name: 'Squarespace Domains (Google Domains)', url: 'https://account.squarespace.com/domains', where: 'Open your domain, then DNS settings.' },
  { id: 'porkbun', match: /\.porkbun\.com$/, name: 'Porkbun', url: 'https://porkbun.com/account/domainsSpeedy', where: 'Press DNS next to your domain.' },
  { id: 'ionos', match: /\.(ui-dns|ionos)\.[a-z.]+$/, name: 'IONOS', url: 'https://my.ionos.com/domains', where: 'Open your domain, then DNS.' },
  { id: 'wix', match: /\.wixdns\.net$/, name: 'Wix', url: 'https://manage.wix.com/account/domains', where: 'Open your domain, then Manage DNS Records.' },
  { id: 'hover', match: /\.hover\.com$/, name: 'Hover', url: 'https://www.hover.com/control_panel/domains', where: 'Open your domain, then the DNS tab.' },
  { id: 'gandi', match: /\.gandi\.net$/, name: 'Gandi', url: 'https://admin.gandi.net/domain', where: 'Open your domain, then DNS Records.' },
  { id: 'route53', match: /\.awsdns-[\w.-]+$/, name: 'Amazon Route 53', url: 'https://console.aws.amazon.com/route53/v2/hostedzones', where: 'Open your hosted zone and add the records.' },
];

/** Who runs this domain's DNS? Always answers; 'other' when it is not one we know. */
export async function detectProvider(host, fetch = globalThis.fetch.bind(globalThis)) {
  const zone = isApex(host) ? host : host.split('.').slice(1).join('.');
  const names = await lookup(zone, 'NS', fetch);
  if (names === null) return { id: 'unknown', name: '', url: '', where: '' };
  const known = PROVIDERS.find((p) => names.some((n) => p.match.test(n)));
  return known ?? { id: 'other', name: names[0] ? names[0].split('.').slice(-2).join('.') : '', url: '', where: '' };
}

/** The same steps for every provider, in the words their screens use. */
export const DNS_STEPS = [
  'Sign in where you bought your domain and open its DNS settings (also called “DNS records”, “Manage DNS” or “Advanced DNS”).',
  'Delete any old A, AAAA or CNAME records for the same names (a “parked” or “coming soon” page usually adds them). Leave MX and TXT records alone: they run your email.',
  'Add each record below. Copy the values exactly. If asked for a “TTL”, choose Automatic or the lowest.',
  'Save. It can take a few minutes, sometimes an hour, to reach everyone. This page keeps checking for you.',
];

/** What a failed check means, in plain words. */
export const DNS_PROBLEMS = {
  missing: 'Your records cannot be seen yet. They can take a few minutes, sometimes an hour, to spread.',
  wrong: 'The domain still points somewhere else. Remove the old records for it, then add the ones above.',
  proxied: 'Your records are hidden behind a proxy (an orange cloud). Click it so it turns grey, “DNS only”.',
  unknown: 'Could not look your records up just now. Check your internet connection.',
};
