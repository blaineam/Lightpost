// Lightpost QA: unit and DOM tests with the 100% coverage gate, the production build, the Playwright
// suite (Chromium, Firefox, WebKit), and a Hank browser smoke over the same example sites the e2e suite serves.
export default {
  name: 'Lightpost',
  suites: {
    unit: { type: 'cmd', cmd: 'npm', args: ['test'], description: 'node --test over tests/unit and tests/dom', tags: ['regression'] },
    coverage: { type: 'cmd', cmd: 'npm', args: ['run', 'coverage'], description: 'unit + DOM tests with the 100/100/95 coverage gate', tags: ['regression'] },
    build: { type: 'cmd', cmd: 'npm', args: ['run', 'build'], description: 'build the site', tags: ['regression'] },
    e2e: { type: 'cmd', cmd: 'npx', args: ['playwright', 'test', '--project=chromium'], lease: 'web', description: 'Playwright in Chromium', tags: ['regression'] },
    hosted: { type: 'cmd', cmd: 'npx', args: ['playwright', 'test', 'hosted', 'funnel', '--project=chromium'], lease: 'web', description: 'the Lightpost Hosted box and its public pages in Chromium (virtual passkey, the real Worker, a pretend Licensing service)', tags: ['regression'] },
    'e2e-all': { type: 'cmd', cmd: 'npx', args: ['playwright', 'test'], lease: 'web', description: 'Playwright on all three engines', tags: ['cross-browser'] },
    'hank-web': {
      tags: ['regression'], type: 'hank', flow: 'qa/sites.flow.json', out: 'soren-artifacts/hank-web', lease: 'web',
      description: 'the example sites and the editor opened in Chrome through Hank, screenshots kept',
      serve: { cmd: 'node', args: ['tests/e2e/server.mjs', '{port}'], url: 'http://127.0.0.1:{port}', ready: '/ready.txt', readyTimeoutMs: 180000 },
    },
  },
  release: { requireGreen: ['coverage', 'build', 'e2e', 'hosted', 'hank-web'] },
};
