// QR Code (ISO/IEC 18004) byte-mode encoder plus branded SVG output.

import { contrast, ensureContrast, luminance, normalizeHex } from './color.js';
import { esc } from './safe.js';

const LEVELS = { L: 0, M: 1, Q: 2, H: 3 };
const FORMAT_BITS = [1, 0, 3, 2];

// Per version 1..40, for levels L, M, Q, H.
const ECC_PER_BLOCK = [
  [7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24, 26, 30, 22, 24, 28, 30, 28, 28, 28, 28, 30, 30, 26, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
  [10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26, 26, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28],
  [13, 22, 18, 26, 18, 24, 18, 22, 20, 24, 28, 26, 24, 20, 30, 24, 28, 28, 26, 30, 28, 30, 30, 30, 30, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
  [17, 28, 22, 16, 22, 28, 26, 26, 24, 28, 24, 28, 22, 24, 24, 30, 28, 28, 26, 28, 30, 24, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
];
const BLOCKS = [
  [1, 1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 4, 4, 4, 6, 6, 6, 6, 7, 8, 8, 9, 9, 10, 12, 12, 12, 13, 14, 15, 16, 17, 18, 19, 19, 20, 21, 22, 24, 25],
  [1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16, 17, 17, 18, 20, 21, 23, 25, 26, 28, 29, 31, 33, 35, 37, 38, 40, 43, 45, 47, 49],
  [1, 1, 2, 2, 4, 4, 6, 6, 8, 8, 8, 10, 12, 16, 12, 17, 16, 18, 21, 20, 23, 23, 25, 27, 29, 34, 34, 35, 38, 40, 43, 45, 48, 51, 53, 56, 59, 62, 65, 68],
  [1, 1, 2, 4, 4, 4, 5, 6, 8, 8, 11, 11, 16, 16, 18, 16, 19, 21, 25, 25, 25, 34, 30, 32, 35, 37, 40, 42, 45, 48, 51, 54, 57, 60, 63, 66, 70, 74, 77, 81],
];

function rawModules(version) {
  let n = (16 * version + 128) * version + 64;
  if (version >= 2) {
    const align = Math.floor(version / 7) + 2;
    n -= (25 * align - 10) * align - 55;
    if (version >= 7) n -= 36;
  }
  return n;
}

export function dataCapacity(version, level) {
  const l = LEVELS[level];
  return Math.floor(rawModules(version) / 8) - ECC_PER_BLOCK[l][version - 1] * BLOCKS[l][version - 1];
}

// GF(256) with the QR polynomial 0x11D.
function gfMultiply(x, y) {
  let z = 0;
  for (let i = 7; i >= 0; i--) {
    z = (z << 1) ^ ((z >>> 7) * 0x11d);
    z ^= ((y >>> i) & 1) * x;
  }
  return z;
}

function rsDivisor(degree) {
  const result = new Array(degree).fill(0);
  result[degree - 1] = 1;
  let root = 1;
  for (let i = 0; i < degree; i++) {
    for (let j = 0; j < degree; j++) {
      result[j] = gfMultiply(result[j], root);
      if (j + 1 < degree) result[j] ^= result[j + 1];
    }
    root = gfMultiply(root, 2);
  }
  return result;
}

function rsRemainder(data, divisor) {
  const result = new Array(divisor.length).fill(0);
  for (const byte of data) {
    const factor = byte ^ result.shift();
    result.push(0);
    divisor.forEach((c, i) => {
      result[i] ^= gfMultiply(c, factor);
    });
  }
  return result;
}

function encodeData(bytes, version, level) {
  const bits = [];
  const push = (value, length) => {
    for (let i = length - 1; i >= 0; i--) bits.push((value >>> i) & 1);
  };
  push(4, 4);
  push(bytes.length, version < 10 ? 8 : 16);
  for (const b of bytes) push(b, 8);
  const capacity = dataCapacity(version, level) * 8;
  push(0, Math.min(4, capacity - bits.length));
  push(0, (8 - (bits.length % 8)) % 8);
  for (let pad = 0xec; bits.length < capacity; pad ^= 0xec ^ 0x11) push(pad, 8);
  const out = new Array(bits.length / 8).fill(0);
  bits.forEach((bit, i) => {
    out[i >>> 3] |= bit << (7 - (i & 7));
  });
  return out;
}

function interleave(data, version, level) {
  const l = LEVELS[level];
  const blockCount = BLOCKS[l][version - 1];
  const eccLength = ECC_PER_BLOCK[l][version - 1];
  const raw = Math.floor(rawModules(version) / 8);
  const shortBlocks = blockCount - (raw % blockCount);
  const shortLength = Math.floor(raw / blockCount);
  const divisor = rsDivisor(eccLength);
  const blocks = [];
  for (let i = 0, k = 0; i < blockCount; i++) {
    const chunk = data.slice(k, k + shortLength - eccLength + (i < shortBlocks ? 0 : 1));
    k += chunk.length;
    const ecc = rsRemainder(chunk, divisor);
    if (i < shortBlocks) chunk.push(null);
    blocks.push([...chunk, ...ecc]);
  }
  const out = [];
  for (let i = 0; i < blocks[0].length; i++) {
    for (const block of blocks) if (block[i] !== null) out.push(block[i]);
  }
  return out;
}

function alignmentPositions(version) {
  if (version === 1) return [];
  const count = Math.floor(version / 7) + 2;
  const step = version === 32 ? 26 : Math.ceil((version * 4 + 4) / (count * 2 - 2)) * 2;
  const result = [6];
  for (let pos = version * 4 + 10; result.length < count; pos -= step) result.splice(1, 0, pos);
  return result;
}

/** Every grid position except the three that the finder patterns occupy. */
function alignmentCentres(positions) {
  const last = positions.length - 1;
  return positions.flatMap((y, i) =>
    positions
      .map((x, j) => ((i === 0 && j === 0) || (i === 0 && j === last) || (i === last && j === 0) ? null : [x, y]))
      .filter(Boolean),
  );
}

const MASKS = [
  (x, y) => (x + y) % 2 === 0,
  (x, y) => y % 2 === 0,
  (x) => x % 3 === 0,
  (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
  (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
  (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
];

function penalty(grid) {
  const size = grid.length;
  let score = 0;
  let dark = 0;
  const finderLike = ['10111010000', '00001011101'];
  for (let axis = 0; axis < 2; axis++) {
    for (let a = 0; a < size; a++) {
      let line = '';
      for (let b = 0; b < size; b++) line += (axis ? grid[b][a] : grid[a][b]) ? '1' : '0';
      for (const run of line.match(/0{5,}|1{5,}/g) ?? []) score += run.length - 2;
      for (const pattern of finderLike) {
        for (let i = line.indexOf(pattern); i >= 0; i = line.indexOf(pattern, i + 1)) score += 40;
      }
    }
  }
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const c = grid[y][x];
      if (c) dark++;
      if (x + 1 < size && y + 1 < size && c === grid[y][x + 1] && c === grid[y + 1][x] && c === grid[y + 1][x + 1]) score += 3;
    }
  }
  return score + Math.floor(Math.abs((dark * 20) / (size * size) - 10)) * 10;
}

/** @returns {{version:number, size:number, modules:boolean[][], level:string}} */
export function qrMatrix(text, level = 'M') {
  if (!(level in LEVELS)) throw new Error('Unknown error correction level');
  const bytes = new TextEncoder().encode(String(text));
  let version = 1;
  for (; version <= 40; version++) {
    if (4 + (version < 10 ? 8 : 16) + bytes.length * 8 <= dataCapacity(version, level) * 8) break;
  }
  if (version > 40) throw new Error('That is too much text for a QR code. Use a shorter link.');

  const size = version * 4 + 17;
  const grid = Array.from({ length: size }, () => new Array(size).fill(false));
  const fixed = Array.from({ length: size }, () => new Array(size).fill(false));
  const set = (x, y, dark) => {
    grid[y][x] = dark;
    fixed[y][x] = true;
  };

  for (let i = 0; i < size; i++) {
    set(6, i, i % 2 === 0);
    set(i, 6, i % 2 === 0);
  }
  for (const [cx, cy] of [[3, 3], [size - 4, 3], [3, size - 4]]) {
    for (let dy = -4; dy <= 4; dy++) {
      for (let dx = -4; dx <= 4; dx++) {
        const x = cx + dx;
        const y = cy + dy;
        const d = Math.max(Math.abs(dx), Math.abs(dy));
        if (x >= 0 && x < size && y >= 0 && y < size) set(x, y, d !== 2 && d !== 4);
      }
    }
  }
  const positions = alignmentPositions(version);
  for (const [cx, cy] of alignmentCentres(positions)) {
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) set(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
    }
  }

  const drawFormat = (mask) => {
    const data = (FORMAT_BITS[LEVELS[level]] << 3) | mask;
    let rem = data;
    for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
    const bits = ((data << 10) | rem) ^ 0x5412;
    const bit = (i) => ((bits >>> i) & 1) === 1;
    for (let i = 0; i <= 5; i++) set(8, i, bit(i));
    set(8, 7, bit(6));
    set(8, 8, bit(7));
    set(7, 8, bit(8));
    for (let i = 9; i < 15; i++) set(14 - i, 8, bit(i));
    for (let i = 0; i < 8; i++) set(size - 1 - i, 8, bit(i));
    for (let i = 8; i < 15; i++) set(8, size - 15 + i, bit(i));
    set(8, size - 8, true);
  };
  drawFormat(0);

  if (version >= 7) {
    let rem = version;
    for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
    const bits = (version << 12) | rem;
    for (let i = 0; i < 18; i++) {
      const dark = ((bits >>> i) & 1) === 1;
      const a = size - 11 + (i % 3);
      const b = Math.floor(i / 3);
      set(a, b, dark);
      set(b, a, dark);
    }
  }

  const codewords = interleave(encodeData(bytes, version, level), version, level);
  let index = 0;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert++) {
      for (let j = 0; j < 2; j++) {
        const x = right - j;
        const upward = ((right + 1) & 2) === 0;
        const y = upward ? size - 1 - vert : vert;
        if (!fixed[y][x] && index < codewords.length * 8) {
          grid[y][x] = ((codewords[index >>> 3] >>> (7 - (index & 7))) & 1) === 1;
          index++;
        }
      }
    }
  }

  const applyMask = (mask) => {
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) if (!fixed[y][x] && MASKS[mask](x, y)) grid[y][x] = !grid[y][x];
    }
  };
  let best = 0;
  let bestScore = Infinity;
  for (let mask = 0; mask < 8; mask++) {
    applyMask(mask);
    drawFormat(mask);
    const score = penalty(grid);
    if (score < bestScore) {
      best = mask;
      bestScore = score;
    }
    applyMask(mask);
  }
  applyMask(best);
  drawFormat(best);
  return { version, size, modules: grid, level, alignment: alignmentCentres(positions) };
}

