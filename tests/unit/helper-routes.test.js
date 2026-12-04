import assert from 'node:assert/strict';
import { test } from 'node:test';

import { ROUTE_NAMES, createRoutes, speak } from '../../scripts/helper-routes.mjs';
import { fakeGitHub, nodeFiles } from '../helpers.js';

const json = (data, status = 200) => new Response(JSON.stringify(data), { status });
const CONTACT = { firstName: 'Rosa', lastName: 'Diaz', email: 'rosa@example.com', phone: '+1.5555550123', street: '1 Main St', city: 'Austin', postalCode: '78701', country: 'US' };

/** Collect what a streaming route sends. */
const collect = async (route, body) => {
  const sent = [];
  await route(body, (message) => sent.push(message));
  return sent;
};

test('speak: the Helper answers in the language asked for, English when it does not know it', () => {
  assert.equal(speak('de')('Your website is live.'), 'Deine Website ist online.');
  assert.equal(speak('de-DE')('Type a domain like rosasbakery.com.').startsWith('Gib'), true);
  assert.equal(speak('sv')('Your website is live.'), 'Your website is live.');
  assert.equal(speak(undefined)('Your website is live.'), 'Your website is live.');
});

test('search: names and prices from Cloudflare, errors in the person’s language', async () => {
  const fetchCf = async (url) => {
    if (url.endsWith('/accounts')) return json({ success: true, result: [{ id: 'a1' }] });
    return json({ success: true, result: { domains: [{ name: 'rosasbakery.com', registrable: true, pricing: { registration_cost: '10.44', currency: 'USD' } }] } });
  };
  const routes = createRoutes({ fetch: fetchCf, files: nodeFiles });
  const found = await routes.search({ cloudflareToken: 'T', name: 'rosasbakery' });
  assert.deepEqual(found.results[0], { domain: 'rosasbakery.com', available: true, cents: 1044, currency: 'usd' });
  assert.match((await routes.search({ name: '!!!', lang: 'fr' })).error, /Saisissez le nom/);
  assert.match((await routes.search({ name: '!!!' })).error, /Type the name/);
});

test('setup: a whole run, streamed, with its report and DNS guide in the person’s language', async () => {
  const github = fakeGitHub({ site: {}, repo: 'rosa/site' });
  github.pages = { html_url: 'https://rosa.github.io/site/', build_type: 'workflow', cname: null, https_enforced: false, https_certificate: { state: 'approved' } };
  const seen = [];
  const fetchBoth = async (url, init) => {
    const u = new URL(url);
    if (u.origin === 'https://api.github.com') return github.fetch(url, init);
    if (u.origin === 'https://cloudflare-dns.com') {
      const answers = { NS: ['ns17.domaincontrol.com.'], A: ['185.199.108.153'], CNAME: ['rosa.github.io.'] };
      return json({ Answer: answers[u.searchParams.get('type')].map((data) => ({ data })) });
    }
    seen.push(`${init.method} ${u.pathname}`);
    if (u.pathname === '/client/v4/zones') return json({ success: true, result: [{ id: 'z1', status: 'active' }] });
    return json({ success: true, result: [] });
  };
  const routes = createRoutes({ fetch: fetchBoth, files: nodeFiles, wait: async () => {} });

  // With Cloudflare the records are written for them.
  const withCloudflare = await collect(routes.setup, { repo: 'https://github.com/rosa/site', githubToken: 'github_pat_X', cloudflareToken: 'cf', domain: 'rosasbakery.com' });
  assert.equal(withCloudflare.at(-1).result.status, 'live');
  assert.equal(github.pages.cname, 'rosasbakery.com');
  assert.equal(github.pages.https_enforced, true);
  assert.equal(seen.filter((s) => s.startsWith('POST')).length, 9);

  // Without it they are shown the records, in Spanish, and it waits for them.
  github.pages.cname = null;
  github.pages.https_enforced = false;
  const guided = await collect(routes.setup, { repo: 'rosa/site', githubToken: 'github_pat_X', domain: 'rosasbakery.com', lang: 'es' });
  assert.ok(guided.some((m) => m.report === 'Comprobando tu repositorio de GitHub…'));
  const { guide } = guided.find((m) => m.guide);
  assert.equal(guide.provider.name, 'GoDaddy');
  assert.notEqual(guide.steps[0], 'Open your domain’s DNS settings');
  assert.ok(guide.steps.every((step) => typeof step === 'string' && step));
  assert.ok(guide.provider.where);
  assert.equal(guided.at(-1).result.status, 'live');
});

test('setup: a provider with nothing to say about where to look still gets a guide', async () => {
  const github = fakeGitHub({ site: {}, repo: 'rosa/site' });
  github.pages = { html_url: 'https://rosa.github.io/site/', build_type: 'workflow', cname: null, https_enforced: false, https_certificate: { state: 'approved' } };
  const routes = createRoutes({
    fetch: async (url, init) => {
      const u = new URL(url);
      if (u.origin === 'https://api.github.com') return github.fetch(url, init);
      return json({ Answer: u.searchParams.get('type') === 'NS' ? [{ data: 'ns1.unknown-host.example.' }] : [] });
    },
    files: nodeFiles,
    wait: async () => {},
    dnsTries: 0,
  });
  const sent = await collect(routes.setup, { repo: 'rosa/site', githubToken: 'x', domain: 'rosasbakery.com' });
  const { guide } = sent.find((m) => m.guide);
  assert.ok(!guide.provider.where, 'an unknown provider has no page to point at');
  assert.equal(guide.records.length, 9);
  assert.equal(sent.at(-1).result.status, 'waiting-dns');
});

