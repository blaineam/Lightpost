import assert from 'node:assert/strict';
import { test } from 'node:test';

import { initSite } from '../../engine/runtime.js';
import { setupDom, tick, until } from '../helpers.js';

const EDGE = 'https://edge.example';
const PAGE = `<!doctype html><html lang="en"><head><meta name="lightpost-edge" content="${EDGE}"></head><body>
<form class="form" data-edge-form="${EDGE}/f/s1" data-edge-sent="Thanks!"><input name="Name" value="Rosa"><input name="Email" value="rosa@example.com"><textarea name="Message">Hello</textarea><input name="_hp" value=""><button type="submit">Send</button><p class="form__status"></p></form>
<form class="signup__form" data-edge-signup="${EDGE}/n" data-edge-sent="On the list"><input name="email" value="rosa@example.com"><input name="name" value="Rosa"><label class="consent"><input type="checkbox" name="consent" value="yes" checked><span>Send me news</span></label><input name="_hp" value=""><button type="submit">Join</button><p class="form__status"></p></form>
<div id="help" data-edge-help="${EDGE}"><form class="form" data-help-open><input name="name" value="Rosa"><input name="email" value="rosa@example.com"><input name="subject" value="Order"><textarea name="message">Where is it?</textarea><input name="_hp" value=""><button type="submit">Ask</button><p class="form__status"></p></form><div data-help-thread hidden></div></div>
</body>`;
const TOKEN = 'T'.repeat(43);

function setup({ hash = '', answer, navigator = { sendBeacon: () => true }, page = PAGE } = {}) {
  const dom = setupDom(page, `https://rosa.example/help/${hash}`);
  const { window } = dom;
  const calls = [];
  window.fetch = async (url, init = {}) => {
    calls.push({ url, method: init.method, body: init.body ? JSON.parse(init.body) : undefined });
    const [status, data] = answer(url, init);
    return { ok: status < 400, status, json: async () => data };
  };
  for (const [key, value] of Object.entries(navigator)) Object.defineProperty(window.navigator, key, { value, configurable: true });
  initSite(window);
  const submit = (selector) => window.document.querySelector(selector).dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
  return { window, document: window.document, calls, submit };
}
const ticket = (status = 'open') => ({ subject: 'Order', status, at: 1, messages: [{ from: 'visitor', body: 'Where is it?', at: 1700000000000 }, { from: 'owner', body: 'On its way', at: 1700000100000 }] });

test('a form sends its fields to the owner’s server and says thanks', async () => {
  const { document, calls, submit } = setup({ answer: () => [201, { ok: true }] });
  document.querySelector('[data-edge-form] [name=Name]').value = 'Changed';
  submit('[data-edge-form]');
  await until(() => document.querySelector('[data-edge-form] .form__status').textContent === 'Thanks!', 'thanks');
  assert.deepEqual(calls[0], { url: `${EDGE}/f/s1`, method: 'POST', body: { fields: { Name: 'Changed', Email: 'rosa@example.com', Message: 'Hello' }, _hp: '' } });
  assert.equal(document.querySelector('[data-edge-form] button').disabled, false);
  assert.equal(document.querySelector('[data-edge-form] [name=Name]').value, 'Rosa', 'the form is reset');
});

test('a sign-up sends the agreement and its words, and a failure is said plainly', async () => {
  const good = setup({ answer: () => [201, { ok: true }] });
  good.submit('[data-edge-signup]');
  await until(() => good.document.querySelector('[data-edge-signup] .form__status').textContent === 'On the list', 'signed up');
  assert.deepEqual(good.calls[0].body, { email: 'rosa@example.com', name: 'Rosa', consent: true, consentText: 'Send me news', source: '/help/', _hp: '' });

  const bad = setup({ answer: () => [429, { error: 'rate_limited' }] });
  bad.submit('[data-edge-signup]');
  const status = bad.document.querySelector('[data-edge-signup] .form__status');
  await until(() => status.textContent.startsWith('Something went wrong'), 'failure');
  assert.ok(status.classList.contains('is-bad'));
  const html = setup({ answer: () => [200, {}] });
  html.window.fetch = async () => ({ ok: false, status: 502, json: async () => { throw new Error('not json'); } });
  html.submit('[data-edge-signup]');
  await until(() => html.document.querySelector('[data-edge-signup] .form__status').textContent.startsWith('Something went wrong'), 'not json');
  const broken = setup({ answer: () => { throw new Error('offline'); } });
  broken.window.fetch = async () => { throw new Error('offline'); };
  broken.submit('[data-edge-form]');
  await until(() => broken.document.querySelector('[data-edge-form] .form__status').textContent.startsWith('Something went wrong'), 'offline');
});

