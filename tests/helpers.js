// Shared test doubles: a DOM, browser image functions, IndexedDB and GitHub.

import { JSDOM } from 'jsdom';

export function setupDom(html = '<!doctype html><html lang="en"><body><div id="app"></div></body></html>', url = 'https://rosa.github.io/site/studio/') {
  const dom = new JSDOM(html, { url, pretendToBeVisual: true });
  const { window } = dom;
  globalThis.window = window;
  globalThis.document = window.document;
  return dom;
}

export const tick = (ms = 0) => new Promise((done) => setTimeout(done, ms));

export async function until(check, message = 'condition', timeout = 3000) {
  const end = Date.now() + timeout;
  for (;;) {
    const value = check();
    if (value) return value;
    if (Date.now() > end) throw new Error(`Timed out waiting for ${message}`);
    await tick(5);
  }
}

const text = new TextEncoder();

/** RGBA pixels for a picture that is `parts` of solid colours. */
export function pixels(parts) {
  const out = [];
  for (const [count, r, g, b, a = 255] of parts) for (let i = 0; i < count; i++) out.push(r, g, b, a);
  return Uint8ClampedArray.from(out);
}

/** A canvas context that only remembers what was drawn on it. */
export function fakeContext() {
  const drawn = [];
  const record = (name) => (...args) => {
    drawn.push([name, ...args]);
  };
  return {
    drawn,
    save: record('save'), restore: record('restore'), translate: record('translate'), rotate: record('rotate'),
    fillText: record('fillText'), strokeText: record('strokeText'), drawImage: record('drawImage'),
    measureText: (t) => ({ width: t.length * 10 }),
    getImageData: () => ({ data: Uint8ClampedArray.from([20, 20, 20, 255]) }),
  };
}

export function fakeCodecs({ width = 2000, height = 1000, webp = true, sample = pixels([[100, 200, 60, 20]]), fail = false } = {}) {
  let n = 0;
  return {
    calls: [],
    async decode() {
      if (fail) throw new Error('nope');
      return { width, height, close() {} };
    },
    overlays: [],
    render(_image, w, h, overlay) {
      this.overlays.push(overlay?.(fakeContext(), w, h));
      return Object.assign(globalThis.document.createElement('canvas'), { width: w, height: h });
    },
    async encode(_image, w, h, type, _quality, overlay) {
      if (overlay) this.overlays.push(overlay(fakeContext(), w, h));
      this.calls.push([w, h, type]);
      if (overlay) this.overlays.push(overlay);
      const actual = type === 'image/webp' && !webp ? 'image/png' : type;
      return { type: actual, bytes: text.encode(`${actual}:${w}x${h}:${n++}`) };
    },
    async pixels() {
      return sample;
    },
    async rasterize(_svg, w, h) {
      return text.encode(`png ${w}x${h}`);
    },
  };
}

export const file = (name, type, content = 'data') => new File([content], name, { type });

/** Just enough of IndexedDB for the storage wrapper. */
export function fakeIndexedDB({ failOpen = false, failWrite = false } = {}) {
  const databases = new Map();
  const request = (produce) => {
    const r = {};
    queueMicrotask(() => {
      try {
        r.result = produce();
        r.onsuccess?.();
      } catch (error) {
        r.error = error;
        r.onerror?.();
      }
    });
    return r;
  };
  return {
    open(name) {
      if (failOpen) throw new Error('blocked');
      const fresh = !databases.has(name);
      if (fresh) databases.set(name, new Map());
      const map = databases.get(name);
      const store = {
        get: (k) => request(() => structuredClone(map.get(k))),
        put: (v, k) => request(() => {
          if (failWrite) throw new Error('quota');
          map.set(k, structuredClone(v));
        }),
        delete: (k) => request(() => void map.delete(k)),
        getAllKeys: () => request(() => [...map.keys()]),
        clear: () => request(() => map.clear()),
      };
      const db = { createObjectStore() {}, transaction: () => ({ objectStore: () => store }) };
      const r = {};
      queueMicrotask(() => {
        r.result = db;
        if (fresh) r.onupgradeneeded?.();
        r.onsuccess?.();
      });
      return r;
    },
  };
}

