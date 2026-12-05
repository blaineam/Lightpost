// Builds example sites with the real build and serves them for browser tests.

import { rmSync } from 'node:fs';
import { cp, mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { BACKGROUNDS } from '../../engine/backdrops.js';
import { FAMILIES, STYLES } from '../../engine/catalog.js';
import { createFromDesign } from '../../engine/goals.js';
import { unlocker } from '../../engine/lock.js';
import { createSection, normalizeSite } from '../../engine/model.js';
import { SECTIONS } from '../../engine/schema.js';
import { sealMembers } from '../../engine/members.js';
import { sealSite } from '../../engine/private.js';
import { samplePath } from '../../engine/samples.js';
import { STARTERS, createStarter } from '../../engine/starters.js';
import { THEMES } from '../../engine/theme.js';
import { ENGINE_ROOT, build } from '../../scripts/build.mjs';
import { staticServer } from '../../scripts/serve.mjs';
import { kitchenSink } from '../fixtures.js';
import { EDGE } from './edge-stand-in.mjs';
import { png } from './png.mjs';

const port = Number(process.argv[2]) || 4188;
const root = await mkdtemp(join(tmpdir(), 'lightpost-e2e-'));
// Every run builds a full copy of the example sites (~150 MB). Playwright stops this
// server with a signal, so remove the folder on exit or the temp directory fills up.
process.on('exit', () => rmSync(root, { recursive: true, force: true }));
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => process.exit(0));
const out = join(root, 'www');
await mkdir(out, { recursive: true });

async function make(name, site, { studio = false } = {}) {
  const project = join(root, 'projects', name);
  site.publish.includeStudio = studio;
  const paths = Object.values(site.media).flatMap((m) => m.files.map((f) => f.path));
  await mkdir(join(project, 'content/media'), { recursive: true });
  let hue = 0;
  for (const path of paths) {
    await mkdir(dirname(join(project, 'content', path)), { recursive: true });
    const sample = samplePath(path);
    if (sample) await cp(join(ENGINE_ROOT, 'studio', sample), join(project, 'content', path));
    // Browsers identify images by their bytes, so PNG data works for any name.
    else await writeFile(join(project, 'content', path), png(480, 320, (hue += 47)));
  }
  // Posts and pages kept for members are moved to the (pretend) server first, as the editor does before a build.
  await writeFile(join(project, 'content/site.json'), JSON.stringify(sealMembers(site).site));
  await build({ root: project, out: join(out, name), env: { BASE_PATH: `/${name}/` }, log: () => {} });
}

/** A starter filled with pictures and long, awkward words. */
function stressed(id, theme, mode) {
  const site = createStarter(id, 'Supercalifragilisticexpialidocious Bakery & Co');
  site.design = { ...site.design, theme, mode };
  const sink = kitchenSink();
  site.media = sink.media;
  for (const page of site.pages) {
    for (const s of page.sections) {
      if ('image' in s) s.image = 'photo';
      if (s.type === 'slideshow') s.items = s.items.map((x) => ({ ...x, image: 'photo' }));
      if (s.type === 'gallery') s.items = ['photo', 'second', 'deco', 'photo', 'second'].map((image) => ({ image, caption: 'Caption' }));
    }
  }
  return site;
}

{
  // Booking, RSVP, tickets and a gift list on a phone, with long words that could push the page sideways. The edge Worker is
  // played by the browser test (https://edge.example).
  const site = createStarter('blank', 'Events');
  site.edge = { url: 'https://edge.example' };
  const sections = [
    createSection('booking', { heading: 'Book an *appointment with our very long named consultants*', hours: 'Mon-Fri 9:00-17:00', zone: 'UTC', rooms: 'The Extraordinarily Long Room Name\nRoom B' }),
    createSection('rsvp', { heading: 'Will you *come to the wedding celebrations?*', maxGuests: '3', meals: 'Chicken with a very long description of sauce\nFish\nVegetarian' }),
    createSection('eventtickets', { heading: 'Get your *tickets*', types: [{ name: 'General admission with a long name', price: '$20', limit: '100', perOrder: '6' }] }),
    createSection('registry', { heading: 'Our *gift list*', items: [{ name: 'A very long named casserole dish set for the kitchen', price: '$60', wanted: '1', url: 'https://shop.example/pan' }, { name: 'Group gift: a honeymoon trip to somewhere far away', price: '$2000', wanted: '1', group: true }] }),
  ];
  await make('events', normalizeSite({ ...site, pages: [{ ...site.pages[0], sections }] }));
}

