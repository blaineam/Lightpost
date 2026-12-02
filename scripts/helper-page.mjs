// The one page the Helper shows. Plain HTML and a little script, no libraries.

const esc = (text) => String(text).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export function helperPage({ secret, nonce, links }) {
  const link = (href, text) => `<a href="${esc(href)}" target="_blank" rel="noopener">${esc(text)}</a>`;
  const text = (id, label, extra = '') => `<label for="${id}">${label}</label><input id="${id}" type="text" autocomplete="off" ${extra}>`;
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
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
input[type=text],input[type=password]{width:100%;box-sizing:border-box;padding:.6rem;border:1px solid var(--line);border-radius:.4rem;background:transparent;color:inherit;font:inherit}
button{margin-top:1.2rem;padding:.7rem 1.2rem;border:0;border-radius:.4rem;background:var(--accent);color:var(--bg);font:inherit;font-weight:600;cursor:pointer}
button.quiet{background:transparent;color:var(--accent);border:1px solid var(--accent);margin-top:.6rem}
button:disabled{opacity:.5}a{color:var(--accent)}
#log p{margin:.3rem 0}.bad{color:var(--bad)}.good{color:var(--good)}
table{border-collapse:collapse;width:100%;margin:.6rem 0}th,td{border:1px solid var(--line);padding:.35rem .5rem;text-align:left;font-size:.9rem}
td button{margin:0;padding:.2rem .6rem;font-size:.85rem}.box{border:1px solid var(--line);border-radius:.5rem;padding:.2rem 1rem;margin:1rem 0}
.grid{display:grid;grid-template-columns:1fr 1fr;gap:0 .8rem}[hidden]{display:none!important}
:focus-visible{outline:3px solid var(--accent);outline-offset:2px}
</style></head><body><main>
<h1>Lightpost Helper</h1>
<p class="soft">Finds, buys and sets up your own domain and puts your website on it. It runs only on this computer, and your keys are used once and never saved.</p>
<form id="form">
<ol>
<li>${link(links.template, 'Make your own copy of Lightpost')} on GitHub (choose Public). Name it anything.</li>
<li>${link(links.github, 'Make a GitHub access token')}. Pick “Only select repositories” and your new copy. Copy it.</li>
</ol>
${text('repo', 'Your repository, like your-name/my-website', 'autocapitalize="off" spellcheck="false" required')}
<label for="gh">GitHub token</label><input id="gh" type="password" autocomplete="off" required>

<h2>Your domain</h2>
<label class="choice"><input type="radio" name="mode" value="buy" checked> I need a new domain</label>
<label class="choice"><input type="radio" name="mode" value="have"> I already have one</label>

<div id="buy">
<p class="soft">Domains are sold by Cloudflare at cost, with nothing added. You pay Cloudflare directly with the card on your own Cloudflare account, and the domain is yours. First ${link('https://dash.cloudflare.com/sign-up', 'make a free Cloudflare account')} and add a card under Billing, then ${link(links.cloudflare, 'make a Cloudflare token')}.</p>
<label for="cf1">Cloudflare token</label><input id="cf1" type="password" autocomplete="off">
${text('want', 'The name you want, like rosasbakery', 'autocapitalize="off" spellcheck="false"')}
<button id="search" type="button" class="quiet">Find it</button>
<div id="results" role="status" aria-live="polite"></div>
<div id="contact" hidden>
<h2>Who owns it</h2>
<p class="soft">The registry needs these details. Cloudflare can hide them from the public lookup.</p>
<div class="grid">
${text('firstName', 'First name', 'autocomplete="given-name"')}${text('lastName', 'Last name', 'autocomplete="family-name"')}
${text('email', 'Email', 'autocomplete="email"')}${text('phone', 'Phone, like +1.5555550123', 'autocomplete="tel"')}
${text('street', 'Street address', 'autocomplete="street-address"')}${text('city', 'City', 'autocomplete="address-level2"')}
${text('state', 'State or region', 'autocomplete="address-level1"')}${text('postalCode', 'Postal code', 'autocomplete="postal-code"')}
${text('country', 'Country (two letters, like US)', 'autocomplete="country" maxlength="2"')}
</div>
</div>
</div>

<div id="have" hidden>
${text('domain', 'Your domain, like rosasbakery.com', 'autocapitalize="off" spellcheck="false"')}
<label for="cf2">Cloudflare token (only if your domain is at Cloudflare; ${link(links.cloudflare, 'make one')}. Otherwise leave empty)</label><input id="cf2" type="password" autocomplete="off">
<label class="choice"><input id="replace" type="checkbox"> Cloudflare only: replace older records for this domain if there are any</label>
</div>

<button id="go" type="submit">Set it up</button>
</form>
<div id="log" role="status" aria-live="polite"></div>
</main>
<script nonce="${nonce}">
const $ = (id) => document.getElementById(id);
const log = $('log');
const line = (text, cls) => { const p = document.createElement('p'); if (cls) p.className = cls; p.textContent = text; log.append(p); return p; };
const value = (id) => $(id).value.trim();
const mode = () => document.querySelector('input[name=mode]:checked').value;
const dollars = (cents) => '$' + (cents / 100).toFixed(2);
let chosen = null;

const post = (path, body) => fetch(path, { method: 'POST', headers: { 'content-type': 'application/json', 'x-helper': ${JSON.stringify(secret)} }, body: JSON.stringify(body) });

function refresh() {
  $('buy').hidden = mode() !== 'buy';
  $('have').hidden = mode() !== 'have';
  $('go').textContent = mode() === 'buy' && chosen ? 'Buy ' + chosen.domain + ' for ' + dollars(chosen.cents) + ' a year and set it up' : 'Set it up';
  $('go').disabled = mode() === 'buy' && !chosen;
}
for (const radio of document.querySelectorAll('input[name=mode]')) radio.addEventListener('change', refresh);

$('search').addEventListener('click', async () => {
  const out = $('results'); out.replaceChildren(); chosen = null; refresh();
  const say = (text, cls) => { const p = document.createElement('p'); if (cls) p.className = cls; p.textContent = text; out.append(p); };
  say('Looking…');
  try {
    const data = await (await post('/api/search', { cloudflareToken: value('cf1'), name: value('want') })).json();
    out.replaceChildren();
    if (data.error) return say(data.error, 'bad');
    for (const r of data.results) {
      const label = document.createElement('label'); label.className = 'choice';
      const radio = document.createElement('input'); radio.type = 'radio'; radio.name = 'pick'; radio.disabled = !r.available;
      radio.addEventListener('change', () => { chosen = r; $('contact').hidden = false; refresh(); });
      label.append(radio, r.domain + (r.available ? ' — ' + dollars(r.cents) + ' a year' : ' — not available'));
      out.append(label);
    }
  } catch { out.replaceChildren(); say('The Helper stopped. Close this window and open the Helper again.', 'bad'); }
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
  } catch { line('The Helper stopped. Close this window and open the Helper again.', 'bad'); }
  refresh();
});

