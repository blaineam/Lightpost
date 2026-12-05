// The weekly check-up of a live site, with a pretend website and a pretend GitHub.
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { LABEL, MARKER, checkSitemap, crawl, domainExpiry, extractLinks, fail, githubApi, fixLink, internal, main, outside, pageNotes, readCertificate, renderReport, runChecks, sitemapPages, syncIssue } from '../../scripts/healthcheck.mjs';
import { kitchenSink } from '../fixtures.js';

const BASE = 'https://rosa.example/';
const GOOD = (body, title = 'Home') => `<!doctype html><html lang="en"><head><title>${title}</title></head><body><h1>${title}</h1>${body}</body></html>`;

/** A pretend website: path -> html text, or { status, type, length }. */
function site(files, { headFails = false } = {}) {
  const calls = [];
  const fetchFn = async (url, init = {}) => {
    calls.push(`${init.method ?? 'GET'} ${url}`);
    const u = new URL(url);
    if (u.origin !== 'https://rosa.example') {
      if (u.hostname === 'rdap.org') return files.rdap ?? { status: 404, headers: new Map() };
      throw new Error('offline');
    }
    const file = files[u.pathname];
    if (file === 'throw') throw new Error('down');
    if (!file) return { status: 404, headers: new Map(), text: async () => '' };
    const entry = typeof file === 'string' ? { status: 200, type: file.startsWith('<') ? 'text/html' : 'text/plain', body: file } : file;
    if (headFails && init.method === 'HEAD') return { status: 405, headers: new Map() };
    return {
      status: entry.status ?? 200,
      headers: new Map([['content-type', entry.type ?? 'text/html'], ['content-length', String(entry.length ?? 10)]]),
      text: async () => entry.body ?? '',
    };
  };
  fetchFn.calls = calls;
  return fetchFn;
}

test('links, pictures and addresses are understood', () => {
  const html = `<a href="/a/">A</a> <a href='https://other.test/'>x</a> <img src="/p.webp" alt=""> <img src="data:image/gif;base64,AA">`;
  assert.deepEqual(extractLinks(html), { links: ['/a/', 'https://other.test/'], images: ['/p.webp'] });
  assert.equal(internal('/a/#top', 'https://rosa.example/b/', 'https://rosa.example'), 'https://rosa.example/a/');
  assert.equal(internal('a?x=1&amp;y=2', 'https://rosa.example/b/', 'https://rosa.example'), 'https://rosa.example/b/a?x=1&y=2');
  assert.equal(internal('https://other.test/', BASE, 'https://rosa.example'), null);
  assert.equal(internal('mailto:a@b.test', BASE, 'https://rosa.example'), null);
  assert.equal(internal('http://[bad', BASE, 'https://rosa.example'), null);
  assert.deepEqual(sitemapPages('<loc> https://a.test/x?a=1&amp;b=2 </loc><loc>https://a.test/</loc>'), ['https://a.test/x?a=1&b=2', 'https://a.test/']);
});

test('accessibility and weight basics from the page alone', () => {
  assert.deepEqual(pageNotes(GOOD('<img src="a" alt="A cat"><a href="/">Home</a>')), []);
  const bad = pageNotes('<html><body><h1>a</h1><h1>b</h1><img src="x"><img src="y"><a href="/"></a><a href="/2"></a></body></html>');
  assert.equal(bad.length, 5);
  assert.match(bad.join('|'), /language/);
  assert.match(bad.join('|'), /no title/);
  assert.match(bad.join('|'), /more than one main heading/);
  assert.match(bad.join('|'), /2 pictures/);
  assert.match(bad.join('|'), /2 links with no words, so a screen reader cannot say where they go/);
  assert.match(pageNotes('<html lang="en"><title>t</title><img src="x"><a href="/"></a>' + 'x'.repeat(700 * 1024)).join('|'), /no main heading.*1 picture with.*1 link with no words, so a screen reader cannot say where it goes.*very large/);
  assert.deepEqual(pageNotes(GOOD('<a href="/" aria-label="Home"></a>')), []);
});

