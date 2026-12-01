import { LAYOUTS } from './layouts.js';
import { COLUMNS, RECIPES } from './recipes.js';

// The style library. A family is a layout recipe (how a site is built); each
// family is offered in several hand-picked palettes and letterings. Colours here
// are only starting points: every text colour is still derived and checked for
// contrast by theme.js.

const palette = (label, primary, accent, tint = 0.012, tintHue = undefined, mode = 'light') => ({ label, primary, accent, tint, ...(tintHue !== undefined && { tintHue }), mode });
const night = (label, primary, accent, tint = 0.022, tintHue = undefined) => palette(label, primary, accent, tint, tintHue, 'dark');

export const PALETTES = {
  // Light
  terracotta: palette('Terracotta', '#a8451f', '#2f6b4a', 0.028, 75),
  olive: palette('Olive Grove', '#56621f', '#a4521c', 0.026, 98),
  espresso: palette('Espresso', '#5b3524', '#b0671c', 0.022, 62),
  butter: palette('Butter', '#7a4b00', '#c2412d', 0.055, 95),
  peach: palette('Peach', '#b23a48', '#d9722f', 0.032, 52),
  rose: palette('Rose', '#b4235f', '#7b4fd1', 0.022, 355),
  berry: palette('Berry', '#8b1d58', '#2d6cb5', 0.016, 340),
  lilac: palette('Lilac', '#6a3fc0', '#c4357f', 0.026, 300),
  iris: palette('Iris', '#4338ca', '#e0457b', 0.01, 275),
  cobalt: palette('Cobalt', '#1d4ed8', '#e2582c', 0.006, 250),
  navy: palette('Harbour Navy', '#15395f', '#b06f14', 0.01, 240),
  sky: palette('Open Sky', '#0369a1', '#e4693c', 0.026, 230),
  lagoon: palette('Lagoon', '#0b6c80', '#e8663f', 0.02, 205),
  mint: palette('Mint', '#0f766e', '#7c3aed', 0.03, 170),
  fern: palette('Fern', '#1d7a46', '#b45309', 0.018, 150),
  pine: palette('Pine', '#14532d', '#a16207', 0.012, 140),
  sage: palette('Sage', '#4d6a57', '#a65f45', 0.022, 145),
  sand: palette('Sand', '#7c5c2e', '#2f6f77', 0.03, 82),
  clay: palette('Clay', '#7a4636', '#99744f', 0.022, 50),
  stone: palette('Stone', '#3f4650', '#8a5a2b', 0.006, 250),
  ink: palette('Ink and Paper', '#191817', '#9a4f2c', 0.006, 80),
  mono: palette('Black and White', '#111111', '#555555', 0),
  signal: palette('Signal Red', '#c8102e', '#1d4ed8', 0),
  tomato: palette('Tomato', '#c93a1d', '#116a5b', 0.012, 55),
  marigold: palette('Marigold', '#8a5300', '#6d28d9', 0.04, 90),
  citrus: palette('Citrus', '#3f6212', '#ea580c', 0.04, 115),
  bubblegum: palette('Bubblegum', '#c0177a', '#0e7490', 0.034, 345),
  grape: palette('Grape Soda', '#7e22ce', '#0f766e', 0.02, 305),
  denim: palette('Denim', '#31527d', '#a8452f', 0.02, 255),
  oxblood: palette('Oxblood', '#7f1d1d', '#8a6a2f', 0.014, 40),
  // Dark
  midnight: night('Midnight Violet', '#a594ff', '#4fe3d0', 0.026, 278),
  aurora: night('Aurora', '#5eead4', '#c4b5fd', 0.028, 200),
  neon: night('Neon', '#f472b6', '#22d3ee', 0.022, 310),
  acid: night('Acid', '#d8ff3e', '#ff58b0', 0),
  ember: night('Ember', '#ff8a4c', '#ffd166', 0.016, 40),
  gold: night('Black and Gold', '#e8c268', '#b8a27a', 0.008, 85),
  crimson: night('Velvet Crimson', '#ff7a85', '#e7b36a', 0.024, 12),
  forest: night('Night Forest', '#86efac', '#fcd34d', 0.026, 155),
  ocean: night('Deep Ocean', '#7dd3fc', '#fda4af', 0.034, 240),
  plum: night('Plum Night', '#e9a8ff', '#ffcf70', 0.034, 325),
  graphite: night('Graphite', '#e5e7eb', '#93c5fd', 0.006, 260),
  carbon: night('Carbon and Lime', '#bef264', '#38bdf8', 0.008, 150),
  cocoa: night('Dark Cocoa', '#f2b88a', '#9bd1b5', 0.026, 45),
  slate: night('Slate Blue', '#a5b4fc', '#f9a8d4', 0.024, 262),
};

