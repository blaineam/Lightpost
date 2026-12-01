// A "kitchen sink" site that exercises every section type and option.

import { createPage, createSection, normalizeSite } from '../engine/model.js';

const image = (name, extra = {}) => ({
  kind: 'image', name: `${name}.jpg`, alt: `A ${name}`, width: 1600, height: 1000, inks: [],
  files: [480, 960, 1600].map((w) => ({ path: `media/${name}-${w}.webp`, width: w, type: 'image/webp' })),
  ...extra,
});
const single = (kind, path, type) => ({ kind, name: path, alt: '', width: 0, height: 0, inks: [], files: [{ path, width: 0, type }] });

export const MEDIA = {
  photo: image('photo'),
  second: image('second', { alt: '' }),
  deco: image('deco', { decorative: true }),
  logo: image('logo', { inks: ['#111111'], files: [{ path: 'media/logo-480.webp', width: 480, type: 'image/webp' }] }),
  clip: single('video', 'media/clip.mp4', 'video/mp4'),
  song: single('audio', 'media/song.mp3', 'audio/mpeg'),
};

const s = (type, data, extra = {}) => ({ ...createSection(type, data), ...extra });

export function kitchenSink(overrides = {}) {
  const about = createPage('About');
  const home = createPage('Home');
  home.sections = [
    s('hero', { layout: 'split', eyebrow: 'Eyebrow', heading: 'Big <headline>', text: 'Two\nlines', image: 'photo', buttons: [{ label: 'About', href: `page:${about.id}` }, { label: 'Prices', href: '#prices', style: 'secondary' }, { label: '', href: 'x.com' }] }),
    s('hero', { layout: 'cover', heading: 'Cover', image: 'photo' }),
    s('hero', { layout: 'cover', heading: 'Cover without photo', image: '' }),
    s('hero', { layout: 'simple', heading: 'Simple', image: 'photo' }),
    s('text', { heading: 'Text', body: '**Hi** [about](page:' + about.id + ') [gone](page:nope)', align: 'center' }),
    s('media', { heading: 'Media', body: 'Words', image: 'deco', side: 'right', shape: 'circle', buttons: [{ label: 'Bad link', href: 'javascript:alert(1)' }] }),
    s('media', { heading: 'No picture', image: '' }),
    s('gallery', { heading: 'Gallery', layout: 'strip', items: [{ image: 'photo', caption: 'One' }, { image: 'second', caption: 'Two' }, { image: 'second' }, { image: 'missing' }] }),
    s('gallery', { heading: '', lightbox: false, items: [{ image: 'photo' }] }),
    s('cards', { heading: '', style: 'people', items: [{ title: 'A', image: 'photo', href: 'example.org', linkLabel: 'More' }, { title: 'B', icon: 'star' }, { title: 'C' }] }),
    s('links', { avatar: 'photo', heading: '@rosa', items: [{ label: 'Insta', href: 'instagram.com/rosa', featured: true }, { label: 'No link yet', note: 'soon', icon: 'gift' }, { label: '' }] }),
    s('products', { heading: 'Shop', note: 'Ships soon', items: [
      { name: 'Mug', price: '18', description: 'A mug', image: 'photo', url: 'https://buy.stripe.com/abc', badge: 'New' },
      { name: 'Tee', price: 'From $20', options: [{ label: 'S', url: 'paypal.me/rosa' }, { label: '', url: 'https://buy.stripe.com/x' }, { label: 'Broken', url: 'nope' }] },
      { name: 'Gone', price: '5', soldOut: true, url: 'https://buy.stripe.com/gone' },
      { name: '', price: '' },
    ] }, { anchor: 'prices' }),
    s('video', { heading: 'Watch', url: 'https://youtu.be/dQw4w9WgXcQ', poster: 'photo', title: 'Our film', caption: 'Cap' }),
    s('video', { url: 'https://youtube.com/shorts/dQw4w9WgXcQ' }),
    s('video', { file: 'clip', poster: 'photo' }),
    s('video', { file: 'clip', heading: '' }),
    s('video', { heading: 'Nothing yet' }),
    s('audio', { heading: 'Spotify', url: 'open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC' }),
    s('audio', { file: 'song', caption: 'Demo' }),
    s('audio', { heading: 'Empty' }),
    s('quotes', { heading: 'Kind words', items: [{ quote: 'Lovely', name: 'Sam', detail: 'Town', image: 'photo' }, { quote: 'Great', name: 'Lee' }] }),
    s('menu', { heading: 'Menu', note: 'Prices include tax', groups: [{ title: 'Drinks', items: [{ name: 'Tea', price: '3', description: 'Hot' }, { name: 'Water' }] }] }),
    s('menu', { heading: '' }),
    s('stats', { items: [{ value: '10', label: 'years' }] }),
    s('logos', { heading: 'Partners', items: [{ image: 'logo', name: 'Acme', href: 'example.com' }, { name: 'Words only' }, { image: 'photo' }, {}] }),
    s('faq', { heading: 'FAQ', items: [{ question: 'Why?', answer: 'Because.' }] }),
    s('contact', { heading: 'Contact', text: 'Say hi', email: 'hi@rosa.com', phone: '(555) 010-2000', address: '1 Main St\nTown', hours: [{ days: 'Mon', times: '9-5' }], formAction: 'https://forms.example.net/f/abc' }),
    s('contact', { heading: 'Second', address: '2 Road', mapLink: 'maps.example.net/x', formAction: 'http://insecure.example.net' }, { anchor: '' }),
    s('cta', { heading: 'Go', buttons: [{ label: 'Go', href: 'mailto:a@b.co' }] }),
    s('text', { heading: 'Secret draft' }, { hidden: true }),
  ];
  home.slug = '';
  about.sections = [s('text', { heading: 'About us', body: '[Shop](#prices)' })];
  return normalizeSite({
    meta: { name: 'Rosa & Co', description: 'We do "things"', url: 'https://rosa.example.net', socialImage: 'photo', businessType: 'LocalBusiness' },
    brand: { logo: 'logo' },
    header: { ctaLabel: 'Call', ctaHref: 'tel:5550100' },
    banner: { text: 'Sale <now>', href: '#prices' },
    social: [{ url: 'instagram.com/rosa' }, { url: 'hi@rosa.com' }, { url: '#nope' }, { url: 'javascript:1' }],
    footer: { showCredit: true },
    pages: [home, about],
    media: MEDIA,
    ...overrides,
  });
}
