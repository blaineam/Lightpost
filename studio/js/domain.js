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
