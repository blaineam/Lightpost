// The style library, layout parts and section backgrounds.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';

import { BACKGROUNDS, BACKGROUND_ICONS, backgroundCss, backgroundLayer } from '../../engine/backdrops.js';
import { FAMILIES, PALETTES, STYLES, TAGS, composeStyle, searchStyles, spread } from '../../engine/catalog.js';
import { contrast, hexToRgb, rgbToHex } from '../../engine/color.js';
import { buildCss } from '../../engine/css.js';
import { LAYOUTS, cleanLayout, layoutClasses, layoutCss } from '../../engine/layouts.js';
import { createSection, normalizeSite } from '../../engine/model.js';
import { renderPage } from '../../engine/render.js';
import { enhance } from '../../engine/runtime.js';
import { FONT_PAIRS, THEMES, buildPalette, paletteReport, resolveDesign } from '../../engine/theme.js';

const context = { asset: (p) => p, page: () => './', product: () => '#' };
const designOf = (theme, extra = {}) => resolveDesign({ design: { theme, ...extra }, brand: { colors: {} } });

test('hundreds of styles, each a real recipe', () => {
  assert.ok(Object.keys(FAMILIES).length >= 100, 'layouts');
  assert.ok(STYLES.length >= 800, `${STYLES.length}`);
  assert.equal(new Set(STYLES.map((s) => s.id)).size, STYLES.length);
  assert.equal(new Set(STYLES.map((s) => s.label)).size, STYLES.length);
  // No two families are built the same way.
  assert.equal(new Set(Object.values(FAMILIES).map((f) => JSON.stringify(f.layout))).size, Object.keys(FAMILIES).length);
  // Any two layouts differ in at least three structural parts.
  const recipes = Object.entries(FAMILIES);
  for (const [i, [a, one]] of recipes.entries()) {
    for (const [b, two] of recipes.slice(i + 1)) {
      const differences = Object.keys(LAYOUTS).filter((axis) => (one.layout[axis] ?? 'plain') !== (two.layout[axis] ?? 'plain'));
      assert.ok(differences.length >= 3, `${a} and ${b} are too alike: ${differences}`);
    }
  }
  for (const [id, f] of Object.entries(FAMILIES)) {
    assert.ok(f.note || f.traits.length >= 2, `${id} describes itself`);
    assert.deepEqual(cleanLayout(f.layout), f.layout, id);
    assert.ok(f.palettes.length >= 8 && new Set(f.palettes).size === f.palettes.length, id);
    for (const p of f.palettes) assert.ok(PALETTES[p], `${id} ${p}`);
    for (const fonts of f.fonts) assert.ok(FONT_PAIRS[fonts], `${id} ${fonts}`);
  }
});

test('no style, and no blend between two backgrounds, can hide text', () => {
  for (const id of [...Object.keys(THEMES), ...STYLES.map((s) => s.id)]) {
    const palette = buildPalette(designOf(id));
    const failing = paletteReport(palette).filter((r) => r.ratio < r.need);
    assert.deepEqual(failing, [], id);
    // Gradients pass through the colours between two checked grounds.
    for (const tones of Object.values(palette)) {
      for (const [name, tone] of Object.entries(tones)) {
        const grounds = [tone.bg, tone.surface, tone.glow1, tone.glow2].map(hexToRgb);
        for (const a of grounds) {
          for (const b of grounds) {
            const middle = rgbToHex(a.map((v, i) => (v + b[i]) / 2));
            for (const ink of ['text', 'muted', 'link', 'accent']) assert.ok(contrast(tone[ink], middle) >= 4.5, `${id} ${name} ${ink}`);
          }
        }
      }
    }
  }
});

test('a style id composes into a design, and junk does not', () => {
  const made = composeStyle('broadsheet--ink');
  assert.equal(made.family, 'broadsheet');
  assert.match(made.label, /Broadsheet · Ink and Paper/);
  // Any palette works with any layout, even unlisted pairs.
  assert.ok(composeStyle('broadsheet--bubblegum').fonts);
  for (const junk of ['broadsheet', 'broadsheet--nope', 'nope--ink', 'broadsheet--ink--x', '__proto__--ink', '']) assert.equal(composeStyle(junk), null, junk);
  const design = designOf('broadsheet--ink', { layout: { frames: 'arch', cards: 'bogus' } });
  assert.deepEqual([design.id, design.layout.frames, design.layout.cards], ['broadsheet', 'arch', 'joined']);
  assert.equal(designOf('nonsense').id, 'daylight');
  const site = normalizeSite({ design: { theme: 'zine--neon', layout: { frames: 'mat', evil: '<script>' } } });
  assert.deepEqual([site.design.theme, site.design.layout], ['zine--neon', { frames: 'mat' }]);
  assert.equal(normalizeSite({ design: { theme: 'x--y' } }).design.theme, 'daylight');
});

