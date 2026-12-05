// Is there a newer Lightpost? Works in the editor and in scripts: it only needs a fetch.
// It never throws, and an answer of null means "could not tell", which is never shown.

export const REPO = 'blaineam/lightpost';

/** "v1.2.3" or "1.2" as [1, 2, 3], or null. */
export function parseVersion(text) {
  const m = /^v?(\d+)\.(\d+)(?:\.(\d+))?(?:[-+].*)?$/.exec(String(text ?? '').trim());
  return m ? [Number(m[1]), Number(m[2]), Number(m[3] ?? 0)] : null;
}

/** True when `latest` is a higher version than `installed`. Anything unreadable is "no". */
export function isNewer(latest, installed) {
  const a = parseVersion(latest);
  const b = parseVersion(installed);
  if (!a || !b) return false;
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] > b[i];
  return false;
}

/** Takes out every `<tag>`, again until none is left, so tags made from the pieces of others (`<<b>b>`) go too. */
function dropTags(text) {
  let last;
  let out = text;
  do {
    last = out;
    out = out.replace(/<[^>]*>/g, '');
  } while (out !== last);
  return out;
}

/**
 * A release description in plain words: the first few lines of the text, with the Markdown marks taken off
 * (headings, bullets, bold, code, links). Plain text only, so it is always safe to show.
 */
export function plainNotes(markdown, { lines = 6, width = 160 } = {}) {
  return String(markdown ?? '')
    .split(/\r?\n/)
    .map((line) => dropTags(line
      .replace(/^\s*(?:#{1,6}\s+|[-*+]\s+|\d+[.)]\s+|>\s*)/, '')
      .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1'))
      .replace(/[*_`~]/g, '')
      .trim())
    .filter((line) => line && !/^(?:full changelog|what's changed)\b/i.test(line) && !/^https?:\/\/\S+$/.test(line))
    .slice(0, lines)
    .map((line) => (line.length > width ? `${line.slice(0, width - 1).trimEnd()}…` : line));
}

/** The newest release (or, failing that, the highest tag) on GitHub: { version, url, notes? } or null. */
export async function latestVersion(fetchFn, repo = REPO) {
  const get = async (path) => {
    try {
      const response = await fetchFn(`https://api.github.com/repos/${repo}/${path}`, { headers: { accept: 'application/vnd.github+json' } });
      return response.ok ? await response.json() : null;
    } catch {
      return null;
    }
  };
  const release = await get('releases/latest');
  if (release && parseVersion(release.tag_name)) return { version: release.tag_name.replace(/^v/, ''), url: String(release.html_url ?? `https://github.com/${repo}/releases`), ...(plainNotes(release.body).length && { notes: plainNotes(release.body) }) };
  const tags = await get('tags?per_page=30');
  const best = (Array.isArray(tags) ? tags : []).map((t) => t?.name).filter(parseVersion).sort((x, y) => (isNewer(x, y) ? -1 : isNewer(y, x) ? 1 : 0))[0];
  return best ? { version: best.replace(/^v/, ''), url: `https://github.com/${repo}/releases/tag/${best}` } : null;
}