test('a healthy site crawls clean, following every page once', async () => {
  const fetchFn = site({
    '/': GOOD('<a href="/about/">About</a> <a href="/about/#x">Again</a> <a href="https://other.test/">Out</a> <a href="/menu.pdf">Menu</a> <img src="/media/a.webp" alt="A">'),
    '/about/': GOOD('<a href="/">Home</a>', 'About'),
    '/media/a.webp': { type: 'image/webp', length: 5000 },
    '/menu.pdf': { type: 'application/pdf' },
  });
  const { pageCount, problems } = await crawl(BASE, fetchFn);
  assert.equal(pageCount, 2);
  assert.deepEqual(problems, { pages: [], assets: [], notes: [], heavy: [], outside: [] });
});

test('broken links, pictures, heavy pictures and notes are found', async () => {
  const fetchFn = site({
    '/': GOOD('<a href="/gone/">Gone</a> <a href="/down/">Down</a> <a href="/data.json">d</a> <a href="/file.zip">f</a> <img src="/media/missing.webp" alt="x"> <img src="/media/big.jpg" alt="x"> <img src="/media/ok.png" alt="x"> <img src="/media/same.png" alt="x"><img src="/media/plain" alt="x"> <a href="/doc.html">doc</a>'),
    '/down/': 'throw',
    '/data.json': { type: 'application/json', length: 4 },
    '/media/big.jpg': { type: 'image/jpeg', length: 4 * 1024 * 1024 },
    '/media/ok.png': { type: 'image/png', length: 9 },
    '/media/same.png': { type: 'image/png', length: 9 },
    '/media/plain': { type: 'image/png', length: 9999999 },
    '/doc.html': '<html><body>no way</body></html>',
  }, { headFails: true });
  const { problems } = await crawl(BASE, fetchFn);
  assert.deepEqual(problems.pages.map((p) => [new URL(p.url).pathname, p.status]).sort(), [['/down/', 0], ['/gone/', 404]]);
  assert.deepEqual(problems.assets.map((a) => new URL(a.url).pathname).sort(), ['/file.zip', '/media/missing.webp']);
  assert.ok(problems.notes.length >= 1);
  const plain = site({ '/': GOOD('<img src="/media/big.jpg" alt="x"><img src="/media/plain" alt="x">'), '/media/big.jpg': { type: 'image/jpeg', length: 4e6 }, '/media/plain': { type: 'image/png', length: 9e6 } });
  assert.deepEqual((await crawl(BASE, plain)).problems.heavy.map((a) => new URL(a.url).pathname), ['/media/big.jpg']);
  const text = site({ '/': { type: 'text/plain', body: 'hi' } });
  assert.equal((await crawl(BASE, text)).pageCount, 1);
});

test('sitemaps: skipped when hidden, missing, broken or fine', async () => {
  assert.deepEqual(await checkSitemap(BASE, site({ '/robots.txt': 'User-agent: *\nDisallow: /\n' })), { skipped: true, missing: false, broken: [] });
  assert.equal((await checkSitemap(BASE, site({ '/robots.txt': 'Allow: /' }))).missing, true);
  assert.equal((await checkSitemap(BASE, site({ '/sitemap.xml': { status: 500 } }))).missing, true);
  const map = '<urlset><loc>https://rosa.example/</loc><loc>https://rosa.example/gone/</loc></urlset>';
  const result = await checkSitemap(BASE, site({ '/robots.txt': 'Allow: /', '/sitemap.xml': map, '/': GOOD('') }));
  assert.deepEqual(result.broken.map((b) => b.status), [404]);
  assert.deepEqual((await checkSitemap(BASE, site({ '/sitemap.xml': '<urlset><loc>https://rosa.example/</loc></urlset>', '/': GOOD('') }))).broken, []);
  const dead = site({ '/sitemap.xml': '<loc>https://rosa.example/x</loc>', '/x': 'throw' });
  assert.equal((await checkSitemap(BASE, dead)).broken[0].status, 0);
});

