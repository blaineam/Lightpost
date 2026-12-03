// Watermarks for the web copy of a photo, and the size presets photos use.
//
// Everything here is plain arithmetic and drawing calls, so it runs the same
// in the editor (on a real canvas) and in tests (on a recording stand-in).
// A watermark only changes the copy visitors see. The untouched original is
// kept on the owner's device, and can be sold as an encrypted download.

export const MODES = ['off', 'text', 'image'];
export const POSITIONS = ['tl', 'tc', 'tr', 'ml', 'mc', 'mr', 'bl', 'bc', 'br', 'tile'];
export const FONTS = {
  sans: 'system-ui, "Helvetica Neue", Arial, sans-serif',
  serif: 'Georgia, "Times New Roman", serif',
  script: '"Snell Roundhand", "Brush Script MT", "Segoe Script", cursive',
  mono: 'ui-monospace, Menlo, Consolas, monospace',
};
export const INKS = ['auto', 'white', 'black'];

/** How big and how compressed the web copies are. */
export const PRESETS = {
  standard: { width: 2400, quality: 0.82 },
  small: { width: 1600, quality: 0.76 },
  tiny: { width: 960, quality: 0.7 },
  large: { width: 4000, quality: 0.88 },
};

/** The largest size the kept original is stored at, for re-marking later. */
export const SOURCE_WIDTH = 4000;

export const DEFAULT_MARK = { mode: 'text', text: '', font: 'sans', size: 5, position: 'br', opacity: 60, ink: 'auto', logo: '', logoSize: 20, tilt: true };

const clamp = (value, low, high, fallback) => {
  const n = Number(value);
  return Number.isFinite(n) ? Math.min(high, Math.max(low, Math.round(n))) : fallback;
};
const pick = (value, list, fallback) => (list.includes(value) ? value : fallback);

/** A tidy watermark setting, or null when there is nothing to draw. */
export function cleanMark(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const mode = pick(r.mode, MODES, 'off');
  if (mode === 'off') return null;
  const text = typeof r.text === 'string' ? r.text.trim().slice(0, 80) : '';
  const logo = typeof r.logo === 'string' && /^[\w-]{1,64}$/.test(r.logo) ? r.logo : '';
  if (mode === 'text' && !text) return null;
  if (mode === 'image' && !logo) return null;
  return {
    mode,
    text,
    font: pick(r.font, Object.keys(FONTS), DEFAULT_MARK.font),
    size: clamp(r.size, 1, 20, DEFAULT_MARK.size),
    position: pick(r.position, POSITIONS, DEFAULT_MARK.position),
    opacity: clamp(r.opacity, 10, 100, DEFAULT_MARK.opacity),
    ink: pick(r.ink, INKS, DEFAULT_MARK.ink),
    logo,
    logoSize: clamp(r.logoSize, 5, 80, DEFAULT_MARK.logoSize),
    tilt: r.tilt !== false,
  };
}

export const presetOf = (name) => PRESETS[name] ?? PRESETS.standard;

/** Top-left corner for a box of the given size in the chosen spot. */
export function place(position, width, height, boxWidth, boxHeight, margin) {
  const col = position[1] ?? 'r';
  const row = position[0] ?? 'b';
  const x = col === 'l' ? margin : col === 'c' ? (width - boxWidth) / 2 : width - boxWidth - margin;
  const y = row === 't' ? margin : row === 'm' ? (height - boxHeight) / 2 : height - boxHeight - margin;
  return { x: Math.max(0, x), y: Math.max(0, y) };
}

/** Black or white, whichever reads better on the pixels beneath. */
export function inkFor(pixels) {
  let total = 0;
  let count = 0;
  for (let i = 0; i < pixels.length; i += 4) {
    total += 0.2126 * pixels[i] + 0.7152 * pixels[i + 1] + 0.0722 * pixels[i + 2];
    count++;
  }
  return count && total / count > 150 ? 'black' : 'white';
}

const HALO = { white: 'rgba(0,0,0,0.65)', black: 'rgba(255,255,255,0.65)' };

/** Where the tiles go: a diagonal grid that covers the whole picture. */
export function tiles(width, height, stepX, stepY) {
  const out = [];
  const reach = Math.hypot(width, height);
  for (let y = -reach; y <= reach; y += stepY) {
    for (let x = -reach; x <= reach; x += stepX) out.push([x, y]);
  }
  return out;
}

/**
 * Draw a watermark over a picture already on the canvas.
 * @param ctx  a 2D canvas context
 * @param logo a decoded image, for picture watermarks
 */
export function paintMark(ctx, width, height, mark, logo = null) {
  const m = cleanMark(mark);
  if (!m) return false;
  const margin = Math.round(width * 0.025);
  ctx.save();
  ctx.globalAlpha = m.opacity / 100;
  if (m.mode === 'image') {
    if (!logo) {
      ctx.restore();
      return false;
    }
    const w = Math.max(8, Math.round((width * m.logoSize) / 100));
    const h = Math.max(1, Math.round((w * logo.height) / logo.width));
    if (m.position === 'tile') {
      ctx.translate(width / 2, height / 2);
      if (m.tilt) ctx.rotate(-Math.PI / 6);
      ctx.translate(-width / 2, -height / 2);
      for (const [x, y] of tiles(width, height, w * 2.2, h * 3)) ctx.drawImage(logo, x + width / 2, y + height / 2, w, h);
    } else {
      const at = place(m.position, width, height, w, h, margin);
      ctx.drawImage(logo, at.x, at.y, w, h);
    }
    ctx.restore();
    return true;
  }
  const px = Math.max(10, Math.round((width * m.size) / 100));
  ctx.font = `600 ${px}px ${FONTS[m.font]}`;
  ctx.textBaseline = 'top';
  const boxWidth = Math.ceil(ctx.measureText(m.text).width);
  const draw = (ink, x, y) => {
    ctx.fillStyle = ink === 'black' ? '#111111' : '#ffffff';
    ctx.strokeStyle = HALO[ink];
    ctx.lineWidth = Math.max(2, px / 8);
    ctx.lineJoin = 'round';
    ctx.strokeText(m.text, x, y);
    ctx.fillText(m.text, x, y);
  };
  if (m.position === 'tile') {
    ctx.translate(width / 2, height / 2);
    if (m.tilt) ctx.rotate(-Math.PI / 6);
    for (const [x, y] of tiles(width, height, boxWidth * 1.6, px * 4)) draw(m.ink === 'black' ? 'black' : 'white', x - boxWidth / 2, y);
  } else {
    const at = place(m.position, width, height, boxWidth, px, margin);
    const ink = m.ink === 'auto'
      ? inkFor(ctx.getImageData(Math.floor(at.x), Math.floor(at.y), Math.max(1, boxWidth), px).data)
      : m.ink;
    draw(ink, at.x, at.y);
  }
  ctx.restore();
  return true;
}
