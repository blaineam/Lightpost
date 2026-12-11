// rclone's `crypt` format in plain JavaScript, so a Worker can read and write the same encrypted
// storage that rclone makes (and rclone can restore it). No dependencies.
//
//  * File contents: "RCLONE\0\0", a 24-byte nonce, then 64 KiB blocks, each a NaCl secretbox
//    (XSalsa20-Poly1305) with the nonce counted up by one per block.
//  * File names (standard mode): each path segment is padded (PKCS#7), encrypted with AES-256 in EME
//    wide-block mode, and written in lower-case base32hex without padding.
//  * Keys: rclone derives 80 bytes from your password with scrypt (N=16384, r=8, p=1) and splits them
//    into a 32-byte data key, a 32-byte name key and a 16-byte name tweak. Derive once, on your own
//    computer (scripts/crypt-key.mjs), and give the Worker the 160 hex characters as a secret; the
//    password itself never goes near it.

const MAGIC = new Uint8Array([82, 67, 76, 79, 78, 69, 0, 0]);
const BLOCK = 65536;
const OVERHEAD = 16;

// ---- keys ----
export function parseKeys(hex) {
  if (!/^[0-9a-f]{160}$/i.test(hex)) throw new Error('bad_key');
  const bytes = Uint8Array.from(hex.match(/../g).map((h) => parseInt(h, 16)));
  return { data: bytes.slice(0, 32), name: bytes.slice(32, 64), tweak: bytes.slice(64, 80) };
}

// ---- XSalsa20-Poly1305 (NaCl secretbox) ----
const rotl = (v, n) => (v << n) | (v >>> (32 - n));
const u32 = (b, i) => (b[i] | (b[i + 1] << 8) | (b[i + 2] << 16) | (b[i + 3] << 24)) >>> 0;
const SIGMA = [0x61707865, 0x3320646e, 0x79622d32, 0x6b206574];

function rounds(x) {
  for (let i = 0; i < 10; i++) {
    x[4] ^= rotl(x[0] + x[12] | 0, 7); x[8] ^= rotl(x[4] + x[0] | 0, 9); x[12] ^= rotl(x[8] + x[4] | 0, 13); x[0] ^= rotl(x[12] + x[8] | 0, 18);
    x[9] ^= rotl(x[5] + x[1] | 0, 7); x[13] ^= rotl(x[9] + x[5] | 0, 9); x[1] ^= rotl(x[13] + x[9] | 0, 13); x[5] ^= rotl(x[1] + x[13] | 0, 18);
    x[14] ^= rotl(x[10] + x[6] | 0, 7); x[2] ^= rotl(x[14] + x[10] | 0, 9); x[6] ^= rotl(x[2] + x[14] | 0, 13); x[10] ^= rotl(x[6] + x[2] | 0, 18);
    x[3] ^= rotl(x[15] + x[11] | 0, 7); x[7] ^= rotl(x[3] + x[15] | 0, 9); x[11] ^= rotl(x[7] + x[3] | 0, 13); x[15] ^= rotl(x[11] + x[7] | 0, 18);
    x[1] ^= rotl(x[0] + x[3] | 0, 7); x[2] ^= rotl(x[1] + x[0] | 0, 9); x[3] ^= rotl(x[2] + x[1] | 0, 13); x[0] ^= rotl(x[3] + x[2] | 0, 18);
    x[6] ^= rotl(x[5] + x[4] | 0, 7); x[7] ^= rotl(x[6] + x[5] | 0, 9); x[4] ^= rotl(x[7] + x[6] | 0, 13); x[5] ^= rotl(x[4] + x[7] | 0, 18);
    x[11] ^= rotl(x[10] + x[9] | 0, 7); x[8] ^= rotl(x[11] + x[10] | 0, 9); x[9] ^= rotl(x[8] + x[11] | 0, 13); x[10] ^= rotl(x[9] + x[8] | 0, 18);
    x[12] ^= rotl(x[15] + x[14] | 0, 7); x[13] ^= rotl(x[12] + x[15] | 0, 9); x[14] ^= rotl(x[13] + x[12] | 0, 13); x[15] ^= rotl(x[14] + x[13] | 0, 18);
  }
}