// A recipe. `look` overrides the base style; `layout` picks from layouts.js.
const family = (label, note, tags, fonts, palettes, look, layout) => ({ label, note, traits: [], tags, fonts, palettes, look, layout });

const BASE = {
  corners: 'soft', buttons: 'solid', motion: 'subtle', accent: 'italic', cards: 'soft', backdrop: 'none',
  shape: 'rounded', header: 'bar', eyebrow: 'rule', art: 'waves', headingScale: 1.06, spacing: 1.05,
};

export const FAMILIES = {
  broadsheet: family('Broadsheet', 'A front page: big nameplate, ruled sections and printed photographs.', ['editorial', 'classic', 'writing'],
    ['editorial', 'refined', 'journal', 'classic'], ['ink', 'oxblood', 'navy', 'stone', 'pine', 'mono', 'gold', 'graphite'],
    { corners: 'sharp', cards: 'line', shape: 'sharp', art: 'arches', headingScale: 1.2 },
    { opening: 'poster', header: 'big', headings: 'ruled', frames: 'edge', cards: 'joined', rhythm: 'hairline', buttons: 'link' }),
  scrapbook: family('Scrapbook', 'Pinned notes, tilted prints and handwriting. Warm and personal.', ['playful', 'personal', 'handmade'],
    ['journal', 'friendly', 'warm', 'character'], ['terracotta', 'peach', 'butter', 'sage', 'rose', 'sky', 'lilac', 'cocoa'],
    { corners: 'soft', backdrop: 'paper', eyebrow: 'script', accent: 'marker', art: 'sun' },
    { frames: 'print', cards: 'tilted', headings: 'tab', rhythm: 'stitched', texture: 'ruled', header: 'airy' }),
  storefront: family('Storefront', 'Bright shop-window layout with a framed welcome and clear buttons.', ['shop', 'friendly', 'business'],
    ['modern', 'friendly', 'character', 'tech'], ['tomato', 'cobalt', 'fern', 'bubblegum', 'marigold', 'lagoon', 'grape', 'ember'],
    { corners: 'round', cards: 'raised', header: 'pill', eyebrow: 'pill', accent: 'underline', motion: 'lively', art: 'orbs' },
    { opening: 'framed', rhythm: 'islands', buttons: 'capsule', texture: 'dots' }),
  gallerywall: family('Gallery Wall', 'Matted photographs and quiet type that gets out of the way.', ['photography', 'minimal', 'art'],
    ['editorial', 'refined', 'tech', 'system'], ['mono', 'ink', 'stone', 'clay', 'sage', 'graphite', 'gold', 'carbon'],
    { corners: 'sharp', cards: 'flat', buttons: 'outline', shape: 'sharp', art: 'arches', spacing: 1.3 },
    { frames: 'mat', voice: 'quiet', headings: 'left', header: 'caps', rhythm: 'generous', buttons: 'square' }),
  posterclub: family('Poster Club', 'Gig-poster capitals, hard shadows and loud colour.', ['bold', 'music', 'events'],
    ['poster', 'character', 'tech', 'friendly'], ['acid', 'neon', 'signal', 'tomato', 'ember', 'carbon', 'citrus', 'bubblegum'],
    { corners: 'sharp', cards: 'hard', accent: 'marker', backdrop: 'blocks', shape: 'sharp', eyebrow: 'tag', motion: 'lively', art: 'blocks', headingScale: 1.3, markSolid: true },
    { opening: 'poster', voice: 'capitals', rhythm: 'heavy', buttons: 'offset', header: 'solid', headings: 'left' }),
  swiss: family('Swiss Grid', 'Strict columns, numbered sections and plenty of order.', ['minimal', 'business', 'architecture'],
    ['tech', 'system', 'modern', 'character'], ['signal', 'mono', 'cobalt', 'stone', 'fern', 'marigold', 'graphite', 'carbon'],
    { corners: 'sharp', cards: 'line', backdrop: 'none', shape: 'sharp', accent: 'underline', art: 'grid', headingScale: 1.12 },
    { headings: 'numbered', cards: 'joined', frames: 'edge', header: 'airy', buttons: 'square', rhythm: 'hairline', opening: 'mirrored' }),
  softfocus: family('Soft Focus', 'Gentle gradients, arches and airy spacing for calm businesses.', ['calm', 'wellness', 'beauty'],
    ['journal', 'editorial', 'warm', 'modern'], ['rose', 'lilac', 'sage', 'peach', 'mint', 'sky', 'clay', 'plum'],
    { corners: 'round', cards: 'flat', backdrop: 'mesh', shape: 'arch', header: 'pill', eyebrow: 'script', art: 'arches', spacing: 1.2 },
    { frames: 'arch', rhythm: 'sheets', buttons: 'capsule', voice: 'quiet', texture: 'sunrise' }),
  nightdrive: family('Night Drive', 'Dark, glowing and cinematic, with glass panels.', ['dark', 'music', 'tech'],
    ['tech', 'character', 'modern', 'friendly'], ['midnight', 'neon', 'aurora', 'ocean', 'ember', 'plum', 'slate', 'carbon'],
    { corners: 'round', cards: 'glass', backdrop: 'glow', header: 'pill', eyebrow: 'pill', accent: 'gradient', motion: 'lively', art: 'orbs' },
    { opening: 'stacked', rhythm: 'islands', texture: 'spotlight' }),
  magazine: family('Magazine', 'Words overlapping photographs, like a feature spread.', ['editorial', 'fashion', 'photography'],
    ['editorial', 'refined', 'warm', 'character'], ['oxblood', 'ink', 'berry', 'denim', 'olive', 'gold', 'crimson', 'graphite'],
    { corners: 'sharp', cards: 'line', shape: 'sharp', headingScale: 1.22, spacing: 1.2, art: 'arches' },
    { opening: 'overlap', headings: 'side', frames: 'edge', header: 'caps', buttons: 'link', cards: 'stagger' }),
  blueprint: family('Blueprint', 'Grid paper and monospace for makers, developers and trades.', ['tech', 'trades', 'bold'],
    ['typewriter', 'tech', 'character', 'system'], ['cobalt', 'fern', 'navy', 'marigold', 'forest', 'ocean', 'carbon', 'graphite'],
    { corners: 'sharp', cards: 'line', backdrop: 'grid', shape: 'sharp', eyebrow: 'tag', accent: 'marker', art: 'grid', headingScale: 0.94 },
    { frames: 'keyline', headings: 'numbered', buttons: 'offset', header: 'boxed', rhythm: 'stitched' }),
  farmstand: family('Farm Stand', 'Earthy colour, arches and stitched edges for food and growers.', ['food', 'handmade', 'warm'],
    ['warm', 'journal', 'character', 'refined'], ['terracotta', 'olive', 'espresso', 'butter', 'fern', 'tomato', 'sand', 'cocoa'],
    { corners: 'soft', backdrop: 'paper', shape: 'arch', eyebrow: 'script', accent: 'underline', art: 'sun' },
    { headings: 'flanked', frames: 'arch', rhythm: 'stitched', buttons: 'outlined', header: 'big' }),
  boardroom: family('Boardroom', 'Composed and trustworthy: clear structure for professional services.', ['business', 'professional', 'classic'],
    ['refined', 'modern', 'journal', 'system'], ['navy', 'denim', 'pine', 'stone', 'oxblood', 'lagoon', 'slate', 'graphite'],
    { corners: 'soft', cards: 'raised', backdrop: 'mesh', accent: 'underline', art: 'waves' },
    { headings: 'side', cards: 'topline', header: 'tabs', opening: 'block' }),
  bubble: family('Bubble', 'Round, cheerful and bouncy for kids, parties and treats.', ['playful', 'kids', 'friendly'],
    ['friendly', 'character', 'modern', 'tech'], ['bubblegum', 'grape', 'sky', 'citrus', 'peach', 'mint', 'iris', 'plum'],
    { corners: 'round', backdrop: 'blobs', shape: 'blob', header: 'pill', eyebrow: 'script', accent: 'marker', motion: 'lively', art: 'blobs' },
    { buttons: 'raised', cards: 'tilted', rhythm: 'sheets', frames: 'circle' }),
  monolith: family('Monolith', 'One enormous statement at a time. Brutally simple.', ['bold', 'minimal', 'agency'],
    ['poster', 'character', 'tech', 'modern'], ['mono', 'signal', 'cobalt', 'ink', 'acid', 'graphite', 'ember', 'carbon'],
    { corners: 'sharp', cards: 'flat', shape: 'sharp', accent: 'underline', art: 'blocks', headingScale: 1.26, spacing: 1.2 },
    { voice: 'giant', opening: 'poster', frames: 'edge', rhythm: 'heavy', buttons: 'square', headings: 'left', header: 'airy' }),
  veranda: family('Veranda', 'A photograph from top to bottom beside your words.', ['photography', 'hospitality', 'travel'],
    ['warm', 'editorial', 'journal', 'refined'], ['sand', 'lagoon', 'sage', 'clay', 'navy', 'terracotta', 'cocoa', 'gold'],
    { corners: 'soft', cards: 'flat', backdrop: 'paper', art: 'sun', spacing: 1.18 },
    { opening: 'tall', headings: 'flanked', header: 'big', buttons: 'outlined', rhythm: 'generous' }),
  arcade: family('Arcade', 'Chunky buttons, stripes and bright edges.', ['playful', 'bold', 'gaming'],
    ['typewriter', 'poster', 'friendly', 'tech'], ['neon', 'acid', 'aurora', 'carbon', 'grape', 'cobalt', 'bubblegum', 'tomato'],
    { corners: 'soft', cards: 'hard', accent: 'marker', backdrop: 'grid', eyebrow: 'tag', motion: 'lively', art: 'blocks' },
    { buttons: 'raised', header: 'boxed', texture: 'stripes', headings: 'tab', frames: 'block' }),
  letterpress: family('Letterpress', 'Centred, ruled and printed, like fine stationery.', ['classic', 'wedding', 'events'],
    ['refined', 'editorial', 'classic', 'journal'], ['ink', 'clay', 'sage', 'oxblood', 'navy', 'berry', 'gold', 'cocoa'],
    { corners: 'sharp', cards: 'line', backdrop: 'paper', header: 'centered', shape: 'arch', art: 'arches', headingScale: 1.16, spacing: 1.2 },
    { headings: 'flanked', frames: 'mat', buttons: 'outlined', voice: 'quiet', rhythm: 'hairline' }),
  momentum: family('Momentum', 'A confident modern product look with stacked sheets.', ['tech', 'startup', 'business'],
    ['modern', 'tech', 'character', 'friendly'], ['iris', 'cobalt', 'mint', 'grape', 'tomato', 'midnight', 'aurora', 'slate'],
    { corners: 'round', cards: 'soft', backdrop: 'mesh', accent: 'gradient', header: 'pill', eyebrow: 'pill', motion: 'lively', art: 'orbs' },
    { opening: 'stacked', cards: 'lead', rhythm: 'sheets' }),
  darkroom: family('Darkroom', 'Black walls and full pictures: your work glows.', ['dark', 'photography', 'film'],
    ['editorial', 'tech', 'refined', 'system'], ['graphite', 'gold', 'crimson', 'ocean', 'ember', 'cocoa', 'forest', 'slate'],
    { corners: 'sharp', cards: 'flat', buttons: 'outline', shape: 'sharp', backdrop: 'glow', art: 'arches', headingScale: 1.2 },
    { opening: 'tall', voice: 'airy', frames: 'edge', header: 'caps', buttons: 'square', rhythm: 'compact', headings: 'left' }),
  marketday: family('Market Day', 'Stripes, tabs and offset prints for stalls and pop-ups.', ['shop', 'food', 'events'],
    ['character', 'friendly', 'warm', 'poster'], ['tomato', 'citrus', 'marigold', 'denim', 'berry', 'fern', 'butter', 'ember'],
    { corners: 'soft', cards: 'raised', accent: 'marker', eyebrow: 'tag', art: 'blocks' },
    { headings: 'tab', frames: 'block', texture: 'stripes', buttons: 'offset', header: 'solid', cards: 'topline', footer: 'capped' }),
  atrium: family('Atrium', 'Wide, bright and architectural, with split colour.', ['architecture', 'business', 'minimal'],
    ['tech', 'editorial', 'modern', 'refined'], ['stone', 'denim', 'sage', 'clay', 'navy', 'lagoon', 'graphite', 'slate'],
    { corners: 'sharp', cards: 'raised', shape: 'sharp', art: 'waves', spacing: 1.25 },
    { texture: 'halves', frames: 'keyline', headings: 'side', header: 'airy', opening: 'mirrored', buttons: 'square' }),
  liner: family('Liner Notes', 'Lowercase headlines and rings, like a record sleeve.', ['music', 'personal', 'art'],
    ['character', 'tech', 'modern', 'journal'], ['marigold', 'grape', 'tomato', 'denim', 'plum', 'ember', 'aurora', 'crimson'],
    { corners: 'soft', cards: 'flat', accent: 'underline', eyebrow: 'pill', art: 'orbs' },
    { voice: 'lower', texture: 'rings', cards: 'list', headings: 'left', frames: 'circle', header: 'airy' }),
  studio: family('Studio', 'Pictures first, staggered work and generous space.', ['portfolio', 'art', 'design'],
    ['character', 'modern', 'editorial', 'tech'], ['ink', 'cobalt', 'tomato', 'fern', 'berry', 'carbon', 'graphite', 'neon'],
    { corners: 'soft', cards: 'flat', accent: 'underline', art: 'blobs', spacing: 1.2 },
    { opening: 'mirrored', cards: 'stagger', headings: 'left', rhythm: 'generous', header: 'tabs', buttons: 'capsule' }),
  almanac: family('Almanac', 'Ruled paper and numbered chapters for guides and writers.', ['writing', 'education', 'classic'],
    ['journal', 'classic', 'refined', 'warm'], ['sand', 'pine', 'denim', 'oxblood', 'espresso', 'olive', 'forest', 'cocoa'],
    { corners: 'sharp', cards: 'line', backdrop: 'paper', art: 'sun', eyebrow: 'script' },
    { headings: 'numbered', texture: 'ruled', cards: 'list', rhythm: 'hairline', buttons: 'link' }),
  headliner: family('Headliner', 'A bold block of colour that announces one thing.', ['events', 'campaign', 'bold'],
    ['poster', 'modern', 'character', 'friendly'], ['signal', 'iris', 'fern', 'bubblegum', 'cobalt', 'acid', 'ember', 'aurora'],
    { corners: 'soft', cards: 'hard', accent: 'marker', eyebrow: 'tag', motion: 'lively', art: 'blocks', headingScale: 1.18 },
    { opening: 'block', headings: 'tab', buttons: 'offset', rhythm: 'heavy', header: 'big' }),
  parlour: family('Parlour', 'Velvet colour, circles and framed type for salons and bars.', ['beauty', 'hospitality', 'dark'],
    ['refined', 'editorial', 'warm', 'journal'], ['crimson', 'gold', 'plum', 'cocoa', 'forest', 'berry', 'rose', 'clay'],
    { corners: 'round', cards: 'soft', backdrop: 'glow', header: 'centered', shape: 'arch', art: 'arches', headingScale: 1.18 },
    { frames: 'circle', headings: 'flanked', buttons: 'outlined', voice: 'slanted', rhythm: 'sheets' }),
  fieldguide: family('Field Guide', 'Outdoorsy, boxed and practical for tours and clubs.', ['travel', 'community', 'warm'],
    ['character', 'warm', 'journal', 'tech'], ['pine', 'sand', 'sky', 'olive', 'lagoon', 'terracotta', 'forest', 'ocean'],
    { corners: 'soft', cards: 'raised', backdrop: 'paper', accent: 'underline', art: 'waves' },
    { header: 'boxed', opening: 'framed', frames: 'print', headings: 'ruled', buttons: 'raised' }),
  zine: family('Zine', 'Photocopier energy: tilted, stitched and unapologetic.', ['bold', 'art', 'community'],
    ['typewriter', 'poster', 'character', 'system'], ['mono', 'signal', 'bubblegum', 'citrus', 'iris', 'acid', 'neon', 'graphite'],
    { corners: 'sharp', cards: 'hard', accent: 'marker', shape: 'sharp', eyebrow: 'tag', art: 'grid' },
    { frames: 'print', cards: 'tilted', rhythm: 'stitched', texture: 'dots', headings: 'tab', buttons: 'offset' }),
  concierge: family('Concierge', 'Understated luxury with wide letters and slow space.', ['luxury', 'hospitality', 'minimal'],
    ['editorial', 'refined', 'classic', 'journal'], ['ink', 'clay', 'stone', 'navy', 'gold', 'cocoa', 'graphite', 'oxblood'],
    { corners: 'sharp', cards: 'flat', buttons: 'outline', header: 'centered', shape: 'sharp', art: 'arches', spacing: 1.35, headingScale: 1.14 },
    { voice: 'airy', opening: 'stacked', frames: 'mat', header: 'caps', buttons: 'square', rhythm: 'generous' }),
  workshop: family('Workshop', 'Solid blocks and joined panels for trades and local services.', ['trades', 'business', 'bold'],
    ['character', 'tech', 'modern', 'poster'], ['marigold', 'navy', 'tomato', 'fern', 'stone', 'denim', 'ember', 'carbon'],
    { corners: 'soft', cards: 'line', accent: 'marker', eyebrow: 'tag', art: 'blocks' },
    { opening: 'block', cards: 'joined', frames: 'block', header: 'solid', headings: 'left', buttons: 'raised' }),
};

