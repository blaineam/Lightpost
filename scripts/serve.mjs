#!/usr/bin/env node
// Preview on your own computer:  node scripts/serve.mjs
// Builds, serves dist/ and rebuilds when files change.

import { createReadStream, existsSync, watch } from 'node:fs';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, normalize, sep } from 'node:path';

import { MEDIA_PATH, mediaPaths, normalizeSite } from '../engine/model.js';
import { findSecrets } from '../engine/secrets.js';
import { ENGINE_ROOT, build, isMain } from './build.mjs';

export const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.xml': 'application/xml', '.txt': 'text/plain; charset=utf-8',
  '.webp': 'image/webp', '.avif': 'image/avif', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.gif': 'image/gif', '.ico': 'image/x-icon',
  '.mp4': 'video/mp4', '.webm': 'video/webm', '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.ogg': 'audio/ogg', '.wav': 'audio/wav',
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.otf': 'font/otf', '.pdf': 'application/pdf',
};

export function staticServer(directory, intercept = () => false) {
  const base = normalize(directory);
  return createServer(async (request, response) => {
    if (intercept(request, response)) return;
    const send = (status, file, size) => {
      response.writeHead(status, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'content-length': size, 'cache-control': 'no-store' });
      createReadStream(file).pipe(response);
    };
    try {
      const path = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
      let file = normalize(join(base, path));
      if (file !== base && !file.startsWith(base + sep)) throw new Error('outside');
      let info = await stat(file);
      if (info.isDirectory()) {
        if (!path.endsWith('/')) {
          response.writeHead(301, { location: `${path}/` });
          response.end();
          return;
        }
        file = join(file, 'index.html');
        info = await stat(file);
      }
      send(200, file, info.size);
    } catch {
      const fallback = join(base, '404.html');
      try {
        send(404, fallback, (await stat(fallback)).size);
      } catch {
        response.writeHead(404);
        response.end('Not found');
      }
    }
  });
}

const MAX_SAVE = 600 * 1024 * 1024;

/** Addressed to this machine by name, so another website cannot reach us by DNS rebinding. */
const isLoopbackHost = (host) => /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host);

/**
 * Lets the editor, running on this computer, write straight into content/.
 * Guarded against other websites: the request must be addressed to this
 * machine by name (no DNS rebinding), come from this origin, and carry a custom
 * header, which browsers only allow cross-site after a permission check this
 * server never grants.
 */
export async function handleLocal(request, response, root) {
  const reply = (status, body) => {
    response.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' });
    response.end(JSON.stringify(body));
  };
  const host = String(request.headers.host ?? '');
  if (!isLoopbackHost(host)) return reply(403, { error: 'Only this computer can use that.' });
  if (request.method === 'GET') {
    let site = null;
    try {
      site = JSON.parse(await readFile(join(root, 'content/site.json'), 'utf8'));
    } catch {
      // No readable site yet: the editor starts from the welcome screen.
    }
    return reply(200, { local: true, site });
  }
  const origin = request.headers.origin;
  if (request.method !== 'POST' || request.headers['x-porchlight'] !== '1' || (origin && origin !== `http://${host}`)) {
    return reply(403, { error: 'That request was not made by the editor.' });
  }
  try {
    const chunks = [];
    let size = 0;
    for await (const chunk of request) {
      size += chunk.length;
      if (size > MAX_SAVE) throw new Error('That is too much to save at once.');
      chunks.push(chunk);
    }
    const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    const site = normalizeSite(body.site);
    const secrets = findSecrets(site);
    if (secrets.length) throw new Error(`Not saved: the site contains what looks like a ${secrets[0]}.`);
    const wanted = new Set(mediaPaths(site));
    await mkdir(join(root, 'content/media'), { recursive: true });
    for (const file of body.files ?? []) {
      if (!MEDIA_PATH.test(file.path) || !wanted.has(file.path)) throw new Error('Unexpected file name.');
      await writeFile(join(root, 'content', file.path), Buffer.from(file.data, 'base64'));
    }
    await writeFile(join(root, 'content/site.json'), `${JSON.stringify(site, null, 2)}\n`);
    return reply(200, { saved: true });
  } catch (error) {
    return reply(400, { error: error.message });
  }
}

export async function serve({ root = ENGINE_ROOT, port = 4173, watchFiles = true, log = console.log } = {}) {
  const out = join(root, 'dist');
  const run = () => build({ root, out, env: {}, log: () => {} }).catch((error) => log(error.message));
  await run();
  let timer;
  const rebuild = () => {
    clearTimeout(timer);
    timer = setTimeout(run, 150);
  };
  // Content for everyone; the editor and engine too for people changing code.
  const folders = ['content', 'engine', 'studio'].map((name) => join(root, name)).filter((path) => existsSync(path));
  const watchers = watchFiles ? folders.map((path) => watch(path, { recursive: true }, rebuild)) : [];
  const server = staticServer(out, (request, response) => {
    if (/^\/__porchlight(\?|$)/.test(request.url)) {
      handleLocal(request, response, root);
      return true;
    }
    if (isLoopbackHost(String(request.headers.host ?? ''))) return false;
    response.writeHead(403);
    response.end('Only this computer can use that.');
    return true;
  });
  server.on('close', () => {
    clearTimeout(timer);
    watchers.forEach((watcher) => watcher.close());
  });
  // Local only: this preview is not meant to be reachable from the network.
  await new Promise((done) => server.listen(port, '127.0.0.1', done));
  const address = server.address();
  log(`Website: http://localhost:${address.port}/\nEditor:  http://localhost:${address.port}/studio/`);
  return server;
}

if (isMain(import.meta.url)) {
  const server = await serve({ port: Number(process.env.PORT ?? 4173) });
  process.once('SIGTERM', () => server.close());
}
