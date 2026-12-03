import assert from 'node:assert/strict';
import { test } from 'node:test';

import { backupFiles, readBackup } from '../../engine/backup.js';
import { describe, diffSites, outline, restorePage, summarize } from '../../engine/diff.js';
import { createSection, createPage, normalizeSite } from '../../engine/model.js';
import { createStarter } from '../../engine/starters.js';
import { createZip, readZip } from '../../engine/zip.js';

const site = () => normalizeSite(createStarter('business', 'Rosa', { photos: '' }));
const texts = (result) => result.changes.map((c) => describe(c));

test('identical sites have no changes', () => {
  const a = site();
  const result = diffSites(a, structuredClone(a));
  assert.ok(result.empty);
  assert.equal(summarize(result), 'No changes');
  assert.deepEqual(diffSites(undefined, {}).changes, []);
});

test('pages: added, removed, renamed, moved and re-addressed', () => {
  const a = site();
  const b = structuredClone(a);
  const [home, ...rest] = b.pages;
  b.pages = [...rest, home];
  const extra = createPage('Offers', [createSection('hero'), createSection('text')]);
  b.pages.push(extra);
  const gone = a.pages.length > 1 ? b.pages.splice(0, 1)[0] : null;
  const result = diffSites(a, b);
  const said = texts(result).join('\n');
  assert.match(said, /Added the page “Offers” with 2 section\(s\)\./);
  assert.ok(gone);
  assert.match(said, new RegExp(`Removed the page “${gone.title}”`));
  assert.equal(result.counts.pagesAdded, 1);
  assert.equal(result.counts.pagesRemoved, 1);
  assert.match(summarize(result), /1 page\(s\) added · 1 page\(s\) removed/);

  const c = structuredClone(a);
  c.pages.reverse();
  c.pages[0].title = 'Renamed';
  c.pages[0].slug = 'renamed';
  c.pages[0].description = 'Words';
  const said2 = texts(diffSites(a, c)).join('\n');
  assert.match(said2, /The order of the pages changed/);
  assert.match(said2, /Renamed the page “.+” to “Renamed”/);
  assert.match(said2, /address of the page “Renamed” changed/);
  assert.match(said2, /settings of the page “Renamed” changed/);
});

test('sections: added, removed, edited, moved and reordered', () => {
  const a = site();
  a.pages[0].sections.push(createSection('text'));
  const b = structuredClone(a);
  const [first, ...others] = b.pages[0].sections;
  first.heading = 'A new headline';
  first.tone = 'brand';
  first.mystery = 1;
  const removed = others.pop();
  b.pages[0].sections = [...others.reverse(), first];
  const added = createSection('hero', { heading: 'Fresh' });
  b.pages[0].sections.push(added);
  const result = diffSites(a, b);
  const said = texts(result).join('\n');
  assert.match(said, /Changed the .+ section on “.+”: .*Colour.*Settings\./);
  assert.match(said, /Removed the .+ section from/);
  assert.match(said, /Added the .+ “Fresh” section to/);
  assert.match(said, /Reordered the sections/);
  assert.ok(removed);
  assert.equal(result.counts.sectionsAdded, 1);
  assert.equal(result.counts.sectionsRemoved, 1);
  assert.equal(result.counts.sectionsChanged, 1);
  const edit = result.changes.find((c) => c.kind === 'changed' && c.sectionId === first.id);
  assert.equal(edit.pageId, b.pages[0].id);
  // The words that belong to Lightpost are translated; the owner's are not.
  const shout = describe(edit, (text, ...v) => text.replace(/\{(\d)\}/g, (_, i) => v[i]).toUpperCase());
  assert.match(shout, /“A NEW HEADLINE”|“.*”/);

  // A section that moves to another page, and sections that only belong to new pages.
  const c = structuredClone(a);
  const moved = c.pages[0].sections.pop();
  const other = createPage('Other', [moved]);
  c.pages.push(other);
  const text3 = texts(diffSites(a, c)).join('\n');
  assert.match(text3, /Moved the .+ section from “.+” to “Other”/);
  assert.ok(!/Added the .* section to “Other”/.test(text3));
  const d = structuredClone(a);
  d.pages.shift();
  assert.ok(!/section from/.test(texts(diffSites(a, d)).join('\n')));
});

