// Turning whatever someone drops in into web-ready files: right-sized, modern
// formats, stripped of camera metadata (including GPS location).

import { rgbToHex } from '../../engine/color.js';
import { shortHash } from '../../engine/build.js';
import { unlocker } from '../../engine/lock.js';
import { newId } from '../../engine/model.js';
import { slugify } from '../../engine/safe.js';

export const IMAGE_WIDTHS = [480, 960, 1600, 2400];
export const MAX_FILE = 25 * 1024 * 1024;

const OTHER_TYPES = {
  mp4: ['video', 'video/mp4'], webm: ['video', 'video/webm'],
  mp3: ['audio', 'audio/mpeg'], m4a: ['audio', 'audio/mp4'], ogg: ['audio', 'audio/ogg'], wav: ['audio', 'audio/wav'],
  woff2: ['font', 'font/woff2'], woff: ['font', 'font/woff'], ttf: ['font', 'font/ttf'], otf: ['font', 'font/otf'],
  pdf: ['file', 'application/pdf'],
};
const EXTENSIONS = { 'image/webp': 'webp', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/gif': 'gif' };

export const ACCEPT = {
  image: 'image/jpeg,image/png,image/webp,image/gif,image/svg+xml,image/avif,image/heic,image/heif',
  video: '.mp4,.webm',
  audio: '.mp3,.m4a,.ogg,.wav',
  font: '.woff2,.woff,.ttf,.otf',
  file: '.pdf',
};

const extensionOf = (name) => /\.([a-z0-9]+)$/i.exec(name)?.[1]?.toLowerCase() ?? '';

export function planWidths(width) {
  const out = IMAGE_WIDTHS.filter((w) => w < width * 0.9);
  out.push(Math.min(width, IMAGE_WIDTHS.at(-1)));
  return [...new Set(out)];
}

/**
 * The distinct colours that make up the visible part of a picture, and whether
 * it has see-through areas. Every significant colour is kept: an average would
 * let a big bright shape hide that the lettering beside it is black.
 */
export function analysePixels(pixels) {
  const buckets = new Map();
  let solid = 0;
  let clear = 0;
  for (let i = 0; i < pixels.length; i += 4) {
    // Half-transparent edge pixels would only blur the answer.
    if (pixels[i + 3] < 150) {
      clear++;
      continue;
    }
    solid++;
    const key = `${pixels[i] >> 6},${pixels[i + 1] >> 6},${pixels[i + 2] >> 6}`;
    const bucket = buckets.get(key) ?? [0, 0, 0, 0];
    bucket[0]++;
    for (let c = 0; c < 3; c++) bucket[c + 1] += pixels[i + c];
    buckets.set(key, bucket);
  }
  const inks = [...buckets.values()]
    .filter(([n]) => n >= solid * 0.04)
    .sort((a, b) => b[0] - a[0])
    .slice(0, 6)
    .map(([n, r, g, b]) => rgbToHex([r / n, g / n, b / n]));
  return { transparent: clear > pixels.length / 4 / 100, inks };
}

/** Pick brand colour suggestions out of a logo. */
export function suggestColors(pixels, count = 4) {
  const buckets = new Map();
  for (let i = 0; i < pixels.length; i += 4) {
    if (pixels[i + 3] < 200) continue;
    const [r, g, b] = [pixels[i], pixels[i + 1], pixels[i + 2]];
    const chroma = Math.max(r, g, b) - Math.min(r, g, b);
    // Whites, blacks and greys make poor brand colours.
    if (chroma < 28) continue;
    const key = `${r >> 5},${g >> 5},${b >> 5}`;
    const bucket = buckets.get(key) ?? { n: 0, r: 0, g: 0, b: 0, score: 0 };
    bucket.n++;
    bucket.r += r;
    bucket.g += g;
    bucket.b += b;
    bucket.score += 1 + chroma / 255;
    buckets.set(key, bucket);
  }
  const chosen = [];
  for (const x of [...buckets.values()].sort((a, b) => b.score - a.score)) {
    const rgb = [x.r / x.n, x.g / x.n, x.b / x.n];
    if (chosen.every((c) => Math.hypot(...c.map((v, i) => v - rgb[i])) > 70)) chosen.push(rgb);
    if (chosen.length === count) break;
  }
  return chosen.map(rgbToHex);
}

/**
 * Encrypt a file for sale. Only the ciphertext is returned; the original is
 * never stored.
 */
export async function lockDownload(file, title, sellerKey) {
  if (file.size > MAX_FILE - 1024) throw new Error('Locked downloads can be up to 25 MB.');
  const id = newId('m');
  const salt = unlocker.createSalt();
  const key = await unlocker.productKey(sellerKey, salt, id);
  const sealed = await unlocker.lock(new Uint8Array(await file.arrayBuffer()), { name: file.name, type: file.type || 'application/octet-stream' }, key, id);
  const path = `media/download-${await shortHash(sealed)}.lock`;
  return {
    id,
    key,
    files: new Map([[path, sealed]]),
    entry: { kind: 'locked', name: title, alt: '', decorative: false, width: 0, height: 0, inks: [], salt, files: [{ path, width: 0, type: 'application/octet-stream' }] },
  };
}

/**
 * @param {File} file
 * @param {object} codecs  browser image functions (see codecs.js)
 * @returns {Promise<{id: string, entry: object, files: Map<string, Uint8Array>, colors: string[]}>}
 */
export async function processFile(file, codecs) {
  const ext = extensionOf(file.name);
  const base = slugify(file.name.replace(/\.[a-z0-9]+$/i, ''), 'file')
    .replace(/[^a-z0-9-]/g, '')
    .slice(0, 40)
    .replace(/^-+/, '') || 'file';
  const files = new Map();
  const id = newId('m');
  const name = file.name;
  const store = async (bytes, suffix, extension) => {
    const path = `media/${base}-${await shortHash(bytes)}${suffix}.${extension}`;
    files.set(path, bytes);
    return path;
  };

  if (file.type.startsWith('image/')) {
    let image;
    try {
      image = await codecs.decode(file);
    } catch {
      throw new Error(`This browser cannot open “${name}”. Save it as a JPG or PNG and try again.`);
    }
    // Animated GIFs would be flattened by re-encoding, so keep them whole.
    if (file.type === 'image/gif') {
      if (file.size > MAX_FILE) throw new Error(`“${name}” is larger than 25 MB.`);
      const bytes = new Uint8Array(await file.arrayBuffer());
      const path = await store(bytes, '', 'gif');
      return { id, files, colors: [], entry: { kind: 'image', name, alt: '', decorative: false, width: image.width, height: image.height, inks: [], files: [{ path, width: 0, type: 'image/gif' }] } };
    }
    const vector = file.type === 'image/svg+xml';
    // SVGs are drawn to PNG: an SVG file can carry scripts, a PNG cannot.
    const sourceWidth = vector ? 1200 : image.width;
    const sourceHeight = Math.max(1, Math.round((sourceWidth * image.height) / image.width));
    // Large enough that thin lettering survives the downscale.
    const sample = await codecs.pixels(image, 200, Math.max(1, Math.round((200 * image.height) / image.width)));
    const { transparent, inks } = analysePixels(sample);
    const keepAlpha = transparent || vector;
    const variants = [];
    for (const width of planWidths(sourceWidth)) {
      const height = Math.max(1, Math.round((width * sourceHeight) / sourceWidth));
      let out = await codecs.encode(image, width, height, 'image/webp', 0.82);
      // Safari cannot write WebP and silently returns PNG instead.
      if (out.type !== 'image/webp') out = await codecs.encode(image, width, height, keepAlpha ? 'image/png' : 'image/jpeg', 0.84);
      const path = await store(out.bytes, `-${width}`, EXTENSIONS[out.type] ?? 'png');
      variants.push({ path, width, type: out.type });
    }
    image.close?.();
    const largest = variants.at(-1).width;
    return {
      id,
      files,
      colors: suggestColors(sample),
      entry: {
        kind: 'image', name, alt: '', decorative: false,
        width: largest, height: Math.max(1, Math.round((largest * sourceHeight) / sourceWidth)),
        // Only see-through artwork can clash with the page behind it.
        inks: transparent ? inks : [],
        files: variants,
      },
    };
  }

  if (!Object.hasOwn(OTHER_TYPES, ext)) throw new Error(`“${name}” is not a file type websites can use.`);
  if (file.size > MAX_FILE) throw new Error(`“${name}” is larger than 25 MB. For long videos, upload to YouTube or Vimeo and paste the link.`);
  const [kind, type] = OTHER_TYPES[ext];
  const bytes = new Uint8Array(await file.arrayBuffer());
  const path = await store(bytes, '', ext);
  return { id, files, colors: [], entry: { kind, name, alt: '', decorative: false, width: 0, height: 0, inks: [], files: [{ path, width: 0, type }] } };
}