test('search by words, mood and light or dark; results mix layouts first', () => {
  assert.equal(searchStyles().length, STYLES.length);
  assert.ok(searchStyles({ tag: TAGS[0] }).every((s) => s.tags.includes(TAGS[0])));
  assert.ok(searchStyles({ mode: 'dark' }).every((s) => s.mode === 'dark'));
  assert.ok(searchStyles({ words: 'broadsheet ink' }).length >= 1);
  assert.equal(searchStyles({ words: 'qqqq' }).length, 0);
  const german = (text) => ({ Broadsheet: 'Zeitung', Writing: 'Schreiben' })[text] ?? text;
  assert.ok(searchStyles({ words: 'zeitung schreiben' }, german).every((s) => s.family === 'broadsheet'));
  assert.ok(searchStyles({ words: 'zeitung' }, german).length >= 8);
  assert.ok(searchStyles({ words: 'broadsheet' }, german).length >= 8, 'English still works');
  const mixed = spread(STYLES);
  assert.equal(mixed.length, STYLES.length);
  const families = Object.keys(FAMILIES).length;
  assert.equal(new Set(mixed.slice(0, families).map((s) => s.family)).size, families);
  assert.ok(searchStyles({ words: 'angled picture' }).length >= 8, 'found by what it is made of');
});