{
  // This week's features on one site, answered by the real edge Worker in the test (tests/e2e/week.spec.js): RSVP with a plus-one,
  // free tickets that can be handed on, a poll, a survey, member sign-in with comments, and a table that prints.
  const site = createStarter('blank', 'The Week');
  site.edge = { url: EDGE, adminUrl: '', count: false };
  site.members = { signup: true, tiers: [] };
  const pages = [
    { ...site.pages[0], title: 'Home', sections: [
      createSection('rsvp', { heading: 'Will you *come?*', maxGuests: '3', meals: 'Chicken\nFish', eventDate: '2031-06-14' }),
      createSection('eventtickets', { heading: 'Get your *tickets*', types: [{ name: 'Free entry', free: true, limit: '50', perOrder: '4' }], eventDate: '2031-06-14' }),
      createSection('poll'),
      createSection('survey'),
    ] },
    { title: 'Members', sections: [createSection('account', { heading: 'Your account' }), createSection('comments')] },
    { title: 'Prices', sections: [createSection('datatable', { heading: 'Plans', caption: 'Plans and prices', data: 'Plan, Price, Seats\nSmall, $5, 1\nLarge, $20, 10', rowHeads: true, sortable: true })] },
  ];
  await make('week', normalizeSite({ ...site, pages }));
}

await make('sink', kitchenSink());
for (const [i, theme] of Object.keys(THEMES).entries()) {
  for (const mode of ['light', 'dark']) {
    const site = kitchenSink();
    site.design = { ...site.design, theme, mode };
    // Awkward brand colours: the palette has to cope.
    site.brand.colors = { primary: ['#ffff00', '#00ffcc', '#777777', '#ff0000'][i % 4], accent: '#ffc0cb', background: i % 2 ? '#8844ff' : '' };
    await make(`theme-${theme}-${mode}`, site);
  }
}
for (const id of Object.keys(STARTERS)) await make(`starter-${id}`, stressed(id, createStarter(id).design.theme, 'light'));

// One page in every layout family, light or dark as its first palette is.
for (const family of Object.keys(FAMILIES)) {
  const site = createFromDesign('customers', 'restaurant', 'The Copper Spoon');
  site.design = { ...site.design, theme: STYLES.find((s) => s.family === family).id, layout: {} };
  await make(`family-${family}`, site);
}
{
  const site = createStarter('blank', 'Backgrounds');
  const media = { clip: { kind: 'video', name: 'clip', files: [{ path: 'media/clip.mp4', width: 0, type: 'video/mp4' }] } };
  const sections = [
    createSection('hero', { heading: 'Moving *backgrounds*', bgVideo: 'clip' }),
    ...Object.keys(BACKGROUNDS).map((bgDesign, i) => createSection('text', { heading: `Pattern ${i + 1}`, body: 'Words stay readable.', bgDesign, bgEffect: 'drift', tone: ['plain', 'soft', 'brand', 'contrast', 'deep'][i % 5] })),
    createSection('text', { heading: 'Icons', body: 'Repeating.', bgDesign: 'icons', bgIcon: 'leaf', float: 'float' }),
    createSection('tabs', { heading: 'Tabs', items: [{ title: 'For homes', text: 'At home.' }, { title: 'For work', text: 'At work.' }] }),
    createSection('steps', { heading: 'History', style: 'grouped', items: [{ label: '2026', title: 'Newest' }, { label: '2025', title: 'Older' }] }),
  ];
  await make('backgrounds', normalizeSite({ ...site, media, pages: [{ sections }] }));
}

{
  // Holiday cheer switched on, and a second page with a style and menu of its own.
  const site = createFromDesign('customers', 'restaurant', 'The Copper Spoon');
  site.cheer = { mode: 'on', now: 'winter' };
  Object.assign(site.pages[1], {
    noCheer: true,
    look: { theme: 'midnight', colors: { primary: '#8ef0ff', background: '#0b0b26' } },
    menu: { name: 'Night Menu', links: [{ label: 'Home', href: `page:${site.pages[0].id}` }], ctaLabel: 'Book', ctaHref: 'https://book.example.net/' },
  });
  const history = createSection('steps', { style: 'grouped', items: [{ label: '2026', title: 'With a picture', text: 'Newest', image: Object.keys(site.media)[0] }] });
  site.pages[0].sections.push(history);
  await make('seasons', normalizeSite(site));
}