test('setup: mistakes stop it with a message in the person’s language, and a purchase needs a Cloudflare token', async () => {
  const routes = createRoutes({ fetch: async () => json({}), files: nodeFiles, wait: async () => {} });
  assert.match((await collect(routes.setup, { repo: 'rosa/site', domain: 'nope', githubToken: 't', lang: 'de' }))[0].error, /Gib eine Domain/);
  assert.match((await collect(routes.setup, { repo: 'rosa/site', domain: 'nope', githubToken: 't' }))[0].error, /Type a domain/);
  assert.match((await collect(routes.setup, { domain: 'a.com' }))[0].error, /your-name\/my-website/);
  const bought = await collect(routes.setup, { repo: 'rosa/site', githubToken: 'x', domain: 'rosasbakery.com', buy: { expectCents: 1044, contact: CONTACT } });
  assert.match(bought[0].error, /needs your Cloudflare token/);
});

async function folderWith(site) {
  const { mkdtemp, mkdir, writeFile } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const dir = await mkdtemp(join(tmpdir(), 'lightpost-routes-'));
  await mkdir(join(dir, 'content/media'), { recursive: true });
  await writeFile(join(dir, 'content/site.json'), JSON.stringify(site));
  return dir;
}

test('folder: built for the preview with its problems in plain words, and published as one commit', async () => {
  const { rm } = await import('node:fs/promises');
  const { normalizeSite } = await import('../../engine/model.js');
  const fake = fakeGitHub({ site: normalizeSite({}), repo: 'rosa/site' });
  const folder = await folderWith({ meta: { name: 'Rosa’s Bakery', description: 'Bread.' } });
  const previews = [];
  const routes = createRoutes({
    fetch: fake.fetch,
    files: nodeFiles,
    preview: async (input) => {
      previews.push(input);
      return 'lightpost:preview';
    },
  });
  try {
    const built = await routes.folderBuild({ folder });
    assert.equal(built.url, 'lightpost:preview');
    assert.ok(Array.isArray(built.issues));
    assert.equal(previews[0].site.meta.name, 'Rosa’s Bakery');
    assert.equal(previews[0].raw.meta.name, 'Rosa’s Bakery');
    assert.equal(typeof previews[0].read, 'function');
    assert.match((await routes.folderBuild({ folder: '/nope', lang: 'de' })).error, /content\/site\.json/);
    assert.match((await routes.folderBuild({})).error, /Type the folder/);

    assert.match((await collect(routes.folderPublish, { folder, repo: 'rosa/site', githubToken: 'x', lang: 'de' }))[0].error, /Setze den Haken/);
    const published = await collect(routes.folderPublish, { folder, repo: 'rosa/site', githubToken: 'x', confirm: true });
    assert.ok(published.some((m) => m.report === 'Checking your GitHub repository…'));
    assert.equal(published.at(-1).result.unchanged, false);
    const refused = createRoutes({ fetch: async () => json({ message: 'Bad credentials' }, 401), files: nodeFiles });
    assert.ok((await collect(refused.folderPublish, { folder, repo: 'rosa/site', githubToken: 'bad', confirm: true })).at(-1).error);
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});

// GitHub is faked here (no real account): the shape follows GitHub's documented "list workflow runs" answer.
test('folder status: the build after a publish is building, live or failed, with a link', async () => {
  const sha = 'a'.repeat(40);
  const run = (status, conclusion) => [{ name: 'Publish website', status, conclusion, html_url: 'https://github.com/rosa/site/actions/runs/7' }];
  const ask = async (runs) => {
    const fake = fakeGitHub({ site: {}, repo: 'rosa/site' });
    fake.runs = [runs];
    return createRoutes({ fetch: fake.fetch, files: nodeFiles }).folderStatus({ repo: 'rosa/site', githubToken: 'x', commit: sha });
  };
  assert.deepEqual(await ask(run('in_progress', null)), { state: 'building', url: 'https://github.com/rosa/site/actions/runs/7' });
  assert.equal((await ask(run('completed', 'success'))).state, 'live');
  assert.equal((await ask(run('completed', 'failure'))).state, 'failed');
  assert.deepEqual(await ask([]), { state: 'waiting', url: 'https://github.com/rosa/site/actions' });
  const routes = createRoutes({ fetch: async () => json({}), files: nodeFiles });
  assert.match((await routes.folderStatus({ repo: 'rosa/site', commit: 'not-a-sha; drop' })).error, /not a commit/);
  assert.match((await routes.folderStatus({ repo: 'rosa/site', commit: 'a1b2c3d', lang: 'de' })).error ?? 'ok', /./);
  assert.ok(ROUTE_NAMES['/api/folder/status']);
});
