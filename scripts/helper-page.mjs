// The one page the Helper shows. Plain HTML and a little script, no libraries.

const esc = (text) => String(text).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export function helperPage({ secret, nonce, links }) {
  const link = (href, text) => `<a href="${esc(href)}" target="_blank" rel="noopener">${esc(text)}</a>`;
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Lightpost Helper</title>
<style>
:root{color-scheme:light dark;--bg:#fff;--fg:#1c2530;--soft:#5b6673;--line:#d6dce3;--accent:#1f5fbf;--bad:#b3261e;--good:#1b7a43}
@media (prefers-color-scheme:dark){:root{--bg:#12161b;--fg:#e8edf2;--soft:#9aa6b2;--line:#2b333c;--accent:#7fb0ff;--bad:#ff8a80;--good:#6fd39a}}
body{margin:0;background:var(--bg);color:var(--fg);font:16px/1.55 system-ui,sans-serif}
main{max-width:40rem;margin:0 auto;padding:1.5rem 1rem 4rem}
h1{font-size:1.6rem;margin:.2rem 0 .4rem}.soft{color:var(--soft)}
ol{padding-left:1.2rem}li{margin:.8rem 0}
label{display:block;font-weight:600;margin-top:.8rem}
input[type=text],input[type=password]{width:100%;box-sizing:border-box;padding:.6rem;border:1px solid var(--line);border-radius:.4rem;background:transparent;color:inherit;font:inherit}
button{margin-top:1.2rem;padding:.7rem 1.2rem;border:0;border-radius:.4rem;background:var(--accent);color:var(--bg);font:inherit;font-weight:600;cursor:pointer}
button:disabled{opacity:.5}a{color:var(--accent)}
#log p{margin:.3rem 0}.bad{color:var(--bad)}.good{color:var(--good)}
:focus-visible{outline:3px solid var(--accent);outline-offset:2px}
</style></head><body><main>
<h1>Lightpost Helper</h1>
<p class="soft">Gets your website online on your own domain. It runs only on this computer, and your keys are used once and never saved.</p>
<form id="form">
<ol>
<li>${link(links.template, 'Make your own copy of Lightpost')} on GitHub (choose Public). Name it anything.</li>
<li>${link(links.github, 'Make a GitHub access token')}. Pick “Only select repositories” and your new copy. Copy it.</li>
<li>${link(links.cloudflare, 'Make a Cloudflare token')}. It is for the domain you own there. Copy it.</li>
</ol>
<label for="repo">Your repository, like your-name/my-website</label><input id="repo" type="text" autocapitalize="off" spellcheck="false" required>
<label for="gh">GitHub token</label><input id="gh" type="password" autocomplete="off" required>
<label for="cf">Cloudflare token</label><input id="cf" type="password" autocomplete="off" required>
<label for="domain">Your domain, like rosasbakery.com</label><input id="domain" type="text" autocapitalize="off" spellcheck="false" required>
<label><input id="replace" type="checkbox"> Replace older records for this domain if there are any</label>
<button id="go" type="submit">Set it up</button>
</form>
<div id="log" role="status" aria-live="polite"></div>
</main>
<script nonce="${nonce}">
const log = document.getElementById('log');
const line = (text, cls) => { const p = document.createElement('p'); if (cls) p.className = cls; p.textContent = text; log.append(p); return p; };
document.getElementById('form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const go = document.getElementById('go');
  go.disabled = true; log.replaceChildren();
  const value = (id) => document.getElementById(id).value.trim();
  try {
    const response = await fetch('/api/setup', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-helper': ${JSON.stringify(secret)} },
      body: JSON.stringify({ repo: value('repo'), githubToken: value('gh'), cloudflareToken: value('cf'), domain: value('domain'), replace: document.getElementById('replace').checked }),
    });
    const reader = response.body.getReader(); const decoder = new TextDecoder(); let buffer = '';
    for (;;) {
      const { done, value: chunk } = await reader.read();
      if (done) break;
      buffer += decoder.decode(chunk, { stream: true });
      let at;
      while ((at = buffer.indexOf('\\n')) >= 0) {
        const message = JSON.parse(buffer.slice(0, at)); buffer = buffer.slice(at + 1);
        if (message.report) line(message.report);
        if (message.error) line(message.error, 'bad');
        if (message.result) show(message.result);
      }
    }
  } catch { line('The Helper stopped. Close this window and open the Helper again.', 'bad'); }
  go.disabled = false;
});
function show(result) {
  if (result.status === 'waiting-nameservers') {
    line('Almost. Your domain is not at Cloudflare yet. Where you bought it, change its name servers to:');
    for (const ns of result.nameservers) line(ns, 'good');
    line('That can take up to a day. Then run the Helper again and press Set it up.');
    return;
  }
  line(result.status === 'live' ? 'Your website is live.' : 'Everything is set up. The security certificate can take up to an hour; the website works once it is ready.', 'good');
  for (const [label, href] of [['Your website', result.url], ['Edit it any time, from anywhere', result.editUrl]]) {
    const p = line(label + ': '); const a = document.createElement('a'); a.href = href; a.target = '_blank'; a.rel = 'noopener'; a.textContent = href; p.append(a);
  }
  line('To edit, open the second address and paste your GitHub token. You can close the Helper now.');
}
</script></body></html>
`;
}
