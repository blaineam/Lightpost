// Generated artwork. Wherever a design wants a picture and none has been added,
// we compose one from the brand colours, seeded by the site's name: every site
// gets its own, it never changes between builds, and nothing is downloaded.
// Text is never placed directly on it without the photo scrim.

import { mix } from './color.js';

export function seededRandom(text) {
  let h = 1779033703 ^ text.length;
  for (let i = 0; i < text.length; i++) {
    h = Math.imul(h ^ text.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  return () => {
    h = Math.imul(h ^ (h >>> 16), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  };
}

const n = (value) => Math.round(value * 10) / 10;

/** A soft closed curve around (x, y). */
function blob(random, x, y, radius, points = 7) {
  const ring = Array.from({ length: points }, (_, i) => {
    const angle = (i / points) * Math.PI * 2;
    const r = radius * (0.72 + random() * 0.5);
    return [x + Math.cos(angle) * r, y + Math.sin(angle) * r];
  });
  const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const start = mid(ring[points - 1], ring[0]);
  return `M${n(start[0])} ${n(start[1])}${ring.map((p, i) => {
    const next = mid(p, ring[(i + 1) % points]);
    return `Q${n(p[0])} ${n(p[1])} ${n(next[0])} ${n(next[1])}`;
  }).join('')}Z`;
}

const circle = (x, y, r, fill, extra = '') => `<circle cx="${n(x)}" cy="${n(y)}" r="${n(r)}" fill="${fill}"${extra}/>`;
const rect = (x, y, w, h, fill, extra = '') => `<rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" fill="${fill}"${extra}/>`;

const SCENES = {
  orbs({ random, c, id }) {
    const wash = `<linearGradient id="${id}-base" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${c.deep}"/><stop offset="1" stop-color="${c.a}"/></linearGradient>${rect(0, 0, 800, 1000, `url(#${id}-base)`)}`;
    const orbs = Array.from({ length: 6 }, (_, i) => {
      const color = [c.a, c.b, c.mix, c.a, c.pale, c.b][i];
      const gradient = `${id}-o${i}`;
      const r = 150 + random() * 260;
      return `<radialGradient id="${gradient}" cx="35%" cy="30%" r="75%"><stop offset="0" stop-color="${mix(color, '#ffffff', 0.45)}"/><stop offset=".55" stop-color="${color}"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></radialGradient>${circle(100 + random() * 600, 100 + random() * 800, r, `url(#${gradient})`, ' opacity=".92"')}`;
    }).join('');
    const rings = Array.from({ length: 3 }, (_, i) => circle(400 + (random() - 0.5) * 200, 500 + (random() - 0.5) * 300, 170 + i * 95, 'none', ` stroke="${c.light}" stroke-opacity=".35" stroke-width="1.5"`)).join('');
    return wash + orbs + rings;
  },
  arches({ random, c }) {
    const colors = [c.a, c.pale, c.b, c.mix, c.light];
    const arch = (x, width, top, color) => `<path d="M${n(x)} 1000V${n(top + width / 2)}A${n(width / 2)} ${n(width / 2)} 0 0 1 ${n(x + width)} ${n(top + width / 2)}V1000Z" fill="${color}"/>`;
    const nest = Array.from({ length: 4 }, (_, i) => arch(130 + i * 62, 540 - i * 124, 190 + i * 105, colors[i])).join('');
    return `${arch(-90, 300, 420 + random() * 160, c.pale)}${arch(590, 330, 330 + random() * 200, c.mix)}${nest}${circle(150 + random() * 480, 130 + random() * 70, 46 + random() * 22, c.b)}`;
  },
  sun({ random, c, id }) {
    const horizon = 600 + random() * 80;
    const cx = 300 + random() * 200;
    const hills = [0, 1, 2].map((i) => {
      const y = horizon + i * 105;
      return `<path d="M0 ${n(y + random() * 50)}C${n(180 + random() * 90)} ${n(y - 100 - random() * 60)} ${n(430 + random() * 90)} ${n(y + 90)} 800 ${n(y - random() * 70)}V1000H0Z" fill="${[c.mix, c.a, c.deep][i]}"/>`;
    }).join('');
    const rays = Array.from({ length: 4 }, (_, i) => circle(cx, horizon - 190, 190 + i * 62, 'none', ` stroke="${c.b}" stroke-opacity="${n(0.6 - i * 0.13)}" stroke-width="3"`)).join('');
    return `<linearGradient id="${id}-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${c.pale}"/><stop offset="1" stop-color="${c.light}"/></linearGradient>${rect(0, 0, 800, 1000, `url(#${id}-sky)`)}${rays}${circle(cx, horizon - 190, 150, c.b)}${hills}`;
  },
  waves({ random, c }) {
    const colors = [c.pale, mix(c.pale, c.a, 0.45), c.mix, c.b, c.a, c.deep];
    return colors.map((color, i) => {
      const y = 170 + i * 135;
      const lift = 70 + random() * 90;
      return `<path d="M0 ${n(y)}C${n(150 + random() * 100)} ${n(y - lift)} ${n(300 + random() * 100)} ${n(y + lift)} 520 ${n(y + (random() - 0.5) * 80)}S800 ${n(y - lift)} 800 ${n(y - random() * 40)}V1000H0Z" fill="${color}"/>`;
    }).join('') + circle(560 + random() * 120, 110, 56, c.b);
  },
  blobs({ random, c }) {
    const shapes = [[c.pale, 400, 480, 390], [c.a, 250 + random() * 100, 330, 215], [c.b, 540, 640 + random() * 80, 225], [c.mix, 600, 240, 120], [c.light, 230, 760, 110]]
      .map(([color, x, y, r]) => `<path d="${blob(random, x, y, r)}" fill="${color}"/>`).join('');
    const dots = Array.from({ length: 14 }, () => circle(60 + random() * 680, 60 + random() * 880, 5 + random() * 9, random() > 0.5 ? c.deep : c.a)).join('');
    return shapes + dots;
  },
  blocks({ random, c }) {
    const out = [];
    const colors = [c.a, c.b, c.deep, c.light, c.mix];
    for (let row = 0; row < 5; row++) {
      for (let col = 0; col < 4; col++) {
        const x = col * 200;
        const y = row * 200;
        const color = colors[Math.floor(random() * colors.length)];
        const other = colors[(colors.indexOf(color) + 1 + Math.floor(random() * 3)) % colors.length];
        out.push(rect(x, y, 200, 200, other));
        const kind = Math.floor(random() * 5);
        if (kind === 0) out.push(circle(x + 100, y + 100, 100, color));
        else if (kind === 1) out.push(`<path d="M${x} ${y}A200 200 0 0 1 ${x + 200} ${y + 200}H${x}Z" fill="${color}"/>`);
        else if (kind === 2) out.push(`<path d="M${x} ${y + 200}L${x + 200} ${y}V${y + 200}Z" fill="${color}"/>`);
        else if (kind === 3) out.push(`<path d="M${x} ${y + 100}A100 100 0 0 1 ${x + 200} ${y + 100}Z" fill="${color}"/>`);
        else out.push(...[0, 1, 2, 3].map((i) => rect(x, y + i * 50 + 12, 200, 24, color)));
      }
    }
    return out.join('');
  },
  grid({ random, c }) {
    const lines = [];
    for (let i = 1; i < 16; i++) lines.push(rect(i * 50, 0, 1, 1000, c.mix, ' opacity=".45"'));
    for (let i = 1; i < 20; i++) lines.push(rect(0, i * 50, 800, 1, c.mix, ' opacity=".45"'));
    const tiles = Array.from({ length: 16 }, () => {
      const w = 50 * (1 + Math.floor(random() * 4));
      const h = 50 * (1 + Math.floor(random() * 2));
      return rect(50 * Math.floor(random() * 13), 50 * Math.floor(random() * 18), w, h, [c.a, c.b, c.deep, c.mix][Math.floor(random() * 4)]);
    }).join('');
    return lines.join('') + tiles + circle(400, 500, 150, 'none', ` stroke="${c.a}" stroke-width="3" stroke-dasharray="6 12"`);
  },
};

export const ART_STYLES = Object.keys(SCENES);

/**
 * @param {object} options
 * @param {string} options.seed
 * @param {string} options.style
 * @param {{primary: string, accent: string}} options.colors
 * @param {string} options.background page colour of the current scheme
 * @param {string} options.id unique prefix for gradient ids
 */
export function artwork({ seed, style, colors, background, id, cls = 'art' }) {
  const random = seededRandom(`${seed}|${style}`);
  const c = {
    a: colors.primary,
    b: colors.accent,
    mix: mix(colors.primary, colors.accent, 0.5),
    pale: mix(background, colors.accent, 0.22),
    light: mix(background, colors.primary, 0.1),
    deep: mix(colors.primary, '#000000', 0.45),
  };
  const scene = (SCENES[style] ?? SCENES.orbs)({ random, c, id });
  return `<svg class="${cls}" viewBox="0 0 800 1000" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">${rect(0, 0, 800, 1000, c.light)}${scene}</svg>`;
}
