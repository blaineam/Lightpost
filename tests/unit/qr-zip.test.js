import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createHash } from 'node:crypto';
import { deflateRawSync } from 'node:zlib';
import jsQR from 'jsqr';

import { contrast } from '../../engine/color.js';
import { dataCapacity, qrMatrix, qrSvg, safeQrColors } from '../../engine/qr.js';
import { crc32, createZip, readZip, safeZipPath } from '../../engine/zip.js';

function decode(matrix, scale = 4) {
  const quiet = 4;
  const width = (matrix.size + quiet * 2) * scale;
  const data = new Uint8ClampedArray(width * width * 4).fill(255);
  matrix.modules.forEach((row, y) => row.forEach((dark, x) => {
    if (!dark) return;
    for (let a = 0; a < scale; a++) {
      for (let b = 0; b < scale; b++) {
        const at = (((y + quiet) * scale + a) * width + (x + quiet) * scale + b) * 4;
        data[at] = data[at + 1] = data[at + 2] = 0;
      }
    }
  }));
  return jsQR(data, width, width)?.data;
}

const payload = (length, salt) => Array.from({ length }, (_, i) => 'abcdefghij0123456789:/.?=-'[(i * 7 + salt) % 26]).join('');

test('QR codes decode at every version and error-correction level', () => {
  for (let version = 1; version <= 40; version++) {
    for (const level of 'LMQH') {
      const text = payload(dataCapacity(version, level) - 3, version);
      const matrix = qrMatrix(text, level);
      assert.equal(matrix.version, version, `${version}${level}`);
      if (version === 23 && level === 'L') {
        // The jsQR test decoder cannot read this one size. Apple's Vision
        // framework does; pin the verified output so it cannot drift.
        const bits = matrix.modules.flat().map(Number).join('');
        assert.equal(createHash('sha256').update(bits).digest('hex').slice(0, 16), PINNED_23L);
        continue;
      }
      assert.equal(decode(matrix), text, `${version}${level}`);
    }
  }
});

const PINNED_23L = 'aaed3a4ca39d6a3d';

test('QR handles unicode and short links, and refuses oversize input', () => {
  for (const text of ['https://rosa.example.net/menu', 'héllo ✓ 日本', 'a']) assert.equal(decode(qrMatrix(text)), text);
  assert.throws(() => qrMatrix('x'.repeat(3000)), /too much text/);
  assert.throws(() => qrMatrix('x', 'Z'), /Unknown error correction/);
});

test('QR colours are forced to stay scannable', () => {
  const pale = safeQrColors('#ffee00', '#ffffff');
  assert.ok(pale.adjusted && contrast(pale.fg, pale.bg) >= 5.5);
  const inverted = safeQrColors('#ffffff', '#000000');
  assert.equal(inverted.bg, '#ffffff', 'never light-on-dark');
  assert.ok(contrast(inverted.fg, inverted.bg) >= 5.5);
  assert.equal(safeQrColors('#000000', '#ffffff').adjusted, false);
  assert.equal(safeQrColors(undefined, undefined).fg, '#000000');
});

test('QR SVG styles, logo and caption', () => {
  const logo = 'data:image/png;base64,iVBORw0KGgo=';
  const plain = qrSvg('https://a.example.net');
  assert.match(plain, /^<svg .*role="img" aria-label="QR code"/);
  assert.match(plain, /<rect x="\d+" y="\d+" width="1" height="1"\/>/);
  assert.match(qrSvg('x', { style: 'dots' }), /<circle/);
  assert.match(qrSvg('x', { style: 'rounded' }), /rx="0.32"/);
  const branded = qrSvg('https://a.example.net', { logo, caption: 'Scan <me>' });
  assert.match(branded, /<image href="data:image\/png/);
  assert.match(branded, /Scan &lt;me&gt;/);
  assert.doesNotMatch(qrSvg('x', { logo: 'javascript:alert(1)' }), /<image/);
});

test('crc32 matches the reference value', () => {
  assert.equal(crc32(new TextEncoder().encode('123456789')), 0xcbf43926);
});

test('zip round-trips text, bytes and unicode names', async () => {
  const files = new Map([['a.txt', 'hello'], ['dir/ünï.bin', Uint8Array.from([0, 1, 255])], ['empty', '']]);
  const out = await readZip(createZip(files, new Date(2026, 5, 1, 12, 30)));
  assert.deepEqual([...out.keys()], [...files.keys()]);
  assert.equal(new TextDecoder().decode(out.get('a.txt')), 'hello');
  assert.deepEqual([...out.get('dir/ünï.bin')], [0, 1, 255]);
  assert.ok(createZip(new Map(), new Date(1970, 0, 1)).length === 22);
});

/** A one-entry deflated ZIP, as most desktop tools write them. */
function deflatedZip(name, content, { method = 8, crc = crc32(content) } = {}) {
  const stored = createZip(new Map([[name, content]]));
  const packed = deflateRawSync(content);
  const nameLength = name.length;
  const local = Buffer.from(stored.slice(0, 30 + nameLength));
  local.writeUInt16LE(method, 8);
  local.writeUInt32LE(packed.length, 18);
  const centralAt = 30 + nameLength + content.length;
  const central = Buffer.from(stored.slice(centralAt, centralAt + 46 + nameLength));
  central.writeUInt16LE(method, 10);
  central.writeUInt32LE(crc, 16);
  central.writeUInt32LE(packed.length, 20);
  const end = Buffer.from(stored.slice(-22));
  end.writeUInt32LE(local.length + packed.length, 16);
  return new Uint8Array(Buffer.concat([local, packed, central, end]));
}

test('zip reads deflated entries and rejects damaged or hostile files', async () => {
  const content = new TextEncoder().encode('squash me '.repeat(50));
  assert.deepEqual([...(await readZip(deflatedZip('x.txt', content))).get('x.txt')], [...content]);
  await assert.rejects(readZip(deflatedZip('x.txt', content, { method: 12 })), /compression type/);
  await assert.rejects(readZip(deflatedZip('x.txt', content, { crc: 1 })), /damaged/);
  await assert.rejects(readZip(new Uint8Array(40)), /not a ZIP/);
  await assert.rejects(readZip(createZip(new Map([['big', 'abcdef']])), { maxBytes: 3 }), /too large/);
  assert.throws(() => createZip(new Map([['../x', 'a']])), /Unsafe/);
  for (const bad of ['', '/abs', 'a/../b', 'a\\b']) assert.ok(!safeZipPath(bad), bad);
  // A name that escapes the folder is refused on the way in too.
  const evil = createZip(new Map([['aa/evil', 'x']]));
  const patched = Buffer.from(evil).toString('latin1').replaceAll('aa/evil', '../evil');
  await assert.rejects(readZip(new Uint8Array(Buffer.from(patched, 'latin1'))), /unsafe/);
  // Folder entries are skipped.
  const folder = Buffer.from(createZip(new Map([['dirx', '']]))).toString('latin1').replaceAll('dirx', 'dir/');
  assert.equal((await readZip(new Uint8Array(Buffer.from(folder, 'latin1')))).size, 0);
});
