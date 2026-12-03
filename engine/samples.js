// Sample photographs for the example websites. All are CC0 (public domain
// dedication); sources are listed in studio/samples/CREDITS.md. A chosen photo
// is copied into the website like any upload, so the owner can replace it and
// visitors never contact another server.

// name: [width, height, small width, description, short caption]
export const SAMPLE_PHOTOS = {
  'cafe-1': [1440, 961, 640, "Latte, black coffee, a doughnut and water on a round wooden table", "Morning table"],
  'cafe-2': [1440, 960, 640, "A warm, quiet café with round tables, a leather bench and a brick wall", "The room"],
  'cafe-3': [1440, 960, 640, "Sandwich, pickle, crisps and greens on a white plate", "Lunch plate"],
  'cafe-4': [1440, 960, 640, "Two hands holding a cup of coffee with leaf-shaped latte art", "Poured by hand"],
  'cafe-5': [1080, 1440, 480, "Sliced seeded loaf on a wooden board", "Seeded loaf"],
  'cafe-6': [1440, 960, 640, "Rustic olive bread with bowls of olives on linen", "Olive bread"],
  'shop-1': [1440, 960, 640, "Shelves stacked with white and unglazed pottery", "The shelves"],
  'shop-2': [1440, 960, 640, "Rows of glazed bottles and vases in sage, blue and olive", "Glaze study"],
  'shop-3': [1440, 960, 640, "A candle in a glass jar beside its lid on weathered wood", "Jar candle"],
  'shop-4': [960, 1440, 427, "A lit jar candle and a small tin on a wooden table", "Evening light"],
  'shop-5': [1440, 957, 640, "A coiled tan leather belt on a pale surface", "Tan belt"],
  'shop-6': [1440, 960, 640, "Hands shaping clay on a pottery wheel, in black and white", "At the wheel"],
  'trade-1': [1440, 960, 640, "Weathered hands measuring a turned wooden piece with calipers", "Measured twice"],
  'trade-2': [1440, 960, 640, "A woodworking shop lit by warm task lamps", "The workshop"],
  'trade-3': [1440, 810, 640, "Hands using a long hand plane at a workbench", "Planing"],
  'trade-4': [1440, 960, 640, "A tidy wall of hand tools", "Everything in its place"],
  'professional-1': [1440, 1035, 640, "A hand writing in a notebook beside three small succulents", "Taking notes"],
  'professional-2': [1440, 950, 640, "A bright, calm office with a white table and chairs", "The office"],
  'professional-3': [1440, 954, 640, "A white stairwell with pale wooden handrails", "Quiet detail"],
  'professional-4': [960, 1440, 427, "The curved balconies of a modern building against a pale sky", "Curves"],
  'music-1': [1440, 960, 640, "A crowd with raised hands facing an amber-lit stage", "Full house"],
  'music-2': [1440, 960, 640, "A hand-heart held up above a concert crowd under warm lights", "From the crowd"],
  'music-3': [1440, 960, 640, "A hand picking a semi-hollow electric guitar", "Soundcheck"],
  'music-4': [1440, 1176, 640, "Faders on a studio mixing desk", "In the studio"],
  'music-5': [1440, 1152, 640, "A turntable arm resting on a white vinyl record", "Side one"],
  'portfolio-1': [1440, 810, 640, "Layers of blue mountain ridges fading into haze", "Blue ridges"],
  'portfolio-2': [1440, 1030, 640, "A rocky coastline meeting white surf, seen from above", "Coastline"],
  'portfolio-3': [1079, 1440, 480, "A tiny walker crossing sunlit desert dunes", "Dunes"],
  'portfolio-4': [1152, 1440, 512, "A misty mountain framed by dark fir trees", "Mist"],
  'portfolio-5': [1440, 1080, 640, "A teal spiral staircase seen from above", "Spiral"],
  'portfolio-6': [960, 1440, 427, "A concrete building with warmly lit windows", "Concrete"],
  'portfolio-7': [1440, 960, 640, "Tulips in a vase beside a window in low light", "Window light"],
  'portfolio-8': [961, 1440, 427, "A person in a hat sitting beside a turquoise lake", "By the lake"],
  'event-1': [1440, 960, 640, "A rustic hall with long set tables and strings of lights", "The hall"],
  'event-2': [1440, 820, 640, "A place setting with a pine cone name card and glassware", "Your seat"],
  'event-3': [960, 1440, 427, "A white and peach bouquet resting on a wooden chair", "The bouquet"],
  'event-4': [1440, 960, 640, "Daisies and pink flowers glowing in warm light", "In bloom"],
  'brand-1': [1440, 1080, 640, "Scalloped wall tiles in soft pastel colours", "Tiles"],
  'brand-2': [1440, 968, 640, "White marble with dark grey veins", "Marble"],
};