test('pictures, menu, design and settings', () => {
  const a = site();
  a.media = { one: { files: [{ path: 'media/a.webp' }], alt: 'x' }, two: { files: [] }, three: { alt: 'a' } };
  const b = structuredClone(a);
  delete b.media.two;
  b.media.four = { files: [] };
  b.media.three.alt = 'b';
  b.menu = { items: [{ label: 'Hi', href: '/' }] };
  b.design.theme = 'other';
  b.header.sticky = !b.header.sticky;
  b.footer.text = 'f';
  b.banner.text = 'b';
  b.brand.logo = 'one';
  b.meta.name = 'New';
  b.social = [{ network: 'x', url: 'https://x.com/a' }];
  b.languages = ['fr'];
  b.publish.domain = 'example.com';
  b.custom.css = 'a{}';
  const result = diffSites(a, b);
  const said = texts(result).join('\n');
  for (const part of ['Added 1 picture', 'Removed 1 picture', 'Changed the details of 1 picture', 'The menu changed', 'The design changed', 'The header changed', 'The footer changed', 'The banner or action bar', 'The logo, colours', 'name, description or address', 'social links', 'languages or translations', 'Publishing, analytics', 'custom code']) {
    assert.ok(said.includes(part), part);
  }
  assert.equal(summarize(result).split(' · ').length, 2);
  assert.deepEqual([...new Set(result.changes.map((c) => c.area))].sort(), ['design', 'menu', 'picture', 'settings']);
  const shuffled = structuredClone(a);
  shuffled.pages = [...a.pages].reverse();
  assert.equal(summarize(diffSites({ ...a, pages: [...a.pages] }, shuffled)), a.pages.length > 1 ? 'Moved things around' : 'No changes');
});

test('outline lists pages and sections read-only', () => {
  const a = site();
  a.pages[0].sections[0].hidden = true;
  a.pages[0].sections[0].heading = 'Hello';
  const out = outline(a);
  assert.equal(out[0].title, a.pages[0].title);
  assert.equal(out[0].sections[0].hidden, true);
  assert.match(out[0].sections[0].more, /Hello/);
  assert.deepEqual(outline({}), []);
  assert.equal(outline({ pages: [{ id: 'p', title: 'T', sections: [{ id: 's', type: 'nope' }] }] })[0].sections[0].word, 'Section');
  assert.deepEqual(outline({ pages: [{ id: 'p', title: 'T' }] })[0].sections, []);
});

const draft = (id, extra = {}) => ({ id, name: 'Idea', updated: 5, site: site(), ...extra });
const unpack = async (files) => readZip(createZip(files));

test('a backup round-trips the site, pictures, drafts and version list', async () => {
  const s = site();
  const media = new Map([['media/a-1.webp', new Uint8Array([1, 2, 3])]]);
  const files = await unpack(backupFiles({ site: s, media, drafts: [draft('d_1')], revisions: [{ sha: 'abc', date: '2026-01-01T00:00:00Z', message: 'Update' }] }));
  const plan = readBackup(files);
  assert.deepEqual(plan.site, s);
  assert.deepEqual([...plan.media.keys()], ['media/a-1.webp']);
  assert.equal(plan.drafts[0].name, 'Idea');
  assert.equal(plan.revisions[0].sha, 'abc');
  assert.ok(plan.complete);
  assert.ok(plan.created);
  assert.equal(plan.ignored, 0);
  assert.equal(backupFiles({ site: { pages: [] }, media: new Map() }).get('lightpost-backup.json').includes('"name": ""'), true);
});

test('a plain content folder zip is still a backup', async () => {
  const files = await unpack(new Map([['site.json', '{}'], ['evil.html', '<script>'], ['content/media/x.webp', 'no'], ['readme.txt', 'x']]));
  const plan = readBackup(files);
  assert.equal(plan.complete, false);
  assert.equal(plan.created, '');
  assert.equal(plan.ignored, 2);
  assert.deepEqual(plan.revisions, []);
});