test('the certificate end date is read, and every failure is quiet', async () => {
  const socket = (valid_to, { error, throws } = {}) => (options, onSecure) => {
    if (throws) throw new Error('no');
    const s = new EventEmitter();
    s.getPeerCertificate = () => ({ valid_to });
    s.setTimeout = (ms, fn) => {
      if (error === 'timeout') setImmediate(fn);
    };
    s.destroy = () => {
      if (error === 'destroy') throw new Error('already');
    };
    if (error === 'error') setImmediate(() => s.emit('error', new Error('x')));
    else if (error === 'expired') setImmediate(() => s.emit('error', Object.assign(new Error('expired'), { code: 'CERT_HAS_EXPIRED' })));
    else if (error !== 'timeout') setImmediate(onSecure);
    return s;
  };
  assert.equal((await readCertificate('rosa.example', { connect: socket('Jan  1 00:00:00 2030 GMT') })).getUTCFullYear(), 2030);
  assert.equal(await readCertificate('rosa.example', { connect: socket('nonsense') }), null);
  assert.equal(await readCertificate('rosa.example', { connect: socket(undefined) }), null);
  assert.equal(await readCertificate('rosa.example', { connect: socket('x', { error: 'error' }) }), null);
  assert.equal(await readCertificate('rosa.example', { connect: socket('x', { error: 'timeout' }) }), null);
  assert.equal((await readCertificate('rosa.example', { connect: socket('x', { error: 'expired' }) })).getTime(), 0, 'a certificate that has run out is long past');
  let asked;
  await readCertificate('rosa.example', { connect: (o, cb) => { asked = o; return socket('Jan  1 00:00:00 2030 GMT')(o, cb); } });
  assert.equal(asked.rejectUnauthorized, undefined, 'the certificate is checked, never waved through');
  assert.equal(await readCertificate('rosa.example', { connect: socket('x', { throws: true }) }), null);
  assert.equal(await readCertificate('rosa.example', { connect: socket('Jan  1 00:00:00 2030 GMT', { error: 'destroy' }) }).then((d) => d.getUTCFullYear()), 2030);
  const bare = () => Object.assign(new EventEmitter(), { getPeerCertificate: () => null, destroy() {} });
  assert.equal(await readCertificate('rosa.example', { connect: (o, cb) => { const s = bare(); setImmediate(cb); return s; } }), null);
});

test('domain renewal dates come from the public registry', async () => {
  const rdap = (body) => ({ status: 200, headers: new Map(), json: async () => body });
  assert.equal(await domainExpiry('rosa.github.io', site({})), null);
  assert.equal(await domainExpiry('localhost', site({})), null);
  assert.equal(await domainExpiry('127.0.0.1', site({})), null);
  assert.equal(await domainExpiry('www.rosa.example', site({})), null);
  assert.equal((await domainExpiry('www.rosa.example', site({ rdap: rdap({ events: [{ eventAction: 'expiration', eventDate: '2030-01-02T00:00:00Z' }] }) }))).getUTCFullYear(), 2030);
  assert.equal(await domainExpiry('rosa.example', site({ rdap: rdap({}) })), null);
  assert.equal(await domainExpiry('rosa.example', site({ rdap: rdap({ events: [{ eventAction: 'expiration', eventDate: 'x' }] }) })), null);
  assert.equal(await domainExpiry('rosa.example', site({ rdap: { status: 200, headers: new Map(), json: async () => { throw new Error('bad'); } } })), null);
});

const NOW = new Date('2026-06-01T00:00:00Z');
const inDays = (n) => new Date(NOW.getTime() + n * 86400000);

