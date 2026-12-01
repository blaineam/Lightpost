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
  play: '<path d="m8 5 11 7-11 7Z" fill="currentColor"/>',
};

export const ICON_NAMES = Object.keys(P).filter((n) => n !== 'play');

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
  [/(^|\.)(spotify\.com|soundcloud\.com|bandcamp\.com|music\.apple\.com)$/, 'music', 'Music'],
];

/** Guess an icon and a spoken label from a link. */
export function describeLink(url) {
  if (url.startsWith('mailto:')) return { icon: 'email', label: 'Email' };
  if (url.startsWith('tel:')) return { icon: 'phone', label: 'Phone' };
  if (url.startsWith('sms:')) return { icon: 'message', label: 'Text message' };
  try {
    const host = new URL(url).hostname.toLowerCase();
    const hit = HOSTS.find(([re]) => re.test(host));
    return hit ? { icon: hit[1], label: hit[2] } : { icon: 'link', label: host.replace(/^www\./, '') };
  } catch {
    return { icon: 'link', label: 'Link' };
  }
}