function hsalsa20(key, input16) {
  const k = [...Array(8)].map((_, i) => u32(key, i * 4));
  const n = [...Array(4)].map((_, i) => u32(input16, i * 4));
  const x = [SIGMA[0], k[0], k[1], k[2], k[3], SIGMA[1], n[0], n[1], n[2], n[3], SIGMA[2], k[4], k[5], k[6], k[7], SIGMA[3]];
  rounds(x);
  const out = new Uint8Array(32);
  const view = new DataView(out.buffer);
  [0, 5, 10, 15, 6, 7, 8, 9].forEach((w, i) => view.setUint32(i * 4, x[w] >>> 0, true));
  return out;
}

function salsaBlock(key, nonce8, counter) {
  const k = [...Array(8)].map((_, i) => u32(key, i * 4));
  const init = [SIGMA[0], k[0], k[1], k[2], k[3], SIGMA[1], u32(nonce8, 0), u32(nonce8, 4), counter % 2 ** 32, Math.floor(counter / 2 ** 32), SIGMA[2], k[4], k[5], k[6], k[7], SIGMA[3]];
  const x = Int32Array.from(init);
  rounds(x);
  const out = new Uint8Array(64);
  const view = new DataView(out.buffer);
  for (let i = 0; i < 16; i++) view.setUint32(i * 4, (x[i] + init[i]) >>> 0, true);
  return out;
}

function xsalsaStream(key, nonce24, length) {
  const sub = hsalsa20(key, nonce24.subarray(0, 16));
  const tail = nonce24.subarray(16, 24);
  const out = new Uint8Array(length);
  for (let i = 0, counter = 0; i < length; i += 64, counter++) out.set(salsaBlock(sub, tail, counter).subarray(0, Math.min(64, length - i)), i);
  return out;
}

const P = (1n << 130n) - 5n;
function poly1305(key32, message) {
  const le = (bytes) => bytes.reduce((acc, b, i) => acc | (BigInt(b) << BigInt(8 * i)), 0n);
  const r = le(key32.subarray(0, 16)) & 0x0ffffffc0ffffffc0ffffffc0fffffffn;
  const s = le(key32.subarray(16, 32));
  let acc = 0n;
  for (let i = 0; i < message.length; i += 16) {
    const chunk = message.subarray(i, i + 16);
    acc = ((acc + le(chunk) + (1n << BigInt(8 * chunk.length))) * r) % P;
  }
  const tag = (acc + s) & ((1n << 128n) - 1n);
  return Uint8Array.from({ length: 16 }, (_, i) => Number((tag >> BigInt(8 * i)) & 0xffn));
}

const same = (a, b) => { let d = a.length ^ b.length; for (let i = 0; i < a.length; i++) d |= a[i] ^ b[i]; return d === 0; };

/** NaCl `secretbox`: 16-byte tag, then the encrypted bytes. */
export function seal(key, nonce24, message) {
  const stream = xsalsaStream(key, nonce24, 32 + message.length);
  const body = message.map((b, i) => b ^ stream[32 + i]);
  const out = new Uint8Array(OVERHEAD + body.length);
  out.set(poly1305(stream.subarray(0, 32), body));
  out.set(body, OVERHEAD);
  return out;
}

/** The message, or null if the box was changed. */
export function open(key, nonce24, box) {
  if (box.length < OVERHEAD) return null;
  const body = box.subarray(OVERHEAD);
  const stream = xsalsaStream(key, nonce24, 32 + body.length);
  if (!same(poly1305(stream.subarray(0, 32), body), box.subarray(0, OVERHEAD))) return null;
  return body.map((b, i) => b ^ stream[32 + i]);
}

// ---- file contents ----
function bump(nonce) {
  for (let i = 0; i < nonce.length; i++) { nonce[i] = (nonce[i] + 1) & 255; if (nonce[i] !== 0) break; }
}

