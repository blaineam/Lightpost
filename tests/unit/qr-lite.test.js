// The small QR maker used for ticket codes: every picture it makes must read back as the same text.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import jsQR from 'jsqr';

import { qrLite } from '../../engine/qr-lite.js';

/** Read the SVG back like a camera would: draw its dark squares into pixels and decode them. */
function read(svg, scale = 6) {
  const side = Number(/viewBox="0 0 (\d+)/.exec(svg)[1]);
  const width = side * scale;
  const data = new Uint8ClampedArray(width * width * 4).fill(255);
  for (const [, x, y] of svg.matchAll(/M(\d+) (\d+)h1v1h-1z/g)) {
    for (let a = 0; a < scale; a++) {
      for (let b = 0; b < scale; b++) {
        const at = ((Number(y) * scale + a) * width + Number(x) * scale + b) * 4;
        data[at] = 0; data[at + 1] = 0; data[at + 2] = 0;
      }
    }
  }
  return jsQR(data, width, width)?.data;
}

test('texts of every length from 1 to 106 bytes read back, in all six sizes', () => {
  for (let length = 1; length <= 106; length++) {
    const text = Array.from({ length }, (_, i) => 'ABCDEFGHJKMNPQRSTUVWXYZ23456789abc:/.-'[(i * 7 + length) % 38]).join('');
    assert.equal(read(qrLite(text)), text, `length ${length}`);
  }
});

test('a ticket code, text with accents and a longer link all read back', () => {
  assert.equal(read(qrLite('ABCD2345')), 'ABCD2345');
  assert.equal(read(qrLite('Café ☕')), 'Café ☕');
  assert.equal(read(qrLite('https://rosa.example/gala/#ticket=abcdefghijklmnop')), 'https://rosa.example/gala/#ticket=abcdefghijklmnop');
});

test('the picture is a small SVG with a name for screen readers, and too much text makes none', () => {
  const svg = qrLite('ABCD2345', 'Code "ABCD2345" <b>');
  assert.match(svg, /^<svg [^>]*role="img" aria-label="Code ABCD2345 b"/);
  assert.ok(svg.length < 4000);
  assert.equal(qrLite('x'.repeat(107)), '');
});
