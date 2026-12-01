// Branded QR codes that are guaranteed to stay scannable.

import { tr } from '../i18n.js';
import { publicUrl } from '../../../engine/build.js';
import { qrSvg, safeQrColors } from '../../../engine/qr.js';
import { slugify } from '../../../engine/safe.js';
import { campaignUrl } from '../../../engine/toolbox.js';
import { buildPalette, resolveDesign } from '../../../engine/theme.js';
import { toBase64 } from '../github.js';
import { mimeOf } from '../project.js';
import { button, check, field, h, input, select } from '../dom.js';

export function qrTargets(site, liveUrl) {
  const base = publicUrl(site, liveUrl);
  const targets = base ? site.pages.map((p) => [base + (p.slug ? `${p.slug}/` : ''), p.slug ? `My “${p.title}” page` : 'My website']) : [];
  return [...targets, ['custom', 'Something else (any link or text)']];
}

export function qrDefaults(site) {
  const palette = buildPalette(resolveDesign(site));
  const tone = (palette.light ?? palette.dark).plain;
  return { target: '', custom: '', foreground: tone.buttonBg, background: '#ffffff', style: 'rounded', logo: Boolean(site.brand.logo), caption: '', campaign: '' };
}

export function qrPanel(app) {
  app.qr ??= qrDefaults(app.site);
  const state = app.qr;
  const targets = qrTargets(app.site, app.liveUrl);
  if (!targets.some(([v]) => v === state.target)) state.target = targets[0][0];

  const output = h('div', { class: 'qr', 'aria-live': 'polite' });
  const note = h('p', { class: 'help', role: 'status' });
  const downloads = h('div', { class: 'row' });
  let current = '';

  async function logoData() {
    const media = app.site.media[app.site.brand.logo];
    if (!state.logo || !media) return '';
    const file = media.files[0];
    const bytes = await app.project.read(file.path);
    return bytes ? `data:${mimeOf(file.path)};base64,${toBase64(bytes)}` : '';
  }

  async function draw() {
    let text = state.target === 'custom' ? state.custom.trim() : state.target;
    if (state.campaign.trim() && state.target !== 'custom') text = campaignUrl(text, { source: 'qr', medium: 'print', campaign: state.campaign });
    downloads.hidden = true;
    current = '';
    if (!text) {
      output.replaceChildren(h('p', { class: 'empty' }, 'Type a link or some text.'));
      note.textContent = '';
      return;
    }
    try {
      current = qrSvg(text, { ...state, logo: await logoData() });
    } catch (error) {
      output.replaceChildren(h('p', { class: 'problem' }, error.message));
      return;
    }
    const picture = h('img', { alt: `QR code for ${text}`, src: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(current)}` });
    output.replaceChildren(picture);
    downloads.hidden = false;
    const colors = safeQrColors(state.foreground, state.background);
    note.textContent = tr(colors.adjusted ? 'We adjusted your colours so phone cameras can still read the code.' : 'Test it with your phone camera before printing.');
  }

  const set = (key) => (value) => {
    state[key] = value;
    return draw();
  };
  const fileName = () => `qr-${slugify(app.site.meta.name, 'website')}`;
  downloads.append(
    button('Download SVG (for print)', () => app.download(`${fileName()}.svg`, current, 'image/svg+xml')),
    button('Download PNG', async () => {
      const [, , w, hgt] = /viewBox="(\S+) (\S+) (\S+) (\S+)"/.exec(current).slice(1);
      const png = await app.rasterize(current, 2048, Math.round((2048 * hgt) / w));
      app.download(`${fileName()}.png`, png, 'image/png');
    }),
  );

  const custom = field('Link or text', input(state.custom, set('custom'), { placeholder: 'https://…' }));
  custom.hidden = state.target !== 'custom';
  const target = field('The code opens', select(targets, state.target, (v) => {
    custom.hidden = v !== 'custom';
    return set('target')(v);
  }), targets.length === 1 ? 'Set your website address in Settings (or publish once) to make codes for your pages.' : null);

  app.qrReady = draw();
  return [
    h('h2', {}, 'QR code'),
    h('p', { class: 'help' }, 'For business cards, flyers, table signs and shop windows.'),
    target,
    custom,
    output,
    note,
    downloads,
    field('Code colour', h('input', { type: 'color', value: state.foreground, oninput: (e) => set('foreground')(e.target.value) })),
    field('Background colour', h('input', { type: 'color', value: state.background, oninput: (e) => set('background')(e.target.value) })),
    field('Style', select([['square', 'Classic squares'], ['rounded', 'Rounded'], ['dots', 'Dots']], state.style, set('style'))),
    app.site.brand.logo ? check('Put my logo in the middle', state.logo, set('logo')) : h('p', { class: 'help' }, 'Add a logo in Brand to place it in the middle.'),
    field('Campaign tag (optional)', input(state.campaign, set('campaign'), { placeholder: 'market-stall' }), 'Your visitor counts will show how many came from this printed code.'),
    field('Words under the code (optional)', input(state.caption, set('caption'), { placeholder: 'Scan to visit us', maxlength: 40 })),
  ];
}