test('a healthy site reports nothing and says so kindly', async () => {
  const fetchFn = site({ '/': GOOD('<a href="/">Home</a>'), '/robots.txt': 'Allow: /', '/sitemap.xml': '<loc>https://rosa.example/</loc>' });
  const findings = await runChecks({ siteUrl: BASE, fetch: fetchFn, now: NOW, certificate: async () => inDays(80), siteJson: null });
  assert.deepEqual(findings, []);
  const report = renderReport(findings, { siteUrl: BASE, now: NOW });
  assert.equal(report.ok, true);
  assert.match(report.body, /Everything looks good/);
  assert.ok(report.body.startsWith(MARKER));
});

test('problems come out in plain words, most urgent first', async () => {
  const sample = kitchenSink();
  const fetchFn = site({
    '/': GOOD('<a href="/gone/">Gone</a> <img src="/m/x.webp">' + '<img src="/m/big.jpg" alt="b">'),
    '/m/big.jpg': { type: 'image/jpeg', length: 5e6 },
    '/robots.txt': 'Allow: /',
    rdap: { status: 200, headers: new Map(), json: async () => ({ events: [{ eventAction: 'expiration', eventDate: inDays(10).toISOString() }] }) },
  });
  const findings = await runChecks({ siteUrl: BASE, fetch: fetchFn, now: NOW, certificate: async () => inDays(5), siteJson: { ...sample, pages: 'broken', version: 99 } });
  const titles = findings.map((f) => f.title).join('\n');
  assert.match(titles, /1 page linked from your site did not open/);
  assert.match(titles, /1 picture or file did not load/);
  assert.match(titles, /1 picture are heavy/);
  assert.match(titles, /search engines cannot find a sitemap/i);
  assert.match(titles, /certificate ends in 5 days/);
  assert.match(titles, /domain name renews in 10 days/);
  assert.match(titles, /check-up found problems/);
  const report = renderReport(findings, { siteUrl: BASE, now: NOW });
  assert.equal(report.ok, false);
  assert.ok(report.body.indexOf('Please fix these') < report.body.indexOf('Worth doing soon'));
  assert.match(report.body, /- \/gone\/ \(error 404\)/);
});

test('an unreachable site, an expired certificate and an expired domain are the loudest news', async () => {
  const down = await runChecks({ siteUrl: BASE, fetch: site({ '/': 'throw' }), now: NOW, certificate: async () => inDays(-3) });
  assert.match(down[0].how, /could not reach it/);
  assert.match(down.map((f) => f.title).join(), /certificate has run out/);
  const error = await runChecks({ siteUrl: BASE, fetch: site({ '/': { status: 503 } }), now: NOW, certificate: async () => null });
  assert.match(error[0].how, /error 503/);
  const old = { status: 200, headers: new Map(), json: async () => ({ events: [{ eventAction: 'expiration', eventDate: inDays(-1).toISOString() }] }) };
  const expired = await runChecks({ siteUrl: 'http://rosa.example/', fetch: site({ '/': GOOD(''), rdap: old }), now: NOW });
  assert.match(expired.map((f) => f.title).join(), /domain name has expired/);
  assert.ok(!expired.some((f) => /certificate/.test(f.title)), 'http sites have no certificate to read');
  const checkup = await runChecks({ siteUrl: BASE, fetch: site({ '/': 'throw' }), now: NOW, certificate: async () => null, siteJson: kitchenSink() });
  assert.ok(checkup.some((f) => /suggestions/.test(f.title)) || checkup.length >= 1);
});

test('big sites are noted, and long lists are cut short', async () => {
  const links = Array.from({ length: 160 }, (_, i) => `<a href="/p${i}/">p</a>`).join('');
  const fetchFn = site({ '/': GOOD(links) });
  const findings = await runChecks({ siteUrl: BASE, fetch: fetchFn, now: NOW, certificate: async () => null });
  assert.ok(findings.some((f) => f.title === 'Your site is large'));
  const gone = findings.find((f) => /did not open/.test(f.title));
  assert.ok(gone.items.length > 100);
  const report = renderReport([gone], { siteUrl: BASE, now: NOW });
  assert.match(report.body, /…and \d+ more/);
});

