// Fair-use limits for hosted sites, so one site cannot cost more than it pays for.
//
// Defaults: 5 GB stored and 100 GB served a month per site, up to 10,000 files, and the live copies plus
// the newest few are kept (older ones are removed). Each limit can be changed for the platform
// (`STORAGE_LIMIT_BYTES`, `TRAFFIC_LIMIT_BYTES`) or for one site (`storage_limit_bytes`,
// `traffic_limit_bytes` in that site's settings). Only byte counts are stored, never who asked.

import { deleteFile } from './serve.js';

const GiB = 1024 ** 3;
export const DEFAULTS = { storage: 5 * GiB, traffic: 100 * GiB, files: 10000, keepRevs: 3 };
export const PRUNE_BATCH = 500;

export function limitsFor(env, settingsText) {
  let settings = {};
  try { settings = JSON.parse(settingsText ?? '{}'); } catch { /* defaults */ }
  const pick = (own, platform, fallback) => {
    const n = Number(settings[own] ?? platform);
    return Number.isFinite(n) && n > 0 ? n : fallback;
  };
  return { storage: pick('storage_limit_bytes', env.STORAGE_LIMIT_BYTES, DEFAULTS.storage), traffic: pick('traffic_limit_bytes', env.TRAFFIC_LIMIT_BYTES, DEFAULTS.traffic), files: DEFAULTS.files };
}

export const monthOf = (now) => new Date(now).toISOString().slice(0, 7);

/** Bytes and files a site holds: its published copies and its saved project. */
export async function storageUsed(control, id) {
  const files = await control.prepare('SELECT COALESCE(SUM(bytes), 0) AS bytes, COUNT(*) AS n FROM site_files WHERE site_id = ?').bind(id).first();
  const project = await control.prepare('SELECT size FROM projects WHERE site_id = ?').bind(id).first();
  return { bytes: files.bytes + (project?.size ?? 0), files: files.n };
}

export const recordFile = (control, id, rev, path, bytes, now) => control.prepare('INSERT INTO site_files (site_id, rev, path, bytes, updated) VALUES (?, ?, ?, ?, ?) ON CONFLICT(site_id, rev, path) DO UPDATE SET bytes = excluded.bytes, updated = excluded.updated').bind(id, rev, path, bytes, now).run();

export const recordTraffic = (control, id, bytes, now) => control.prepare('INSERT INTO traffic (site_id, month, bytes) VALUES (?, ?, ?) ON CONFLICT(site_id, month) DO UPDATE SET bytes = bytes + excluded.bytes').bind(id, monthOf(now), bytes).run();

/**
 * Remove old copies: every copy that is live on one of the site's hosts is kept, and so are the newest
 * few. A bounded number of files go each time; the rest go on the next publish.
 */
export async function prune(env, id, now, options) {
  const control = env.CONTROL;
  const revs = (await control.prepare('SELECT rev, MAX(updated) AS u FROM site_files WHERE site_id = ? GROUP BY rev ORDER BY u DESC, rev DESC').bind(id).all()).results.map((r) => r.rev);
  const live = new Set((await control.prepare("SELECT rev FROM domains WHERE site_id = ? AND rev != ''").bind(id).all()).results.map((r) => r.rev));
  const keep = new Set([...revs.slice(0, DEFAULTS.keepRevs), ...live]);
  const old = revs.filter((rev) => !keep.has(rev));
  let budget = PRUNE_BATCH;
  let removed = 0;
  for (const rev of old) {
    const files = (await control.prepare('SELECT path FROM site_files WHERE site_id = ? AND rev = ? LIMIT ?').bind(id, rev, budget).all()).results;
    for (const { path } of files) {
      const gone = await deleteFile(env, `pub/${id}/${rev}/${path}`, { now, ...options });
      // A file that could not be removed stays on the list and is tried again next time.
      if (gone.ok || gone.status === 404) { await control.prepare('DELETE FROM site_files WHERE site_id = ? AND rev = ? AND path = ?').bind(id, rev, path).run(); removed += 1; }
    }
    budget -= files.length;
    if (budget <= 0) break;
  }
  return removed;
}