const b64 = (bytes) => Buffer.from(bytes).toString('base64');

/** An in-memory imitation of the parts of GitHub's API that publishing uses. */
export function fakeGitHub({ site, files = {}, repo = 'rosa/site', canPush = true } = {}) {
  const blobs = new Map();
  const trees = new Map();
  const commits = new Map();
  let counter = 0;
  const id = (kind) => `${kind}${++counter}`;
  const blobIds = new Map();
  const addBlob = (bytes) => {
    const key = b64(bytes);
    if (!blobIds.has(key)) {
      const sha = id('blob');
      blobIds.set(key, sha);
      blobs.set(sha, Buffer.from(bytes));
    }
    return blobIds.get(key);
  };
  const addTree = (entries) => {
    const key = JSON.stringify([...entries].sort());
    for (const [sha, value] of trees) if (value.key === key) return sha;
    const sha = id('tree');
    trees.set(sha, { key, entries: new Map(entries) });
    return sha;
  };
  const addCommit = (tree, parents, message) => {
    const sha = id('commit');
    commits.set(sha, { sha, tree, parents, message, date: new Date(2026, 0, counter).toISOString() });
    return sha;
  };
  const initial = new Map(Object.entries(files).map(([p, v]) => [p, addBlob(text.encode(v))]));
  if (site !== undefined) initial.set('content/site.json', addBlob(text.encode(typeof site === 'string' ? site : JSON.stringify(site))));
  const state = {
    repo,
    head: addCommit(addTree(initial), [], 'first'),
    requests: [],
    /** Map of "METHOD path-prefix" -> {status, message} to inject failures. */
    failures: new Map(),
    runs: [],
    /** null until hosting is turned on; then what GET /pages returns. */
    pages: null,
    dispatched: [],
    offline: false,
    tree: () => trees.get(commits.get(state.head).tree).entries,
    read: (path) => blobs.get(state.tree().get(path))?.toString(),
    /** Simulate a publish from another device. */
    commitElsewhere(path, content, message = 'other device') {
      const next = new Map(state.tree());
      next.set(path, addBlob(text.encode(content)));
      state.head = addCommit(addTree(next), [state.head], message);
    },
  };

  const reply = (status, body) => new Response(body === undefined ? null : JSON.stringify(body), { status });

  state.fetch = async (url, init = {}) => {
    const u = new URL(url);
    if (u.origin !== 'https://api.github.com') return new Response('', { status: 404 });
    if (state.offline) throw new TypeError('offline');
    const method = init.method ?? 'GET';
    const path = u.pathname.replace(`/repos/${repo}`, '');
    state.requests.push({ method, path, auth: init.headers.Authorization });
    for (const [key, failure] of state.failures) {
      const [m, prefix] = key.split(' ');
      if (m === method && path.startsWith(prefix || '/') ) return reply(failure.status, { message: failure.message });
      if (m === method && prefix === '' && path === '') return reply(failure.status, { message: failure.message });
    }
    if (!u.pathname.startsWith(`/repos/${repo}`)) return reply(404, { message: 'Not Found' });
    const body = init.body ? JSON.parse(init.body) : null;
    let m;
    if (path === '') return reply(200, { full_name: repo, default_branch: 'main', private: false, permissions: { push: canPush } });
    if (path === '/git/ref/heads/main') return reply(200, { object: { sha: state.head } });
    if ((m = /^\/git\/commits\/(\w+)$/.exec(path))) return reply(200, { tree: { sha: commits.get(m[1]).tree } });
    if ((m = /^\/git\/trees\/(\w+)$/.exec(path)) && method === 'GET') {
      const entries = [...trees.get(m[1]).entries].map(([p, sha]) => ({ path: p, sha, type: 'blob' }));
      return reply(200, { tree: [{ path: 'content', type: 'tree', sha: 'x' }, ...entries], truncated: false });
    }
    if ((m = /^\/git\/blobs\/(\w+)$/.exec(path))) return reply(200, { content: `${b64(blobs.get(m[1]))}\n` });
    if (path === '/git/blobs') return reply(201, { sha: addBlob(Buffer.from(body.content, 'base64')) });
    if (path === '/git/trees') {
      const next = new Map(trees.get(body.base_tree).entries);
      for (const e of body.tree) {
        if (e.sha === null) next.delete(e.path);
        else next.set(e.path, e.sha);
      }
      return reply(201, { sha: addTree(next) });
    }
    if (path === '/git/commits') return reply(201, { sha: addCommit(body.tree, body.parents, body.message) });
    if (path === '/git/refs/heads/main') {
      if (commits.get(body.sha).parents[0] !== state.head) return reply(422, { message: 'Update is not a fast forward' });
      state.head = body.sha;
      return reply(200, {});
    }
    if (path === '/commits') {
      // Like GitHub: newest first, only commits that changed ?path=, at most ?per_page=.
      const only = u.searchParams.get('path');
      const limit = Number(u.searchParams.get('per_page') || 30);
      const list = [];
      for (let sha = state.head; sha && list.length < limit; sha = commits.get(sha).parents[0]) {
        const c = commits.get(sha);
        const parent = c.parents[0] && trees.get(commits.get(c.parents[0]).tree).entries.get(only);
        if (only && trees.get(c.tree).entries.get(only) === parent) continue;
        list.push({ sha, commit: { message: `${c.message}\n\ndetails`, author: { date: c.date } } });
      }
      return reply(200, list);
    }
    if (path === '/pages') {
      if (method === 'GET') return state.pages ? reply(200, state.pages) : reply(404, { message: 'Not Found' });
      if (method === 'POST') {
        if (state.pages) return reply(409, { message: 'already' });
        state.pages = { html_url: `https://${repo.split('/')[0]}.github.io/${repo.split('/')[1]}/`, build_type: body.build_type, cname: null, https_enforced: false };
        return reply(201, state.pages);
      }
      if (method === 'PUT') {
        if (!state.pages) return reply(404, { message: 'Not Found' });
        if ('cname' in body) state.pages.cname = body.cname;
        if ('https_enforced' in body) state.pages.https_enforced = body.https_enforced;
        if (body.build_type) state.pages.build_type = body.build_type;
        return reply(204);
      }
    }
    if (path === '/actions/workflows/publish.yml/dispatches') {
      state.dispatched.push(body.ref);
      return reply(204);
    }
    if (path === '/actions/runs') return reply(200, { workflow_runs: state.runs.length > 1 ? state.runs.shift() : (state.runs[0] ?? []) });
    return reply(404, { message: 'Not Found' });
  };
  return state;
}

/** A static host: map of URL path suffix -> string|bytes. */
export function staticFetch(files, base, fallback) {
  return async (url, init) => {
    if (new URL(String(url)).origin === 'https://api.github.com' && fallback) return fallback(url, init);
    const key = String(url).replace(new URL('../', base).href, '');
    if (!(key in files)) return new Response('', { status: 404 });
    return new Response(files[key]);
  };
}

/** The folder reader the Helper is given, over real files, for tests. */
export const nodeFiles = {
  path: async (input) => (await import('node:path')).resolve(String(input).trim().replace(/^~(?=$|[\\/])/, (await import('node:os')).homedir())),
  text: async (dir, rel) => (await import('node:fs/promises')).readFile((await import('node:path')).join(dir, rel), 'utf8'),
  bytes: async (dir, rel) => (await import('node:fs/promises')).readFile((await import('node:path')).join(dir, rel)),
};