/** A pretend GitHub that remembers its issues. */
function github(initial = []) {
  const issues = [...initial];
  const log = [];
  const api = async (url, init = {}) => {
    log.push(`${init.method ?? 'GET'} ${url}`);
    const body = init.body ? JSON.parse(init.body) : {};
    if (!init.method) return issues.filter((i) => i.state === 'open');
    if (init.method === 'POST' && url.endsWith('/issues')) {
      issues.push({ number: issues.length + 1, state: 'open', ...body });
      return issues.at(-1);
    }
    if (init.method === 'PATCH') Object.assign(issues.find((i) => url.endsWith(`/${i.number}`)), body);
    return {};
  };
  return { api, issues, log };
}

test('one issue is opened, kept up to date quietly, and closed when all is well', async () => {
  const gh = github();
  const bad = renderReport([{ level: 'fix', title: 'Something', how: 'Do it', items: [] }], { siteUrl: BASE, now: NOW });
  assert.equal(await syncIssue(gh.api, 'rosa/site', bad), 'opened');
  assert.deepEqual(gh.issues[0].labels, [LABEL]);
  // Next week, same problem, new date: no noise.
  const later = renderReport([{ level: 'fix', title: 'Something', how: 'Do it', items: [] }], { siteUrl: BASE, now: new Date('2026-06-08T00:00:00Z') });
  assert.equal(await syncIssue(gh.api, 'rosa/site', later), 'unchanged');
  const worse = renderReport([{ level: 'fix', title: 'Something else', how: 'Do that', items: [] }], { siteUrl: BASE, now: NOW });
  assert.equal(await syncIssue(gh.api, 'rosa/site', worse), 'updated');
  assert.match(gh.issues[0].body, /Something else/);
  assert.equal(await syncIssue(gh.api, 'rosa/site', renderReport([], { siteUrl: BASE, now: NOW })), 'closed');
  assert.equal(gh.issues[0].state, 'closed');
  assert.equal(await syncIssue(gh.api, 'rosa/site', renderReport([], { siteUrl: BASE, now: NOW })), 'nothing to do');
  // Someone else's issue or a pull request with the same label is never touched.
  const other = github([{ number: 5, state: 'open', body: 'mine' }, { number: 6, state: 'open', body: MARKER, pull_request: {} }]);
  assert.equal(await syncIssue(other.api, 'rosa/site', renderReport([], { siteUrl: BASE, now: NOW })), 'nothing to do');
  const none = { api: async () => null };
  assert.equal(await syncIssue(none.api, 'rosa/site', renderReport([], { siteUrl: BASE, now: NOW })), 'nothing to do');
});

test('the GitHub helper sends the token and explains failures', async () => {
  const seen = [];
  const fetchFn = async (url, init) => {
    seen.push([url, init.headers]);
    return url.endsWith('/204') ? { ok: true, status: 204 } : url.endsWith('/bad') ? { ok: false, status: 403 } : { ok: true, status: 200, json: async () => ({ fine: true }) };
  };
  const api = githubApi(fetchFn, 'T');
  assert.deepEqual(await api('/x'), { fine: true });
  assert.equal(await api('/204'), null);
  await api('/y', { method: 'POST', body: '{}' });
  assert.equal(seen[0][1].authorization, 'Bearer T');
  assert.equal(seen[2][1]['content-type'], 'application/json');
  await assert.rejects(api('/bad'), /GitHub said 403 for \/bad/);
});

async function websiteFolder(site = kitchenSink()) {
  const root = await mkdtemp(join(tmpdir(), 'lightpost-check-'));
  await mkdir(join(root, 'content'), { recursive: true });
  await writeFile(join(root, 'content/site.json'), JSON.stringify(site));
  return root;
}

