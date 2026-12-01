// Small hand-drawn line icons (24x24). Inline SVG: no icon font, no requests.

const P = {
  link: '<path d="M10 14a4 4 0 0 0 6 .4l3-3a4 4 0 0 0-5.7-5.7l-1.1 1.1M14 10a4 4 0 0 0-6-.4l-3 3a4 4 0 0 0 5.7 5.7l1.1-1.1"/>',
  email: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m4 7 8 6 8-6"/>',
  phone: '<path d="M6 3h3l2 5-2.5 1.5a11 11 0 0 0 6 6L16 13l5 2v3a3 3 0 0 1-3 3A15 15 0 0 1 3 6a3 3 0 0 1 3-3Z"/>',
  message: '<path d="M4 5h16v11H9l-5 4Z"/>',
  pin: '<path d="M12 21s7-6.2 7-11a7 7 0 1 0-14 0c0 4.8 7 11 7 11Z"/><circle cx="12" cy="10" r="2.5"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>',
  instagram: '<rect x="3.5" y="3.5" width="17" height="17" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17" cy="7" r=".6" fill="currentColor"/>',
  facebook: '<circle cx="12" cy="12" r="9"/><path d="M15.5 8H14c-1.4 0-2 .8-2 2.2V21M9.5 13h5"/>',
  youtube: '<rect x="2.5" y="6" width="19" height="12" rx="4"/><path d="m10.5 9.5 4.5 2.5-4.5 2.5Z"/>',
  tiktok: '<path d="M14 4v11a4 4 0 1 1-4-4M14 4c.5 3 2.5 4.8 5 5"/>',
  x: '<path d="m4 4 16 16M20 4 4 20"/>',
  threads: '<circle cx="12" cy="12" r="4"/><path d="M16 8v5.5a2.5 2.5 0 0 0 5 0V12a9 9 0 1 0-4 7.5"/>',
  linkedin: '<rect x="3.5" y="3.5" width="17" height="17" rx="2"/><path d="M8 10.5V17M8 7.2v.1M12 17v-6.500M12 13.500c0-4 5-4 5 0V17"/>',
  github: '<path d="M9 21v-3c-4 1-4-2-6-2.500M15 21v-4c0-1-.3-1.700-.8-2 2.800-.3 5.300-1.400 5.300-5.500a4 4 0 0 0-1.100-3c.1-.8.1-1.800-.3-2.900-1.300 0-2.6.8-3.100 1.200a11 11 0 0 0-6 0C8.500 4.400 7.200 3.600 5.900 3.600c-.4 1.100-.4 2.100-.3 2.900a4 4 0 0 0-1.100 3c0 4.100 2.500 5.200 5.300 5.500-.5.300-.8 1-.8 2"/>',
  pinterest: '<circle cx="12" cy="12" r="9"/><path d="m9.500 20.500 2.300-9M10 14c3 2.500 7 .5 7-3a5 5 0 0 0-10-.5c0 1 .3 1.800.8 2.300"/>',
  music: '<path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/>',
  camera: '<path d="M4 8h3l1.500-3h7L17 8h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1Z"/><circle cx="12" cy="13" r="3.500"/>',
  cart: '<path d="M3 4h2l2.500 11h10L20 8H6.200"/><circle cx="9" cy="19" r="1.400"/><circle cx="17" cy="19" r="1.400"/>',
  calendar: '<rect x="3.500" y="5" width="17" height="15" rx="2"/><path d="M8 3v4M16 3v4M4 10h16"/>',
  star: '<path d="m12 3 2.700 5.800 6.300.8-4.600 4.400 1.200 6.300-5.600-3.100-5.600 3.100 1.200-6.300L3 9.600l6.300-.8Z"/>',
  heart: '<path d="M12 20S3.500 15 3.500 9A4.500 4.500 0 0 1 12 7a4.500 4.500 0 0 1 8.500 2c0 6-8.500 11-8.500 11Z"/>',
  gift: '<path d="M4 11h16v9H4zM3 7h18v4H3zM12 7v13M12 7C9 7 7 6 7.500 4.500S11 3.500 12 7c1-3.500 4-4 4.500-2.500S15 7 12 7Z"/>',
  download: '<path d="M12 4v11m-5-5 5 5 5-5M4 20h16"/>',
  sparkle: '<path d="M12 3c.8 5 4 8.200 9 9-5 .8-8.200 4-9 9-.8-5-4-8.200-9-9 5-.8 8.200-4 9-9Z"/>',
  coffee: '<path d="M5 9h11v5a5 5 0 0 1-5 5h-1a5 5 0 0 1-5-5ZM16 10h1.500a2.500 2.500 0 0 1 0 5H16M8 3v3M12 3v3"/>',
  leaf: '<path d="M5 19C4 10 10 4 20 4c0 10-6 16-15 15ZM5 19c3-5 6-8 11-11"/>',
  paw: '<circle cx="7" cy="9" r="1.800"/><circle cx="12" cy="6.500" r="1.800"/><circle cx="17" cy="9" r="1.800"/><path d="M7.500 17.500c0-3 2.200-5.500 4.500-5.500s4.500 2.500 4.500 5.500c0 2-2 2.500-4.500 1.500-2.500 1-4.500.5-4.500-1.500Z"/>',
  scissors: '<circle cx="6" cy="7" r="2.500"/><circle cx="6" cy="17" r="2.500"/><path d="M8 8.500 20 17M8 15.500 20 7"/>',
  wrench: '<path d="M14.500 6a4.500 4.500 0 0 0-4 6.200L4 18.700 5.300 20l6.500-6.500a4.500 4.500 0 0 0 6.100-5.600l-3 3-2.800-2.800 3-3a4.500 4.500 0 0 0-.6-.1Z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.600 5.600 7 7M17 17l1.400 1.400M5.600 18.400 7 17M17 7l1.400-1.400"/>',
  moon: '<path d="M19 14.500A8 8 0 0 1 9.500 5a8 8 0 1 0 9.500 9.500Z"/>',
  mountain: '<path d="m3 19 6.500-11 4 6.500 2-3L21 19Z"/>',
  cake: '<path d="M4 20h16M5 20v-7h14v7M5 16c2 1.500 3.500-1.500 7 0s5-1.500 7 0M12 13V9M12 5.500c1 1 1 2.500 0 2.500s-1-1.500 0-2.500Z"/>',
  flower: '<circle cx="12" cy="12" r="2.500"/><path d="M12 9.500C9 6 10 3.500 12 3.500s3 2.500 0 6ZM14.500 12c3.500-3 6-2 6 0s-2.500 3-6 0ZM12 14.500c3 3.500 2 6 0 6s-3-2.500 0-6ZM9.500 12c-3.500 3-6 2-6 0s2.500-3 6 0Z"/>',
  anchor: '<circle cx="12" cy="5.500" r="2"/><path d="M12 7.500V20M8 11h8M4.500 14c.5 4 4 6 7.500 6s7-2 7.500-6"/>',
  bolt: '<path d="M13 3 5 13.500h6L10 21l9-11h-6.500Z"/>',
  house: '<path d="m3.500 11 8.500-7 8.500 7M6 10v10h12V10M10 20v-5.500h4V20"/>',
  brush: '<path d="M18.500 3.500c1.500 1 .5 3-6 10l-3-3c7-6.500 8-7.500 9-7ZM9 11c-2.500.5-3 2.500-3 4.500 0 1.500-1 2.500-2.500 3 4 2 8.500.5 8.500-4"/>',
  grid: '<rect x="4" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.5"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3.2 3.4 3.2 14.6 0 18M12 3c-3.2 3.4-3.2 14.6 0 18"/>',
  book: '<path d="M12 6.5C10 5 7 4.6 4 5v13c3-.4 6 0 8 1.500 2-1.500 5-1.900 8-1.500V5c-3-.4-6 0-8 1.500ZM12 6.500V19.500"/>',
  puzzle: '<path d="M10 4.500a2 2 0 0 1 4 0V6h4v4h-1.500a2 2 0 0 0 0 4H18v5h-4v-1.500a2 2 0 0 0-4 0V19H6v-4h1.500a2 2 0 0 0 0-4H6V6h4Z"/>',
  gauge: '<path d="M4 17a8 8 0 1 1 16 0M12 17l4-5"/><circle cx="12" cy="17" r="1.200"/>',
  terminal: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m7 9.500 3 2.500-3 2.500M12.500 15H17"/>',
  search: '<circle cx="11" cy="11" r="6.500"/><path d="m16 16 4.500 4.500"/>',
  bluesky: '<path d="M12 11C10.500 8 7.500 5 4.500 4.500 3.500 6 4 9 5 10.500c.800 1.200 2.500 1.500 3.500 1.200-1.800.500-3 1.500-1.800 3.500 1.800 2.500 4.200.500 5.300-2.200 1.100 2.700 3.500 4.700 5.300 2.200 1.200-2 0-3-1.800-3.500 1 .300 2.700 0 3.500-1.200 1-1.500 1.500-4.500.500-6C16.500 5 13.500 8 12 11Z"/>',
  mastodon: '<path d="M5 8c0-2.500 1.700-3.800 4-3.800h6c2.300 0 4 1.300 4 3.800v5c0 2.500-1.700 4-4 4h-1.500c0 1.500-2 2.300-4 1.500-1.800-.700-1.800-2-1.500-3.500C5.800 15.400 5 14.300 5 13Z"/><path d="M8.500 14V9.500l3.500 3.500 3.500-3.500V14"/>',
  discord: '<path d="M6 7c2-1.200 4-1.600 6-1.600S16 5.800 18 7c1.500 2.500 2.300 5.500 2.300 9-1.500 1.300-3 1.800-4.200 2l-1-1.800M18 7M6 7C4.500 9.500 3.700 12.500 3.700 16 5.200 17.300 6.700 17.800 7.900 18l1-1.800M8.500 15.500c2 .8 5 .8 7 0"/><circle cx="9" cy="11.500" r="1.200"/><circle cx="15" cy="11.500" r="1.200"/>',
  twitch: '<path d="M5 3h15v10l-4 4h-4l-3 3v-3H5ZM11 7v4M15 7v4"/>',
  whatsapp: '<path d="M4 20l1.200-4A8.500 8.500 0 1 1 8 18.800Z"/><path d="M9 8.500c0 3.500 3 6.500 6.500 6.500l1-1.500-2-1-1 .8c-1-.5-1.800-1.300-2.300-2.300l.8-1-1-2Z"/>',
  telegram: '<path d="M21 4 3 11l5.500 2L10 19l3-3.500 4.500 3.500Z"/><path d="m8.500 13 8-6"/>',
  snapchat: '<path d="M12 3.500c-3 0-4.500 2.200-4.500 4.800v2c-1 .5-2.500.500-3 .300.500 1.200 2 1.700 3 2-.400 1.500-1.500 2.500-3 3 1.500.800 3 .500 4 1 .500.800 1.300 1.900 3.500 1.900s3-1.100 3.500-1.900c1-.500 2.500-.200 4-1-1.500-.500-2.600-1.500-3-3 1-.300 2.500-.800 3-2-.500.200-2 .200-3-.300v-2C16.500 5.700 15 3.500 12 3.500Z"/>',
  reddit: '<ellipse cx="12" cy="14" rx="8" ry="5.500"/><circle cx="8.800" cy="13.500" r="1.100"/><circle cx="15.200" cy="13.500" r="1.100"/><path d="M9.500 16.500c1.500 1 3.500 1 5 0M12 8.500l1-4.500 4 1"/><circle cx="18" cy="5.500" r="1.200"/>',
  spotify: '<circle cx="12" cy="12" r="9"/><path d="M7 9.500c3.500-1 7.500-.800 10.500 1M7.500 12.500c3-.800 6-.600 8.500.800M8 15.300c2.500-.600 5-.400 7 .700"/>',
  soundcloud: '<path d="M10 17h8.500a3.500 3.500 0 0 0 .300-7A5.500 5.500 0 0 0 10 8.500ZM10 8.500V17M7 10v7M4 12.500v4.500"/>',
  vimeo: '<path d="M3 9c3-3 4.500-1.500 5 1l1.500 5c1.500 2.500 3 1 5-2.500s1.500-6.500-1.500-5.500c1-3.500 6.500-3 6.500 1 0 4-4 9-7.500 10-2.500.500-3.500-1.500-4-3.500L7 10c-.500-1.500-1.500-1.500-4 1"/>',
  medium: '<circle cx="8" cy="12" r="5"/><ellipse cx="16.500" cy="12" rx="2" ry="5"/><path d="M21 7.500v9"/>',
  substack: '<path d="M5 4h14M5 8h14M5 12h14v9l-7-4.500L5 21Z"/>',
  patreon: '<circle cx="14.500" cy="9.500" r="5.500"/><path d="M4 4v16"/>',
  kofi: '<path d="M4 8h12v6a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5ZM16 9.500h1.500a2.500 2.500 0 0 1 0 5H16"/><path d="M9.500 15.500S7 14 7 12.200a1.700 1.700 0 0 1 2.500-1.300 1.700 1.700 0 0 1 2.500 1.300C12 14 9.500 15.500 9.500 15.500Z"/>',
  dribbble: '<circle cx="12" cy="12" r="9"/><path d="M5 8c4 1 9 .500 13.500-2M3.200 13c5-.5 10 1.500 12.500 6.500M9 3.500c3 3.500 5 8 5.500 16.500"/>',
  tumblr: '<path d="M14 21c-3.500 0-4.500-2-4.500-4V10H7V7c2.500-.800 3.500-2.500 3.700-4H14v4h3.500v3H14v5.500c0 1.500.800 2 2.500 1.500"/>',
  rss: '<path d="M5 5a14 14 0 0 1 14 14M5 11a8 8 0 0 1 8 8"/><circle cx="6" cy="18" r="1.500"/>',
  play: '<path d="m8 5 11 7-11 7Z" fill="currentColor"/>',
};

