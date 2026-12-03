import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';

import { checkSite } from '../../engine/health.js';
import { edgeOrigin, normalizeSite } from '../../engine/model.js';
import { renderPage } from '../../engine/render.js';

const EDGE = 'https://lightpost-edge.rosa.workers.dev';
const make = ({ edge, sections, protectedPage = false }) => {
  const site = normalizeSite({
    meta: { name: 'Rosa', language: 'en', description: 'Bread.' },
    edge,
    pages: [{ id: 'home', title: 'Home', sections }],
  });
  if (protectedPage) site.pages[0].protected = { html: 'x', salt: 'y', frames: [], forms: [], media: [], assets: [] };
  return site;
};
const render = (site, ctx = {}) => renderPage(site, site.pages[0], { asset: (p) => p, page: () => '', ...ctx });
const csp = (html) => /Content-Security-Policy" content="([^"]*)"/.exec(html)[1].replaceAll('&#39;', "'");

test('only a secure address is kept as the edge server', () => {
  assert.equal(edgeOrigin(`${EDGE}/some/path?x=1`), EDGE);
  assert.equal(edgeOrigin('http://edge.example'), '');
  assert.equal(edgeOrigin('https://me:secret@edge.example'), '');
  assert.equal(edgeOrigin('nonsense'), '');
  assert.equal(edgeOrigin(undefined), '');
  assert.deepEqual(make({ edge: { url: EDGE, adminUrl: '', count: true }, sections: [] }).edge, { url: EDGE, adminUrl: '', count: true });
  assert.equal(make({ edge: { url: EDGE, adminUrl: 'https://edge-two.rosa.workers.dev/x' }, sections: [] }).edge.adminUrl, 'https://edge-two.rosa.workers.dev');
  assert.equal(make({ edge: { url: EDGE, adminUrl: 'http://x.example' }, sections: [] }).edge.adminUrl, '');
  assert.deepEqual(make({ sections: [] }).edge, { url: '', adminUrl: '', count: false });
  assert.deepEqual(make({ edge: { url: 'http://x.example', count: 'yes' }, sections: [] }).edge, { url: '', adminUrl: '', count: false });
});

test('a contact form posts to the owner’s server, with a trap, a status line and a connection rule', () => {
  const html = render(make({ edge: { url: EDGE }, sections: [{ type: 'contact', id: 's1', useEdge: true, email: 'a@b.co', formButton: 'Go' }] }));
  const form = /<form class="form" data-edge-form="([^"]*)"/.exec(html);
  assert.equal(form[1], `${EDGE}/f/s1`);
  assert.match(html, /name="_hp" tabindex="-1"/);
  assert.match(html, /class="form__status" role="status"/);
  assert.match(html, />Go<\/button>/);
  assert.match(csp(html), new RegExp(`connect-src [^;]*${EDGE}`));
  assert.match(csp(html), /form-action 'none'/);
  assert.equal(html.includes('name="lightpost-edge"'), false, 'no visit counting unless asked');
  assert.equal(html.includes('data-mailto'), false);
});

test('without a server address visitors see nothing, and the editor says what to do', () => {
  const site = make({ sections: [{ type: 'contact', id: 's1', useEdge: true, email: 'a@b.co' }, { type: 'helpdesk', id: 's2' }, { type: 'signup', id: 's3', useEdge: true }] });
  const live = render(site);
  assert.equal(live.includes('data-edge-form'), false);
  assert.equal(live.includes('data-edge-help'), false);
  assert.equal(live.includes('data-edge-signup'), false);
  assert.doesNotMatch(csp(live), /connect-src/);
  const editing = render(site, { editing: true });
  assert.equal((editing.match(/Set up your Lightpost server in the Grow tab/g) ?? []).length, 3);
  const mail = make({ sections: [{ type: 'contact', id: 's1', useEdge: true, mailForm: true, email: 'a@b.co' }] });
  assert.match(render(mail), /data-mailto="a@b.co"/, 'the email form still works until the server is set up');
});

