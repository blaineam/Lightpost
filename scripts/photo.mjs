// Reads a picture's size and removes the hidden details cameras add (place,
// time, device). The editor does this by redrawing photos; the command line has
// no canvas, so it cuts those blocks out of the file instead.

const text = (bytes, at, length) => String.fromCharCode(...bytes.subarray(at, at + length));
const join = (parts) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
};

/** Which way up the camera says a JPEG goes (1 to 8). */
function orientationOf(segment) {
  // "Exif\0\0", then a TIFF header and its first directory.
  if (text(segment, 4, 4) !== 'Exif') return 1;
  const view = new DataView(segment.buffer, segment.byteOffset + 10, segment.byteLength - 10);
  const little = view.getUint16(0) === 0x4949;
  const directory = view.getUint32(4, little);
  const count = view.getUint16(directory, little);
  for (let i = 0; i < count; i += 1) {
    const entry = directory + 2 + i * 12;
    if (view.getUint16(entry, little) === 0x0112) return view.getUint16(entry + 8, little);
  }
  return 1;
}

/** The smallest possible note that says only which way up the picture goes. */
function orientationSegment(value) {
  return new Uint8Array([
    0xff, 0xe1, 0, 34, 0x45, 0x78, 0x69, 0x66, 0, 0,
    0x4d, 0x4d, 0, 42, 0, 0, 0, 8,
    0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, value, 0, 0, 0, 0, 0, 0,
  ]);
}

function jpeg(bytes) {
  const keep = [bytes.subarray(0, 2)];
  let at = 2;
  let width = 0;
  let height = 0;
  let turn = 1;
  while (at + 4 <= bytes.length) {
    if (bytes[at] !== 0xff) throw new Error('This JPEG is damaged.');
    const marker = bytes[at + 1];
    // The picture itself starts here; everything after is kept as it is.
    if (marker === 0xda) break;
    const length = (bytes[at + 2] << 8) + bytes[at + 3] + 2;
    const segment = bytes.subarray(at, at + length);
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      height = (segment[5] << 8) + segment[6];
      width = (segment[7] << 8) + segment[8];
    }
    if (marker === 0xe1) turn = Math.max(turn, orientationOf(segment));
    // Application blocks and comments carry the private details. The first one
    // (JFIF) and the colour profile are needed to show the picture properly.
    const drop = marker === 0xfe || (marker >= 0xe1 && marker <= 0xef && !(marker === 0xe2 && text(segment, 4, 11) === 'ICC_PROFILE') && marker !== 0xee);
    if (!drop) keep.push(segment);
    at += length;
  }
  if (turn > 1 && turn <= 8) keep.splice(1, 0, orientationSegment(turn));
  keep.push(bytes.subarray(at));
  const sideways = turn >= 5 && turn <= 8;
  return { ext: 'jpg', type: 'image/jpeg', width: sideways ? height : width, height: sideways ? width : height, bytes: join(keep) };
}

function png(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const keep = [bytes.subarray(0, 8)];
  let at = 8;
  while (at + 12 <= bytes.length) {
    const length = view.getUint32(at) + 12;
    if (!['eXIf', 'tEXt', 'zTXt', 'iTXt', 'tIME'].includes(text(bytes, at + 4, 4))) keep.push(bytes.subarray(at, at + length));
    at += length;
  }
  return { ext: 'png', type: 'image/png', width: view.getUint32(16), height: view.getUint32(20), bytes: join(keep) };
}

function webp(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const keep = [];
  let at = 12;
  let width = 0;
  let height = 0;
  const three = (i) => bytes[i] + (bytes[i + 1] << 8) + (bytes[i + 2] << 16);
  while (at + 8 <= bytes.length) {
    const name = text(bytes, at, 4);
    const size = view.getUint32(at + 4, true);
    const length = 8 + size + (size % 2);
    if (name === 'VP8X') {
      width = three(at + 12) + 1;
      height = three(at + 15) + 1;
    } else if (name === 'VP8 ' && !width) {
      width = view.getUint16(at + 14, true) & 0x3fff;
      height = view.getUint16(at + 16, true) & 0x3fff;
    } else if (name === 'VP8L' && !width) {
      const bits = view.getUint32(at + 9, true);
      width = (bits & 0x3fff) + 1;
      height = ((bits >>> 14) & 0x3fff) + 1;
    }
    if (name !== 'EXIF' && name !== 'XMP ') {
      const chunk = bytes.slice(at, at + length);
      // Clear the flags that promised the blocks just removed.
      if (name === 'VP8X') chunk[8] &= ~0x0c;
      keep.push(chunk);
    }
    at += length;
  }
  const body = join(keep);
  const head = new Uint8Array(bytes.subarray(0, 12));
  new DataView(head.buffer).setUint32(4, body.length + 4, true);
  return { ext: 'webp', type: 'image/webp', width, height, bytes: join([head, body]) };
}

/**
 * @param {Uint8Array} bytes a JPEG, PNG or WebP file
 * @returns {{ext: string, type: string, width: number, height: number, bytes: Uint8Array}}
 */
export function cleanPhoto(bytes) {
  if (bytes[0] === 0xff && bytes[1] === 0xd8) return jpeg(bytes);
  if (text(bytes, 1, 3) === 'PNG') return png(bytes);
  if (text(bytes, 0, 4) === 'RIFF' && text(bytes, 8, 4) === 'WEBP') return webp(bytes);
  throw new Error('Use a JPEG, PNG or WebP picture. Add other kinds in the editor (npm start).');
}
