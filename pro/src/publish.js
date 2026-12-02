// Publishing: the draft site document becomes a new immutable version in the
// bucket, and only after every file is written does the live pointer move. A
// build that fails therefore never changes a site that is already live.

import { buildSite } from '../../engine/build.js';
import { findSecrets } from '../../engine/secrets.js';
import { randomId } from './crypto.js';
import { PLANS } from './plans.js';
import { audit, listAll, putJson } from './store.js';

export const LIMITS = { files: 2000, bytes: 200 * 1024 * 1024, versionsKept: 10 };

const TYPES = {
  html: 'text/html; charset=utf-8', css: 'text/css; charset=utf-8', js: 'text/javascript; charset=utf-8', json: 'application/json; charset=utf-8',
  xml: 'application/xml; charset=utf-8', txt: 'text/plain; charset=utf-8', md: 'text/markdown; charset=utf-8', svg: 'image/svg+xml',
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', avif: 'image/avif', gif: 'image/gif', ico: 'image/x-icon',
  woff2: 'font/woff2', mp4: 'video/mp4', webm: 'video/webm', mp3: 'audio/mpeg', pdf: 'application/pdf', webmanifest: 'application/manifest+json',
};
export const contentType = (path) => TYPES[path.split('.').pop().toLowerCase()] ?? 'application/octet-stream';

export class PublishError extends Error {
  constructor(message, status = 422) {
    super(message);
    this.status = status;
  }
}

/** A path the owner uploaded, checked so it can never leave the site's folder. */
export function cleanPath(path) {
  const parts = String(path ?? '').split('/');
  if (!parts.length || parts.some((p) => !p || p === '.' || p === '..' || /[\0\\]/.test(p))) return '';
  return parts.join('/');
}

const toBytes = (data) => (typeof data === 'string' ? new TextEncoder().encode(data) : data);

/** Build the saved draft and make it the live version. Returns the version id. */
export async function publish(env, site, tenant, { now = Date.now() } = {}) {
  const draft = await env.SITES.get(`drafts/${site.id}/site.json`);
  if (!draft) throw new PublishError('There is nothing to publish yet. Save your site first.');
  let document;
  try {
    document = JSON.parse(await draft.text());
  } catch {
    throw new PublishError('The saved site is not readable. Open it in the editor and save again.');
  }
  const secrets = findSecrets(document);
  if (secrets.length) throw new PublishError(`The site contains what looks like a ${secrets.join(' and a ')}. Remove it and revoke that key. Nothing was published.`);
  const plan = PLANS[tenant.plan] ?? PLANS.starter;
  if (!plan.customHtml && (document.pages ?? []).some((p) => (p.sections ?? []).some((s) => s?.type === 'html'))) {
    throw new PublishError('Custom HTML embeds are not available on your plan. Remove that section to publish.');
  }
  const siteUrl = `https://${site.domain}/`;
  const read = async (path) => {
    const clean = cleanPath(path);
    const object = clean ? await env.SITES.get(`drafts/${site.id}/content/${clean}`) : null;
    return object ? new Uint8Array(await object.arrayBuffer()) : null;
  };
  const readFont = async (name) => {
    const object = await env.SITES.get(`_engine/fonts/${cleanPath(name)}`);
    return object ? new Uint8Array(await object.arrayBuffer()) : null;
  };
  let built;
  try {
    built = await buildSite(document, { read, readFont, siteUrl });
  } catch (error) {
    throw new PublishError(error.message);
  }
  const files = [...built.files];
  const size = files.reduce((sum, [, data]) => sum + toBytes(data).length, 0);
  if (files.length > LIMITS.files || size > LIMITS.bytes) throw new PublishError('The site is too large to publish. Remove some pictures or videos and try again.', 413);

  const version = `${now.toString(36)}-${randomId(4)}`;
  const prefix = `sites/${site.id}/${version}/`;
  for (const [path, data] of files) {
    await env.SITES.put(prefix + path, toBytes(data), { httpMetadata: { contentType: contentType(path) } });
  }
  const versions = [...(site.versions ?? []), version];
  const dropped = versions.splice(0, Math.max(0, versions.length - LIMITS.versionsKept));
  const next = { ...site, current: version, versions, published: now };
  await putJson(env.META, `site:${site.id}`, next);
  await putJson(env.META, `host:${site.domain}`, { site: site.id, tenant: site.tenant });
  await putJson(env.META, `host:www.${site.domain}`, { site: site.id, tenant: site.tenant, redirect: site.domain });
  for (const old of dropped) await Promise.all((await listAll(env.SITES, `sites/${site.id}/${old}/`)).map((key) => env.SITES.delete(key)));
  await audit(env, tenant.id, 'publish', { site: site.id, version, files: files.length });
  return { version, site: next, missing: built.missing };
}

/** Point the live site back at an earlier version still kept. */
export async function rollback(env, site, tenant, version) {
  if (!(site.versions ?? []).includes(version)) throw new PublishError('That version is no longer kept.', 404);
  const next = { ...site, current: version };
  await putJson(env.META, `site:${site.id}`, next);
  await audit(env, tenant.id, 'rollback', { site: site.id, version });
  return next;
}
