#!/usr/bin/env node
// Lightpost Helper: a small program the owner runs once, on their own computer, to put
// their website on their own domain. It listens only on this machine, serves one
// page, and uses the owner's tokens for the length of one request. Nothing is saved.

import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { createServer } from 'node:http';

import { createTranslator, matchLanguage } from '../engine/i18n.js';
import { checkDomain, detectProvider } from '../studio/js/domain.js';
import { createGitHub, parseRepo, tokenUrl as githubTokenUrl } from '../studio/js/github.js';
import { createCloudflare, tokenUrl as cloudflareTokenUrl } from './cloudflare.mjs';
import { build, isMain } from './build.mjs';
import { exportEditor } from './export-editor.mjs';
import { folderPath, problemsIn, publishFolder, readFolder } from './helper-folder.mjs';
import { staticServer } from './serve.mjs';
import { helperPage } from './helper-page.mjs';
import { searchDomains, setUp } from './helper-setup.mjs';
import { HELPER_LOCALES } from './locales-helper.mjs';

/** The words the person's browser asks for, as far as the Helper speaks them. */
export const languageOf = (header) => matchLanguage(String(header ?? '').split(',')[0].split(';')[0].trim());
const speak = (code) => createTranslator(HELPER_LOCALES[code] ?? {});

const LINKS = { template: 'https://github.com/blaineam/lightpost/generate', github: githubTokenUrl(), cloudflare: cloudflareTokenUrl() };

/** Addressed to this machine by name, so another website cannot reach us by DNS rebinding. */
const isLoopbackHost = (host) => /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host ?? '');