{
  // Tables on a phone and on paper: a wide one that scrolls, a stacked one, and an outside link.
  const site = createStarter('blank', 'Tables');
  const wide = ['Plan', 'Monthly price', 'Yearly price', 'Seats', 'Storage', 'Support', 'Notes'].join('\t');
  const rows = [...Array(60)].map((_, i) => ['Plan ' + (i + 1), '$' + (i + 5) + '.00', '$' + (i + 50) + '.00', String(i + 1), (i + 1) + ' GB', 'Email and chat support for everyone', 'A fairly long note about this plan']).map((r) => r.join('\t'));
  const sections = [
    createSection('text', { heading: 'Read *this*', body: 'See [our partner](https://partner.example.net/offers) for more.' }),
    createSection('datatable', { heading: 'Plans', caption: 'Plans and prices', data: [wide, ...rows].join('\n'), rowHeads: true, striped: true, sortable: true }),
    createSection('datatable', { heading: 'Hours', caption: 'Opening hours', data: 'Day, Opens, Closes\nMonday, 9:00, 17:00\nTuesday, 9:00, 17:00', phone: 'stack', rowHeads: true }),
  ];
  site.banner = { text: 'A banner that should not print', href: '', };
  await make('tables', normalizeSite({ ...site, pages: [{ ...site.pages[0], sections }] }));
  // A table visitors can search and sort (the page for the state audit).
  const searchable = createSection('datatable', { heading: 'Plans', caption: 'Plans and prices', data: [wide, ...rows.slice(0, 12)].join('\n'), rowHeads: true, filterable: true, sortable: true, totals: true, pinFirst: true });
  await make('state-table', normalizeSite({ ...createStarter('blank', 'Searchable'), pages: [{ ...site.pages[0], sections: [searchable] }] }));
}

// Every section type on a page of its own, with its sample content, light and dark.
// The accessibility audit loops over these (tests/e2e/features.a11y.spec.js).
for (const type of Object.keys(SECTIONS)) {
  for (const mode of ['light', 'dark']) {
    const site = createStarter('blank', `About ${SECTIONS[type].label}`);
    site.design = { ...site.design, mode };
    // Booking, polls, sign-in and the help desk draw nothing without an edge Worker's address, so
    // the page has one; the tests answer for it (tests/e2e/edge-stand-in.mjs).
    const edge = { url: EDGE, adminUrl: '', count: false };
    await make(`feature-${type}-${mode}`, normalizeSite({ ...site, edge, pages: [{ ...site.pages[0], sections: [createSection(type)] }] }));
  }
}

{
  // A gift list with an ordinary gift and a group gift (the page for the registry state audit).
  const gifts = createSection('registry', { heading: 'Our *gift list*', items: [{ name: 'Pan', price: '$40', wanted: '1' }, { name: 'Honeymoon fund', wanted: '1', group: true }] });
  const site = createStarter('blank', 'Registry');
  await make('state-registry', normalizeSite({ ...site, edge: { url: EDGE, adminUrl: '', count: false }, pages: [{ ...site.pages[0], sections: [gifts] }] }));
  // A quiz with a clock (the page for the timer audit).
  const timed = createSection('quiz', { heading: 'Beat the *clock*', time: '30', questions: [{ question: 'First?', type: 'single', options: 'Yes\nNo', correct: '1' }, { question: 'Second?', type: 'single', options: 'Yes\nNo', correct: '1' }] });
  await make('state-quiz-timed', normalizeSite({ ...site, pages: [{ ...site.pages[0], sections: [timed] }] }));
}

