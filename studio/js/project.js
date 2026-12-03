// Everything about "this website on this device": autosave, media bytes, the
// GitHub connection, sync, backup and download.

import { buildSite, publicUrl } from '../../engine/build.js';
import { MEDIA_PATH, mediaPaths, newId, normalizeSite, usedMediaIds } from '../../engine/model.js';
import { unlocker } from '../../engine/lock.js';
import { sealSite } from '../../engine/private.js';
import { mergeVault, openMembers, pruneVault, sealMembers } from '../../engine/members.js';
import { backupFiles, readBackup } from '../../engine/backup.js';
import { createZip, readZip } from '../../engine/zip.js';
import { createGitHub, parseRepo, toBase64 } from './github.js';
import { EDIT_PAGE } from '../../engine/editpage.js';

const TYPES = { webp: 'image/webp', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', avif: 'image/avif', ico: 'image/x-icon', mp4: 'video/mp4', webm: 'video/webm', mp3: 'audio/mpeg', m4a: 'audio/mp4', ogg: 'audio/ogg', wav: 'audio/wav', woff2: 'font/woff2', woff: 'font/woff', ttf: 'font/ttf', otf: 'font/otf', pdf: 'application/pdf', zip: 'application/zip', epub: 'application/epub+zip', txt: 'text/plain', csv: 'text/csv' };
export const mimeOf = (path) => TYPES[path.split('.').pop()] ?? 'application/octet-stream';

export function createProject({ db, fetch, URL: urls = globalThis.URL, studioBase }) {
  const bytesCache = new Map();
  const urlCache = new Map();
  let remote = null;
  let connection = null;
  let github = null;
  let localMode = false;
  // The folder's website, handed over only by the server on this computer.
  let localSite = null;
  // Passwords for private pages live in memory only, for this visit.
  const passwords = new Map();
  const sealCache = new Map();
  const status = { baseSha: '', dirty: false };

  const local = (path) => new URL(path, studioBase).href;

  async function fetchOptional(path, as) {
    try {
      const response = await fetch(local(path), { cache: 'no-store' });
      if (!response.ok) return null;
      return as === 'bytes' ? new Uint8Array(await response.arrayBuffer()) : await response.json();
    } catch {
      return null;
    }
  }

  /** Look on this device, then on the published site, then on GitHub. */
  async function read(path) {
    if (!MEDIA_PATH.test(path)) return null;
    let bytes = bytesCache.get(path) ?? (await db.get(`media:${path}`));
    if (!bytes) {
      bytes = (await fetchOptional(`../${path}`, 'bytes')) ?? (remote ? await remote.media(path).catch(() => null) : null);
      if (bytes) await db.set(`media:${path}`, bytes);
    }
    if (bytes) bytesCache.set(path, bytes);
    return bytes ?? null;
  }

  async function put(path, bytes) {
    bytesCache.set(path, bytes);
    await db.set(`media:${path}`, bytes);
  }

  /** The only form of the document that may leave memory. */
  // What members-only pages and sections hold stays on this device (and on the owner's server), never in what is written down.
  const heldMembers = async () => (await db.get('members-vault')) ?? {};
  const reopen = async (site) => openMembers(normalizeSite(site), await heldMembers());
  const here = (site) => {
    try {
      return new URL(publicUrl(site, studioBase)).pathname;
    } catch {
      return '/';
    }
  };
  async function seal(site) {
    const sealed = await sealSite(normalizeSite(site), passwords, sealCache, { read, write: put });
    const { site: out, vault } = sealMembers(sealed, here(sealed), new Date().toISOString().slice(0, 10));
    const before = await heldMembers();
    const after = pruneVault(out, mergeVault(before, vault));
    if (JSON.stringify(after) !== JSON.stringify(before)) await db.set('members-vault', after);
    return out;
  }

  const dictionary = (code) => fetchOptional(`locales/${code}.json`);

  const readFont = (file) => fetchOptional(`../engine/fonts/${file}`, 'bytes');

  const project = {
    status,
    read,
    readFont,
    dictionary,
    put,
    seal,
    passwords,

    get persistent() {
      return db.persistent;
    },
    get connection() {
      return connection;
    },
    get github() {
      return github;
    },
    size: (path) => bytesCache.get(path)?.length ?? 0,
    sizes: () => new Map([...bytesCache].map(([k, v]) => [k, v.length])),

    /** Object URLs for the preview; call `prepare` first. */
    url: (path) => urlCache.get(path) ?? '',
    async prepare(paths) {
      await Promise.all(
        paths.map(async (path) => {
          if (urlCache.has(path)) return;
          const bytes = await read(path);
          if (bytes) urlCache.set(path, urls.createObjectURL(new Blob([bytes], { type: mimeOf(path) })));
        }),
      );
    },

    async saved() {
      const record = await db.get('project');
      if (!record) return null;
      Object.assign(status, { baseSha: record.baseSha ?? '', dirty: Boolean(record.dirty) });
      return reopen(record.site);
    },
    async save(site, history) {
      const sealed = await seal(site);
      await db.set('project', { site: sealed, baseSha: status.baseSha, dirty: status.dirty });
      if (history) {
        // Undo history holds earlier plain text, so it is not written down
        // while the site has private pages.
        if (sealed.pages.some((p) => p.private)) await db.delete('history');
        else await db.set('history', history);
      }
    },
    history: () => db.get('history'),

    /* ---------- drafts: named copies to come back to ---------- */
    async drafts() {
      const keys = (await db.keys()).filter((k) => String(k).startsWith('draft:'));
      const all = await Promise.all(keys.map((k) => db.get(k)));
      return all.sort((a, b) => b.updated - a.updated);
    },
    async saveDraft(name, site, id = newId('d')) {
      const draft = { id, name: name.trim() || 'Untitled draft', updated: Date.now(), site: await seal(site) };
      await db.set(`draft:${id}`, draft);
      return draft;
    },
    async openDraft(id) {
      const draft = await db.get(`draft:${id}`);
      if (!draft) throw new Error('That draft is no longer here.');
      return reopen(draft.site);
    },
    deleteDraft: (id) => db.delete(`draft:${id}`),

    /** Reading and writing media, for opening a locked page's own files. */
    files: { read, write: put },

    /** What members-only pieces hold on this device, and a way to add what the owner's server sends back. */
    members: {
      vault: heldMembers,
      async remember(items) {
        await db.set('members-vault', mergeVault(await heldMembers(), items));
      },
    },

    /* ---------- the seller key for locked downloads ---------- */
    sellerKey: () => db.get('sellerKey'),
    async setSellerKey(value) {
      const key = String(value).trim();
      if (!unlocker.isSellerKey(key)) throw new Error('That is not a seller key. It starts with “seller-” and is 50 characters long.');
      await db.set('sellerKey', key);
    },

    /* ---------- editing a folder on this computer ---------- */
    get localMode() {
      return localMode;
    },
    async detectLocal() {
      const found = await fetchOptional('../__lightpost');
      localMode = found?.local === true;
      localSite = localMode ? (found.site ?? null) : null;
      return localMode;
    },
    async saveToFolder(site) {
      const clean = await seal(site);
      const files = [];
      for (const path of mediaPaths(clean, usedMediaIds(clean))) {
        const bytes = await read(path);
        if (bytes) files.push({ path, data: toBase64(bytes) });
      }
      const response = await fetch(local('../__lightpost'), { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Lightpost': '1' }, body: JSON.stringify({ site: clean, files }) });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || 'The folder could not be saved.');
      status.dirty = false;
      return result;
    },


    /**
     * Settings published next to this editor, and the website in the folder when
     * editing on this computer. The website itself is never published as data:
     * it can hold hidden sections and the addresses of unlisted pages.
     */
    async published() {
      const config = await fetchOptional('config.json');
      return { site: localSite ? await reopen(localSite) : null, config: config ?? {} };
    },

    async restoreConnection() {
      const stored = await db.get('connection');
      if (!stored) return null;
      connection = stored;
      github = createGitHub({ ...stored, fetch });
      return stored;
    },

    async connect({ repo, token, branch = '', remember = true }) {
      const name = parseRepo(repo);
      if (!name) throw new Error('Type the repository as “your-name/your-website”, or paste its GitHub address.');
      const key = String(token ?? '').trim();
      if (!/^(github_pat_|ghp_|gho_)\w+$/.test(key)) throw new Error('That does not look like a GitHub token. It starts with “github_pat_”.');
      const client = createGitHub({ token: key, repo: name, branch, fetch });
      const info = await client.connect();
      connection = { repo: name, token: key, branch: info.branch };
      github = client;
      if (remember) await db.set('connection', connection);
      else await db.delete('connection');
      return info;
    },

    async disconnect() {
      connection = null;
      github = null;
      remote = null;
      status.baseSha = '';
      await db.delete('connection');
    },

    /** Fetch the copy on GitHub and make it the base we are editing. */
    async pull(ref) {
      const loaded = await github.load(ref);
      remote = loaded;
      const site = await reopen(loaded.site);
      if (!ref) Object.assign(status, { baseSha: loaded.siteSha, dirty: false });
      return site;
    },

    /**
     * Called on start-up when connected.
     * @returns {Promise<{action: 'none'|'updated'|'conflict', site?: object}>}
     */
    async sync() {
      if (!github) return { action: 'none' };
      const sha = await github.siteSha();
      if (!status.baseSha || sha === status.baseSha) {
        remote ??= await github.load().catch(() => null);
        return { action: 'none' };
      }
      if (status.dirty) return { action: 'conflict' };
      return { action: 'updated', site: await project.pull() };
    },

    async publish(site, { force = false, onProgress } = {}) {
      const clean = await seal(site);
      const result = await github.publish({
        site: clean,
        paths: mediaPaths(clean, usedMediaIds(clean)),
        read,
        expectedSha: force ? '' : status.baseSha,
        onProgress,
      });
      Object.assign(status, { baseSha: result.siteSha, dirty: false });
      await project.save(clean);
      return result;
    },

    /** A version of the site on GitHub (now, or at a commit), without making it the one being edited. */
    async peek(ref) {
      return reopen((await github.load(ref)).site);
    },

    /**
     * Everything needed to start over on another device: the site, its
     * pictures, the saved drafts and the list of published versions. It is also
     * a valid copy of the repository's content/ folder.
     */
    async backup(site, { revisions = [] } = {}) {
      const clean = await seal(site);
      const media = new Map();
      const missing = [];
      for (const path of mediaPaths(clean)) {
        const bytes = await read(path);
        if (bytes) media.set(path, bytes);
        else missing.push(path);
      }
      const drafts = await project.drafts();
      return { zip: createZip(backupFiles({ site: clean, media, drafts, revisions })), missing, drafts: drafts.length };
    },

    /**
     * Make sure these pictures are on this device, fetching any that are only in an
     * earlier published version. Returns the paths that could not be found.
     */
    async bringPictures(paths, ref) {
      const lost = [];
      let loaded = null;
      for (const path of paths) {
        if (await read(path)) continue;
        try {
          loaded ??= await github.load(ref);
          const bytes = await loaded.media(path);
          if (bytes) await put(path, bytes);
          else lost.push(path);
        } catch {
          lost.push(path);
        }
      }
      return lost;
    },

    /** Check a backup file completely. Changes nothing. */
    async inspectBackup(bytes) {
      return readBackup(await readZip(bytes));
    },

    /** Put a checked backup in place: pictures, drafts (never replacing a different one) and the version list. */
    async applyBackup(plan) {
      for (const [path, data] of plan.media) await put(path, data);
      for (const draft of plan.drafts) {
        const existing = await db.get(`draft:${draft.id}`);
        if (!existing) await db.set(`draft:${draft.id}`, draft);
        else if (JSON.stringify(existing.site) !== JSON.stringify(draft.site)) {
          const id = newId('d');
          await db.set(`draft:${id}`, { ...draft, id, name: `${draft.name} (restored)` });
        }
      }
      if (plan.revisions.length) await db.set('backupRevisions', plan.revisions);
      return plan.site;
    },
    backupRevisions: async () => (await db.get('backupRevisions')) ?? [],
    /** When a backup was last made on this device, and how often to be reminded (days; 0 is never). */
    backupSchedule: async () => ({ last: Number(await db.get('lastBackup')) || 0, every: Number(await db.get('backupEvery')) || 0 }),
    markBackup: () => db.set('lastBackup', Date.now()),
    setBackupEvery: (days) => db.set('backupEvery', Number(days) || 0),

    async restoreBackup(bytes) {
      return project.applyBackup(await project.inspectBackup(bytes));
    },

    /** The finished website, ready to upload to any static host. */
    async website(site, { offline = false } = {}) {
      const result = await buildSite(await seal(site), { read, readFont, offline });
      if (result.site.publish.includeStudio && !offline) {
        // Bring the editor along, so the uploaded site can be edited from anywhere.
        const manifest = await fetchOptional('manifest.json');
        if (Array.isArray(manifest)) {
          const { version } = (await fetchOptional('config.json')) ?? {};
          const query = (name) => (version && /\.(m?js|css|html)$/.test(name) ? `?v=${version}` : '');
          const copies = await Promise.all(manifest.map(async (name) => [name, await fetchOptional(`../${name}${query(name)}`, 'bytes')]));
          if (copies.every(([, bytes]) => bytes)) {
            for (const [name, bytes] of copies) result.files.set(name, bytes);
            result.files.set('studio/manifest.json', JSON.stringify(manifest));
            result.files.set('edit/index.html', EDIT_PAGE);
          }
        }
      }
      return { zip: createZip(result.files), missing: result.missing, count: result.files.size };
    },

    /** Forget this website on this device. */
    async reset() {
      await db.clear();
      bytesCache.clear();
      urlCache.forEach((url) => urls.revokeObjectURL(url));
      urlCache.clear();
      connection = null;
      github = null;
      remote = null;
      passwords.clear();
      sealCache.clear();
      Object.assign(status, { baseSha: '', dirty: false });
    },
  };
  return project;
}