/** Networks that are recognised from a link, and drawn, but not offered in the icon picker. */
export const NETWORK_ICONS = ['bluesky', 'mastodon', 'discord', 'twitch', 'whatsapp', 'telegram', 'snapchat', 'reddit', 'spotify', 'soundcloud', 'vimeo', 'medium', 'substack', 'patreon', 'kofi', 'dribbble', 'tumblr', 'rss'];

export const ICON_NAMES = Object.keys(P).filter((n) => n !== 'play' && !NETWORK_ICONS.includes(n));

export function icon(name, cls = 'icon') {
  return `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${P[name] ?? P.link}</svg>`;
}

const HOSTS = [
  [/(^|\.)instagram\.com$/, 'instagram', 'Instagram'],
  [/(^|\.)(facebook\.com|fb\.me)$/, 'facebook', 'Facebook'],
  [/(^|\.)(youtube\.com|youtu\.be)$/, 'youtube', 'YouTube'],
  [/(^|\.)tiktok\.com$/, 'tiktok', 'TikTok'],
  [/(^|\.)(x\.com|twitter\.com)$/, 'x', 'X'],
  [/(^|\.)threads\.(net|com)$/, 'threads', 'Threads'],
  [/(^|\.)linkedin\.com$/, 'linkedin', 'LinkedIn'],
  [/(^|\.)github\.com$/, 'github', 'GitHub'],
  [/(^|\.)pinterest\.[a-z.]+$/, 'pinterest', 'Pinterest'],
  [/(^|\.)bsky\.(app|social)$/, 'bluesky', 'Bluesky'],
  [/(^|\.)(mastodon\.[a-z.]+|mstdn\.[a-z.]+|fosstodon\.org|hachyderm\.io)$/, 'mastodon', 'Mastodon'],
  [/(^|\.)(discord\.com|discord\.gg)$/, 'discord', 'Discord'],
  [/(^|\.)twitch\.tv$/, 'twitch', 'Twitch'],
  [/(^|\.)(whatsapp\.com|wa\.me)$/, 'whatsapp', 'WhatsApp'],
  [/(^|\.)(telegram\.(me|org)|t\.me)$/, 'telegram', 'Telegram'],
  [/(^|\.)snapchat\.com$/, 'snapchat', 'Snapchat'],
  [/(^|\.)reddit\.com$/, 'reddit', 'Reddit'],
  [/(^|\.)spotify\.com$/, 'spotify', 'Spotify'],
  [/(^|\.)soundcloud\.com$/, 'soundcloud', 'SoundCloud'],
  [/(^|\.)vimeo\.com$/, 'vimeo', 'Vimeo'],
  [/(^|\.)medium\.com$/, 'medium', 'Medium'],
  [/(^|\.)substack\.com$/, 'substack', 'Substack'],
  [/(^|\.)patreon\.com$/, 'patreon', 'Patreon'],
  [/(^|\.)(ko-fi\.com|buymeacoffee\.com)$/, 'kofi', 'Support'],
  [/(^|\.)dribbble\.com$/, 'dribbble', 'Dribbble'],
  [/(^|\.)tumblr\.com$/, 'tumblr', 'Tumblr'],
  [/(^|\.)(bandcamp\.com|music\.apple\.com)$/, 'music', 'Music'],
];

/** Guess an icon and a spoken label from a link. */
export function describeLink(url) {
  if (url.startsWith('mailto:')) return { icon: 'email', label: 'Email' };
  if (url.startsWith('tel:')) return { icon: 'phone', label: 'Phone' };
  if (url.startsWith('sms:')) return { icon: 'message', label: 'Text message' };
  if (/\/(feed|rss)(\.xml)?\/?$|\.(rss|atom)$/.test(url.split(/[?#]/)[0])) return { icon: 'rss', label: 'RSS' };
  try {
    const host = new URL(url).hostname.toLowerCase();
    const hit = HOSTS.find(([re]) => re.test(host));
    return hit ? { icon: hit[1], label: hit[2] } : { icon: 'link', label: host.replace(/^www\./, '') };
  } catch {
    return { icon: 'link', label: 'Link' };
  }
}
