// The one page the Helper shows. Plain HTML and a little script, no libraries.
// Every word is looked up in the visitor's language; English is the key.

import { MAIL_NAMES, PROVIDER_NAMES } from '../edge/worker.js';

const esc = (text) => String(text).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Words the page's script uses. Listed here so each one gets translated and sent along. */
export const CLIENT_TEXT = [
  'Looking…',
  'Buy {0} for {1} a year and set it up',
  'Set it up',
  '{0} — {1} a year',
  '{0} — not available',
  'The Helper stopped. Close this window and open the Helper again.',
  'One thing to do where you bought your domain',
  'Your domain’s settings are at {0}.',
  'Open {0}',
  'Find where you bought your domain and sign in.',
  'Type',
  'Name',
  'Value',
  'Copy value',
  'Copy {0}',
  'Copied',
  'Leave this window open. It checks every few seconds and finishes the rest by itself.',
  'Almost. Your domain is not at Cloudflare yet. Where you bought it, change its name servers to:',
  'That can take up to a day. Then run the Helper again and press Set it up.',
  'Your records have not shown up yet. Check them once more, wait a little, then press Set it up again. Nothing is lost.',
  'Your website is live.',
  'Everything is set up. The security certificate can take up to an hour; the website works once it is ready.',
  'Your website',
  'Edit it any time, from anywhere',
  'To edit, open the second address and paste your GitHub token. You can close the Helper now.',
  'Building…',
  'Built. Look at it here:',
  'Open the preview',
  'Publishing…',
  'Published. GitHub is building your website now; it is live in a minute or two.',
  'GitHub is still building your website…',
  'GitHub could not finish building your website. Open the build to see why:',
  'It is taking longer than usual. You can follow the build here:',
  'Open the build',
  'Nothing changed: what is online already matches this folder.',
  'Worth a look',
  'Fix this first',
  'Setting up…', 'Nothing has been changed yet. This is what an update will do:', 'Kept: {0}', 'Changed: {0}', 'Added: {0}', 'Cleared: {0}', 'A new admin key will replace the old one. The old one stops working.', 'Go ahead and update',
  'Reading…', 'Your server did not answer. Check the address.', 'Your server answers (version {0}).', 'Type your admin key too, to check the rest.', 'The admin key works.', 'The database is ready.', 'The database is not ready. Run the setup again.', 'The database is missing updates: {0}. Run the setup again.', 'Websites allowed to use it: {0}', 'Sign-ups are passed on to {0}.', 'Sign-ups are only kept on your server.', 'Form messages are also sent to your webhook.', 'Form messages and closed help requests are deleted after {0} days.', 'Nothing is deleted automatically.', 'Send myself a test member email', 'Your own email address, for a test member email', 'Member emails are not set up yet, so nothing was sent.', 'A test email was sent. Look in your inbox, and your spam folder.', 'Your mail service did not accept the test email. Check its key and the “from” address.', 'To add it, make a TXT record named {0} with this value: {1}', 'To add it: open {0}, go to its domains page, and copy each record it lists for {1} into the DNS settings of your domain. Then press Check my server again.', '{0} gives every account its own signing record, so the Helper cannot check it. Open {0}, go to its domains page, and make sure {1} shows as verified.', 'SPF for {0} is in place.', '{0} has more than one SPF record. Keep only one, or mail may be rejected.', '{0} has no SPF record. Your mail service shows the one to add.', 'DMARC for {0} is in place.', '{0} has no DMARC record. It is not required, but it helps your mail reach inboxes.', 'The signing record (DKIM) for {0} is in place.', 'The signing record (DKIM) for {0} is missing. Your mail service shows the one to add.', 'Members get their sign-in emails through {0}.', 'Member emails are not set up. You only need this if you have a members area.', 'Paid memberships are connected to {0}.', 'No payment service is connected. You only need this for paid memberships.', 'Copy', 'Copied', 'Nothing yet.', 'You', 'From us', 'Close request', 'Reopen request', 'Send reply',
  'Nothing is held under that address.', 'Held about them: {0} form messages, {1} sign-ups, {2} help requests, {3} bookings, {4} replies to invitations, {5} orders, {6} gift claims, {7} member accounts, {8} comments.',
  'This erases everything held about {0} for good. It cannot be undone. It does not reach services a sign-up was passed on to, nor backups.', 'Erase for good', 'Erased: {0} items.', 'Their member account was kept. Tick the box to remove it too.',
  'The daily round has not run yet. It runs once a day.', 'The daily round last ran on {0}.', 'Part of the daily round did not finish on its last run: {0}.',
  '{0} emails were held back by the daily limit. They go out in the next round.',
  'Type their email address.', 'A subscription still bills this member, so nothing was erased. End it first.',
  'Your Worker is ready at:', 'The editor reads your inbox at this address:',
  'Your admin key. It is shown only once, so copy it somewhere safe now:',
  'Updated. Your admin key is unchanged.',
];

/**
 * `app` is the page inside the desktop app: its script is a file of the app's own (app.js, which
 * answers the page's requests in place of a server) and a button opens the folder chooser.
 */