/**
 * Scanners need dark-on-light with strong contrast, so brand colours are
 * adjusted until that is true.
 */
export function safeQrColors(foreground, background) {
  let bg = normalizeHex(background, '#ffffff');
  if (luminance(bg) < 0.65) bg = '#ffffff';
  const wanted = normalizeHex(foreground, '#000000');
  const fg = ensureContrast(wanted, bg, 5.5);
  return { fg, bg, adjusted: fg !== wanted || bg !== normalizeHex(background, '#ffffff'), ratio: contrast(fg, bg) };
}

const QUIET = 4;

export function qrSvg(text, options = {}) {
  const { style = 'square', logo = '', caption = '', size: pixels = 1024 } = options;
  const { fg, bg } = safeQrColors(options.foreground, options.background);
  // A logo covers modules, so it requires the strongest error correction.
  const matrix = qrMatrix(text, logo ? 'H' : options.level ?? 'Q');
  const n = matrix.size;
  const total = n + QUIET * 2;
  const hole = logo ? Math.floor(n * 0.22) | 1 : 0;
  const holeStart = (n - hole) / 2;
  const inFinder = (x, y) => (x < 7 && y < 7) || (x >= n - 7 && y < 7) || (x < 7 && y >= n - 7);
  const inHole = (x, y) => hole && x >= holeStart && x < holeStart + hole && y >= holeStart && y < holeStart + hole;

  // Cameras locate the grid by its alignment and timing patterns, so those stay
  // solid whatever the decorative style.
  const structural = (x, y) => x === 6 || y === 6 || matrix.alignment.some(([cx, cy]) => Math.abs(x - cx) <= 2 && Math.abs(y - cy) <= 2);

  let body = '';
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      if (!matrix.modules[y][x] || inFinder(x, y) || inHole(x, y)) continue;
      const px = x + QUIET;
      const py = y + QUIET;
      if (style !== 'square' && structural(x, y)) body += `<rect x="${px}" y="${py}" width="1" height="1"/>`;
      else if (style === 'dots') body += `<circle cx="${px + 0.5}" cy="${py + 0.5}" r="0.46"/>`;
      else if (style === 'rounded') body += `<rect x="${px + 0.03}" y="${py + 0.03}" width="0.94" height="0.94" rx="0.32"/>`;
      else body += `<rect x="${px}" y="${py}" width="1" height="1"/>`;
    }
  }
  const round = style === 'square' ? 0 : 1;
  for (const [fx, fy] of [[0, 0], [n - 7, 0], [0, n - 7]]) {
    const x = fx + QUIET;
    const y = fy + QUIET;
    body += `<rect x="${x}" y="${y}" width="7" height="7" rx="${round * 1.8}"/><rect x="${x + 1}" y="${y + 1}" width="5" height="5" rx="${round * 1.1}" fill="${bg}"/><rect x="${x + 2}" y="${y + 2}" width="3" height="3" rx="${round * 0.7}"/>`;
  }
  let overlay = '';
  if (logo && /^data:image\/(png|jpeg|webp|svg\+xml);base64,[A-Za-z0-9+/=]+$/.test(logo)) {
    const at = holeStart + QUIET;
    overlay = `<image href="${logo}" x="${at + 0.5}" y="${at + 0.5}" width="${hole - 1}" height="${hole - 1}" preserveAspectRatio="xMidYMid meet"/>`;
  }
  const captionHeight = caption ? Math.ceil(total * 0.12) : 0;
  const fontSize = Math.min(captionHeight * 0.55, (total * 1.7) / Math.max(1, [...caption].length));
  const label = caption
    ? `<text x="${total / 2}" y="${total + captionHeight * 0.42}" text-anchor="middle" font-family="system-ui,sans-serif" font-weight="700" font-size="${fontSize.toFixed(2)}" fill="${fg}">${esc(caption)}</text>`
    : '';
  const height = total + captionHeight;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${height}" width="${pixels}" height="${Math.round((pixels * height) / total)}" role="img" aria-label="QR code"><rect width="${total}" height="${height}" fill="${bg}"/><g fill="${fg}">${body}</g>${overlay}${label}</svg>`;
}
