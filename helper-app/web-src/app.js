// The Helper's page asks for things by address (/api/search and so on), as it did when a
// program on this computer answered. Inside the app nothing answers over a network: this
// file answers them in the window itself, with the same code, and uses the app's few
// native commands for what a page cannot do (read the chosen folder, show windows).
//
// Loaded before the page's own script, so the page never knows the difference.
(() => {
  const { invoke } = window.__TAURI__.core;
  const pageFetch = window.fetch.bind(window);
  const names = { '/api/search': 'search', '/api/setup': 'setup', '/api/edge/deploy': 'edgeDeploy', '/api/edge/inbox': 'edgeInbox', '/api/edge/test': 'edgeTest', '/api/folder/build': 'folderBuild', '/api/folder/publish': 'folderPublish' };
  const encoder = new TextEncoder();

  // GitHub refuses a request that says nothing about who is asking.
  const netFetch = (url, init = {}) => window.__TAURI__.http.fetch(url, { ...init, headers: { 'user-agent': 'Lightpost-Helper', ...init.headers } });

  const files = {
    path: (input) => invoke('folder_path', { input }),
    text: (dir, rel) => invoke('read_text', { dir, rel }),
    bytes: async (dir, rel) => new Uint8Array(await invoke('read_bytes', { dir, rel })),
  };

  /** Build the folder's website into the preview window and say where to look. */
  async function preview({ raw, read }) {
    const { buildSite } = await import('./engine/build.js');
    const readFont = async (name) => new Uint8Array(await (await pageFetch(`engine/fonts/${name}`)).arrayBuffer());
    const built = await buildSite(raw, { read, readFont, basePath: '/', siteUrl: '' });
    await invoke('preview_reset');
    for (const [path, content] of built.files) {
      await invoke('preview_put', typeof content === 'string' ? encoder.encode(content) : content, { headers: { 'x-path': path } });
    }
    await invoke('open_preview');
    return 'lightpost:preview';
  }

  let routes;
  const load = async () => {
    if (routes) return routes;
    const { createRoutes } = await import('./scripts/helper-routes.mjs');
    const { createEdgeNet } = await import('./scripts/helper-edge-net.mjs');
    routes = createRoutes({ fetch: netFetch, files, preview, edgeNet: createEdgeNet(invoke), edgeSource: async () => (await pageFetch('edge/worker.js')).text() });
    return routes;
  };

  const json = (value) => new Response(JSON.stringify(value), { headers: { 'content-type': 'application/json' } });
  const lines = (run) => new Response(new ReadableStream({
    async start(controller) {
      await run((message) => controller.enqueue(encoder.encode(`${JSON.stringify(message)}\n`)));
      controller.close();
    },
  }), { headers: { 'content-type': 'application/x-ndjson' } });

  window.fetch = async (url, init) => {
    const name = names[String(url)];
    if (!name) return pageFetch(url, init);
    const body = JSON.parse(init.body);
    const route = (await load())[name];
    return name === 'setup' || name === 'edgeDeploy' || name === 'folderPublish' ? lines((send) => route(body, send)) : json(await route(body));
  };

  document.addEventListener('click', (event) => {
    const link = event.target.closest?.('a[href]');
    if (!link) return;
    const href = link.getAttribute('href');
    if (href === 'lightpost:preview') invoke('open_preview');
    else if (href === 'lightpost:editor') invoke('open_editor');
    else if (/^https:/.test(href)) invoke('plugin:opener|open_url', { url: href });
    else return;
    event.preventDefault();
  });

  document.addEventListener('DOMContentLoaded', () => {
    document.getElementById('pick')?.addEventListener('click', async () => {
      const chosen = await window.__TAURI__.dialog.open({ directory: true, multiple: false });
      if (chosen) document.getElementById('folder').value = chosen;
    });
  });
})();
