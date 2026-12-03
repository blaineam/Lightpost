// A small QR code maker for short texts, such as a ticket's check-in code, written for Lightpost with no library.
// Byte mode, error correction level M, versions 1 to 6 (up to 106 bytes). It is serialised into the page next to the
// event script, so it must be self-contained. For links, logos and styles the editor uses engine/qr.js instead.

/** The QR code for `text` as an SVG string, or '' when the text is longer than it holds. */
export function qrLite(text, label = '') {
  const bytes = [...new TextEncoder().encode(String(text))];
  // Per version 1 to 6 at level M: bytes that fit, blocks, data words per block, error words per block, alignment centre.
  const SPEC = [[14, 1, 16, 10, 0], [26, 1, 28, 16, 18], [42, 1, 44, 26, 22], [62, 2, 32, 18, 26], [84, 2, 43, 24, 30], [106, 4, 27, 16, 34]];
  const version = SPEC.findIndex((spec) => bytes.length <= spec[0]);
  if (version < 0) return '';
  const [, blocks, dataWords, errorWords, centre] = SPEC[version];
  const size = 21 + 4 * version;

  // The message as bits: mode (bytes), length, the bytes, an end, padding to fill every data word.
  const bits = [];
  const put = (value, length) => { for (let i = length - 1; i >= 0; i--) bits.push((value >>> i) & 1); };
  put(4, 4);
  put(bytes.length, 8);
  bytes.forEach((b) => put(b, 8));
  const room = blocks * dataWords * 8;
  put(0, Math.min(4, room - bits.length));
  put(0, (8 - (bits.length % 8)) % 8);
  for (let pad = 0xEC; bits.length < room; pad ^= 0xEC ^ 0x11) put(pad, 8);
  const data = Array.from({ length: room / 8 }, (_, i) => parseInt(bits.slice(i * 8, i * 8 + 8).join(''), 2));

  // Error correction words (Reed-Solomon over GF(256)) for each block, then the words interleaved.
  const exp = [];
  const log = [];
  for (let i = 0, x = 1; i < 255; i++) { exp[i] = x; log[x] = i; x <<= 1; if (x > 255) x ^= 0x11D; }
  const times = (a, b) => (a && b ? exp[(log[a] + log[b]) % 255] : 0);
  let generator = [1];
  for (let i = 0; i < errorWords; i++) {
    const next = Array(generator.length + 1).fill(0);
    generator.forEach((coefficient, j) => { next[j] ^= coefficient; next[j + 1] ^= times(coefficient, exp[i]); });
    generator = next;
  }
  const split = Array.from({ length: blocks }, (_, i) => data.slice(i * dataWords, (i + 1) * dataWords));
  const checks = split.map((block) => {
    const rest = Array(errorWords).fill(0);
    for (const word of block) {
      const factor = word ^ rest.shift();
      rest.push(0);
      generator.slice(1).forEach((coefficient, j) => { rest[j] ^= times(coefficient, factor); });
    }
    return rest;
  });
  const words = [];
  for (let i = 0; i < dataWords; i++) split.forEach((block) => words.push(block[i]));
  for (let i = 0; i < errorWords; i++) checks.forEach((block) => words.push(block[i]));
  const stream = words.flatMap((word) => Array.from({ length: 8 }, (_, i) => (word >>> (7 - i)) & 1));

  // The grid: finders, timing, alignment and format areas first (the fixed modules), then the message in a zigzag.
  const grid = Array.from({ length: size }, () => Array(size).fill(false));
  const fixed = Array.from({ length: size }, () => Array(size).fill(false));
  const set = (x, y, dark) => { grid[y][x] = dark; fixed[y][x] = true; };
  for (let i = 0; i < size; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  for (const [cx, cy] of [[3, 3], [size - 4, 3], [3, size - 4]]) {
    for (let dy = -4; dy <= 4; dy++) {
      for (let dx = -4; dx <= 4; dx++) {
        const x = cx + dx;
        const y = cy + dy;
        const far = Math.max(Math.abs(dx), Math.abs(dy));
        if (x >= 0 && x < size && y >= 0 && y < size) set(x, y, far !== 2 && far !== 4);
      }
    }
  }
  if (centre) {
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(centre + dx, centre + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
  }
  const draw = (mask) => {
    let rest = mask;
    for (let i = 0; i < 10; i++) rest = (rest << 1) ^ ((rest >>> 9) * 0x537);
    const format = ((mask << 10) | rest) ^ 0x5412;
    const bit = (i) => ((format >>> i) & 1) === 1;
    for (let i = 0; i <= 5; i++) set(8, i, bit(i));
    set(8, 7, bit(6));
    set(8, 8, bit(7));
    set(7, 8, bit(8));
    for (let i = 9; i < 15; i++) set(14 - i, 8, bit(i));
    for (let i = 0; i < 8; i++) set(size - 1 - i, 8, bit(i));
    for (let i = 8; i < 15; i++) set(8, size - 15 + i, bit(i));
    set(8, size - 8, true);
  };
  draw(0);
  let n = 0;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert++) {
      for (let j = 0; j < 2; j++) {
        const x = right - j;
        const y = ((right + 1) & 2) === 0 ? size - 1 - vert : vert;
        if (!fixed[y][x] && n < stream.length) grid[y][x] = stream[n++] === 1;
      }
    }
  }

  // Try the eight masks and keep the one that scans best.
  const MASKS = [(x, y) => (x + y) % 2 === 0, (x, y) => y % 2 === 0, (x, y) => x % 3 === 0, (x, y) => (x + y) % 3 === 0, (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0, (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0, (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0, (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0];
  const flip = (mask) => { for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (!fixed[y][x] && MASKS[mask](x, y)) grid[y][x] = !grid[y][x]; };
  const penalty = () => {
    let total = 0;
    const lines = [...grid, ...grid[0].map((_, x) => grid.map((row) => row[x]))];
    for (const line of lines) {
      let run = 1;
      for (let i = 1; i <= size; i++) {
        if (i < size && line[i] === line[i - 1]) run++;
        else { if (run >= 5) total += run - 2; run = 1; }
      }
    }
    for (let y = 0; y < size - 1; y++) for (let x = 0; x < size - 1; x++) if (grid[y][x] === grid[y][x + 1] && grid[y][x] === grid[y + 1][x] && grid[y][x] === grid[y + 1][x + 1]) total += 3;
    const dark = grid.flat().filter(Boolean).length;
    return total + 10 * Math.floor(Math.abs(dark * 20 - size * size * 10) / (size * size));
  };
  let best = 0;
  let lowest = Infinity;
  for (let mask = 0; mask < 8; mask++) {
    flip(mask);
    const score = penalty();
    if (score < lowest) { lowest = score; best = mask; }
    flip(mask);
  }
  flip(best);
  draw(best);

  const margin = 4;
  const path = grid.flatMap((row, y) => row.map((dark, x) => (dark ? `M${x + margin} ${y + margin}h1v1h-1z` : ''))).join('');
  const side = size + margin * 2;
  const safe = String(label).replace(/[<>&"]/g, '');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${side} ${side}" shape-rendering="crispEdges" role="img" aria-label="${safe}"><rect width="${side}" height="${side}" fill="#fff"/><path d="${path}" fill="#000"/></svg>`;
}