const numbered = (set, ...order) => order.map((n) => `${set}-${n}`);

/** Photos that belong together, best opening picture first. */
export const PHOTO_SETS = {
  cafe: numbered('cafe', 1, 4, 2, 6, 3, 5),
  // A loaf, olive bread and a sandwich plate, to match the starter's recipes.
  recipes: numbered('cafe', 1, 5, 6, 3, 2, 4),
  shop: numbered('shop', 4, 3, 2, 5, 1, 6),
  goods: numbered('shop', 2, 6, 3, 5, 4, 1),
  trade: numbered('trade', 1, 4, 2, 3),
  professional: numbered('professional', 2, 1, 4, 3),
  music: numbered('music', 1, 3, 2, 5, 4),
  portfolio: numbered('portfolio', 1, 7, 2, 5, 3, 6, 4, 8),
  event: numbered('event', 1, 3, 4, 2),
  brand: ['shop-2', 'brand-1', 'shop-3', 'brand-2', 'shop-5', 'shop-1'],
  // The same families with a different opening picture, so sibling designs differ.
  tools: numbered('trade', 4, 3, 2, 1),
  desk: numbered('professional', 3, 1, 2, 4),
  guide: numbered('professional', 1, 3, 4, 2),
  crowd: numbered('music', 2, 4, 1, 3, 5),
  acoustic: numbered('music', 3, 5, 4, 1, 2),
  night: numbered('portfolio', 6, 5, 7, 4, 1, 3, 8, 2),
  coast: numbered('portfolio', 2, 8, 3, 1, 7, 4, 5, 6),
  party: numbered('event', 4, 2, 1, 3),
  garden: numbered('event', 3, 4, 2, 1),
};

const SMALL = '-s';

/** The file inside studio/ behind a sample's place in the website, if it is one. */
export function samplePath(path) {
  const [, name, small = ''] = /^media\/sample-([a-z]+-\d)(-s)?\.webp$/.exec(path) ?? [];
  return Object.hasOwn(SAMPLE_PHOTOS, name ?? '') ? `samples/${name}${small}.webp` : '';
}

export function sampleMedia(name) {
  const [width, height, small, alt] = SAMPLE_PHOTOS[name];
  const file = (suffix, w) => ({ path: `media/sample-${name}${suffix}.webp`, width: w, type: 'image/webp' });
  return { kind: 'image', name: `${name}.webp`, alt, decorative: false, width, height, inks: [], sample: true, files: [file(SMALL, small), file('', width)] };
}

/**
 * Hang a set of sample photos in every empty picture frame of a new website.
 * The home page's opening picture gets the first photo of the set.
 */
export function addSamplePhotos(site, set) {
  const names = PHOTO_SETS[set];
  if (!names) return site;
  let next = 0;
  const hang = () => {
    const name = names[next % names.length];
    next += 1;
    const id = `sample-${name}`;
    site.media[id] ??= sampleMedia(name);
    return id;
  };
  for (const page of site.pages) {
    for (const section of page.sections) {
      if (section.type === 'hero' && section.layout !== 'simple' && !section.image) section.image = hang();
      if ((section.type === 'media' || section.type === 'recipe') && !section.image) section.image = hang();
      if (section.type === 'gallery' && !section.items.length) {
        const count = section.layout === 'strip' ? 5 : names.length;
        section.items = Array.from({ length: Math.min(count, names.length) }, () => {
          const image = hang();
          return { image, caption: SAMPLE_PHOTOS[image.slice('sample-'.length)][4], category: '' };
        });
      }
      if (section.type === 'slideshow' || section.type === 'products') {
        for (const item of section.items) if (!item.image) item.image = hang();
      }
    }
  }
  return site;
}
