import assert from 'node:assert/strict';
import { test } from 'node:test';

import { checkoutInfo, formatPrice, numericPrice } from '../../engine/commerce.js';
import { parseAudio, parseVideo } from '../../engine/embeds.js';
import { ICON_NAMES, describeLink, icon } from '../../engine/icons.js';
import { inline, markdown } from '../../engine/markdown.js';
import { cleanUrl, esc, isExternal, safeJson, slugify } from '../../engine/safe.js';
import { findSecrets } from '../../engine/secrets.js';

test('esc neutralises every HTML metacharacter', () => {
  assert.equal(esc(`<a href="x" o='y'>&`), '&lt;a href=&quot;x&quot; o=&#39;y&#39;&gt;&amp;');
  assert.equal(esc(null), '');
});

test('cleanUrl accepts what people type and refuses script URLs', () => {
  assert.equal(cleanUrl('example.com/shop?a=1'), 'https://example.com/shop?a=1');
  assert.equal(cleanUrl('  https://Example.com '), 'https://example.com/');
  assert.equal(cleanUrl('hi@rosa.com'), 'mailto:hi@rosa.com');
  assert.equal(cleanUrl('tel:+1555'), 'tel:+1555');
  assert.equal(cleanUrl('mailto:a@b.co'), 'mailto:a@b.co');
  assert.equal(cleanUrl('sms:5'), 'sms:5');
  assert.equal(cleanUrl('#prices'), '#prices');
  assert.equal(cleanUrl('page:p_1'), 'page:p_1');
  for (const bad of ['javascript:alert(1)', 'JaVaScRiPt:alert(1)', 'java\tscript:alert(1)', ' \u0000javascript:x', 'data:text/html,x', 'vbscript:x', 'file:///etc', 'just words', '#two words', 'http://', '', undefined]) {
    assert.equal(cleanUrl(bad), '', String(bad));
  }
  assert.ok(isExternal('http://a') && !isExternal('mailto:a'));
});

test('slugify handles accents, other alphabets and empties', () => {
  assert.equal(slugify('  Café & Crème! '), 'cafe-creme');
  assert.equal(slugify('Наше меню'), 'наше-меню');
  assert.equal(slugify('!!!'), 'page');
  assert.equal(slugify(undefined, 'x'), 'x');
  assert.equal(slugify('a'.repeat(99)).length, 60);
});

test('safeJson cannot close its script element', () => {
  assert.ok(!safeJson({ a: '</script><script>x()\u2028' }).includes('<'));
});

test('markdown renders the supported subset', () => {
  assert.equal(markdown('Hello **bold** and *it*\nnext'), '<p>Hello <strong>bold</strong> and <em>it</em><br>next</p>');
  assert.equal(markdown('- a\n- b'), '<ul><li>a</li><li>b</li></ul>');
  assert.equal(markdown('1. a\n2) b'), '<ol><li>a</li><li>b</li></ol>');
  assert.equal(markdown('> quoted\n> more'), '<blockquote><p>quoted<br>more</p></blockquote>');
  assert.equal(markdown('## Title\ntext'), '<h3>Title</h3><p>text</p>');
  assert.equal(markdown('### Small'), '<h4>Small</h4>');
  assert.equal(markdown('a\r\n\r\n\r\n\r\nb'), '<p>a</p><p>b</p>');
  assert.equal(markdown(''), '');
  assert.equal(markdown(null), '');
  assert.equal(inline(null), '');
});

test('markdown can never inject markup or unsafe links', () => {
  const html = markdown('<img src=x onerror=alert(1)> [x](javascript:alert(1)) [y](https://a.com/*b*) [m](mailto:a@b.co) [q](https://a.com/"onmouseover="x)');
  assert.ok(!/<img|javascript:|href="[^"]*" on/i.test(html));
  assert.match(html, /<a href="https:\/\/a\.com\/\*b\*" rel="noopener">y<\/a>/);
  assert.match(html, /<a href="mailto:a@b.co">m<\/a>/);
  assert.equal(inline('[home](page:p1)', () => './'), '<a href="./">home</a>');
  assert.equal(inline('\u00000\u0000'), '0');
});

test('video links from the places people copy them', () => {
  const id = 'dQw4w9WgXcQ';
  for (const url of [`https://www.youtube.com/watch?v=${id}`, `youtu.be/${id}?si=abc`, `https://m.youtube.com/shorts/${id}`, `https://youtube.com/live/${id}`, `https://www.youtube-nocookie.com/embed/${id}`]) {
    assert.equal(parseVideo(url)?.id, id, url);
  }
  assert.ok(parseVideo(`youtube.com/shorts/${id}`).portrait);
  assert.match(parseVideo(`youtu.be/${id}?t=1h2m3s`).src, /start=3723/);
  assert.match(parseVideo(`youtu.be/${id}?t=90`).page, /t=90s/);
  assert.doesNotMatch(parseVideo(`youtu.be/${id}?t=junk`).src, /start/);
  assert.match(parseVideo(`youtu.be/${id}?t=45s`).src, /start=45/);
  assert.equal(parseVideo('https://vimeo.com/123456789').provider, 'Vimeo');
  assert.match(parseVideo('https://vimeo.com/123456789/abcdef1234').src, /h=abcdef1234/);
  assert.match(parseVideo('https://player.vimeo.com/video/123456789?h=ff00ff00').page, /123456789\/ff00ff00$/);
  for (const bad of ['', 'https://example.com/watch?v=' + id, 'youtube.com/watch?v=short', 'youtube.com/', 'vimeo.com/about', 'http://[bad']) {
    assert.equal(parseVideo(bad), null, bad);
  }
});

