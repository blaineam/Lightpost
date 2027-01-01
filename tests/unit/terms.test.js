// The terms and acceptable-use page: served in nine languages' summaries over the binding English text, from the platform host.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import hosted from '../../edge/hosted.js';
import { SECTIONS, SUMMARY, TERMS_LOCALES, TERMS_VERSION, termsLanguage, termsPage } from '../../engine/terms.js';
import { SUPPORT_LOCALES } from '../../engine/support-note.js';

const get = (path, { method = 'GET', env = {}, headers = {} } = {}) => hosted.fetch(new Request(`https://edge.example${path}`, { method, headers }), { PLATFORM_HOST: 'edge.example', ...env }, {});

test('the summary exists in the same nine languages as the other notes, each different and complete', () => {
  assert.deepEqual([...TERMS_LOCALES].sort(), [...SUPPORT_LOCALES].sort());
  assert.deepEqual(Object.keys(SUMMARY).sort(), [...TERMS_LOCALES].sort());
  assert.equal(new Set(Object.values(SUMMARY).map((s) => s.points.join(''))).size, 9);
  for (const lang of TERMS_LOCALES) {
    assert.equal(SUMMARY[lang].points.length, SUMMARY.en.points.length, lang);
    assert.ok(SUMMARY[lang].title && SUMMARY[lang].note, lang);
  }
});

test('the English text covers what the product actually does and promises nothing it does not', () => {
  const text = JSON.stringify(SECTIONS);
  assert.deepEqual(SECTIONS.map((s) => s.id), ['scope', 'account', 'content', 'acceptable-use', 'reports', 'limits', 'domains', 'payment', 'privacy', 'service', 'changes']);
  for (const phrase of ['passkey', 'recovery code', 'We do not scan your content', 'child', 'pornography', 'gambling', 'drugs', 'phishing', 'counter-notice', 'stays down', 'tamper-evident', 'never charge for going over', 'does not include a domain', 'three checks', 'verification fee', 'not refunded', '30 days', 'we never see your card number', 'never who they are', 'the email address you gave when you asked for an account', 'only if you gave it, your email address', 'the site’s owner is shown that address']) assert.ok(text.includes(phrase), phrase);
  assert.doesNotMatch(text, /sender is never stored/);
  // Prices, the fee and the days live in the catalog, never in this text.
  assert.doesNotMatch(text, /\$\s?\d|\d+\s?(?:USD|EUR)/);
  assert.doesNotMatch(text, /margin|lifetime|revenue/i);
});

test('the page picks a language from the request, falls back to English, escapes configuration and omits empty lines', () => {
  assert.equal(termsLanguage('de', 'fr'), 'de');
  assert.equal(termsLanguage('', 'pt-PT,en;q=0.8'), 'pt-BR');
  assert.equal(termsLanguage(null, 'zh-Hans-CN;q=0.9'), 'zh-Hans');
  assert.equal(termsLanguage('ja_JP', ''), 'ja');
  assert.equal(termsLanguage('xx', 'yy'), 'en');
  assert.equal(termsLanguage(undefined, undefined), 'en');
  const bare = termsPage('ko');
  assert.match(bare, /<html lang="ko">/);
  assert.ok(bare.includes(SUMMARY.ko.points[0]));
  assert.ok(bare.includes(`Version ${TERMS_VERSION}`));
  assert.ok(bare.includes('id="acceptable-use"'));
  assert.doesNotMatch(bare, /Lightpost Hosted is run by|Questions about these|Copyright notices go to/);
  const full = termsPage('en', { operator: 'A & B <script>', contact: 'help@example.org', copyrightAgent: 'Agent "X"' });
  assert.match(full, /A &amp; B &lt;script&gt;/);
  assert.doesNotMatch(full, /<script>/i);
  assert.match(full, /Questions about these terms or your account: help@example\.org\./);
  assert.match(full, /Copyright notices go to our designated agent: Agent &quot;X&quot;/);
  assert.match(full, /<a href="\/report">the report form<\/a>/);
  assert.doesNotMatch(full, /Postal address/);
  const withAddress = termsPage('en', { copyrightAgent: 'Agent', copyrightAddress: 'PO Box 1 <b>' });
  assert.match(withAddress, /Postal address for copyright notices: PO Box 1 &lt;b&gt;\./);
  assert.doesNotMatch(termsPage('en', { copyrightAddress: 'PO Box 1' }), /Postal address/);
});

test('GET /terms serves the page on the platform host; /acceptable-use goes to its section; other methods are refused', async () => {
  const res = await get('/terms?lang=de', { env: { OPERATOR_NAME: 'Example Operator' } });
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('content-language'), 'de');
  assert.match(res.headers.get('content-type'), /text\/html/);
  assert.match(res.headers.get('content-security-policy'), /frame-ancestors 'none'/);
  const html = await res.text();
  assert.ok(html.includes(SUMMARY.de.points[0]));
  assert.ok(html.includes('Example Operator'));
  const byHeader = await get('/terms', { headers: { 'accept-language': 'it-IT,it;q=0.9' } });
  assert.equal(byHeader.headers.get('content-language'), 'it');
  const head = await get('/terms', { method: 'HEAD' });
  assert.equal(head.status, 200);
  assert.equal(await head.text(), '');
  const moved = await get('/acceptable-use?lang=fr');
  assert.equal(moved.status, 301);
  assert.equal(moved.headers.get('location'), '/terms?lang=fr#acceptable-use');
  const post = await get('/terms', { method: 'POST' });
  assert.equal(post.status, 405);
  assert.equal(post.headers.get('allow'), 'GET, HEAD');
});