test('the whole job finds the address, reports, and writes the issue', async () => {
  const root = await websiteFolder();
  const lines = [];
  const log = (l) => lines.push(l);
  const gh = github();
  const fetchFn = async (url, init = {}) => {
    if (new URL(url).host === 'api.github.com') {
      if (url.endsWith('/pages')) return { ok: true, status: 200, json: async () => ({ html_url: BASE }) };
      return { ok: true, status: 200, json: async () => gh.api(new URL(url).pathname + new URL(url).search, init) };
    }
    return site({ '/': GOOD('<a href="/">Home</a>'), '/robots.txt': 'Allow: /', '/sitemap.xml': '<loc>https://rosa.example/</loc>' })(url, init);
  };
  const env = { GITHUB_REPOSITORY: 'rosa/site', GITHUB_TOKEN: 'T' };
  const deps = { env, root, fetch: fetchFn, log, certificate: async () => inDays(90), now: NOW };
  assert.equal(await main(deps), 'opened', 'the sample site has suggestions of its own');
  assert.equal(await main({ ...deps, env: { ...env, GITHUB_TOKEN: '' } }), 'reported');
  // A site address typed in by the owner wins over everything.
  assert.equal(await main({ ...deps, env: { ...env, SITE_URL: BASE } }), 'unchanged');
  // Pages not switched on: fall back to the domain, then the address in the site.
  const noPages = async (url, init) => (url.endsWith('/pages') ? { ok: false, status: 404 } : fetchFn(url, init));
  await rm(root, { recursive: true });
  const plain = await websiteFolder({ meta: { name: 'Rosa' } });
  assert.equal(await main({ ...deps, root: plain, fetch: noPages }), 'unpublished');
  assert.equal(await main({ ...deps, root: plain, env: {} }), 'unpublished');
  await rm(plain, { recursive: true });

  const withDomain = await websiteFolder({ ...kitchenSink(), publish: { ...kitchenSink().publish, domain: 'rosa.example' } });
  assert.equal(await main({ ...deps, root: withDomain, fetch: noPages }), 'unchanged');
  await rm(withDomain, { recursive: true });
  const withUrl = await websiteFolder({ ...kitchenSink(), meta: { ...kitchenSink().meta, url: BASE } });
  assert.equal(await main({ ...deps, root: withUrl, fetch: noPages, env: { GITHUB_REPOSITORY: 'rosa/site', GITHUB_TOKEN: 'T' } }), 'unchanged');
  await rm(withUrl, { recursive: true });

  const empty = await mkdtemp(join(tmpdir(), 'lightpost-check-'));
  assert.equal(await main({ ...deps, root: empty }), 'skipped');
  await rm(empty, { recursive: true });
  assert.ok(lines.some((l) => /not a Lightpost website/.test(l)));
});

test('a crash is printed in words and fails the run', () => {
  const real = console.error;
  const seen = [];
  console.error = (m) => seen.push(m);
  const code = process.exitCode;
  try {
    fail(new Error('GitHub said 500'));
    assert.deepEqual(seen, ['GitHub said 500']);
    assert.equal(process.exitCode, 1);
  } finally {
    console.error = real;
    process.exitCode = code;
  }
});

test('a sitemap that lists pages which do not open is reported', async () => {
  const fetchFn = site({ '/': GOOD(''), '/sitemap.xml': '<loc>https://rosa.example/gone/</loc><loc>https://rosa.example/</loc>' });
  const findings = await runChecks({ siteUrl: BASE, fetch: fetchFn, now: NOW, certificate: async () => null });
  assert.deepEqual(findings.map((f) => f.items), [['/gone/ (error 404)']]);
});