function guide({ provider, records, steps }) {
  const box = document.createElement('div'); box.className = 'box';
  const add = (tag, text) => { const el = document.createElement(tag); el.textContent = text; box.append(el); return el; };
  add('h2', 'One thing to do where you bought your domain');
  if (provider.name) {
    const p = add('p', 'Your domain’s settings are at ' + provider.name + '. ');
    if (provider.url) { const a = document.createElement('a'); a.href = provider.url; a.target = '_blank'; a.rel = 'noopener'; a.textContent = 'Open ' + provider.name; p.append(a); }
    if (provider.where) add('p', provider.where);
  } else add('p', 'Find where you bought your domain and sign in.');
  const ol = document.createElement('ol'); for (const step of steps) ol.append(Object.assign(document.createElement('li'), { textContent: step })); box.append(ol);
  const table = document.createElement('table');
  const head = table.insertRow(); for (const t of ['Type', 'Name', 'Value', '']) head.append(Object.assign(document.createElement('th'), { textContent: t }));
  for (const r of records) {
    const row = table.insertRow();
    for (const v of [r.type, r.name, r.value]) row.insertCell().textContent = v;
    const copy = document.createElement('button'); copy.type = 'button'; copy.textContent = 'Copy value'; copy.setAttribute('aria-label', 'Copy ' + r.value);
    copy.addEventListener('click', () => navigator.clipboard.writeText(r.value).then(() => { copy.textContent = 'Copied'; }));
    row.insertCell().append(copy);
  }
  box.append(table);
  add('p', 'Leave this window open. It checks every few seconds and finishes the rest by itself.').className = 'soft';
  log.append(box);
}
function show(result) {
  if (result.status === 'waiting-nameservers') {
    line('Almost. Your domain is not at Cloudflare yet. Where you bought it, change its name servers to:');
    for (const ns of result.nameservers) line(ns, 'good');
    line('That can take up to a day. Then run the Helper again and press Set it up.');
    return;
  }
  if (result.status === 'waiting-dns') {
    line('Your records have not shown up yet. Check them once more, wait a little, then press Set it up again. Nothing is lost.', 'bad');
    return;
  }
  line(result.status === 'live' ? 'Your website is live.' : 'Everything is set up. The security certificate can take up to an hour; the website works once it is ready.', 'good');
  for (const [label, href] of [['Your website', result.url], ['Edit it any time, from anywhere', result.editUrl]]) {
    const p = line(label + ': '); const a = document.createElement('a'); a.href = href; a.target = '_blank'; a.rel = 'noopener'; a.textContent = href; p.append(a);
  }
  line('To edit, open the second address and paste your GitHub token. You can close the Helper now.');
}
refresh();
</script></body></html>
`;
}
