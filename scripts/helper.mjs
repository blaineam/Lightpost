#!/usr/bin/env node
// Lightpost Helper: a small program the owner runs once, on their own computer, to put
// their website on their own domain. It listens only on this machine, serves one
// page, and uses the owner's tokens for the length of one request. Nothing is saved.

import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { createServer } from 'node:http';

import { createTranslator, matchLanguage } from '../engine/i18n.js';
import { checkDomain, detectProvider } from '../studio/js/domain.js';
import { createGitHub, parseRepo, tokenUrl as githubTokenUrl } from '../studio/js/github.js';
import { createCloudflare, tokenUrl as cloudflareTokenUrl } from './cloudflare.mjs';
import { isMain } from './build.mjs';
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

export function createHelper({ fetch = globalThis.fetch.bind(globalThis), wait, tries, dnsTries } = {}) {
  const secret = randomBytes(24).toString('hex');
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
      return response.end(helperPage({ secret, nonce, links: LINKS, say: speak(lang), lang }));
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
    return deny(404, 'Not found');
  });
  return {
    server,
    /** Start on a free port of this computer and say where. */
    listen: () => new Promise((resolve) => {
      server.listen(0, '127.0.0.1', () => resolve(`http://127.0.0.1:${server.address().port}/`));
    }),
    close: () => new Promise((resolve) => {
      server.close(resolve);
      server.closeAllConnections();
    }),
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
