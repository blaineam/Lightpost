import assert from 'node:assert/strict';
import { test } from 'node:test';

import { bestInk, contrast, ensureContrast, hexToOklch, hexToRgb, isHex, mix, normalizeHex, oklchToHex, rgbToHex, worstContrast } from '../../engine/color.js';
import { logoPlate, LOGO_VISIBLE, buildCss } from '../../engine/css.js';
import { createStarter } from '../../engine/starters.js';
import { CORNERS, FONT_PAIRS, SCRIM_ALPHA, THEMES, TONES, buildPalette, paletteReport, resolveDesign } from '../../engine/theme.js';

let seed = 42;
const random = () => {
  seed = (seed * 1103515245 + 12345) % 2147483648;
  return seed / 2147483648;
};
const randomHex = () => rgbToHex([random() * 255, random() * 255, random() * 255]);

test('hex parsing accepts the usual spellings and rejects the rest', () => {
  assert.ok(isHex('#abc') && isHex('ABCDEF') && isHex(' #a1b2c3 '));
  assert.ok(!isHex('#abcd') && !isHex('red') && !isHex(null));
  assert.equal(normalizeHex('ABC'), '#aabbcc');
  assert.equal(normalizeHex('url(x)', '#123456'), '#123456');
  assert.equal(normalizeHex('nope'), '#000000');
  assert.deepEqual(hexToRgb('#ff8000'), [255, 128, 0]);
  assert.equal(rgbToHex([300, -4, 127.6]), '#ff0080');
});

test('contrast matches the WCAG reference values', () => {
  assert.equal(Math.round(contrast('#000', '#fff')), 21);
  assert.equal(contrast('#777777', '#777777'), 1);
  assert.ok(Math.abs(contrast('#767676', '#ffffff') - 4.54) < 0.01);
});

test('OKLCH conversion round-trips', () => {
  for (const hex of ['#000000', '#ffffff', '#2457d6', '#e0662e', '#0a7d4f']) {
    const back = hexToRgb(oklchToHex(hexToOklch(hex)));
    hexToRgb(hex).forEach((v, i) => assert.ok(Math.abs(v - back[i]) <= 1, hex));
  }
});

test('mix and ink helpers', () => {
  assert.equal(mix('#000000', '#ffffff', 0.5), '#808080');
  assert.equal(bestInk(['#101010']), '#ffffff');
  assert.equal(bestInk(['#fafafa']), '#000000');
  assert.equal(worstContrast('#000000', ['#ffffff', '#000000']), 1);
});

test('ensureContrast keeps passing colours and fixes failing ones', () => {
  assert.equal(ensureContrast('#000000', '#ffffff'), '#000000');
  const fixed = ensureContrast('#ffee88', '#ffffff');
  assert.ok(contrast(fixed, '#ffffff') >= 4.5);
  assert.notEqual(fixed, '#000000', 'keeps the hue instead of jumping to black');
  // Impossible: nothing reaches 7:1 against both black and white.
  assert.ok(['#000000', '#ffffff'].includes(ensureContrast('#888888', ['#000000', '#ffffff'], 7)));
  for (let i = 0; i < 300; i++) {
    const bg = randomHex();
    assert.ok(contrast(ensureContrast(randomHex(), bg, 4.5), bg) >= 4.5, `against ${bg}`);
  }
});

test('GUARANTEE: no theme, mode or brand colour can produce unreadable text', () => {
  const extremes = ['#000000', '#ffffff', '#ffff00', '#00ffff', '#ff00ff', '#ff0000', '#00ff00', '#0000ff', '#777777', '#808080', ''];
  const brands = [
    ...extremes.flatMap((p) => extremes.map((bg) => ({ primary: p, accent: bg, background: bg }))),
    ...Array.from({ length: 600 }, (_, i) => ({ primary: randomHex(), accent: randomHex(), background: i % 2 ? randomHex() : '' })),
  ];
  const themes = Object.keys(THEMES);
  const failures = [];
  let checked = 0;
  brands.forEach((colors, i) => {
    for (const mode of ['light', 'dark']) {
      const design = resolveDesign({ design: { theme: themes[i % themes.length], mode }, brand: { colors } });
      for (const row of paletteReport(buildPalette(design))) {
        checked++;
        if (row.ratio < row.need) failures.push({ ...row, colors, mode });
      }
    }
  });
  assert.deepEqual(failures.slice(0, 5), []);
  assert.ok(checked > 80000);
});

