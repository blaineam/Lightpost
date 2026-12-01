// Start from what the owner wants to achieve. Each goal offers a few complete
// designs filled with realistic sample content, and a checklist that walks
// the owner from "a sample" to "unmistakably mine".

import { usedMediaIds } from './model.js';
import { createStarter } from './starters.js';

const option = (starter, theme, label, note, photos) => ({ id: `${starter}-${theme}`, starter, theme, label, note, ...(photos !== undefined && { photos }) });

export const GOALS = [
  {
    id: 'sell', icon: 'cart', label: 'Sell products', note: 'Show what you make and take payments.',
    designs: [
      option('shop', 'storefront--lagoon', 'Fresh storefront', 'A catalog with search, product pages and a restock list.', 'shop'),
      option('shop', 'scrapbook--peach', 'Playful shop', 'Soft shapes and colour for handmade and gift goods.', 'goods'),
      option('launch', 'headliner--signal', 'Big launch', 'One offer, a countdown and clear pricing.'),
    ],
  },
  {
    id: 'customers', icon: 'phone', label: 'Bring in more customers', note: 'Help local people find you, trust you and get in touch.',
    designs: [
      option('business', 'workshop--marigold', 'Friendly local service', 'Services, reviews and a quote button.'),
      option('restaurant', 'farmstand--terracotta', 'Café and restaurant', 'Menu, opening hours and directions.'),
      option('business', 'boardroom--navy', 'Professional practice', 'Calm and reassuring for advice and care.', 'desk'),
    ],
  },
  {
    id: 'brand', icon: 'sparkle', label: 'Promote my brand', note: 'Tell your story and look unmistakably like you.',
    designs: [
      option('brand', 'concierge--clay', 'Quiet luxury', 'Cream, clay and room to breathe.', 'shop'),
      option('brand', 'momentum--iris', 'Bright and confident', 'Bold colour with an energetic feel.', 'brand'),
      option('brand', 'magazine--ink', 'Magazine', 'Editorial type that lets your images lead.', 'portfolio'),
    ],
  },
  {
    id: 'hired', icon: 'star', label: 'Get hired', note: 'Show your experience and make it easy to reach you.',
    designs: [
      option('professional', 'swiss--cobalt', 'Personal story and résumé', 'Who you are, selected work and a printable résumé.', 'professional'),
      option('resume', 'boardroom--denim', 'One-page résumé', 'Clean, skimmable and saves as a PDF.'),
      option('professional', 'almanac--pine', 'Maker portfolio', 'For developers, designers and engineers.', 'tools'),
    ],
  },
  {
    id: 'fans', icon: 'heart', label: 'Grow my fan base', note: 'Bring your audience together and keep them close.',
    designs: [
      option('links', 'bubble--grape', 'Link page', 'Everything you make, behind one link.'),
      option('creator', 'liner--marigold', 'Creator home', 'Videos, listening, dates and a mailing list.'),
      option('funnel', 'nightdrive--neon', 'Free gift for sign-ups', 'A focused page that grows your email list.', 'guide'),
    ],
  },
  {
    id: 'music', icon: 'music', label: 'Promote my album', note: 'Put your release, your shows and your story in one place.',
    designs: [
      option('album', 'nightdrive--plum', 'After dark', 'Glowing and cinematic.'),
      option('album', 'posterclub--acid', 'Gig poster', 'Loud type for loud music.', 'crowd'),
      option('album', 'scrapbook--cocoa', 'Warm and acoustic', 'Paper and handwriting for songwriters.', 'acoustic'),
    ],
  },
  {
    id: 'showcase', icon: 'camera', label: 'Show my work', note: 'A beautiful home for photographs, art and projects.',
    designs: [
      option('portfolio', 'gallerywall--ink', 'Gallery walls', 'Quiet and image first.'),
      option('portfolio', 'darkroom--graphite', 'Dark room', 'Photographs that glow on black.', 'night'),
      option('portfolio', 'veranda--sand', 'Studio', 'Soft and refined.', 'coast'),
    ],
  },
  {
    id: 'event', icon: 'calendar', label: 'Share an event', note: 'Weddings, reunions, fundraisers and parties.',
    designs: [
      option('event', 'letterpress--clay', 'Classic invitation', 'Elegant, with a countdown and schedule.'),
      option('event', 'bubble--bubblegum', 'Party', 'Cheerful and bright.', 'party'),
      option('event', 'farmstand--olive', 'Garden gathering', 'Warm paper and handwriting.', 'garden'),
    ],
  },
];