test('an old update workflow is mentioned, a new or missing one is not', async () => {
  const run = (updateWorkflow) => runChecks({ siteUrl: BASE, fetch: site({}), now: NOW, certificate: async () => null, updateWorkflow });
  const has = (f) => f.some((x) => x.title.includes('update button'));
  assert.equal(has(await run('run: git pull')), true);
  assert.equal(has(await run('run: node scripts/update.mjs apply')), false);
  assert.equal(has(await run(null)), false);
});

test('the edge server is checked only when the site uses one', async () => {
  const sample = kitchenSink();
  const EDGE = 'https://lightpost-edge.rosa.workers.dev';
  const withEdge = { ...sample, edge: { url: EDGE, adminUrl: '', count: false } };
  const answer = (reply) => async (url) => {
    if (new URL(url).origin === EDGE) return reply();
    return { status: 404, headers: new Map(), text: async () => '' };
  };
  const run = (reply, json = withEdge) => runChecks({ siteUrl: BASE, fetch: answer(reply), now: NOW, certificate: async () => null, siteJson: json });
  const titles = async (...a) => (await run(...a)).map((f) => f.title);
  assert.ok((await titles(() => ({ status: 200, json: async () => ({ ok: true, name: 'lightpost-edge' }) }))).every((t) => !/forms and sign-ups/.test(t)));
  assert.ok((await titles(() => ({ status: 503 }))).includes('Your forms and sign-ups server did not answer'));
  assert.ok((await titles(() => { throw new Error('offline'); })).includes('Your forms and sign-ups server did not answer'));
  assert.ok((await titles(() => ({ status: 200, json: async () => ({ name: 'other' }) }))).includes('Your forms and sign-ups address looks wrong'));
  assert.ok((await titles(() => ({ status: 200, json: async () => { throw new Error('not json'); } }))).includes('Your forms and sign-ups address looks wrong'));
  assert.ok((await titles(() => { throw new Error('never asked'); }, sample)).every((t) => !/forms and sign-ups/.test(t)));
  assert.ok((await titles(() => ({ status: 404 }), { ...sample, version: 99, edge: 'x' })).every((t) => !/forms and sign-ups/.test(t)));
});

test('structured data: damaged blocks and kinds missing what they need are named, good ones are quiet', () => {
  const ld = (x) => `<script type="application/ld+json">${typeof x === 'string' ? x : JSON.stringify(x)}</script>`;
  const good = { '@type': 'Recipe', name: 'Bread', recipeIngredient: ['flour'], recipeInstructions: [{ text: 'bake' }] };
  assert.deepEqual(pageNotes(GOOD(ld(good))), []);
  assert.deepEqual(pageNotes(GOOD(ld({ '@graph': [good, { '@type': ['Event', 'Thing'], name: 'Fair', startDate: '2027-05-01' }] }))), []);
  assert.deepEqual(pageNotes(GOOD(ld([good]))), []);
  assert.deepEqual(pageNotes(GOOD('')), []);
  assert.deepEqual(pageNotes(GOOD(ld('{not json'))), ['has structured data that is damaged, so search engines ignore it']);
  assert.deepEqual(pageNotes(GOOD(ld({ '@type': 'Recipe', name: 'Bread', recipeIngredient: [], recipeInstructions: ' ' }))), ['has Recipe data without recipeIngredient or recipeInstructions, so search engines may not show it']);
  assert.deepEqual(pageNotes(GOOD(ld({ '@graph': [{ '@type': 'Event', name: 'Fair' }, { '@type': 'WebSite' }, null] }))), ['has Event data without startDate, so search engines may not show it']);
  assert.deepEqual(pageNotes(GOOD(ld({ '@type': 'Product', name: 'Mug', offers: { price: 5 } }) + ld('null'))), []);
  assert.deepEqual(pageNotes(GOOD(ld({ '@type': 'FAQPage', mainEntity: null }))), ['has FAQPage data without mainEntity, so search engines may not show it']);
});