// Base looks shared by the recipe families: colours, letterings and surface.
const KIT = {
  soft: { fonts: ['journal', 'editorial', 'warm', 'modern'], palettes: ['rose', 'lilac', 'sage', 'peach', 'mint', 'sky', 'clay', 'iris', 'sand', 'berry', 'lagoon', 'plum', 'slate', 'cocoa'], look: { corners: 'round', cards: 'flat', backdrop: 'mesh', shape: 'rounded', eyebrow: 'script', art: 'arches', spacing: 1.16 } },
  warm: { fonts: ['warm', 'journal', 'character', 'refined'], palettes: ['terracotta', 'olive', 'espresso', 'butter', 'tomato', 'sand', 'fern', 'clay', 'oxblood', 'peach', 'marigold', 'cocoa', 'ember', 'forest'], look: { corners: 'soft', cards: 'soft', backdrop: 'paper', eyebrow: 'script', accent: 'underline', art: 'sun' } },
  paper: { fonts: ['refined', 'classic', 'journal', 'editorial'], palettes: ['ink', 'oxblood', 'navy', 'pine', 'sand', 'espresso', 'denim', 'stone', 'clay', 'berry', 'olive', 'gold', 'cocoa', 'graphite'], look: { corners: 'sharp', cards: 'line', backdrop: 'paper', shape: 'sharp', art: 'arches', headingScale: 1.16 } },
  crisp: { fonts: ['tech', 'modern', 'system', 'character'], palettes: ['cobalt', 'navy', 'signal', 'stone', 'fern', 'marigold', 'denim', 'mono', 'lagoon', 'tomato', 'pine', 'graphite', 'slate', 'carbon'], look: { corners: 'sharp', cards: 'line', shape: 'sharp', accent: 'underline', art: 'grid' } },
  tech: { fonts: ['typewriter', 'tech', 'character', 'modern'], palettes: ['iris', 'cobalt', 'fern', 'grape', 'marigold', 'mono', 'tomato', 'mint', 'midnight', 'aurora', 'carbon', 'ocean', 'forest', 'graphite'], look: { corners: 'soft', cards: 'line', backdrop: 'grid', eyebrow: 'tag', accent: 'marker', art: 'grid', headingScale: 0.98 } },
  fresh: { fonts: ['character', 'modern', 'friendly', 'warm'], palettes: ['lagoon', 'sky', 'mint', 'tomato', 'citrus', 'fern', 'cobalt', 'peach', 'grape', 'denim', 'bubblegum', 'aurora', 'ocean', 'ember'], look: { corners: 'round', cards: 'raised', backdrop: 'mesh', eyebrow: 'pill', motion: 'lively', art: 'waves' } },
  playful: { fonts: ['friendly', 'character', 'modern', 'warm'], palettes: ['bubblegum', 'grape', 'citrus', 'sky', 'tomato', 'peach', 'mint', 'marigold', 'iris', 'rose', 'neon', 'plum', 'acid', 'aurora'], look: { corners: 'round', cards: 'soft', backdrop: 'blobs', shape: 'blob', eyebrow: 'script', accent: 'marker', motion: 'lively', art: 'blobs' } },
  bold: { fonts: ['poster', 'character', 'tech', 'friendly'], palettes: ['signal', 'tomato', 'cobalt', 'grape', 'fern', 'bubblegum', 'mono', 'marigold', 'acid', 'neon', 'ember', 'carbon', 'aurora', 'crimson'], look: { corners: 'sharp', cards: 'hard', shape: 'sharp', eyebrow: 'tag', accent: 'marker', motion: 'lively', art: 'blocks', headingScale: 1.2 } },
  luxe: { fonts: ['editorial', 'refined', 'classic', 'journal'], palettes: ['ink', 'clay', 'stone', 'navy', 'oxblood', 'sage', 'berry', 'espresso', 'gold', 'cocoa', 'graphite', 'crimson', 'forest', 'plum'], look: { corners: 'sharp', cards: 'flat', buttons: 'outline', shape: 'sharp', art: 'arches', spacing: 1.28, headingScale: 1.14 } },
  dark: { fonts: ['tech', 'editorial', 'character', 'refined'], palettes: ['midnight', 'aurora', 'neon', 'gold', 'crimson', 'forest', 'ocean', 'plum', 'graphite', 'carbon', 'cocoa', 'slate', 'ember', 'acid'], look: { corners: 'soft', cards: 'glass', backdrop: 'glow', eyebrow: 'pill', accent: 'gradient', art: 'orbs' } },
};