test('audio links from Spotify and SoundCloud', () => {
  const track = parseAudio('https://open.spotify.com/intl-de/track/4uLU6hMCjMI75M1A2tKUQC?si=1');
  assert.equal(track.height, 152);
  assert.equal(parseAudio('open.spotify.com/embed/album/4uLU6hMCjMI75M1A2tKUQC').height, 380);
  assert.equal(parseAudio('soundcloud.com/artist/song').height, 166);
  assert.equal(parseAudio('soundcloud.com/artist/sets').height, 380);
  for (const bad of ['', 'open.spotify.com/user/abc', 'open.spotify.com/track', 'soundcloud.com/artist', 'example.com/a/b']) {
    assert.equal(parseAudio(bad), null, bad);
  }
});

test('checkout links are recognised and mistakes explained', () => {
  assert.deepEqual([checkoutInfo('https://buy.stripe.com/abc').provider, checkoutInfo('https://buy.stripe.com/abc').problem], ['stripe', '']);
  assert.equal(checkoutInfo('paypal.me/rosa/20').provider, 'paypal');
  assert.equal(checkoutInfo('https://www.paypal.com/ncp/payment/ABC').problem, '');
  assert.equal(checkoutInfo('https://shop.example.net/buy').provider, 'other');
  assert.match(checkoutInfo('https://buy.stripe.com/test_123').problem, /TEST/);
  assert.match(checkoutInfo('https://dashboard.stripe.com/payment-links/x').problem, /dashboard/);
  assert.match(checkoutInfo('https://www.paypal.com/myaccount/x').problem, /dashboard/);
  assert.match(checkoutInfo('https://www.sandbox.paypal.com/x').problem, /sandbox/);
  assert.equal(checkoutInfo('http://buy.stripe.com/abc').ok, false);
  assert.equal(checkoutInfo('mailto:a@b.co').ok, false);
  assert.match(checkoutInfo('hello').problem, /not a web link/);
  assert.equal(checkoutInfo('').problem, '');
});

test('prices format numbers and leave words alone', () => {
  assert.equal(formatPrice('18', 'USD'), '$18.00');
  assert.equal(formatPrice('From $20', 'USD'), 'From $20');
  assert.equal(formatPrice('', 'USD'), '');
  assert.equal(formatPrice(undefined), '');
  assert.equal(formatPrice('5', 'not-a-currency'), '5 not-a-currency');
  assert.equal(numericPrice('18.50'), '18.50');
  assert.equal(numericPrice('$18'), null);
  assert.equal(numericPrice(null), null);
});

test('secret scanner catches keys and ignores ordinary links', () => {
  // Built at run time so this file never looks like it holds a real key.
  const join = (...x) => x.join('');
  assert.deepEqual(findSecrets(join('sk_', 'live_', 'a'.repeat(24))), ['Stripe secret key']);
  assert.deepEqual(findSecrets({ x: join('github_', 'pat_', 'A'.repeat(40)) }), ['GitHub token']);
  assert.deepEqual(findSecrets(join('AK', 'IA', 'ABCDEFGHIJKLMNOP')), ['Amazon access key']);
  assert.deepEqual(findSecrets(join('-----BEGIN ', 'RSA PRIVATE KEY-----')), ['private key']);
  assert.deepEqual(findSecrets('https://buy.stripe.com/abc pk_live_publishable'), []);
  assert.deepEqual(findSecrets(undefined), []);
});

test('icons and link descriptions', () => {
  for (const name of ICON_NAMES) assert.match(icon(name), /^<svg .*aria-hidden="true"/);
  assert.equal(icon('nope'), icon('link'));
  assert.deepEqual(describeLink('https://www.instagram.com/rosa'), { icon: 'instagram', label: 'Instagram' });
  assert.equal(describeLink('mailto:a@b.co').label, 'Email');
  assert.equal(describeLink('tel:1').label, 'Phone');
  assert.equal(describeLink('sms:1').label, 'Text message');
  assert.deepEqual(describeLink('https://www.rosa.shop/x'), { icon: 'link', label: 'rosa.shop' });
  assert.deepEqual(describeLink('not a url'), { icon: 'link', label: 'Link' });
});