/** Encrypt a file's bytes in rclone's format. `nonce` is random unless a test fixes it. */
export function encryptFile(keys, plain, nonce = crypto.getRandomValues(new Uint8Array(24))) {
  const blocks = Math.ceil(plain.length / BLOCK);
  const out = new Uint8Array(32 + plain.length + blocks * OVERHEAD);
  out.set(MAGIC); out.set(nonce, 8);
  const counter = nonce.slice();
  let at = 32;
  for (let i = 0; i < plain.length; i += BLOCK) {
    const sealed = seal(keys.data, counter, plain.subarray(i, i + BLOCK));
    out.set(sealed, at); at += sealed.length;
    bump(counter);
  }
  return out;
}

/** The file's bytes, or null if it is not an rclone crypt file or any block was changed. */
export function decryptFile(keys, cipher) {
  if (cipher.length < 32 || !same(cipher.subarray(0, 8), MAGIC)) return null;
  const counter = cipher.slice(8, 32);
  const pieces = [];
  for (let i = 32; i < cipher.length; i += BLOCK + OVERHEAD) {
    const plain = open(keys.data, counter, cipher.subarray(i, i + BLOCK + OVERHEAD));
    if (!plain) return null;
    pieces.push(plain);
    bump(counter);
  }
  const out = new Uint8Array(pieces.reduce((n, p) => n + p.length, 0));
  pieces.reduce((at, p) => { out.set(p, at); return at + p.length; }, 0);
  return out;
}

// ---- AES-256 (both directions; names are short) ----
const SBOX = new Uint8Array(256);
const INV = new Uint8Array(256);
{
  let p = 1; let q = 1;
  do {
    p = p ^ ((p << 1) & 255) ^ (p & 0x80 ? 0x1b : 0);
    q ^= q << 1; q ^= q << 2; q ^= q << 4; q &= 255; if (q & 0x80) q ^= 0x09;
    const x = q ^ ((q << 1) | (q >> 7)) & 255 ^ ((q << 2) | (q >> 6)) & 255 ^ ((q << 3) | (q >> 5)) & 255 ^ ((q << 4) | (q >> 4)) & 255;
    SBOX[p] = (x ^ 0x63) & 255;
  } while (p !== 1);
  SBOX[0] = 0x63;
  SBOX.forEach((v, i) => { INV[v] = i; });
}
const xt = (b) => ((b << 1) ^ (b & 0x80 ? 0x1b : 0)) & 255;
const mul = (a, b) => { let r = 0; for (; b; b >>= 1, a = xt(a)) if (b & 1) r ^= a; return r; };

function expand(key) {
  const w = [...Array(60)];
  for (let i = 0; i < 8; i++) w[i] = key.slice(i * 4, i * 4 + 4);
  for (let i = 8, rcon = 1; i < 60; i++) {
    let t = w[i - 1].slice();
    if (i % 8 === 0) { t = [SBOX[t[1]] ^ rcon, SBOX[t[2]], SBOX[t[3]], SBOX[t[0]]]; rcon = xt(rcon); } else if (i % 8 === 4) t = t.map((b) => SBOX[b]);
    w[i] = w[i - 8].map((b, j) => b ^ t[j]);
  }
  return [...Array(15)].map((_, r) => Uint8Array.from([...w[4 * r], ...w[4 * r + 1], ...w[4 * r + 2], ...w[4 * r + 3]]));
}

const addKey = (s, k) => s.forEach((_, i) => { s[i] ^= k[i]; });
function aes(keys, block, decrypt) {
  const s = block.slice();
  const shift = (inv) => {
    const t = s.slice();
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) s[((inv ? c + r : c - r + 4) % 4) * 4 + r] = t[c * 4 + r];
  };
  const sub = (box) => s.forEach((v, i) => { s[i] = box[v]; });
  const mix = (m) => {
    for (let c = 0; c < 4; c++) {
      const col = s.slice(c * 4, c * 4 + 4);
      for (let r = 0; r < 4; r++) s[c * 4 + r] = m.reduce((acc, f, j) => acc ^ mul(col[(r + j) % 4], f), 0);
    }
  };
  if (!decrypt) {
    addKey(s, keys[0]);
    for (let r = 1; r < 14; r++) { sub(SBOX); shift(false); mix([2, 3, 1, 1]); addKey(s, keys[r]); }
    sub(SBOX); shift(false); addKey(s, keys[14]);
  } else {
    addKey(s, keys[14]);
    for (let r = 13; r > 0; r--) { shift(true); sub(INV); addKey(s, keys[r]); mix([14, 11, 13, 9]); }
    shift(true); sub(INV); addKey(s, keys[0]);
  }
  return s;
}