/** What a recipe family is made of, in the words its parts are labelled with. */
export const traitsOf = (layout) => ['opening', 'frames', 'headings', 'cards', 'rhythm', 'split']
  .filter((axis) => layout[axis])
  .slice(0, 3)
  .map((axis) => LAYOUTS[axis].options[layout[axis]].label);

RECIPES.trim().split('\n').forEach((line, index) => {
  const [name, kitName, tags, parts] = line.split('|').map((x) => x.trim());
  const kit = KIT[kitName];
  const values = parts.split(/\s+/);
  const layout = Object.fromEntries(COLUMNS.map((axis, i) => [axis, values[i]]).filter(([, value]) => value !== '.'));
  // Each family takes its own run of eight from the shared set of colours.
  const palettes = Array.from({ length: 8 }, (_, i) => kit.palettes[(index * 3 + i) % kit.palettes.length]);
  const header = index % 5 === 0 ? 'centered' : index % 3 === 0 ? 'pill' : 'bar';
  const fonts = kit.fonts.map((_, i) => kit.fonts[(index + i) % kit.fonts.length]);
  // No sentence of its own: its parts describe it, in any language.
  FAMILIES[name.toLowerCase()] = { label: name, note: '', traits: traitsOf(layout), tags: tags.split(/\s+/), fonts, palettes, look: { ...kit.look, header }, layout };
});