test('opening a help request shows the private link and the conversation, and replying refreshes it', async () => {
  let replied = false;
  const { window, document, calls, submit } = setup({
    answer: (url, init) => {
      if (url === `${EDGE}/t` && init.method === 'POST') return [201, { ok: true, token: TOKEN }];
      if (url === `${EDGE}/t/${TOKEN}/reply`) { replied = true; return [201, { ok: true }]; }
      if (url === `${EDGE}/t/${TOKEN}`) return [200, ticket()];
      return [404, { error: 'not_found' }];
    },
  });
  submit('[data-help-open]');
  await until(() => document.querySelector('[data-help-thread] h3'), 'thread');
  assert.deepEqual(calls[0].body, { name: 'Rosa', email: 'rosa@example.com', subject: 'Order', message: 'Where is it?', _hp: '' });
  assert.equal(window.location.hash, `#ticket=${TOKEN}`);
  assert.equal(document.querySelector('[data-help-open]').hidden, true);
  assert.equal(document.querySelector('.help__link').value, `https://rosa.example/help/#ticket=${TOKEN}`);
  assert.match(document.getElementById(document.querySelector('.help__link').getAttribute('aria-labelledby')).textContent, /Keep this link/, 'the link box is named by the sentence above it');
  document.querySelector('.help__link').dispatchEvent(new window.Event('focus'));
  assert.deepEqual([...document.querySelectorAll('.help__message strong')].map((x) => x.textContent), ['You', 'From us']);
  assert.equal(document.querySelectorAll('.help__message--owner p')[0].textContent, 'On its way');

  document.querySelector('[data-help-thread] textarea').value = 'Thank you';
  const reply = document.querySelector('[data-help-thread] form');
  reply.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
  await until(() => replied && calls.at(-1).url === `${EDGE}/t/${TOKEN}`, 'refresh');
  assert.deepEqual(calls.find((c) => c.url.endsWith('/reply')).body, { message: 'Thank you' });
});

test('coming back with the private link shows the conversation; a closed one says so; an unknown one is not found', async () => {
  const back = setup({ hash: `#ticket=${TOKEN}`, answer: () => [200, ticket('closed')] });
  await until(() => back.document.querySelector('[data-help-thread] .help__messages'), 'thread');
  assert.match(back.document.querySelector('[data-help-thread]').textContent, /This request is closed/);

  const lost = setup({ hash: `#ticket=${TOKEN}`, answer: () => [404, { error: 'not_found' }] });
  await until(() => lost.document.querySelector('[data-help-thread] p'), 'not found');
  assert.equal(lost.document.querySelector('[data-help-thread] p').textContent, 'We could not find that request.');
  assert.equal(lost.document.querySelector('[data-help-open]').hidden, false);

  const failing = setup({ hash: `#ticket=${TOKEN}`, answer: () => [200, ticket()] });
  failing.window.fetch = async (url, init) => (init?.method === 'POST' ? { ok: false, json: async () => { throw new Error('x'); } } : { ok: true, json: async () => ticket() });
  failing.document.querySelector('[data-help-thread]').replaceChildren();
  const noToken = setup({ hash: '#other', answer: () => [200, {}] });
  await tick(5);
  assert.equal(noToken.calls.length, 0);
});

test('a failed reply keeps the form and says so', async () => {
  const { window, document } = setup({
    hash: `#ticket=${TOKEN}`,
    answer: (url, init) => (init.method === 'POST' ? [500, { error: 'server' }] : [200, ticket()]),
  });
  await until(() => document.querySelector('[data-help-thread] form'), 'thread');
  document.querySelector('[data-help-thread] textarea').value = 'Hi';
  document.querySelector('[data-help-thread] form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
  await until(() => document.querySelector('[data-help-thread] .form__status').textContent.startsWith('Something went wrong'), 'failure');
  assert.equal(document.querySelector('[data-help-thread] button').disabled, false);
});

test('one visit note is sent, with the page and where the visitor came from, unless they asked not to be counted', async () => {
  const sent = [];
  const beacon = (url, body) => { sent.push({ url, body: JSON.parse(body) }); return true; };
  setup({ answer: () => [200, {}], navigator: { sendBeacon: beacon } });
  assert.deepEqual(sent, [{ url: `${EDGE}/v`, body: { path: '/help/', referrer: '' } }]);

  sent.length = 0;
  setup({ answer: () => [200, {}], navigator: { sendBeacon: beacon, doNotTrack: '1' } });
  setup({ answer: () => [200, {}], navigator: { sendBeacon: beacon, globalPrivacyControl: true } });
  setup({ answer: () => [200, {}], navigator: { sendBeacon: beacon }, page: '<!doctype html><body></body>' });
  assert.equal(sent.length, 0);

  const fallback = setup({ answer: () => [204, {}], navigator: { sendBeacon: () => false } });
  assert.deepEqual(fallback.calls.map((c) => [c.url, c.method]), [[`${EDGE}/v`, 'POST']]);
  // A beacon that cannot be sent is quietly dropped.
  const dropped = setupDom(PAGE, 'https://rosa.example/');
  dropped.window.fetch = () => Promise.reject(new Error('offline'));
  Object.defineProperty(dropped.window.navigator, 'sendBeacon', { value: () => false, configurable: true });
  initSite(dropped.window);
  await tick(5);
  const none = setup({ answer: () => [204, {}], navigator: { sendBeacon: undefined } });
  assert.equal(none.calls.length, 1);
});