export function helperPage({ secret, nonce, links, say = (text) => text, lang = 'en', app = false }) {
  // Our own wording, escaped; {0}, {1} take markup made here.
  const link = (href, text) => `<a href="${esc(href)}" target="_blank" rel="noopener">${esc(say(text))}</a>`;
  const words = (text, ...values) => esc(say(text)).replace(/\{(\d+)\}/g, (match, i) => values[Number(i)] ?? match);
  const field = (id, label, extra = '') => `<div><label for="${id}">${esc(say(label))}</label><input id="${id}" type="text" autocomplete="off" ${extra}></div>`;
  const OFF = 'autocapitalize="off" spellcheck="false"';
  const REQUIRED = [OFF, 'required'].join(' ');
  const client = JSON.stringify(Object.fromEntries(CLIENT_TEXT.map((key) => [key, say(key)]))).replace(/</g, '\\u003c');
  return `<!doctype html>
<html lang="${esc(lang)}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Lightpost Helper</title>
<style>
:root{color-scheme:light dark;--bg:#fff;--fg:#1c2530;--soft:#5b6673;--line:#d6dce3;--accent:#1f5fbf;--bad:#b3261e;--good:#1b7a43}
@media (prefers-color-scheme:dark){:root{--bg:#12161b;--fg:#e8edf2;--soft:#9aa6b2;--line:#2b333c;--accent:#7fb0ff;--bad:#ff8a80;--good:#6fd39a}}
body{margin:0;background:var(--bg);color:var(--fg);font:16px/1.55 system-ui,sans-serif}
main{max-width:40rem;margin:0 auto;padding:1.5rem 1rem 4rem}
h1{font-size:1.6rem;margin:.2rem 0 .4rem}h2{font-size:1.15rem}.soft{color:var(--soft)}
ol{padding-left:1.2rem}li{margin:.8rem 0}
label{display:block;font-weight:600;margin-top:.8rem}
label.choice{display:flex;gap:.5rem;align-items:center;font-weight:400;margin:.3rem 0}
input[type=text],input[type=password],select{width:100%;box-sizing:border-box;padding:.6rem;border:1px solid var(--line);border-radius:.4rem;background:transparent;color:inherit;font:inherit}
button{margin-top:1.2rem;padding:.7rem 1.2rem;border:0;border-radius:.4rem;background:var(--accent);color:var(--bg);font:inherit;font-weight:600;cursor:pointer}
button.quiet{background:transparent;color:var(--accent);border:1px solid var(--accent);margin-top:.6rem}
button:disabled{opacity:.5}a{color:var(--accent)}a.open{display:inline-block;padding:.7rem 1.2rem;border-radius:.4rem;background:var(--accent);color:var(--bg);font-weight:600;text-decoration:none}
#log p{margin:.3rem 0}.bad{color:var(--bad)}.good{color:var(--good)}
table{border-collapse:collapse;width:100%;margin:.6rem 0}th,td{border:1px solid var(--line);padding:.35rem .5rem;text-align:left;font-size:.9rem}
td button{margin:0;padding:.2rem .6rem;font-size:.85rem}.box{border:1px solid var(--line);border-radius:.5rem;padding:.2rem 1rem;margin:1rem 0}
.grid{display:grid;grid-template-columns:1fr 1fr;gap:0 .8rem}[hidden]{display:none!important}
:focus-visible{outline:3px solid var(--accent);outline-offset:2px}
</style></head><body><main>
<h1>Lightpost Helper</h1>
<p class="soft">${words('Finds, buys and sets up your own domain and puts your website on it. It runs only on this computer, and your keys are used once and never saved.')}</p>
<form id="form">
<ol>
<li>${words('{0} on GitHub (choose Public). Name it anything.', link(links.template, 'Make your own copy of Lightpost'))}</li>
<li>${words('{0}. Pick “Only select repositories” and your new copy. Copy it.', link(links.github, 'Make a GitHub access token'))}</li>
</ol>
${field('repo', 'Your repository, like your-name/my-website', REQUIRED)}
<label for="gh">${words('GitHub token')}</label><input id="gh" type="password" autocomplete="off" required>

<h2>${words('Your domain')}</h2>
<label class="choice"><input type="radio" name="mode" value="buy" checked> ${words('I need a new domain')}</label>
<label class="choice"><input type="radio" name="mode" value="have"> ${words('I already have one')}</label>

<div id="buy">
<p class="soft">${words('Domains are sold by Cloudflare at cost, with nothing added. You pay Cloudflare directly with the card on your own Cloudflare account, and the domain is yours. First {0} and add a card under Billing, then {1}.', link('https://dash.cloudflare.com/sign-up', 'make a free Cloudflare account'), link(links.cloudflare, 'make a Cloudflare token'))}</p>
<label for="cf1">${words('Cloudflare token')}</label><input id="cf1" type="password" autocomplete="off">
${field('want', 'The name you want, like rosasbakery', OFF)}
<button id="search" type="button" class="quiet">${words('Find it')}</button>
<div id="results" role="status" aria-live="polite"></div>
<div id="contact" hidden>
<h2>${words('Who owns it')}</h2>
<p class="soft">${words('The registry needs these details. Cloudflare can hide them from the public lookup.')}</p>
<div class="grid">
${field('firstName', 'First name', 'autocomplete="given-name"')}${field('lastName', 'Last name', 'autocomplete="family-name"')}
${field('email', 'Email', 'autocomplete="email"')}${field('phone', 'Phone, like +1.5555550123', 'autocomplete="tel"')}
${field('street', 'Street address', 'autocomplete="street-address"')}${field('city', 'City', 'autocomplete="address-level2"')}
${field('state', 'State or region', 'autocomplete="address-level1"')}${field('postalCode', 'Postal code', 'autocomplete="postal-code"')}
${field('country', 'Country (two letters, like US)', 'autocomplete="country" maxlength="2"')}
</div>
</div>
</div>

<div id="have" hidden>
${field('domain', 'Your domain, like rosasbakery.com', OFF)}
<label for="cf2">${words('Cloudflare token (only if your domain is at Cloudflare; {0}. Otherwise leave empty)', link(links.cloudflare, 'make one'))}</label><input id="cf2" type="password" autocomplete="off">
<label class="choice"><input id="replace" type="checkbox"> ${words('Cloudflare only: replace older records for this domain if there are any')}</label>
</div>

<button id="go" type="submit">${words('Set it up')}</button>
</form>
<div id="log" role="status" aria-live="polite"></div>
<h2>${words('After it is online')}</h2>
${links.editor ? `<p>${words('Edit your website on this computer, with a live preview. Use the same GitHub token to open your site, then press Publish in the editor.')}</p><p><a class="open" href="${esc(links.editor)}" target="_blank" rel="noopener">${words('Open the editor')}</a></p>` : ''}
<h2>${words('Build and publish from a folder')}</h2>
<p class="soft">${words('For a website you or an assistant wrote as files. Build it to look at it, then publish it to the GitHub repository above. This needs your repository and GitHub token from the top of this page.')}</p>
${field('folder', 'The folder that contains your content folder, like ~/my-website', OFF)}
${app ? `<button id="pick" type="button" class="quiet">${words('Choose a folder…')}</button>` : ''}
<button id="folderBuild" type="button" class="quiet">${words('Build and preview')}</button>
<label class="choice"><input id="confirm" type="checkbox"> ${words('This folder should replace what is online now')}</label>
<button id="folderPublish" type="button">${words('Publish this folder')}</button>
<div id="folderLog" role="status" aria-live="polite"></div>
<h2>${words('Forms, sign-ups, visitor counts and a help desk')}</h2>
<p class="soft">${words('One small program in your own Cloudflare account that receives what a static website cannot: contact forms, newsletter sign-ups, visit counts and help-desk messages. Nobody else sees the data.')}</p>
<p class="soft">${words('This needs a token with a few more permissions. {0}, then paste it here.', link(links.cloudflareEdge ?? links.cloudflare, 'Make a Cloudflare token for this'))}</p>
<label for="edgeCf">${words('Cloudflare token for this step')}</label><input id="edgeCf" type="password" autocomplete="off">
${field('edgeSites', 'Your website’s address, like https://rosasbakery.com', OFF)}
${field('edgeAdmin', 'Also let the editor on this address read the inbox (optional)', OFF)}
${field('edgeDomain', 'Your own web address for the server (optional, a website you have at Cloudflare, like edge.rosasbakery.com)', OFF)}
${field('edgeKeep', 'Delete form messages and closed help requests after this many days (empty keeps them)', OFF)}
${field('edgeHook', 'Also send form messages to this web address (optional)', OFF)}
<label for="edgeMail">${words('Where new subscribers go')}</label>
<select id="edgeMail"><option value="">${words('Only keep them here')}</option>${Object.entries(PROVIDER_NAMES).map(([id, label]) => `<option value="${esc(id)}">${esc(label)}</option>`).join('')}</select>
${field('edgeTarget', 'The list, form or group id; for Webhook and Shoutfetti, the web address', OFF)}
<label for="edgeKey">${words('The service’s key or token')}</label><input id="edgeKey" type="password" autocomplete="off">
<h3>${words('Members and customer accounts (optional)')}</h3>
<p class="soft">${words('Visitors sign in with an emailed link. Your server sends that email through a mail service of your own. Leave these empty to keep what is already set.')}</p>
<label for="membersMail">${words('Mail service for sign-in links')}</label>
<select id="membersMail"><option value="">${words('Leave as it is')}</option>${Object.entries(MAIL_NAMES).map(([id, label]) => `<option value="${esc(id)}">${esc(label)}</option>`).join('')}</select>
${field('membersFrom', 'The address emails come from, like hello@rosasbakery.com', OFF)}
${field('membersTarget', 'For Webhook: the web address that sends the email', OFF)}
<label for="membersKey">${words('The mail service’s key')}</label><input id="membersKey" type="password" autocomplete="off">
<label for="membersStripe">${words('Stripe webhook signing secret (whsec_…)')}</label><input id="membersStripe" type="password" autocomplete="off">
<label for="membersStripeKey">${words('Stripe secret key, only to let members cancel or resume (optional)')}</label><input id="membersStripeKey" type="password" autocomplete="off">
<label for="membersGumroad">${words('A secret for Gumroad pings (16 letters or more; you put it in the ping address)')}</label><input id="membersGumroad" type="password" autocomplete="off">
<label for="membersHook">${words('A secret for any other payment service (signs its messages)')}</label><input id="membersHook" type="password" autocomplete="off">
${field('membersManageStripe', 'Your Stripe customer portal link (optional)', OFF)}
${field('membersManageGumroad', 'Your Gumroad membership page (optional)', OFF)}
<label class="choice"><input id="edgeRotate" type="checkbox"> ${words('Make a new admin key (the old one stops working)')}</label>
<label class="choice"><input id="edgeForget" type="checkbox"> ${words('Forget the settings I leave empty (otherwise an update keeps them)')}</label>
<button id="edgeGo" type="button">${words('Set up forms and sign-ups')}</button>
<div id="edgeLog" role="status" aria-live="polite"></div>
<h2>${words('Read your forms, sign-ups and help requests')}</h2>
${field('inboxUrl', 'Your Lightpost server address', OFF)}
<label for="inboxKey">${words('Your admin key')}</label><input id="inboxKey" type="password" autocomplete="off">
<button id="inboxForms" type="button">${words('Show form messages')}</button>
<button id="inboxSubs" type="button">${words('Show sign-ups')}</button>
<button id="inboxTickets" type="button">${words('Show help requests')}</button>
<button id="inboxTest" type="button">${words('Check my server')}</button>
${field('mailTo', 'Your own email address, for a test member email', OFF)}
<button id="inboxMail" type="button">${words('Send myself a test member email')}</button>
<div id="inboxOut" role="status" aria-live="polite"></div>
<h2>${words('Find or erase one person')}</h2>
${field('personEmail', 'Their email address', OFF)}
<label><input id="personMembers" type="checkbox"> ${words('Also remove their member account')}</label>
<button id="personFind" type="button">${words('Show what is held about them')}</button>
<button id="personErase" type="button">${words('Erase them')}</button>
<div id="personOut" role="status" aria-live="polite"></div>
</main>
${app ? '<script src="app.js"></script>\n<script>' : `<script nonce="${nonce}">`}
const $ = (id) => document.getElementById(id);
const WORDS = ${client};
const tr = (key, ...values) => (WORDS[key] ?? key).replace(/\\{(\\d+)\\}/g, (match, i) => values[Number(i)] ?? match);
const log = $('log');
const line = (text, cls) => { const p = document.createElement('p'); if (cls) p.className = cls; p.textContent = text; log.append(p); return p; };
const value = (id) => $(id).value.trim();
const mode = () => document.querySelector('input[name=mode]:checked').value;
const dollars = (cents) => '$' + (cents / 100).toFixed(2);
let chosen = null;

const post = (path, body) => fetch(path, { method: 'POST', headers: { 'content-type': 'application/json', 'x-helper': ${JSON.stringify(secret)} }, body: JSON.stringify({ ...body, lang: ${JSON.stringify(lang)} }) });

function refresh() {
  $('buy').hidden = mode() !== 'buy';
  $('have').hidden = mode() !== 'have';
  $('go').textContent = mode() === 'buy' && chosen ? tr('Buy {0} for {1} a year and set it up', chosen.domain, dollars(chosen.cents)) : tr('Set it up');
  $('go').disabled = mode() === 'buy' && !chosen;
}
for (const radio of document.querySelectorAll('input[name=mode]')) radio.addEventListener('change', refresh);

$('search').addEventListener('click', async () => {
  const out = $('results'); out.replaceChildren(); chosen = null; refresh();
  const say = (text, cls) => { const p = document.createElement('p'); if (cls) p.className = cls; p.textContent = text; out.append(p); };
  say(tr('Looking…'));
  try {
    const data = await (await post('/api/search', { cloudflareToken: value('cf1'), name: value('want') })).json();
    out.replaceChildren();
    if (data.error) return say(data.error, 'bad');
    for (const r of data.results) {
      const label = document.createElement('label'); label.className = 'choice';
      const radio = document.createElement('input'); radio.type = 'radio'; radio.name = 'pick'; radio.disabled = !r.available;
      radio.addEventListener('change', () => { chosen = r; $('contact').hidden = false; refresh(); });
      label.append(radio, r.available ? tr('{0} — {1} a year', r.domain, dollars(r.cents)) : tr('{0} — not available', r.domain));
      out.append(label);
    }
  } catch { out.replaceChildren(); say(tr('The Helper stopped. Close this window and open the Helper again.'), 'bad'); }
});

$('form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const go = $('go');
  go.disabled = true; log.replaceChildren();
  const buying = mode() === 'buy';
  const fields = ['firstName', 'lastName', 'email', 'phone', 'street', 'city', 'state', 'postalCode', 'country'];
  const body = {
    repo: value('repo'), githubToken: value('gh'),
    domain: buying ? chosen.domain : value('domain'),
    cloudflareToken: buying ? value('cf1') : value('cf2'),
    replace: $('replace').checked,
    ...(buying && { buy: { expectCents: chosen.cents, contact: Object.fromEntries(fields.map((f) => [f, value(f)])) } }),
  };
  try {
    const response = await post('/api/setup', body);
    const reader = response.body.getReader(); const decoder = new TextDecoder(); let buffer = '';
    for (;;) {
      const { done, value: chunk } = await reader.read();
      if (done) break;
      buffer += decoder.decode(chunk, { stream: true });
      let at;
      while ((at = buffer.indexOf('\\n')) >= 0) {
        const message = JSON.parse(buffer.slice(0, at)); buffer = buffer.slice(at + 1);
        if (message.report) line(message.report);
        if (message.guide) guide(message.guide);
        if (message.error) line(message.error, 'bad');
        if (message.result) show(message.result);
      }
    }
  } catch { line(tr('The Helper stopped. Close this window and open the Helper again.'), 'bad'); }
  refresh();
});

function guide({ provider, records, steps }) {
  const box = document.createElement('div'); box.className = 'box';
  const add = (tag, text) => { const el = document.createElement(tag); el.textContent = text; box.append(el); return el; };
  add('h2', tr('One thing to do where you bought your domain'));
  if (provider.name) {
    const p = add('p', tr('Your domain’s settings are at {0}.', provider.name) + ' ');
    if (provider.url) { const a = document.createElement('a'); a.href = provider.url; a.target = '_blank'; a.rel = 'noopener'; a.textContent = tr('Open {0}', provider.name); p.append(a); }
    if (provider.where) add('p', provider.where);
  } else add('p', tr('Find where you bought your domain and sign in.'));
  const ol = document.createElement('ol'); for (const step of steps) ol.append(Object.assign(document.createElement('li'), { textContent: step })); box.append(ol);
  const table = document.createElement('table');
  const head = table.insertRow(); for (const t of [tr('Type'), tr('Name'), tr('Value'), '']) head.append(Object.assign(document.createElement('th'), { textContent: t }));
  for (const r of records) {
    const row = table.insertRow();
    for (const v of [r.type, r.name, r.value]) row.insertCell().textContent = v;
    const copy = document.createElement('button'); copy.type = 'button'; copy.textContent = tr('Copy value'); copy.setAttribute('aria-label', tr('Copy {0}', r.value));
    copy.addEventListener('click', () => navigator.clipboard.writeText(r.value).then(() => { copy.textContent = tr('Copied'); }));
    row.insertCell().append(copy);
  }
  box.append(table);
  add('p', tr('Leave this window open. It checks every few seconds and finishes the rest by itself.')).className = 'soft';
  log.append(box);
}
function show(result) {
  if (result.status === 'waiting-nameservers') {
    line(tr('Almost. Your domain is not at Cloudflare yet. Where you bought it, change its name servers to:'));
    for (const ns of result.nameservers) line(ns, 'good');
    line(tr('That can take up to a day. Then run the Helper again and press Set it up.'));
    return;
  }
  if (result.status === 'waiting-dns') {
    line(tr('Your records have not shown up yet. Check them once more, wait a little, then press Set it up again. Nothing is lost.'), 'bad');
    return;
  }
  line(result.status === 'live' ? tr('Your website is live.') : tr('Everything is set up. The security certificate can take up to an hour; the website works once it is ready.'), 'good');
  for (const [label, href] of [[tr('Your website'), result.url], [tr('Edit it any time, from anywhere'), result.editUrl]]) {
    const p = line(label + ': '); const a = document.createElement('a'); a.href = href; a.target = '_blank'; a.rel = 'noopener'; a.textContent = href; p.append(a);
  }
  line(tr('To edit, open the second address and paste your GitHub token. You can close the Helper now.'));
}
const folderLog = $('folderLog');
const folderLine = (text, cls) => { const p = document.createElement('p'); if (cls) p.className = cls; p.textContent = text; folderLog.append(p); return p; };
$('folderBuild').addEventListener('click', async () => {
  folderLog.replaceChildren(); folderLine(tr('Building…'));
  try {
    const data = await (await post('/api/folder/build', { folder: value('folder') })).json();
    folderLog.replaceChildren();
    if (data.error) return folderLine(data.error, 'bad');
    const p = folderLine(tr('Built. Look at it here:') + ' ', 'good'); const a = document.createElement('a'); a.href = data.url; a.target = '_blank'; a.rel = 'noopener'; a.textContent = tr('Open the preview'); p.append(a);
    for (const issue of data.issues) folderLine((issue.level === 'error' ? tr('Fix this first') : tr('Worth a look')) + ': ' + issue.message, issue.level === 'error' ? 'bad' : '');
  } catch { folderLog.replaceChildren(); folderLine(tr('The Helper stopped. Close this window and open the Helper again.'), 'bad'); }
});
const watchBuild = async (commit) => {
  const link = (p, text, url) => { const a = document.createElement('a'); a.href = url; a.target = '_blank'; a.rel = 'noopener'; a.textContent = text; p.append(' ', a); };
  const waiting = folderLine(tr('GitHub is still building your website…'));
  for (let round = 0; round < 60; round += 1) {
    await new Promise((resolve) => setTimeout(resolve, round === 0 ? 4000 : 6000));
    let data;
    try { data = await (await post('/api/folder/status', { repo: value('repo'), githubToken: value('gh'), commit })).json(); } catch { return waiting.remove(); }
    if (data.error) return waiting.remove();
    if (data.state === 'live') { waiting.className = 'good'; waiting.textContent = tr('Your website is live.'); return; }
    if (data.state === 'failed') { waiting.className = 'bad'; waiting.textContent = tr('GitHub could not finish building your website. Open the build to see why:'); return link(waiting, tr('Open the build'), data.url); }
  }
  waiting.textContent = tr('It is taking longer than usual. You can follow the build here:');
  link(waiting, tr('Open the build'), 'https://github.com/' + value('repo').replace(/^.*github\\.com\\//, '') + '/actions');
};
$('folderPublish').addEventListener('click', async () => {
  folderLog.replaceChildren(); folderLine(tr('Publishing…'));
  try {
    const response = await post('/api/folder/publish', { folder: value('folder'), repo: value('repo'), githubToken: value('gh'), confirm: $('confirm').checked });
    const reader = response.body.getReader(); const decoder = new TextDecoder(); let buffer = '';
    for (;;) {
      const { done, value: chunk } = await reader.read();
      if (done) break;
      buffer += decoder.decode(chunk, { stream: true });
      let at;
      while ((at = buffer.indexOf('\\n')) >= 0) {
        const message = JSON.parse(buffer.slice(0, at)); buffer = buffer.slice(at + 1);
        if (message.report) folderLine(message.report);
        if (message.error) folderLine(message.error, 'bad');
        if (message.result) folderLine(message.result.unchanged ? tr('Nothing changed: what is online already matches this folder.') : tr('Published. GitHub is building your website now; it is live in a minute or two.'), 'good');
        if (message.result && message.result.commit && !message.result.unchanged) watchBuild(message.result.commit);
      }
    }
  } catch { folderLine(tr('The Helper stopped. Close this window and open the Helper again.'), 'bad'); }
});
const edgeLog = $('edgeLog');
const edgeLine = (text, cls) => { const p = document.createElement('p'); if (cls) p.className = cls; p.textContent = text; edgeLog.append(p); return p; };
let confirmNext = false;
$('edgeGo').addEventListener('click', async () => {
  const confirm = confirmNext; confirmNext = false;
  edgeLog.replaceChildren(); edgeLine(tr('Setting up…'));
  const provider = $('edgeMail').value;
  try {
    const response = await post('/api/edge/deploy', {
      cloudflareToken: value('edgeCf'), siteOrigins: value('edgeSites'), adminOrigins: value('edgeAdmin'), retentionDays: value('edgeKeep'), domain: value('edgeDomain'), webhookUrl: value('edgeHook'), rotateKey: $('edgeRotate').checked, confirm, forget: $('edgeForget').checked,
      newsletter: provider ? { provider, target: value('edgeTarget'), key: value('edgeKey') } : null,
      members: { mailProvider: value('membersMail'), mailFrom: value('membersFrom'), mailTarget: value('membersTarget'), mailKey: value('membersKey'), stripeWebhookSecret: value('membersStripe'), stripeKey: value('membersStripeKey'), gumroadSecret: value('membersGumroad'), hookSecret: value('membersHook'), manageStripe: value('membersManageStripe'), manageGumroad: value('membersManageGumroad') },
    });
    const reader = response.body.getReader(); const decoder = new TextDecoder(); let buffer = '';
    for (;;) {
      const { done, value: chunk } = await reader.read();
      if (done) break;
      buffer += decoder.decode(chunk, { stream: true });
      let at;
      while ((at = buffer.indexOf('\\n')) >= 0) {
        const message = JSON.parse(buffer.slice(0, at)); buffer = buffer.slice(at + 1);
        if (message.report) edgeLine(message.report);
        if (message.error) edgeLine(message.error, 'bad');
        if (message.result && message.result.needsConfirm) {
          const plan = message.result.plan;
          edgeLog.replaceChildren(); edgeLine(tr('Nothing has been changed yet. This is what an update will do:'));
          for (const [key, label] of [['kept', 'Kept: {0}'], ['changed', 'Changed: {0}'], ['added', 'Added: {0}'], ['cleared', 'Cleared: {0}']]) if (plan[key].length) edgeLine(tr(label, plan[key].join(', ')));
          if (plan.newKey) edgeLine(tr('A new admin key will replace the old one. The old one stops working.'), 'bad');
          const go = document.createElement('button'); go.type = 'button'; go.textContent = tr('Go ahead and update');
          go.addEventListener('click', () => { confirmNext = true; $('edgeGo').click(); }); edgeLog.append(go);
        } else if (message.result) {
          const p = edgeLine(tr('Your Worker is ready at:') + ' ', 'good'); p.append(Object.assign(document.createElement('code'), { textContent: message.result.url }));
          if (message.result.adminUrl !== message.result.url) { const q = edgeLine(tr('The editor reads your inbox at this address:') + ' '); q.append(Object.assign(document.createElement('code'), { textContent: message.result.adminUrl })); }
          if (message.result.adminKey) { edgeLine(tr('Your admin key. It is shown only once, so copy it somewhere safe now:')); edgeLine(message.result.adminKey).style.fontFamily = 'monospace'; } else edgeLine(tr('Updated. Your admin key is unchanged.'));
        }
      }
    }
  } catch { edgeLine(tr('The Helper stopped. Close this window and open the Helper again.'), 'bad'); }
});
const inboxOut = $('inboxOut');
const say = (tag, text, cls) => { const el = document.createElement(tag); if (cls) el.className = cls; el.textContent = text; inboxOut.append(el); return el; };
const ask = async (action, extra = {}) => {
  const data = await (await post('/api/edge/inbox', { edgeUrl: value('inboxUrl'), adminKey: value('inboxKey'), action, ...extra })).json();
  if (data.error) throw new Error(data.error);
  return data;
};
const fail = (error) => say('p', error.message, 'bad');
const showCsv = async (action) => {
  inboxOut.replaceChildren(); say('p', tr('Reading…'));
  try {
    const { csv } = await ask(action);
    inboxOut.replaceChildren();
    const box = document.createElement('textarea'); box.readOnly = true; box.rows = 10; box.value = csv; inboxOut.append(box);
    const copy = document.createElement('button'); copy.type = 'button'; copy.textContent = tr('Copy');
    copy.addEventListener('click', async () => { try { await navigator.clipboard.writeText(csv); copy.textContent = tr('Copied'); } catch { box.select(); } });
    inboxOut.append(copy);
  } catch (error) { inboxOut.replaceChildren(); fail(error); }
};
const showTicket = async (id) => {
  inboxOut.replaceChildren();
  try {
    const ticket = await ask('ticket', { id });
    say('h3', ticket.subject);
    for (const m of ticket.messages) say('p', (m.from === 'owner' ? tr('From us') : tr('You')) + ' · ' + new Date(m.at).toLocaleString() + ': ' + m.body);
    const reply = document.createElement('textarea'); reply.rows = 4; inboxOut.append(reply);
    const act = (label, run) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = label; b.addEventListener('click', async () => { try { await run(); } catch (error) { fail(error); } }); inboxOut.append(b); };
    act(tr('Send reply'), async () => { if (reply.value.trim()) { await ask('reply', { id, message: reply.value.trim() }); await showTicket(id); } });
    act(ticket.status === 'closed' ? tr('Reopen request') : tr('Close request'), async () => { await ask(ticket.status === 'closed' ? 'reopen' : 'close', { id }); await showTickets(); });
  } catch (error) { fail(error); }
};
const showTickets = async () => {
  inboxOut.replaceChildren(); say('p', tr('Reading…'));
  try {
    const { items } = await ask('tickets');
    inboxOut.replaceChildren();
    if (!items.length) say('p', tr('Nothing yet.'));
    for (const t of items) {
      const b = document.createElement('button'); b.type = 'button'; b.textContent = (t.awaitingReply ? '● ' : '') + t.subject + ' (' + t.email + ')';
      b.addEventListener('click', () => showTicket(t.id)); inboxOut.append(b);
    }
  } catch (error) { inboxOut.replaceChildren(); fail(error); }
};
$('inboxTest').addEventListener('click', async () => {
  inboxOut.replaceChildren(); say('p', tr('Reading…'));
  try {
    const found = await (await post('/api/edge/test', { edgeUrl: value('inboxUrl'), adminKey: value('inboxKey') })).json();
    if (found.error) throw new Error(found.error);
    inboxOut.replaceChildren();
    say('p', tr('Your server answers (version {0}).', found.version), 'good');
    if (found.key === null) { say('p', tr('Type your admin key too, to check the rest.')); return; }
    if (!found.key) { say('p', tr('Your server did not answer. Check the address.'), 'bad'); return; }
    const c = found.settings;
    say('p', tr('The admin key works.'), 'good');
    if (c.database && !c.pending.length) say('p', tr('The database is ready.'), 'good');
    else if (c.database) say('p', tr('The database is missing updates: {0}. Run the setup again.', c.pending.join(', ')), 'bad');
    else say('p', tr('The database is not ready. Run the setup again.'), 'bad');
    say('p', tr('Websites allowed to use it: {0}', c.sites));
    say('p', c.newsletter ? tr('Sign-ups are passed on to {0}.', c.newsletter) : tr('Sign-ups are only kept on your server.'));
    if (c.webhook) say('p', tr('Form messages are also sent to your webhook.'));
    const service = { resend: 'Resend', postmark: 'Postmark', brevo: 'Brevo' }[c.mail];
    say('p', c.mail ? tr('Members get their sign-in emails through {0}.', service ?? c.mail) : tr('Member emails are not set up. You only need this if you have a members area.'));
    const d = found.mailDns;
    if (d) {
      say('p', { ok: tr('SPF for {0} is in place.', d.domain), many: tr('{0} has more than one SPF record. Keep only one, or mail may be rejected.', d.domain), missing: tr('{0} has no SPF record. Your mail service shows the one to add.', d.domain) }[d.spf], d.spf === 'ok' ? 'good' : 'bad');
      say('p', d.dmarc === 'ok' ? tr('DMARC for {0} is in place.', d.domain) : tr('{0} has no DMARC record. It is not required, but it helps your mail reach inboxes.', d.domain), d.dmarc === 'ok' ? 'good' : '');
      if (d.dmarc !== 'ok') say('p', tr('To add it, make a TXT record named {0} with this value: {1}', '_dmarc.' + d.domain, 'v=DMARC1; p=none'));
      if (d.dkim !== 'unknown') say('p', d.dkim === 'ok' ? tr('The signing record (DKIM) for {0} is in place.', d.domain) : tr('The signing record (DKIM) for {0} is missing. Your mail service shows the one to add.', d.domain), d.dkim === 'ok' ? 'good' : 'bad');
      if (service && d.dkim === 'missing') say('p', tr('To add it: open {0}, go to its domains page, and copy each record it lists for {1} into the DNS settings of your domain. Then press Check my server again.', service, d.domain));
      if (service && d.dkim === 'unknown') say('p', tr('{0} gives every account its own signing record, so the Helper cannot check it. Open {0}, go to its domains page, and make sure {1} shows as verified.', service, d.domain));
    }
    if (!c.cron) say('p', tr('The daily round has not run yet. It runs once a day.'));
    else {
      const failed = Object.entries(c.cron.jobs ?? {}).filter(([, job]) => !job.ok).map(([name]) => name);
      say('p', tr('The daily round last ran on {0}.', new Date(c.cron.at).toLocaleString()), failed.length ? '' : 'good');
      if (c.cron.held) say('p', tr('{0} emails were held back by the daily limit. They go out in the next round.', c.cron.held));
      if (failed.length) say('p', tr('Part of the daily round did not finish on its last run: {0}.', failed.join(', ')), 'bad');
    }
    const paid = [c.stripe && 'Stripe', c.gumroad && 'Gumroad'].filter(Boolean).join(', ');
    say('p', paid ? tr('Paid memberships are connected to {0}.', paid) : tr('No payment service is connected. You only need this for paid memberships.'));
    say('p', c.keepDays ? tr('Form messages and closed help requests are deleted after {0} days.', c.keepDays) : tr('Nothing is deleted automatically.'));
  } catch (error) { inboxOut.replaceChildren(); fail(error); }
});
$('inboxMail').addEventListener('click', async () => {
  inboxOut.replaceChildren();
  try {
    const found = await ask('testMail', { to: value('mailTo') });
    if (!found.configured) say('p', tr('Member emails are not set up yet, so nothing was sent.'), 'bad');
    else if (found.sent) say('p', tr('A test email was sent. Look in your inbox, and your spam folder.'), 'good');
    else say('p', tr('Your mail service did not accept the test email. Check its key and the “from” address.'), 'bad');
  } catch (error) { inboxOut.replaceChildren(); fail(error); }
});
const personOut = $('personOut');
const personSay = (tag, text, cls) => { const el = document.createElement(tag); if (cls) el.className = cls; el.textContent = text; personOut.append(el); return el; };
const personAsk = (action, extra = {}) => ask(action, { email: value('personEmail'), ...extra });
const total = (list) => Object.values(list).reduce((sum, n) => sum + (Number(n) || 0), 0);
$('personFind').addEventListener('click', async () => {
  personOut.replaceChildren(); personSay('p', tr('Reading…'));
  try {
    const found = await personAsk('personExport');
    const n = (key) => (Array.isArray(found[key]) ? found[key].length : 0);
    personOut.replaceChildren();
    const counts = ['forms', 'subscribers', 'tickets', 'bookings', 'rsvps', 'orders', 'claims', 'members', 'comments'].map(n);
    if (!counts.some(Boolean)) { personSay('p', tr('Nothing is held under that address.'), 'good'); return; }
    personSay('p', tr('Held about them: {0} form messages, {1} sign-ups, {2} help requests, {3} bookings, {4} replies to invitations, {5} orders, {6} gift claims, {7} member accounts, {8} comments.', ...counts));
    const box = document.createElement('textarea'); box.readOnly = true; box.rows = 10; box.value = JSON.stringify(found, null, 2); personOut.append(box);
  } catch (error) { personOut.replaceChildren(); personSay('p', error.message, 'bad'); }
});
$('personErase').addEventListener('click', async () => {
  personOut.replaceChildren();
  try {
    if (!/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(value('personEmail'))) throw new Error(tr('Type their email address.'));
    personSay('p', tr('This erases everything held about {0} for good. It cannot be undone. It does not reach services a sign-up was passed on to, nor backups.', value('personEmail')), 'bad');
    const go = personSay('button', tr('Erase for good')); go.type = 'button';
    go.addEventListener('click', async () => {
      go.disabled = true;
      try {
        const done = await personAsk('personErase', { members: $('personMembers').checked });
        personOut.replaceChildren();
        personSay('p', tr('Erased: {0} items.', total(done.deleted ?? {})), 'good');
        if (done.membersKept) personSay('p', tr('Their member account was kept. Tick the box to remove it too.'));
      } catch (error) { personOut.replaceChildren(); personSay('p', error.message, 'bad'); }
    });
  } catch (error) { personSay('p', error.message, 'bad'); }
});
$('inboxForms').addEventListener('click', () => showCsv('forms'));
$('inboxSubs').addEventListener('click', () => showCsv('subscribers'));
$('inboxTickets').addEventListener('click', showTickets);
refresh();
</script></body></html>
`;
}