const VARIANT = '--';

export const styleId = (familyId, paletteId) => `${familyId}${VARIANT}${paletteId}`;

/** Every ready-made style: one per family and palette, lettering rotating. */
export const STYLES = Object.freeze(
  Object.entries(FAMILIES).flatMap(([familyId, f]) => f.palettes.map((paletteId, i) => {
    const colours = PALETTES[paletteId];
    return Object.freeze({
      id: styleId(familyId, paletteId), family: familyId, palette: paletteId,
      label: `${f.label} · ${colours.label}`, fonts: f.fonts[i % f.fonts.length],
      mode: colours.mode, tags: f.tags,
    });
  })),
);

/**
 * The full settings for a style id, shaped like a hand-made theme.
 * Any family and palette may be combined, listed or not.
 */
export function composeStyle(id) {
  const [familyId, paletteId, extra] = String(id).split(VARIANT);
  if (extra !== undefined || !Object.hasOwn(FAMILIES, familyId) || !Object.hasOwn(PALETTES, paletteId)) return null;
  const f = FAMILIES[familyId];
  const { label, primary, accent, tint, tintHue, mode } = PALETTES[paletteId];
  const listed = STYLES.find((s) => s.id === id);
  return {
    ...BASE, ...f.look,
    label: `${f.label} · ${label}`, note: f.note || f.traits.join(' · '),
    family: familyId, mode, fonts: listed?.fonts ?? f.fonts[0], tint,
    ...(tintHue !== undefined && { tintHue }),
    layout: { ...f.layout }, colors: { primary, accent },
  };
}

