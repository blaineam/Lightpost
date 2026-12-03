// Every starter site, built for real: no link, picture, script or style on any page leads nowhere,
// and every "#section" link lands on something. Outside addresses are not fetched (no network in
// tests) but must be https. One engine is enough: a missing file is missing in all of them.
import { expect, test } from '@playwright/test';

import { STARTERS } from '../../engine/starters.js';

for (const id of Object.keys(STARTERS)) {
  test(`starter “${id}” has no broken links, pictures or anchors`, async ({ page, request, browserName }) => {
    test.skip(browserName !== 'chromium', 'a missing file is missing in every engine');
    const home = `/starter-${id}/`;
    const seen = new Set();
    const queue = [home];
    const broken = [];
    const plain = [];
    while (queue.length) {
      const at = queue.shift();
      if (seen.has(at)) continue;
      seen.add(at);
      const response = await page.goto(at);
      if (!response?.ok()) {
        broken.push(`${at} -> ${response?.status()}`);
        continue;
      }
      const found = await page.evaluate(() => {
        const ids = new Set([...document.querySelectorAll('[id]')].map((el) => el.id));
        const here = location.href.split('#')[0];
        const out = { pages: [], files: [], outside: [], anchors: [] };
        const consider = (address, kind) => {
          if (!address || /^(mailto:|tel:|sms:|data:|blob:|javascript:)/.test(address)) return;
          const url = new URL(address, location.href);
          if (url.origin !== location.origin) {
            if (url.protocol === 'http:') out.outside.push(url.href);
            return;
          }
          if (url.href.split('#')[0] === here && url.hash) {
            const name = decodeURIComponent(url.hash.slice(1));
            if (name && name !== 'top' && !ids.has(name)) out.anchors.push(url.hash);
            return;
          }
          (kind === 'page' ? out.pages : out.files).push(url.pathname);
        };
        document.querySelectorAll('a[href]').forEach((a) => consider(a.getAttribute('href'), /\.[a-z0-9]{2,5}$/i.test(new URL(a.href, location.href).pathname) && !/\.html?$/.test(new URL(a.href, location.href).pathname) ? 'file' : 'page'));
        document.querySelectorAll('img[src], script[src], source[src], video[src], audio[src], iframe[src]').forEach((el) => consider(el.getAttribute('src'), 'file'));
        document.querySelectorAll('link[href]').forEach((el) => consider(el.getAttribute('href'), 'file'));
        document.querySelectorAll('img[srcset], source[srcset]').forEach((el) => el.getAttribute('srcset').split(',').forEach((part) => consider(part.trim().split(/\s+/)[0], 'file')));
        return out;
      });
      for (const anchor of found.anchors) broken.push(`${at} -> ${anchor} (nothing on the page has that id)`);
      for (const address of found.outside) plain.push(`${at} -> ${address}`);
      for (const path of found.files) {
        if (seen.has(`file:${path}`)) continue;
        seen.add(`file:${path}`);
        const got = await request.get(path);
        if (!got.ok()) broken.push(`${at} -> ${path} (${got.status()})`);
      }
      // Pages of this same starter only: the test server holds many sites side by side.
      for (const path of found.pages) if (path.startsWith(home) && !seen.has(path)) queue.push(path);
    }
    expect(broken, 'broken links').toEqual([]);
    expect(plain, 'links to other sites that are not https').toEqual([]);
    expect(seen.size, 'pages visited').toBeGreaterThan(0);
  });
}