test('links to other websites are flagged only when that website says the page is gone', async () => {
  assert.equal(outside('https://other.test/a#x', BASE, 'https://rosa.example'), 'https://other.test/a');
  assert.equal(outside('/a', BASE, 'https://rosa.example'), null);
  assert.equal(outside('mailto:a@b.test', BASE, 'https://rosa.example'), null);
  assert.equal(outside('http://[bad', BASE, 'https://rosa.example'), null);
  const mine = site({ '/': GOOD('<a href="https://gone.test/x">a</a> <a href="https://moved.test/">b</a> <a href="https://busy.test/">c</a> <a href="https://blocked.test/">d</a> <a href="https://dead.test/">e</a> <a href="https://fine.test/">f</a>') });
  const answers = { 'gone.test': 404, 'moved.test': 410, 'busy.test': 503, 'blocked.test': 403, 'fine.test': 200 };
  const fetchFn = async (url, init) => {
    const host = new URL(url).hostname;
    if (host in answers) return { status: answers[host], headers: new Map() };
    return mine(url, init);
  };
  const { problems } = await crawl(BASE, fetchFn);
  assert.deepEqual(problems.outside.map((o) => [new URL(o.url).hostname, o.status]).sort(), [['gone.test', 404], ['moved.test', 410]]);
  const findings = await runChecks({ siteUrl: BASE, fetch: fetchFn, certificate: async () => null });
  assert.match(findings.find((f) => /other websites/.test(f.title)).title, /^2 links to other websites/);
});

test('each kind of finding says in one plain sentence why it matters', () => {
  const titles = [
    'Your website did not open', '2 pages linked from your site did not open', '1 picture or file did not load', '3 pages can be easier to use',
    '2 links to other websites no longer open', '1 picture are heavy', 'Search engines cannot find a sitemap', '1 address in your sitemap did not open',
    'Your security certificate has run out', 'Your security certificate ends in 5 days', 'Your domain name has expired', 'Your domain name renews in 9 days',
    'Your forms and sign-ups server did not answer', 'Your forms and sign-ups address looks wrong',
  ];
  for (const title of titles) {
    const { body } = renderReport([{ level: 'soon', title, how: 'Do it', items: [] }], { siteUrl: BASE, now: NOW });
    assert.match(body, /\*\*Why it matters:\*\* \S/, title);
  }
  const { body } = renderReport([{ level: 'soon', title: 'Something new', how: 'Do it', items: [] }], { siteUrl: BASE, now: NOW });
  assert.doesNotMatch(body, /Why it matters/);
});

test('findings point to the GitHub page where the fix is done', () => {
  const link = (title, repo = 'rosa/site') => fixLink(title, repo);
  assert.match(link('Your website did not open'), /\(https:\/\/github\.com\/rosa\/site\/settings\/pages\)$/);
  assert.match(link('Your security certificate has run out'), /settings\/pages/);
  assert.match(link('2 pages linked from your site did not open'), /actions\/workflows\/publish\.yml/);
  assert.match(link('1 picture or file did not load'), /publish\.yml/);
  assert.match(link('Search engines cannot find a sitemap'), /publish\.yml/);
  assert.match(link('Your update button is the older kind'), /update\.yml/);
  assert.equal(link('Your domain name has expired'), '');
  assert.equal(link('Your website did not open', ''), '');
  assert.equal(link('Your website did not open', 'not a repo'), '');
  const finding = { level: 'fix', title: 'Your website did not open', how: 'Look', items: [] };
  assert.match(renderReport([finding], { siteUrl: BASE, now: NOW, repo: 'rosa/site' }).body, /\*\*Fix it:\*\* \[Open your website’s Pages settings on GitHub\]\(https:\/\/github\.com\/rosa\/site\/settings\/pages\)/);
  assert.doesNotMatch(renderReport([finding], { siteUrl: BASE, now: NOW }).body, /Fix it/);
});
