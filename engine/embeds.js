// Turn a pasted share link into a safe embed description. Only these services
// are ever framed, which keeps the Content-Security-Policy tight.

function parse(value) {
  const v = String(value ?? '').trim();
  if (!v) return null;
  try {
    const url = new URL(/^https?:\/\//i.test(v) ? v : `https://${v}`);
    return { url, host: url.hostname.replace(/^(www|m|music)\./, '').toLowerCase() };
  } catch {
    return null;
  }
}

function seconds(value) {
  if (!value) return 0;
  if (/^\d+$/.test(value)) return Number(value);
  const m = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/.exec(value);
  return m ? Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0) : 0;
}

export function parseVideo(value) {
  const p = parse(value);
  if (!p) return null;
  const { url, host } = p;
  const parts = url.pathname.split('/').filter(Boolean);
  let id = null;
  if (host === 'youtu.be') id = parts[0];
  else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    if (parts[0] === 'watch') id = url.searchParams.get('v');
    else if (['shorts', 'embed', 'live', 'v'].includes(parts[0])) id = parts[1];
  }
  if (id && /^[\w-]{11}$/.test(id)) {
    const start = seconds(url.searchParams.get('t') ?? url.searchParams.get('start'));
    return {
      provider: 'YouTube',
      id,
      portrait: parts[0] === 'shorts',
      origin: 'https://www.youtube-nocookie.com',
      src: `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0${start ? `&start=${start}` : ''}`,
      page: `https://www.youtube.com/watch?v=${id}${start ? `&t=${start}s` : ''}`,
    };
  }
  if (host === 'vimeo.com' || host === 'player.vimeo.com') {
    const index = parts.findIndex((x) => /^\d{6,}$/.test(x));
    if (index >= 0) {
      const vid = parts[index];
      // Unlisted Vimeo videos carry a private hash.
      const hash = url.searchParams.get('h') ?? (/^[0-9a-f]{8,}$/i.test(parts[index + 1] ?? '') ? parts[index + 1] : '');
      return {
        provider: 'Vimeo',
        id: vid,
        portrait: false,
        origin: 'https://player.vimeo.com',
        src: `https://player.vimeo.com/video/${vid}?autoplay=1&dnt=1${hash ? `&h=${encodeURIComponent(hash)}` : ''}`,
        page: `https://vimeo.com/${vid}${hash ? `/${hash}` : ''}`,
      };
    }
  }
  return null;
}

export function parseAudio(value) {
  const p = parse(value);
  if (!p) return null;
  const { url, host } = p;
  const parts = url.pathname.split('/').filter(Boolean).filter((x) => !x.startsWith('intl-'));
  if (host === 'open.spotify.com') {
    const [kind, id] = parts[0] === 'embed' ? parts.slice(1) : parts;
    if (['track', 'album', 'playlist', 'artist', 'episode', 'show'].includes(kind) && /^\w{10,}$/.test(id ?? '')) {
      return {
        provider: 'Spotify',
        origin: 'https://open.spotify.com',
        height: kind === 'track' || kind === 'episode' ? 152 : 380,
        src: `https://open.spotify.com/embed/${kind}/${id}`,
        page: `https://open.spotify.com/${kind}/${id}`,
      };
    }
  }
  if (host === 'soundcloud.com' && parts.length >= 2) {
    const page = `https://soundcloud.com/${parts.join('/')}`;
    return {
      provider: 'SoundCloud',
      origin: 'https://w.soundcloud.com',
      height: parts[1] === 'sets' ? 380 : 166,
      src: `https://w.soundcloud.com/player/?url=${encodeURIComponent(page)}&auto_play=true`,
      page,
    };
  }
  return null;
}