test('a sign-up always asks for consent, with the words it will record', () => {
  const html = render(make({ edge: { url: EDGE }, sections: [{ type: 'signup', id: 's1', useEdge: true, askName: true, emailField: 'EMAIL', nameField: 'x' }] }));
  assert.match(html, new RegExp(`data-edge-signup="${EDGE}/n"`));
  assert.match(html, /<input id="s1-email" name="email" type="email"/);
  assert.match(html, /name="name" autocomplete="given-name"/);
  assert.match(html, /name="consent" value="yes" required><span>Yes, email me news\. I can unsubscribe at any time\.<\/span>/);
  assert.match(html, /name="_hp"/);
  assert.equal(html.includes('data-utm'), false);
  const own = render(make({ edge: { url: EDGE }, sections: [{ type: 'signup', id: 's1', useEdge: true, consent: 'Send me the monthly note' }] }));
  assert.match(own, /<span>Send me the monthly note<\/span>/);
  // A mailing service address keeps working when the server is not used.
  const classic = render(make({ edge: { url: EDGE }, sections: [{ type: 'signup', id: 's1', formAction: 'https://list.example.net/s' }] }));
  assert.match(classic, /action="https:\/\/list\.example\.net\/s" method="post" data-utm/);
  assert.doesNotMatch(csp(classic), new RegExp(`connect-src[^;]*${EDGE}`));
});

test('the help desk has a form to open a request and a place for the conversation', () => {
  const html = render(make({ edge: { url: EDGE }, sections: [{ type: 'helpdesk', id: 's1', heading: 'Help', buttonLabel: 'Ask' }] }));
  assert.match(html, new RegExp(`data-edge-help="${EDGE}"`));
  assert.match(html, /data-help-open/);
  assert.match(html, /name="subject" required/);
  assert.match(html, /data-help-thread hidden/);
  assert.match(html, />Ask<\/button>/);
  assert.match(csp(html), new RegExp(`connect-src [^;]*${EDGE}`));
});

test('visit counting adds one note to ordinary pages only', () => {
  const sections = [{ type: 'hero', id: 's1', heading: 'Hi' }];
  const counted = render(make({ edge: { url: EDGE, count: true }, sections }));
  assert.match(counted, new RegExp(`<meta name="lightpost-edge" content="${EDGE}">`));
  assert.match(csp(counted), new RegExp(`connect-src [^;]*${EDGE}`));
  assert.equal(render(make({ edge: { url: EDGE, count: true }, sections }), { editing: true }).includes('name="lightpost-edge"'), false);
  assert.equal(render(make({ edge: { url: EDGE, count: true }, sections, protectedPage: true })).includes('name="lightpost-edge"'), false);
  assert.equal(render(make({ edge: { url: '', count: true }, sections })).includes('name="lightpost-edge"'), false);
  assert.equal(render(make({ edge: { url: EDGE, count: false }, sections })).includes('name="lightpost-edge"'), false);
});

test('the check-up says when a form or help desk has no server to talk to', () => {
  const sections = [{ type: 'contact', id: 's1', useEdge: true }, { type: 'signup', id: 's2', useEdge: true }, { type: 'helpdesk', id: 's3' }];
  const said = (site) => checkSite(site).map((x) => x.message);
  const without = said(make({ sections }));
  assert.equal(without.filter((m) => /set up your Lightpost server/.test(m)).length, 3);
  assert.equal(without.some((m) => /mailing service/.test(m)), false, 'a server-backed sign-up needs no service address');
  assert.equal(said(make({ edge: { url: EDGE }, sections })).some((m) => /Lightpost server/.test(m)), false);
});

test('the editor may reach a server at workers.dev, so the inbox works in the real editor', async () => {
  const page = await readFile(new URL('../../studio/index.html', import.meta.url), 'utf8');
  assert.match(/Content-Security-Policy" content="([^"]*)"/.exec(page)[1], /connect-src [^;]*https:\/\/\*\.workers\.dev/);
});