/** Words worth replacing: sentences, not one-word labels. */
function sentences(value, out = new Set()) {
  if (typeof value === 'string') {
    if (value.length >= 14 && value.includes(' ') && !/^(https?:|page:|#|download:|mailto:)/.test(value)) out.add(value);
  } else if (value && typeof value === 'object') {
    for (const [key, child] of Object.entries(value)) {
      if (!['id', 'anchor', 'type', 'layout', 'style', 'consent', 'date', 'zone'].includes(key)) sentences(child, out);
    }
  }
  return out;
}

export function createFromDesign(goalId, designId, name) {
  const goal = GOALS.find((g) => g.id === goalId) ?? GOALS[0];
  const design = goal.designs.find((d) => d.id === designId) ?? goal.designs[0];
  const site = createStarter(design.starter, name, { photos: design.photos });
  site.design = { ...site.design, theme: design.theme };
  // Remember the sample words so the checklist can tell which are left.
  site.guide = { goal: goal.id, sample: [...sentences(site.pages.map((p) => p.sections))].slice(0, 200) };
  return site;
}

/** Sample sentences still on the site, with where each one is. */
export function sampleLeft(site) {
  const sample = new Set(site.guide.sample);
  const out = [];
  for (const page of site.pages) {
    for (const section of page.sections) {
      if (section.hidden) continue;
      for (const text of sentences(section)) if (sample.has(text)) out.push({ pageId: page.id, sectionId: section.id, text });
    }
  }
  return out;
}

/**
 * The path from sample to finished. Every step is optional and checks itself.
 * @returns {{id: string, label: string, hint: string, done: boolean, where: object}[]}
 */
export function guideSteps(site, { published = false } = {}) {
  const left = sampleLeft(site);
  const used = usedMediaIds(site);
  const photos = [...used].filter((id) => site.media[id].kind === 'image' && !site.media[id].sample && id !== site.brand.logo);
  const links = JSON.stringify(site.pages.map((p) => p.sections));
  const placeholderName = ['My website', ''].includes(site.meta.name.trim());
  const home = site.pages[0];
  const unfinished = /https?:\/\/(www\.)?example\.(com|net|org)|you@yourname\.com|"Your Name"|"@yourname"/.test(links);
  const wants = {
    sell: ['Connect your payment links', 'Paste a Stripe or PayPal link into each product.'],
    customers: ['Add how to reach you', 'Your phone, email, address and opening hours.'],
    hired: ['Add your real details', 'Your experience, email and links.'],
    music: ['Link your music', 'Paste your Spotify, SoundCloud or YouTube links.'],
    fans: ['Add your links', 'Where should fans go?'],
  };
  const [actionLabel, actionHint] = wants[site.guide.goal] ?? ['Add how people can reach you', 'An email, a form or your links.'];
  const hasAction = (() => {
    if (unfinished) return false;
    if (site.guide.goal === 'sell') return /(buy\.stripe\.com|paypal|square\.link|venmo|cash\.app)/.test(links);
    if (site.guide.goal === 'music') return /(open\.spotify\.com|soundcloud\.com|youtu)/.test(links);
    return /"(email|phone)":"[^"]+"|"formAction":"https|mailto:|tel:|"(href|url)":"https?:\/\//.test(links);
  })();
  return [
    { id: 'name', label: 'Name your site', hint: 'Use your own name or your business name.', done: !placeholderName, where: { tab: 'brand' } },
    { id: 'brand', label: 'Make the colours yours', hint: 'Add a logo or choose your main colour.', done: Boolean(site.brand.logo || site.brand.colors.primary), where: { tab: 'brand' } },
    {
      id: 'words', label: 'Replace the sample words',
      hint: left.length ? `Sample lines left: ${left.length}` : 'Every sample line is now your own.',
      done: left.length === 0,
      where: left.length ? { pageId: left[0].pageId, sectionId: left[0].sectionId } : { pageId: home.id },
    },
    { id: 'photos', label: 'Add your own photos', hint: 'Sample photos hold the space until you do.', done: photos.length > 0, where: { tab: 'library' } },
    { id: 'action', label: actionLabel, hint: actionHint, done: hasAction, where: left.length ? { pageId: left[0].pageId, sectionId: left[0].sectionId } : { pageId: home.id } },
    { id: 'describe', label: 'Describe your site for search', hint: 'One sentence people see in search results.', done: Boolean(site.meta.description.trim()), where: { tab: 'scores' } },
    { id: 'publish', label: 'Put it online', hint: 'Publish, or download your website.', done: published, where: { tab: 'publish' } },
  ];
}