async function readJson(request, limit = 20_000) {
  let size = 0;
  const chunks = [];
  for await (const chunk of request) {
    size += chunk.length;
    if (size > limit) throw new Error('too big');
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

/** The editor keeps its saved settings per address, so it prefers the same port every time. */
const EDITOR_PORT = 47831;

const listenOn = (server, port) => new Promise((resolve, reject) => {
  server.once('error', reject);
  server.listen(port, '127.0.0.1', () => {
    server.off('error', reject);
    resolve(`http://127.0.0.1:${server.address().port}/`);
  });
});

export function createHelper({ fetch = globalThis.fetch.bind(globalThis), wait, tries, dnsTries, copyEditor = exportEditor } = {}) {
  const secret = randomBytes(24).toString('hex');
  // The editor and the preview of a folder are websites of their own, on their own
  // addresses, so nothing they run can reach the Helper's page or its key.
  const ports = { editor: '', preview: '' };
  const temp = [];
  const extra = [];
  const guard = (request, response) => {
    if (isLoopbackHost(request.headers.host)) return false;
    response.writeHead(403, { 'content-type': 'text/plain; charset=utf-8' });
    response.end('Not allowed');
    return true;
  };
  const scratch = async () => {
    const dir = await mkdtemp(join(tmpdir(), 'lightpost-helper-'));
    temp.push(dir);
    return dir;
  };
  let previewDir = '';
  async function startEditor() {
    try {
      const dir = await scratch();
      await copyEditor(dir);
      // A copy on the owner's own computer may remember their access token, like their own website does.
      const { version } = JSON.parse(await readFile(join(dir, 'studio/config.json'), 'utf8'));
      await writeFile(join(dir, 'studio/config.json'), `${JSON.stringify({ version })}\n`);
      const editor = staticServer(dir, (request, response) => {
        if (request.url === '/') {
          response.writeHead(302, { location: '/studio/' });
          response.end();
          return true;
        }
        return guard(request, response);
      });
      extra.push(editor);
      ports.editor = `${await listenOn(editor, EDITOR_PORT).catch(() => listenOn(editor, 0))}studio/`;
    } catch {
      ports.editor = '';
    }
  }
  async function startPreview() {
    if (ports.preview) return;
    previewDir = await scratch();
    const preview = staticServer(previewDir, guard);
    extra.push(preview);
    ports.preview = await listenOn(preview, 0);
  }
  const server = createServer(async (request, response) => {
    const deny = (status, text) => {
      response.writeHead(status, { 'content-type': 'text/plain; charset=utf-8' });
      response.end(text);
    };
    if (!isLoopbackHost(request.headers.host)) return deny(403, 'Not allowed');
    const path = new URL(request.url, 'http://localhost').pathname;
    if (request.method === 'GET' && path === '/') {
      const nonce = randomBytes(12).toString('base64');
      response.writeHead(200, {
        'content-type': 'text/html; charset=utf-8',
        'cache-control': 'no-store',
        'content-security-policy': `default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'`,
      });
      const lang = languageOf(request.headers['accept-language']);
      return response.end(helperPage({ secret, nonce, links: { ...LINKS, editor: ports.editor }, say: speak(lang), lang }));
    }
    if (request.method === 'POST' && path === '/api/search') {
      if (request.headers['x-helper'] !== secret) return deny(403, 'Not allowed');
      let body;
      try {
        body = await readJson(request);
      } catch {
        return deny(400, 'Bad request');
      }
      response.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
      try {
        response.end(JSON.stringify({ results: await searchDomains(createCloudflare({ token: String(body.cloudflareToken ?? ''), fetch }), body.name) }));
      } catch (error) {
        response.end(JSON.stringify({ error: speak(matchLanguage(body.lang))(error.message) }));
      }
      return;
    }
    if (request.method === 'POST' && path === '/api/setup') {
      if (request.headers['x-helper'] !== secret) return deny(403, 'Not allowed');
      let body;
      try {
        body = await readJson(request);
      } catch {
        return deny(400, 'Bad request');
      }
      response.writeHead(200, { 'content-type': 'application/x-ndjson', 'cache-control': 'no-store' });
      const say = speak(matchLanguage(body.lang));
      const send = (message) => response.write(`${JSON.stringify(message)}\n`);
      try {
        const repo = parseRepo(body.repo);
        const result = await setUp({
          cloudflare: body.cloudflareToken ? createCloudflare({ token: String(body.cloudflareToken), fetch }) : null,
          github: createGitHub({ token: String(body.githubToken ?? ''), repo: repo || 'x/x', fetch }),
          repo,
          domain: body.domain,
          buy: body.buy ? { contact: body.buy.contact, expectCents: body.buy.expectCents } : null,
          replace: body.replace === true,
          report: (report) => send({ report: say(report) }),
          guide: (guide) => send({ guide: { ...guide, provider: { ...guide.provider, where: guide.provider.where ? say(guide.provider.where) : guide.provider.where }, steps: guide.steps.map((step) => say(step)) } }),
          detect: (host) => detectProvider(host, fetch),
          check: (host, owner) => checkDomain(host, owner, fetch),
          wait,
          tries,
          dnsTries,
        });
        send({ result });
      } catch (error) {
        send({ error: say(error.message) });
      }
      return response.end();
    }
    if (request.method === 'POST' && path === '/api/folder/build') {
      if (request.headers['x-helper'] !== secret) return deny(403, 'Not allowed');
      let body;
      try {
        body = await readJson(request);
      } catch {
        return deny(400, 'Bad request');
      }
      response.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
      try {
        const { site } = await readFolder(body.folder);
        await startPreview();
        await build({ root: folderPath(body.folder), out: previewDir, env: {}, log: () => {} });
        response.end(JSON.stringify({ url: ports.preview, issues: problemsIn(site).map((x) => ({ ...x, message: speak(matchLanguage(body.lang))(x.message) })) }));
      } catch (error) {
        response.end(JSON.stringify({ error: speak(matchLanguage(body.lang))(error.message) }));
      }
      return;
    }
    if (request.method === 'POST' && path === '/api/folder/publish') {
      if (request.headers['x-helper'] !== secret) return deny(403, 'Not allowed');
      let body;
      try {
        body = await readJson(request);
      } catch {
        return deny(400, 'Bad request');
      }
      response.writeHead(200, { 'content-type': 'application/x-ndjson', 'cache-control': 'no-store' });
      const say = speak(matchLanguage(body.lang));
      const send = (message) => response.write(`${JSON.stringify(message)}\n`);
      try {
        const repo = parseRepo(body.repo);
        const result = await publishFolder({
          github: createGitHub({ token: String(body.githubToken ?? ''), repo: repo || 'x/x', fetch }),
          folder: body.folder,
          confirm: body.confirm === true,
          report: (report) => send({ report: say(report) }),
        });
        send({ result });
      } catch (error) {
        send({ error: say(error.message) });
      }
      return response.end();
    }
    return deny(404, 'Not found');
  });
  return {
    server,
    /** Start on a free port of this computer and say where. */
    listen: async () => {
      await startEditor();
      return listenOn(server, 0);
    },
    close: async () => {
      for (const other of extra) {
        other.close();
        other.closeAllConnections();
      }
      await new Promise((resolve) => {
        server.close(resolve);
        server.closeAllConnections();
      });
      await Promise.all(temp.map((dir) => rm(dir, { recursive: true, force: true })));
    },
  };
}

/** Open an address in the person's own browser. */
export function openBrowser(url, platform = process.platform, run = spawn) {
  const [command, args] = platform === 'darwin' ? ['open', [url]] : platform === 'win32' ? ['cmd', ['/c', 'start', '', url]] : ['xdg-open', [url]];
  try {
    run(command, args, { stdio: 'ignore', detached: true }).on('error', () => {}).unref();
  } catch {
    // The address is printed too, so this is only a convenience.
  }
}

/** Start, announce, and keep running until asked to stop. */
export async function runHelper({ argv = process.argv, log = console.log } = {}) {
  const helper = createHelper();
  const url = await helper.listen();
  process.on('SIGINT', () => helper.close().then(() => process.exit(0)));
  process.on('SIGTERM', () => helper.close().then(() => process.exit(0)));
  log(`Lightpost Helper is open at ${url}\nIf your browser did not open, paste that address into it. Press Ctrl+C when you are done.`);
  if (!argv.includes('--no-open')) openBrowser(url);
}

if (isMain(import.meta.url)) await runHelper();
