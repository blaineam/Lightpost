// Watermark settings and drawing, checked against a canvas stand-in.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { normalizeSite } from '../../engine/model.js';
import { DEFAULT_MARK, cleanMark, inkFor, paintMark, place, presetOf, tiles } from '../../engine/watermark.js';
import { fakeContext } from '../helpers.js';

test('watermark settings are tidied, and empty ones mean no watermark', () => {
  assert.equal(cleanMark(null), null);
  assert.equal(cleanMark({ mode: 'text', text: '   ' }), null);
  assert.equal(cleanMark({ mode: 'image', logo: '../x' }), null);
  assert.equal(cleanMark({ mode: 'nonsense', text: 'hi' }), null);
  const text = cleanMark({ mode: 'text', text: ' © Rosa ', size: 99, opacity: 'x', position: 'zz', font: 'comic', ink: 'pink' });
  assert.deepEqual([text.text, text.size, text.opacity, text.position, text.font, text.ink], ['© Rosa', 20, DEFAULT_MARK.opacity, 'br', 'sans', 'auto']);
  assert.equal(cleanMark({ mode: 'image', logo: 'm_logo', logoSize: 1 }).logoSize, 5);
  assert.equal(cleanMark({ mode: 'text', text: 7 }), null);
  assert.equal(presetOf('tiny').width, 960);
  assert.equal(presetOf('nope').width, 2400);
});

test('watermarks survive normalising a site, on images only', () => {
  const entry = { kind: 'image', name: 'a', files: [{ path: 'media/a.webp', width: 10, type: 'image/webp' }], mark: { mode: 'text', text: 'Rosa' }, source: 'media/a-original.webp', original: 'm_lock' };
  const { media } = normalizeSite({ media: { a: entry, b: { ...entry, kind: 'video' }, c: { ...entry, mark: { mode: 'off' }, source: '../x' } } });
  assert.equal(media.a.mark.text, 'Rosa');
  assert.equal(media.a.source, 'media/a-original.webp');
  assert.equal(media.a.original, 'm_lock');
  assert.ok(!('mark' in media.b) && !('source' in media.b) && !('original' in media.b));
  assert.ok(!('mark' in media.c) && !('source' in media.c));
});

test('placing, ink and tiling', () => {
  assert.deepEqual(place('br', 100, 50, 20, 10, 5), { x: 75, y: 35 });
  assert.deepEqual(place('tl', 100, 50, 20, 10, 5), { x: 5, y: 5 });
  assert.deepEqual(place('mc', 100, 50, 20, 10, 5), { x: 40, y: 20 });
  assert.deepEqual(place('bc', 10, 50, 20, 10, 5), { x: 0, y: 35 });
  assert.equal(inkFor(Uint8ClampedArray.from([250, 250, 250, 255])), 'black');
  assert.equal(inkFor(Uint8ClampedArray.from([10, 10, 10, 255])), 'white');
  assert.equal(inkFor([]), 'white');
  assert.ok(tiles(100, 100, 50, 50).length > 4);
});

const names = (ctx) => ctx.drawn.map((d) => d[0]);

test('text watermarks are drawn with a halo, and the colour follows the photo', () => {
  const ctx = fakeContext();
  assert.equal(paintMark(ctx, 1000, 500, { mode: 'text', text: 'Rosa' }), true);
  assert.deepEqual(names(ctx), ['save', 'strokeText', 'fillText', 'restore']);
  assert.equal(ctx.fillStyle, '#ffffff', 'dark photo gets white words');
  const light = fakeContext();
  light.getImageData = () => ({ data: Uint8ClampedArray.from([240, 240, 240, 255]) });
  paintMark(light, 1000, 500, { mode: 'text', text: 'Rosa' });
  assert.equal(light.fillStyle, '#111111');
  const black = fakeContext();
  paintMark(black, 1000, 500, { mode: 'text', text: 'Rosa', ink: 'black', position: 'tile' });
  assert.ok(names(black).includes('rotate') && names(black).filter((n) => n === 'fillText').length > 4);
  const flat = fakeContext();
  paintMark(flat, 1000, 500, { mode: 'text', text: 'Rosa', position: 'tile', tilt: false });
  assert.ok(!names(flat).includes('rotate'), 'straight rows are not rotated');
  assert.equal(cleanMark({ mode: 'text', text: 'a', tilt: 'no' }).tilt, true);
  assert.equal(paintMark(fakeContext(), 10, 10, { mode: 'off' }), false);
});

test('picture watermarks need the picture', () => {
  const logo = { width: 200, height: 100 };
  const ctx = fakeContext();
  assert.equal(paintMark(ctx, 1000, 500, { mode: 'image', logo: 'm_l', logoSize: 20 }, logo), true);
  assert.deepEqual(ctx.drawn.find((d) => d[0] === 'drawImage').slice(2).map(Math.round), [775, 375, 200, 100]);
  const tiled = fakeContext();
  paintMark(tiled, 400, 300, { mode: 'image', logo: 'm_l', position: 'tile' }, logo);
  assert.ok(tiled.drawn.filter((d) => d[0] === 'drawImage').length > 4);
  const none = fakeContext();
  assert.equal(paintMark(none, 400, 300, { mode: 'image', logo: 'm_l' }, null), false);
  assert.deepEqual(names(none), ['save', 'restore']);
});