{
  // Posts for subscribers: a free start with a break, and a post that is only for members (the paywall state audit).
  const site = createStarter('blank', 'Subscribers');
  const posts = createSection('posts', { heading: 'Our *writing*', items: [
    { title: 'A post with a free start', date: '2026-11-20', summary: 'The first part is free.', body: 'The free start.\n\n[paywall]\n\nThe rest is for subscribers.', access: 'tier', accessName: 'paid' },
    { title: 'A whole post for members', date: '2026-11-10', summary: 'Sign in to read it.', body: 'Only for members.', access: 'members' },
  ] });
  await make('state-paywall', normalizeSite({ ...site, edge: { url: EDGE, adminUrl: '', count: false }, members: { tiers: [{ id: 'paid', label: 'Paid', url: 'https://pay.example.net/paid' }], signup: true }, pages: [{ ...site.pages[0], sections: [posts, createSection('account', { heading: 'Your account' })] }] }));
}

// Pages in the two right-to-left languages (Arabic and Hebrew): a page with every section, and a few starters.
for (const language of ['ar', 'he']) {
  const sink = kitchenSink();
  sink.meta = { ...sink.meta, language };
  await make(`rtl-${language}-sink`, sink);
  for (const id of ['business', 'restaurant', 'shop']) {
    const site = stressed(id, createStarter(id).design.theme, 'light');
    site.meta = { ...site.meta, language };
    await make(`rtl-${language}-${id}`, site);
  }
}

// The finer design features together, light and dark.
for (const mode of ['light', 'dark']) {
  const base = createStarter('blank', 'Showcase');
  const pictures = createFromDesign('showcase', 'portfolio-gallerywall--ink', 'x').media;
  const ids = Object.keys(pictures);
  const sections = [
    createSection('hero', { layout: 'cover', image: ids[0], low: true, greeting: 'Hello there', eyebrow: 'Above', heading: 'A *layered* opening', text: 'With a [link](https://one.example.net/).', buttons: [{ label: 'Go', href: '#work' }], jumps: [{ label: 'Work', href: '#work' }, { label: 'History', href: '#history' }], facts: [{ value: '25+', label: 'Things' }, { value: '14', label: 'Years' }] }),
    { ...createSection('cards', { style: 'showcase', eyebrow: 'Chosen', heading: 'Work', items: ids.slice(0, 3).map((image, i) => ({ image, title: `Project ${i + 1}`, text: 'What it is.', tags: 'one, two', href: 'https://one.example.net/', linkLabel: 'Open' })) }), anchor: 'work' },
    { ...createSection('steps', { style: 'archive', first: '6', heading: 'History', items: [...Array(9)].map((_, i) => ({ label: i < 7 ? '2026' : '2025', title: `Entry ${i + 1}`, text: 'Month', image: ids[i % ids.length], story: i ? '' : 'The longer story.' })) }), anchor: 'history' },
    createSection('gallery', { heading: 'Photos', first: '8', captions: false, filters: true, sorting: true, items: [...Array(10)].map((_, i) => ({ image: ids[i % ids.length], caption: `Photo ${i + 1}`, category: i % 2 ? 'One' : 'Two' })) }),
    createSection('quotes', { heading: '', items: [{ quote: 'A quiet line.', name: 'Someone' }] }),
    createSection('cards', { style: 'quicklinks', columns: '4', heading: 'More', items: ['grid', 'globe', 'book', 'terminal'].map((icon) => ({ icon, title: icon, text: 'A short line.', href: 'https://one.example.net/' })) }),
    createSection('cards', { style: 'facts', heading: 'Facts', items: [{ emoji: '🔒', title: 'Private' }, { emoji: '🔑', title: 'Yours' }] }),
    { ...createSection('text', { heading: 'A mid-grey section', body: 'Words that must stay readable, with [a link](https://one.example.net/).', buttons: [] }), bgColor: '#777777' },
    { ...createSection('text', { heading: 'A red section', body: 'More words.' }), bgColor: '#ff0000' },
    { ...createSection('faq', { heading: 'Questions', style: 'compact', items: [{ question: 'Is it compact?', answer: 'Yes.' }] }), bgColor: '#15156a' },
    { ...createSection('cta', { heading: 'Goodbye', buttons: [{ label: 'Write', href: 'mailto:a@one.example.net' }], social: true, copyLabel: 'Code', copyText: 'WELCOME10' }), bgDesign: 'dusk', tone: 'deep' },
  ];
  base.media = pictures;
  base.design = { theme: 'midnight', mode, fonts: 'native', eyebrow: 'caps', type: 'calm', light: 'none', titles: 'accent', buttons: 'soft', buttonSize: 'compact', layout: { headings: 'left', quotes: 'verse', footer: 'line', gallery: 'snug' } };
  base.header = { style: 'clear', themeSwitch: true, search: true, searchPill: true };
  base.social = [{ url: 'https://github.com/example' }];
  base.pages = [{ ...base.pages[0], sections, menu: { floatLabel: 'Book', floatHref: 'https://one.example.net/' } }];
  await make(`fine-${mode}`, normalizeSite(base));
}