test('only the chosen layout parts are published', () => {
  assert.deepEqual(layoutClasses({ frames: 'print', cards: 'plain' }), ['x-frames-print']);
  assert.equal(layoutCss({}), '');
  assert.deepEqual(cleanLayout(null), {});
  for (const [axis, { options }] of Object.entries(LAYOUTS)) {
    for (const [id, option] of Object.entries(options)) {
      if (id === 'plain') continue;
      assert.ok(option.css.includes(`.x-${axis}-${id}`), `${axis} ${id} is scoped to its own class`);
      assert.doesNotMatch(option.css.replace(/rgba\(0,0,0,[.\d]+\)/g, '').replace(/#000/g, ''), /#[0-9a-f]{3,6}\b/i, `${axis} ${id} uses colour tokens`);
    }
  }
  const css = buildCss(normalizeSite({ design: { theme: 'posterclub--acid' } }));
  assert.ok(css.includes('.x-voice-capitals') && !css.includes('.x-voice-lower'));
  // Wide openings keep a level picture whatever frame was chosen.
  assert.match(layoutCss({ opening: 'banner', frames: 'circle' }), /\.x-opening-banner\.x-frames-circle \.hero--split \.frame\{border-radius:var/);
  assert.doesNotMatch(layoutCss({ opening: 'mirrored', frames: 'circle' }), /x-opening-mirrored\.x-frames-circle/);
});

test('gradient, pattern and icon backgrounds', () => {
  const sections = [
    ...Object.keys(BACKGROUNDS).map((bgDesign) => createSection('text', { bgDesign })),
    createSection('text', { bgDesign: 'icons', bgIcon: BACKGROUND_ICONS.at(-1), bgEffect: 'drift' }),
    createSection('text', {}),
  ];
  const css = backgroundCss(sections);
  for (const id of Object.keys(BACKGROUNDS)) assert.ok(css.includes(`.bgfx--${id}>i{`), id);
  assert.ok(css.includes(`.bgfx--icon-${BACKGROUND_ICONS.at(-1)}>i{-webkit-mask:url("data:image/svg+xml,`));
  assert.ok(!css.includes('currentColor'));
  assert.equal(backgroundCss([createSection('text')]), '');
  assert.equal(backgroundLayer({ bgDesign: 'nope' }), '');
  assert.equal(backgroundLayer({ bgDesign: 'icons', bgIcon: 'nope' }), '');
  assert.equal(backgroundCss([{ bgDesign: 'icons', bgIcon: 'nope' }]), '.bgfx--icons>i{background:var(--glow2)}');
  assert.match(backgroundLayer(sections.at(-2)), /data-parallax="drift"><i><\/i>/);
});

test('video backgrounds are silent loops with a photo to wait behind', () => {
  const media = {
    v: { kind: 'video', name: 'v', files: [{ path: 'media/v.mp4', width: 0, type: 'video/mp4' }] },
    p: { kind: 'image', name: 'p', files: [{ path: 'media/p.webp', width: 10 }] },
  };
  const site = normalizeSite({ media, pages: [{ sections: [createSection('text', { bgVideo: 'v', bgImage: 'p', bgEffect: 'parallax' }), createSection('text', { bgVideo: 'v', float: 'float' }), createSection('text', { bgImage: 'p', bgDesign: 'dots' })] }] });
  const html = renderPage(site, site.pages[0], context);
  assert.match(html, /<video class="bg__img bg__video" data-bgvideo src="media\/v\.mp4" poster="media\/p\.webp" muted loop playsinline/);
  assert.doesNotMatch(html, /autoplay(?!=)/, 'the visitor script decides whether to play');
  assert.match(html, /has-bg/);
  assert.match(html, /floats/);
  assert.doesNotMatch(html, /bgfx--dots/, 'a photo takes the design’s place');
});

function page(body, { calm = false, saveData = false, observe = true } = {}) {
  const dom = new JSDOM(`<!doctype html><body>${body}</body>`);
  const { window } = dom;
  const watchers = [];
  const calls = [];
  window.matchMedia = () => ({ matches: calm });
  window.requestAnimationFrame = (fn) => fn();
  if (observe) {
    window.IntersectionObserver = class {
      constructor(fn) {
        this.fn = fn;
        watchers.push(this);
      }
      observe() {}
      unobserve() {}
    };
  }
  Object.defineProperty(window.navigator, 'connection', { value: { saveData }, configurable: true });
  window.HTMLMediaElement.prototype.play = function play() {
    calls.push('play');
    return Promise.reject(new Error('blocked'));
  };
  window.HTMLMediaElement.prototype.pause = () => calls.push('pause');
  return { window, calls, watchers, document: window.document };
}

test('a background video plays only on screen, and can always be paused', () => {
  const t = page('<section><div class="bg"><video data-bgvideo></video></div></section>');
  enhance(t.window, t.document);
  const button = t.document.querySelector('.bgpause');
  assert.equal(button.getAttribute('aria-label'), 'Pause background video');
  assert.deepEqual(t.calls, ['pause'], 'waits until it is seen');
  t.watchers[0].fn([{ isIntersecting: true }]);
  assert.equal(t.calls.at(-1), 'play');
  button.click();
  assert.deepEqual([t.calls.at(-1), button.getAttribute('aria-label')], ['pause', 'Play background video']);
  button.click();
  t.watchers[0].fn([{ isIntersecting: false }]);
  assert.equal(t.calls.at(-1), 'pause');
});

test('less motion or less data means the video waits to be asked', () => {
  for (const options of [{ calm: true, observe: false }, { saveData: true, observe: false }]) {
    const t = page('<section><video data-bgvideo></video></section>', options);
    enhance(t.window, t.document);
    assert.deepEqual(t.calls, ['pause']);
    t.document.querySelector('.bgpause').click();
    assert.equal(t.calls.at(-1), 'play');
  }
});

test('every kind of scrolling movement, and floating pictures', () => {
  const kinds = ['parallax', 'deep', 'zoom', 'reverse', 'drift', 'turn'];
  const t = page(`${kinds.map((k) => `<section><div data-parallax="${k}"><i></i></div></section>`).join('')}<section class="floats"><div class="hero__media"></div><ul class="grid"><li></li><li></li></ul></section>`);
  for (const el of t.document.querySelectorAll('section,.hero__media,li')) el.getBoundingClientRect = () => ({ top: 700, height: 100 });
  enhance(t.window, t.document);
  const moved = [...t.document.querySelectorAll('i')].map((i) => i.style.transform);
  assert.match(moved[0], /translate3d\(0(px)?, -/);
  assert.notEqual(moved[0], moved[1]);
  assert.match(moved[2], /^scale/);
  assert.match(moved[3], /translate3d\(0(px)?, \d/);
  assert.match(moved[4], /translate3d\(-[\d.]+%, 0(px)?, 0(px)?\)/);
  assert.match(moved[5], /^rotate/);
  const floats = [...t.document.querySelectorAll('.hero__media,li')].map((el) => el.style.transform);
  assert.equal(new Set(floats).size, 3, 'neighbours move at different speeds');
});
