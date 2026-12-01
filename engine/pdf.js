// A very small PDF writer for print work: pages of JPEG images placed at exact
// sizes, with trim and bleed boxes. Units are points (72 per inch).

const encoder = new TextEncoder();
const num = (value) => String(Math.round(value * 1000) / 1000);

/**
 * @param {object} input
 * @param {{jpeg: Uint8Array, width: number, height: number}[]} input.images pixel sizes
 * @param {{width: number, height: number, bleed?: number,
 *   place: {image: number, x: number, y: number, width: number, height: number}[],
 *   marks?: [number, number, number, number][]}[]} input.pages
 *   `x`/`y` measure from the top left; `bleed` is the margin outside the trim.
 */
export function createPdf({ images, pages }) {
  const objects = [];
  const add = (body) => objects.push(body);
  add('<< /Type /Catalog /Pages 2 0 R >>');
  add(null); // the page tree, filled in below

  const imageIds = images.map((image) => {
    add([`<< /Type /XObject /Subtype /Image /Width ${image.width} /Height ${image.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${image.jpeg.length} >>\nstream\n`, image.jpeg, '\nendstream']);
    return objects.length;
  });

  const pageIds = pages.map((page) => {
    const draw = page.place
      .map((p) => `q ${num(p.width)} 0 0 ${num(p.height)} ${num(p.x)} ${num(page.height - p.y - p.height)} cm /I${p.image} Do Q`)
      .join('\n');
    const marks = (page.marks ?? [])
      .map(([x1, y1, x2, y2]) => `${num(x1)} ${num(page.height - y1)} m ${num(x2)} ${num(page.height - y2)} l S`)
      .join('\n');
    const content = `${draw}${marks ? `\n0.25 w 0 0 0 RG\n${marks}` : ''}\n`;
    add(`<< /Length ${encoder.encode(content).length} >>\nstream\n${content}endstream`);
    const contentId = objects.length;
    const used = [...new Set(page.place.map((p) => p.image))].map((i) => `/I${i} ${imageIds[i]} 0 R`).join(' ');
    const box = `[0 0 ${num(page.width)} ${num(page.height)}]`;
    const trim = page.bleed ? ` /BleedBox ${box} /TrimBox [${num(page.bleed)} ${num(page.bleed)} ${num(page.width - page.bleed)} ${num(page.height - page.bleed)}]` : '';
    add(`<< /Type /Page /Parent 2 0 R /MediaBox ${box}${trim} /Resources << /XObject << ${used} >> >> /Contents ${contentId} 0 R >>`);
    return objects.length;
  });
  objects[1] = `<< /Type /Pages /Count ${pageIds.length} /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] >>`;

  const chunks = [];
  let length = 0;
  const write = (part) => {
    const bytes = typeof part === 'string' ? encoder.encode(part) : part;
    chunks.push(bytes);
    length += bytes.length;
  };
  write('%PDF-1.4\n');
  write(Uint8Array.of(0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a));
  const offsets = objects.map((body, i) => {
    const at = length;
    write(`${i + 1} 0 obj\n`);
    for (const part of [body].flat()) write(part);
    write('\nendobj\n');
    return at;
  });
  const xref = length;
  write(`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`);
  write(`trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);

  const out = new Uint8Array(length);
  let at = 0;
  for (const chunk of chunks) {
    out.set(chunk, at);
    at += chunk.length;
  }
  return out;
}