// ---- EME wide-block mode (as rclone uses for names) ----
const xor16 = (a, b) => a.map((v, i) => v ^ b[i]);
function twice(block) {
  const out = new Uint8Array(16);
  out[0] = (block[0] << 1) & 255; if (block[15] & 0x80) out[0] ^= 135;
  for (let i = 1; i < 16; i++) out[i] = ((block[i] << 1) & 255) | (block[i - 1] >> 7);
  return out;
}

export function eme(key, tweak, data, decrypt) {
  const ks = expand(key);
  const m = data.length / 16;
  const L = [];
  let li = Uint8Array.from(aes(ks, new Uint8Array(16), false));
  for (let i = 0; i < m; i++) { li = twice(li); L.push(li); }
  const C = new Uint8Array(data.length);
  for (let j = 0; j < m; j++) C.set(aes(ks, xor16(data.subarray(j * 16, j * 16 + 16), L[j]), decrypt), j * 16);
  let mp = xor16(C.subarray(0, 16), tweak);
  for (let j = 1; j < m; j++) mp = xor16(mp, C.subarray(j * 16, j * 16 + 16));
  const mc = Uint8Array.from(aes(ks, mp, decrypt));
  let big = xor16(mp, mc);
  for (let j = 1; j < m; j++) { big = twice(big); C.set(xor16(C.subarray(j * 16, j * 16 + 16), big), j * 16); }
  let first = xor16(mc, tweak);
  for (let j = 1; j < m; j++) first = xor16(first, C.subarray(j * 16, j * 16 + 16));
  C.set(first, 0);
  for (let j = 0; j < m; j++) C.set(xor16(aes(ks, C.subarray(j * 16, j * 16 + 16), decrypt), L[j]), j * 16);
  return C;
}

// ---- file names ----
const ALPHABET = '0123456789abcdefghijklmnopqrstuv';
const base32 = (bytes) => {
  let bits = 0; let value = 0; let out = '';
  for (const b of bytes) { value = (value << 8) | b; bits += 8; while (bits >= 5) { out += ALPHABET[(value >>> (bits - 5)) & 31]; bits -= 5; } }
  return bits ? out + ALPHABET[(value << (5 - bits)) & 31] : out;
};
const unbase32 = (text) => {
  const out = []; let bits = 0; let value = 0;
  for (const ch of text) {
    const v = ALPHABET.indexOf(ch);
    if (v < 0) return null;
    value = (value << 5) | v; bits += 5;
    if (bits >= 8) { out.push((value >>> (bits - 8)) & 255); bits -= 8; }
  }
  return Uint8Array.from(out);
};

function encryptSegment(keys, name) {
  if (name === '') return '';
  const raw = new TextEncoder().encode(name);
  const pad = 16 - (raw.length % 16);
  const padded = new Uint8Array(raw.length + pad).fill(pad);
  padded.set(raw);
  return base32(eme(keys.name, keys.tweak, padded, false));
}
function decryptSegment(keys, text) {
  const cipher = unbase32(text);
  if (!cipher || cipher.length === 0 || cipher.length % 16 !== 0) return null;
  const plain = eme(keys.name, keys.tweak, cipher, true);
  const pad = plain[plain.length - 1];
  if (pad < 1 || pad > 16 || plain.slice(-pad).some((b) => b !== pad)) return null;
  return new TextDecoder().decode(plain.slice(0, -pad));
}

/** `a/b/c.html` as it is stored: every segment encrypted. */
export const encryptPath = (keys, path) => path.split('/').map((p) => encryptSegment(keys, p)).join('/');

/** The original path, or null if it is not one of ours. */
export function decryptPath(keys, stored) {
  const plain = stored.split('/').map((p) => decryptSegment(keys, p));
  return plain.includes(null) ? null : plain.join('/');
}