test('every theme passes with its own colours and offers every tone', () => {
  for (const id of Object.keys(THEMES)) {
    const design = resolveDesign({ design: { theme: id } });
    const palette = buildPalette(design);
    for (const tones of Object.values(palette)) assert.deepEqual(Object.keys(tones), TONES);
    assert.ok(paletteReport(palette).every((r) => r.ratio >= r.need), id);
    assert.ok(FONT_PAIRS[design.fonts] && CORNERS[design.corners]);
  }
});

test('resolveDesign overlays valid choices and ignores junk', () => {
  const base = resolveDesign({});
  assert.equal(base.id, 'daylight');
  const custom = resolveDesign({ design: { theme: 'hearth', mode: 'dark', fonts: 'poster', corners: 'round', buttons: 'outline', motion: 'none' } });
  assert.deepEqual([custom.id, custom.mode, custom.fonts, custom.corners, custom.buttons, custom.motion], ['hearth', 'dark', 'poster', 'round', 'outline', 'none']);
  const junk = resolveDesign({ design: { theme: 'x', mode: 'neon', fonts: '__proto__x', motion: 'wild' }, brand: { colors: { primary: 'red;}' } } });
  assert.equal(junk.mode, 'light');
  assert.equal(junk.colors.primary, THEMES.daylight.colors.primary);
});

test('photo scrim makes white text readable even over a pure white photo', () => {
  const worst = rgbToHex([255, 255, 255].map((v) => v * (1 - SCRIM_ALPHA)));
  assert.ok(contrast('#ffffff', worst) >= 4.5);
});

test('logo plates appear only when part of a logo would disappear', () => {
  assert.equal(logoPlate(['#c2410c'], '#ffffff'), '');
  // Big bright mark plus black lettering on a dark page: the lettering decides.
  const plate = logoPlate(['#c2410c', '#111111'], '#14100e');
  assert.equal(plate, '#ffffff');
  assert.equal(logoPlate(['#fefefe'], '#ffffff'), '#141414');
  assert.equal(logoPlate(['#000000', '#ffffff'], '#050505'), '#767676');
  for (const inks of [['#000000'], ['#ffffff'], ['#c2410c', '#111111']]) {
    for (const bg of ['#ffffff', '#101010', '#808080']) {
      const chosen = logoPlate(inks, bg) || bg;
      assert.ok(inks.every((ink) => contrast(ink, chosen) >= LOGO_VISIBLE), `${inks} on ${bg}`);
    }
  }
});

test('stylesheet covers auto dark mode, brand fonts and logo plates', () => {
  const site = createStarter('business', 'Rosa');
  site.design.mode = 'auto';
  site.media = {
    logo: { kind: 'image', inks: ['#111111'], files: [{ path: 'media/logo.png', width: 400, type: 'image/png' }] },
    head: { kind: 'font', inks: [], files: [{ path: 'media/h.woff2', width: 0, type: 'font/woff2' }] },
    odd: { kind: 'font', inks: [], files: [{ path: 'media/b.otf', width: 0, type: 'application/x-odd' }] },
  };
  site.brand.headingFont = 'head';
  site.brand.bodyFont = 'odd';
  const css = buildCss(site);
  assert.match(css, /color-scheme:light dark/);
  assert.match(css, /prefers-color-scheme: dark/);
  assert.match(css, /font-family:"brand-heading";src:url\("\.\.\/media\/h\.woff2"\) format\("woff2"\)/);
  assert.match(css, /--font-body:"brand-body", /);
  assert.match(css, /\.tone-plain \.plate-logo\{background:transparent/);
  assert.match(css, /\.tone-plain \.plate-logo\{background:#ffffff/);
  site.design.mode = 'dark';
  assert.match(buildCss(site, (p) => `blob:${p}`), /color-scheme:dark[\s\S]*|blob:media/);
});