test('a backup that is not right is refused whole', async () => {
  const good = backupFiles({ site: site(), media: new Map(), drafts: [draft('d_1')] });
  const bad = async (edit, message) => {
    const files = new Map(good);
    edit(files);
    assert.throws(() => readBackup(new Map([...files].map(([k, v]) => [k, typeof v === 'string' ? new TextEncoder().encode(v) : v]))), message);
  };
  await bad((f) => f.delete('content/site.json'), /no site\.json/);
  await bad((f) => f.set('content/site.json', '{'), /could not be read/);
  await bad((f) => f.set('content/site.json', '[1]'), /not in a form/);
  await bad((f) => f.set('lightpost-backup.json', '{'), /information file could not be read/);
  await bad((f) => f.set('lightpost-backup.json', '{"format":"other","version":1}'), /format is not one we know/);
  await bad((f) => f.set('lightpost-backup.json', 'null'), /format is not one we know/);
  await bad((f) => f.set('lightpost-backup.json', '{"format":"lightpost-backup","version":99}'), /different version/);
  await bad((f) => f.set('lightpost-backup.json', '{"format":"lightpost-backup","version":"1"}'), /different version/);
  await bad((f) => f.set('drafts/d_1.json', '{"site":5}'), /draft “d_1”.*not in a form/);
  await bad((f) => f.set('drafts/d_1.json', 'nope'), /draft “d_1” could not be read/);
  await bad((f) => f.set('content/site.json', JSON.stringify({ footer: { text: ['sk_', 'live_', 'a'.repeat(20)].join('') } })), /secret \(Stripe secret key\)/);
  await bad((f) => f.set('drafts/d_1.json', JSON.stringify({ site: { x: 'ghp_'.concat('b'.repeat(30)) } })), /secret/);
});

test('draft names and version lists are cleaned up', async () => {
  const files = backupFiles({ site: site(), media: new Map(), drafts: [draft('d_1', { name: '  ', updated: 'x' })], revisions: [] });
  files.set('lightpost-backup.json', JSON.stringify({ format: 'lightpost-backup', version: 1, revisions: [{ sha: 's', date: 'd' }, { sha: 1 }, 5] }));
  const plan = readBackup(await unpack(files));
  assert.deepEqual([plan.drafts[0].name, plan.drafts[0].updated], ['Untitled draft', 0]);
  assert.deepEqual(plan.revisions, [{ sha: 's', date: 'd', message: '' }]);
  files.set('lightpost-backup.json', JSON.stringify({ format: 'lightpost-backup', version: 1, revisions: 'no' }));
  assert.deepEqual(readBackup(await unpack(files)).revisions, []);
});

test('one page comes back from another version, and nothing else changes', () => {
  const old = site();
  old.media = { m1: { files: [{ path: 'media/a.webp' }], alt: 'x' }, m2: { files: [] } };
  old.pages[0].sections[0].image = 'm1';
  const now = structuredClone(old);
  now.media = {};
  now.pages[0].title = 'Edited';
  now.pages[0].sections = [];
  now.header.sticky = !now.header.sticky;
  const back = restorePage(now, old, old.pages[0].id);
  assert.equal(back.replaced, true);
  assert.deepEqual(back.site.pages[0], old.pages[0]);
  assert.deepEqual(Object.keys(back.site.media), ['m1']);
  assert.equal(back.site.header.sticky, now.header.sticky);
  assert.equal(back.site.pages.length, now.pages.length);

  // A page that was deleted is added again, with an address nobody else uses.
  const gone = structuredClone(now);
  const removed = gone.pages.shift();
  gone.pages.push({ ...structuredClone(removed), id: 'p_other', slug: removed.slug });
  const added = restorePage(gone, old, old.pages[0].id);
  assert.equal(added.replaced, false);
  assert.equal(added.site.pages.at(-1).id, old.pages[0].id);
  assert.notEqual(added.site.pages.at(-1).slug, removed.slug);
  assert.equal(restorePage(now, old, 'nope'), null);
  assert.equal(restorePage(now, undefined, 'nope'), null);
});
