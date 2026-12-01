// Scanners skip text they cannot judge, including text the same colour as what
// is behind it. This compares each run of words with the first solid colour
// behind it.
export const faintText = (page) =>
  page.evaluate(() => {
    const canvas = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    const rgba = (colour) => {
      canvas.clearRect(0, 0, 1, 1);
      canvas.fillStyle = colour;
      canvas.fillRect(0, 0, 1, 1);
      return canvas.getImageData(0, 0, 1, 1).data;
    };
    const light = ([r, g, b]) => {
      const f = (v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4);
      return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
    };
    const found = [];
    for (const el of document.querySelectorAll('body *')) {
      const words = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.nodeValue.trim()).join('');
      if (!words || el.closest('.sr-only, .skip, .has-bg, .site-header--clear.is-over:not(.is-stuck), .hp, [aria-hidden="true"], svg, .hero--glass, details:not([open]) > nav, noscript')) continue;
      const style = getComputedStyle(el);
      const box = el.getBoundingClientRect();
      if (!box.width || !box.height || style.visibility === 'hidden') continue;
      // Gradient lettering is painted by its background and checked elsewhere.
      if (style.backgroundClip === 'text' || style.webkitBackgroundClip === 'text') continue;
      let ground = null;
      for (let at = el; at && !ground; at = at.parentElement) {
        const colour = rgba(getComputedStyle(at).backgroundColor);
        if (colour[3] > 250) ground = colour;
      }
      if (!ground) ground = rgba(getComputedStyle(document.body).backgroundColor);
      const [a, b] = [light(rgba(style.color)), light(ground)].sort((x, y) => y - x);
      const ratio = (a + 0.05) / (b + 0.05);
      if (ratio < 3) found.push(`${el.tagName}.${el.getAttribute('class') ?? ''} "${words.slice(0, 24)}" ${ratio.toFixed(2)}`);
    }
    return [...new Set(found)].slice(0, 6);
  });