/** A password page, a paid download, an embed, a catalog and a résumé. */
async function features() {
  const project = join(root, 'projects/features');
  await mkdir(join(project, 'content/media'), { recursive: true });
  const sellerKey = 'seller-' + 'A'.repeat(43);
  const salt = unlocker.createSalt();
  const key = await unlocker.productKey(sellerKey, salt, 'good1');
  await writeFile(join(project, 'content/media/download.lock'), await unlocker.lock(new TextEncoder().encode('the paid content'), { name: 'guide.txt', type: 'text/plain' }, key, 'good1'));
  // A photo that only the password page shows: it must be encrypted too.
  const familyPhoto = png(320, 200, 123);
  await writeFile(join(project, 'content/media/family-reunion.png'), familyPhoto);
  const media = {
    good1: { kind: 'locked', name: 'The Guide', salt, files: [{ path: 'media/download.lock' }] },
    reunion: { kind: 'image', name: 'family-reunion.png', alt: 'Everyone at the reunion', width: 320, height: 200, files: [{ path: 'media/family-reunion.png', width: 320, type: 'image/png' }] },
  };
  const s = (type, data = {}) => createSection(type, data);
  const draft = normalizeSite({
    meta: { name: 'Features', description: 'Every interactive feature' },
    analytics: { provider: '', code: '' },
    media,
    pages: [
      { sections: [
        s('slideshow', { heading: 'Slides', transition: 'slide' }),
        s('slideshow', { style: 'framed', transition: 'fade', autoplay: true }),
        s('countdown', { date: '2031-01-01 00:00' }),
        s('products', { filters: true, detailPages: true, items: [{ name: 'Blue mug', category: 'Cups', price: '5' }, { name: 'Red tee', category: 'Tops', price: '9' }] }),
        s('table'),
        s('html', { title: 'Widget', code: '<p id="w">widget ran</p><script>try { parent.document.body.dataset.hacked = "yes" } catch (e) { document.getElementById("w").dataset.blocked = "yes" }</script>' }),
        s('signup', { formAction: 'https://list.example.net/join' }),
      ] },
      { title: 'Get', sections: [s('unlock', { good: 'good1', heading: 'The guide' })] },
      { title: 'Family', private: true, sections: [s('text', { heading: 'Secret plans', body: 'Meet at the lake.' }), s('media', { image: 'reunion' }), s('countdown', { date: '2031-01-01 00:00' })] },
      { title: 'Resume', sections: [s('resume', { name: 'Dana Cruz', phone: '555 0100' })] },
    ],
  });
  const family = draft.pages[2];
  const io = {
    read: async (path) => new Uint8Array(await readFile(join(project, 'content', path))),
    write: (path, bytes) => writeFile(join(project, 'content', path), bytes),
  };
  const sealed = await sealSite(draft, new Map([[family.id, 'quiet river lantern']]), new Map(), io);
  sealed.publish.includeStudio = false;
  await writeFile(join(project, 'content/site.json'), JSON.stringify(sealed));
  await build({ root: project, out: join(out, 'features'), env: { BASE_PATH: '/features/' }, log: () => {} });
  await writeFile(join(out, 'features-key.txt'), `good1.${unlocker.toText(key)}`);
  await build({ root: project, out: join(out, 'offline'), env: { OFFLINE: '1' }, log: () => {} });
  await writeFile(join(out, 'offline-path.txt'), join(out, 'offline'));
}
await features();

await make('app', createStarter('blank'), { studio: true });
await cp(join(ENGINE_ROOT, 'node_modules/jsqr/dist/jsQR.js'), join(out, 'jsqr.js'));
await writeFile(join(out, 'ready.txt'), 'ok');
staticServer(out).listen(port, '127.0.0.1', () => console.log(`e2e sites on ${port}`));