export const TAGS = [...new Set(Object.values(FAMILIES).flatMap((f) => f.tags))].sort();

/** Styles matching every word typed, a mood tag and light or dark. */
export function searchStyles({ words = '', tag = '', mode = '' } = {}, translate = (text) => text) {
  const needles = String(words).toLowerCase().split(/\s+/).filter(Boolean);
  return STYLES.filter((s) => {
    if (tag && !s.tags.includes(tag)) return false;
    if (mode && s.mode !== mode) return false;
    // People search in the language they read, and in the English names too.
    const family = FAMILIES[s.family];
    const names = [family.label, PALETTES[s.palette].label, family.note, ...family.traits, ...s.tags.map((t) => t[0].toUpperCase() + t.slice(1))];
    const hay = `${s.label} ${s.tags.join(' ')} ${family.note} ${family.traits.join(' ')} ${names.map(translate).join(' ')}`.toLowerCase();
    return needles.every((n) => hay.includes(n));
  });
}

/** One style from each family first, so a page of results shows real variety. */
export function spread(styles) {
  const queues = new Map();
  for (const s of styles) (queues.get(s.family) ?? queues.set(s.family, []).get(s.family)).push(s);
  const out = [];
  for (let round = 0; out.length < styles.length; round++) {
    for (const queue of queues.values()) if (queue[round]) out.push(queue[round]);
  }
  return out;
}
