// The documentation site's style sheet and scripts. Kept as text so the build
// can name each file after its contents, which lets browsers cache them safely.

/** Runs before the page is drawn, so there is no flash of the wrong theme. */
export const THEME_JS = `(function () {
  try {
    var saved = localStorage.getItem('pl-docs-theme');
    if (saved === 'light' || saved === 'dark') document.documentElement.setAttribute('data-theme', saved);
  } catch (e) { /* storage may be blocked */ }
})();
`;

export const DOCS_CSS = `
:root {
  --bg: #fbfcfd; --panel: #f0f4f7; --ink: #14202b; --soft: #475866; --line: #dbe3ea;
  --accent: #0b6b78; --accent-ink: #ffffff; --accent-soft: #dcf0f2; --code-bg: #121a22; --code-ink: #e6eef5;
  --note: #1f5f8b; --tip: #1f6b43; --warn: #9a3412;
  --k: #b9aaff; --s: #9fd8a6; --n: #8ec5f0; --c: #8d9db0;
  --radius: 12px; --shadow: 0 10px 30px rgba(10, 30, 50, .12);
  --sans: ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
  --serif: "Iowan Old Style", "Palatino Linotype", Palatino, Georgia, serif;
  --mono: ui-monospace, "SF Mono", Menlo, Consolas, monospace;
  color-scheme: light;
}
@media (prefers-color-scheme: dark) {
  :root:not([data-theme="light"]) {
    --bg: #0f151b; --panel: #161e26; --ink: #e8eef3; --soft: #9fb0bf; --line: #27323d;
    --accent: #5fd0d8; --accent-ink: #08161a; --accent-soft: #123036; --code-bg: #0a0f14; --code-ink: #e6eef5;
    --note: #7cc0ee; --tip: #7fd6a2; --warn: #f4a87c; --shadow: 0 10px 30px rgba(0, 0, 0, .5); color-scheme: dark;
  }
}
:root[data-theme="dark"] {
  --bg: #0f151b; --panel: #161e26; --ink: #e8eef3; --soft: #9fb0bf; --line: #27323d;
  --accent: #5fd0d8; --accent-ink: #08161a; --accent-soft: #123036; --code-bg: #0a0f14; --code-ink: #e6eef5;
  --note: #7cc0ee; --tip: #7fd6a2; --warn: #f4a87c; --shadow: 0 10px 30px rgba(0, 0, 0, .5); color-scheme: dark;
}
* { box-sizing: border-box; }
html { scroll-padding-top: 76px; -webkit-text-size-adjust: 100%; }
body { margin: 0; background: var(--bg); color: var(--ink); font: 16px/1.65 var(--sans); }
a { color: var(--accent); text-underline-offset: .18em; }
a:hover { text-decoration-thickness: 2px; }
:focus-visible { outline: 3px solid var(--accent); outline-offset: 2px; border-radius: 4px; }
.skip { position: absolute; left: 12px; top: -60px; background: var(--accent); color: var(--accent-ink); padding: 8px 14px; border-radius: 8px; z-index: 60; }
.skip:focus { top: 8px; }

.top { position: sticky; top: 0; z-index: 30; display: flex; align-items: center; gap: 8px; height: 60px; padding: 0 16px; background: color-mix(in srgb, var(--bg) 88%, transparent); backdrop-filter: blur(10px); border-bottom: 1px solid var(--line); }
.top__brand { display: flex; align-items: center; gap: 8px; color: var(--ink); text-decoration: none; font-weight: 650; font-size: 1.05rem; margin-right: auto; }
.top__brand svg { color: var(--accent); }
.top__brand span { white-space: nowrap; }
.top__brand b { font-weight: 500; color: var(--soft); }
.top__search { display: flex; align-items: center; gap: 8px; min-width: 220px; padding: 7px 10px; border: 1px solid var(--line); border-radius: 10px; background: var(--panel); color: var(--soft); font: inherit; font-size: .92rem; cursor: pointer; }
.top__search span { flex: 1; text-align: left; }
.top__search:hover { border-color: var(--accent); }
kbd { font: .78rem var(--mono); padding: 1px 6px; border: 1px solid var(--line); border-bottom-width: 2px; border-radius: 5px; background: var(--bg); color: var(--soft); }
.top__link { font-size: .92rem; font-weight: 600; text-decoration: none; padding: 7px 12px; border-radius: 10px; background: var(--accent); color: var(--accent-ink); }
.top__icon, .top__menu { display: inline-grid; place-items: center; width: 40px; height: 40px; border: 0; border-radius: 10px; background: transparent; color: var(--ink); cursor: pointer; }
.top__icon:hover, .top__menu:hover { background: var(--panel); }
.top__menu { display: none; }

.shell { display: grid; grid-template-columns: 280px minmax(0, 1fr) 230px; gap: 0 40px; max-width: 1380px; margin: 0 auto; padding: 0 24px; }
.shell--home { grid-template-columns: 280px minmax(0, 1fr) 0; }
.nav { position: sticky; top: 60px; align-self: start; max-height: calc(100vh - 60px); overflow: auto; padding: 24px 8px 40px 0; font-size: .93rem; }
.nav h2 { margin: 22px 0 6px; font-size: .74rem; letter-spacing: .09em; text-transform: uppercase; color: var(--soft); }
.nav__group:first-child h2 { margin-top: 0; }
.nav ul { list-style: none; margin: 0; padding: 0; }
.nav li ul { margin-left: 12px; border-left: 1px solid var(--line); padding-left: 10px; }
.nav a { display: block; padding: 5px 10px; border-radius: 8px; color: var(--ink); text-decoration: none; }
.nav a:hover { background: var(--panel); }
.nav a[aria-current="page"] { background: var(--accent-soft); color: var(--accent); font-weight: 650; }
.nav summary { cursor: pointer; list-style: none; }
.nav summary::-webkit-details-marker { display: none; }
.nav summary a { display: block; }
.nav summary::after { content: "›"; float: right; margin: 5px 8px 0 0; color: var(--soft); transition: transform .15s; }
.nav details[open] > summary::after { transform: rotate(90deg); }

.doc { min-width: 0; padding: 36px 0 40px; }
.crumbs { display: flex; gap: 8px; font-size: .85rem; color: var(--soft); margin-bottom: 8px; }
.crumbs a { color: var(--soft); }
.hero { padding: 32px 0 8px; }
.hero__eyebrow { margin: 0 0 8px; font-size: .8rem; letter-spacing: .12em; text-transform: uppercase; font-weight: 700; color: var(--accent); }
.hero h1 { margin: 0; font: 600 clamp(2.2rem, 5vw, 3.4rem)/1.08 var(--serif); letter-spacing: -.02em; }
.hero__lede { max-width: 38em; margin: 16px 0 24px; font-size: 1.15rem; color: var(--soft); }
.hero__actions { display: flex; flex-wrap: wrap; gap: 10px; }
.btn { display: inline-block; padding: 10px 18px; border: 1px solid var(--line); border-radius: 10px; color: var(--ink); text-decoration: none; font-weight: 600; background: var(--panel); }
.btn:hover { border-color: var(--accent); }
.btn--primary { background: var(--accent); color: var(--accent-ink); border-color: var(--accent); }

.prose { max-width: 760px; }
.prose h1 { margin: 0 0 .4em; font: 600 clamp(2rem, 4vw, 2.7rem)/1.12 var(--serif); letter-spacing: -.02em; }
.prose h2 { margin: 2.2em 0 .5em; padding-top: .9em; border-top: 1px solid var(--line); font: 600 1.55rem/1.25 var(--serif); letter-spacing: -.01em; }
.prose h3 { margin: 1.8em 0 .4em; font-size: 1.15rem; line-height: 1.3; }
.prose h4 { margin: 1.4em 0 .3em; font-size: 1rem; }
.prose h1 code { font-size: .8em; }
.prose h1 + p { font-size: 1.12rem; color: var(--soft); }
.prose p, .prose ul, .prose ol { margin: 0 0 1.05em; }
.prose li { margin: .3em 0; }
.prose li > ul, .prose li > ol { margin: .3em 0 0; }
.anchor { margin-left: .4em; color: var(--line); text-decoration: none; font-weight: 400; opacity: 0; }
h2:hover .anchor, h3:hover .anchor, h4:hover .anchor, .anchor:focus { opacity: 1; color: var(--accent); }
.prose code { font: .88em var(--mono); padding: .12em .38em; border-radius: 6px; background: var(--panel); border: 1px solid var(--line); overflow-wrap: anywhere; }
.code { position: relative; margin: 0 0 1.2em; }
.code pre { margin: 0; padding: 16px 18px; overflow: auto; border-radius: var(--radius); background: var(--code-bg); color: var(--code-ink); font: .86rem/1.6 var(--mono); }
.code pre code { padding: 0; border: 0; background: transparent; font: inherit; overflow-wrap: normal; }
.code[data-lang]::before { content: attr(data-lang); position: absolute; right: 70px; top: 8px; font: .7rem var(--mono); text-transform: uppercase; letter-spacing: .08em; color: var(--c); }
.copy { position: absolute; right: 8px; top: 6px; padding: 3px 10px; border: 1px solid #34414d; border-radius: 7px; background: #1d2731; color: #e6eef5; font: .75rem var(--sans); cursor: pointer; }
.copy:hover { background: #2a3745; }
.k { color: var(--k); } .s { color: var(--s); } .n { color: var(--n); } .c { color: var(--c); font-style: italic; }
.table { margin: 0 0 1.3em; overflow-x: auto; border: 1px solid var(--line); border-radius: var(--radius); }
table { width: 100%; border-collapse: collapse; font-size: .92rem; }
th, td { padding: 9px 13px; text-align: left; vertical-align: top; border-bottom: 1px solid var(--line); }
th { background: var(--panel); font-size: .8rem; letter-spacing: .03em; white-space: nowrap; }
tr:last-child td { border-bottom: 0; }
td code { white-space: nowrap; }
.callout { margin: 0 0 1.2em; padding: 12px 16px; border-left: 4px solid var(--line); border-radius: 0 var(--radius) var(--radius) 0; background: var(--panel); }
.callout > :last-child { margin-bottom: 0; }
.callout__title { display: block; margin-bottom: 2px; font-size: .78rem; letter-spacing: .08em; text-transform: uppercase; }
.callout--note { border-color: var(--note); } .callout--note .callout__title { color: var(--note); }
.callout--tip { border-color: var(--tip); } .callout--tip .callout__title { color: var(--tip); }
.callout--warn { border-color: var(--warn); } .callout--warn .callout__title { color: var(--warn); }
.callout--quote { font-style: italic; color: var(--soft); }
.prose hr { border: 0; border-top: 1px solid var(--line); margin: 2em 0; }
.prose img { max-width: 100%; height: auto; border-radius: var(--radius); }

.toc { position: sticky; top: 60px; align-self: start; max-height: calc(100vh - 60px); overflow: auto; padding: 36px 0 40px; font-size: .85rem; }
.toc h2 { margin: 0 0 8px; font-size: .74rem; letter-spacing: .09em; text-transform: uppercase; color: var(--soft); }
.toc ul { list-style: none; margin: 0; padding: 0; border-left: 1px solid var(--line); }
.toc a { display: block; padding: 3px 12px; color: var(--soft); text-decoration: none; margin-left: -1px; border-left: 2px solid transparent; }
.toc__3 a { padding-left: 24px; }
.toc a:hover { color: var(--ink); }
.toc a[aria-current="true"] { color: var(--accent); border-left-color: var(--accent); font-weight: 600; }

.doc__foot { max-width: 760px; margin-top: 3rem; padding-top: 1.2rem; border-top: 1px solid var(--line); font-size: .9rem; color: var(--soft); }
.pager { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-top: 1.2rem; }
.pager a { display: block; padding: 14px 16px; border: 1px solid var(--line); border-radius: var(--radius); text-decoration: none; color: var(--ink); background: var(--panel); }
.pager a:hover { border-color: var(--accent); }
.pager small { display: block; color: var(--soft); font-size: .76rem; text-transform: uppercase; letter-spacing: .07em; }
.pager span { font-weight: 600; }
.pager__next { text-align: right; }
.site-foot { margin-top: 24px; padding: 24px 16px 40px; border-top: 1px solid var(--line); text-align: center; color: var(--soft); font-size: .88rem; }

.finder { width: min(640px, calc(100vw - 24px)); max-height: min(80vh, 640px); margin: 8vh auto auto; padding: 0; border: 1px solid var(--line); border-radius: 16px; background: var(--bg); color: var(--ink); box-shadow: var(--shadow); }
.finder::backdrop { background: rgba(5, 10, 16, .6); }
.finder form { display: flex; flex-direction: column; max-height: inherit; padding: 14px; }
.finder__label { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); }
.finder input { width: 100%; padding: 12px 14px; border: 2px solid var(--line); border-radius: 12px; background: var(--panel); color: var(--ink); font: 1.05rem var(--sans); }
.finder input:focus { outline: none; border-color: var(--accent); }
.finder__list { list-style: none; margin: 10px 0 0; padding: 0; overflow: auto; }
.finder__list a { display: block; padding: 10px 12px; border-radius: 10px; color: var(--ink); text-decoration: none; }
.finder__list a:hover, .finder__list a:focus { background: var(--accent-soft); outline: none; }
.finder__list small { display: block; color: var(--soft); font-size: .78rem; }
.finder__list b { font-weight: 650; }
.finder__list mark { background: var(--accent-soft); color: var(--accent); font-weight: 650; border-radius: 3px; padding: 0 2px; }
.finder__snippet { display: block; margin-top: 2px; color: var(--soft); font-size: .85rem; line-height: 1.4; }
.finder__status { margin: 8px 4px 0; color: var(--soft); font-size: .85rem; min-height: 1.2em; }
.finder__close { align-self: flex-end; margin-top: 4px; padding: 6px 12px; border: 1px solid var(--line); border-radius: 8px; background: var(--panel); color: var(--ink); font: inherit; cursor: pointer; }

@media (max-width: 1180px) {
  .shell { grid-template-columns: 260px minmax(0, 1fr); }
  .shell--home { grid-template-columns: 260px minmax(0, 1fr); }
  .toc { display: none; }
}
@media (max-width: 860px) {
  .top__menu { display: inline-grid; }
  .top__search { min-width: 0; }
  .top__search span, .top__search kbd, .top__link { display: none; }
  .top__brand { margin-right: auto; }
  .top__brand b { display: none; }
  .shell, .shell--home { grid-template-columns: minmax(0, 1fr); padding: 0 16px; }
  .nav { position: fixed; inset: 60px 0 0 0; z-index: 25; max-height: none; padding: 16px; background: var(--bg); transform: translateX(-102%); transition: transform .2s; font-size: 1rem; }
  .nav[data-open] { transform: none; }
  .pager { grid-template-columns: 1fr; }
}
@media (prefers-reduced-motion: reduce) { * { transition: none !important; scroll-behavior: auto !important; } }
@media print { .top, .nav, .toc, .site-foot, .pager, .copy, .doc__foot { display: none; } .shell { display: block; } .code pre { white-space: pre-wrap; } }
`;

export const DOCS_JS = `(function () {
  var doc = document;
  var root = doc.body.getAttribute('data-root') || './';

  // Theme switch.
  var themeButton = doc.querySelector('[data-theme]');
  if (themeButton) themeButton.addEventListener('click', function () {
    var current = doc.documentElement.getAttribute('data-theme') || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
    var next = current === 'dark' ? 'light' : 'dark';
    doc.documentElement.setAttribute('data-theme', next);
    try { localStorage.setItem('pl-docs-theme', next); } catch (e) { /* ignore */ }
  });

  // Phone menu.
  var menu = doc.querySelector('[data-menu]');
  var nav = doc.getElementById('nav');
  if (menu && nav) menu.addEventListener('click', function () {
    var open = nav.toggleAttribute('data-open');
    menu.setAttribute('aria-expanded', String(open));
  });

  // Copy buttons.
  doc.querySelectorAll('[data-copy]').forEach(function (button) {
    button.addEventListener('click', function () {
      var text = button.parentNode.querySelector('code').textContent;
      var done = function () { button.textContent = 'Copied'; setTimeout(function () { button.textContent = 'Copy'; }, 1500); };
      if (navigator.clipboard) navigator.clipboard.writeText(text).then(done, function () {});
    });
  });

  // Where you are on the page.
  var links = [].slice.call(doc.querySelectorAll('.toc a'));
  if (links.length && 'IntersectionObserver' in window) {
    var heads = links.map(function (a) { return doc.getElementById(a.getAttribute('href').slice(1)); }).filter(Boolean);
    var seen = new Set();
    var pick = function () {
      var first = heads.filter(function (h) { return seen.has(h); })[0];
      if (!first) return;
      links.forEach(function (a) { if (a.getAttribute('href') === '#' + first.id) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current'); });
    };
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) { if (e.isIntersecting) seen.add(e.target); else seen.delete(e.target); });
      pick();
    }, { rootMargin: '-70px 0px -65% 0px' });
    heads.forEach(function (h) { io.observe(h); });
  }

  // Search.
  var box = doc.querySelector('[data-finder]');
  if (!box) return;
  var input = box.querySelector('[data-finder-input]');
  var list = box.querySelector('[data-finder-list]');
  var status = box.querySelector('[data-finder-status]');
  var index = null;
  var loading = null;
  var load = function () {
    if (!loading) loading = fetch(doc.body.getAttribute('data-search')).then(function (r) { return r.json(); }).then(function (rows) { index = rows; }, function () { index = []; });
    return loading;
  };
  var rank = function (row, terms) {
    var head = ' ' + (row.h || row.p).toLowerCase();
    var page = ' ' + row.p.toLowerCase();
    var text = ' ' + row.x.toLowerCase();
    var total = 0;
    for (var i = 0; i < terms.length; i++) {
      var t = terms[i];
      var points = 0;
      if (head === ' ' + t) points += 12;
      else if (head.indexOf(' ' + t) >= 0) points += 8;
      else if (head.indexOf(t) >= 0) points += 4;
      if (page.indexOf(t) >= 0) points += 3;
      if (text.indexOf(' ' + t) >= 0) points += 2;
      else if (text.indexOf(t) >= 0) points += 1;
      if (!points) return 0;
      total += points;
    }
    return total + (row.h ? 0 : 1);
  };
  var mark = function (into, text, terms) {
    var lower = text.toLowerCase();
    var spans = [];
    terms.forEach(function (t) { var at = lower.indexOf(t); if (at >= 0) spans.push([at, t.length]); });
    spans.sort(function (a, b) { return a[0] - b[0]; });
    var from = 0;
    spans.forEach(function (s) {
      if (s[0] < from) return;
      into.appendChild(doc.createTextNode(text.slice(from, s[0])));
      var m = doc.createElement('mark');
      m.textContent = text.slice(s[0], s[0] + s[1]);
      into.appendChild(m);
      from = s[0] + s[1];
    });
    into.appendChild(doc.createTextNode(text.slice(from)));
  };
  var snippet = function (text, terms) {
    var lower = text.toLowerCase();
    var at = -1;
    for (var i = 0; i < terms.length && at < 0; i++) at = lower.indexOf(terms[i]);
    var from = Math.max(0, at - 50);
    var piece = text.slice(from, from + 150);
    return (from > 0 ? '… ' : '') + piece + (from + 150 < text.length ? ' …' : '');
  };
  var show = function () {
    var terms = input.value.toLowerCase().split(/\\s+/).filter(Boolean);
    list.textContent = '';
    if (!terms.length || !index) { status.textContent = ''; return; }
    var found = index.map(function (row) { return { row: row, score: rank(row, terms) }; })
      .filter(function (r) { return r.score; })
      .sort(function (a, b) { return b.score - a.score; }).slice(0, 12);
    found.forEach(function (r) {
      var li = doc.createElement('li');
      var a = doc.createElement('a');
      a.href = root + r.row.u;
      var title = doc.createElement('b');
      mark(title, r.row.h || r.row.p, terms);
      var where = doc.createElement('small');
      where.textContent = r.row.g + ' › ' + r.row.p;
      var snip = doc.createElement('span');
      snip.className = 'finder__snippet';
      mark(snip, snippet(r.row.x, terms), terms);
      a.appendChild(title); a.appendChild(where); a.appendChild(snip);
      li.appendChild(a); list.appendChild(li);
    });
    status.textContent = found.length === 1 ? '1 result' : found.length + ' results';
  };
  var open = function () {
    if (!box.open) box.showModal();
    input.focus(); input.select();
    load().then(show);
  };
  doc.querySelectorAll('[data-search-open]').forEach(function (b) { b.addEventListener('click', open); });
  doc.addEventListener('keydown', function (e) {
    var typing = /^(INPUT|TEXTAREA|SELECT)$/.test((e.target.tagName || '')) || e.target.isContentEditable;
    if ((e.key === '/' && !typing && !e.metaKey && !e.ctrlKey) || ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k')) { e.preventDefault(); open(); }
  });
  input.addEventListener('input', show);
  box.querySelector('[data-finder-close]').addEventListener('click', function () { box.close(); });
  box.addEventListener('click', function (e) { if (e.target === box) box.close(); });
  box.addEventListener('keydown', function (e) {
    var links = [].slice.call(list.querySelectorAll('a'));
    var at = links.indexOf(doc.activeElement);
    if (e.key === 'ArrowDown') { e.preventDefault(); (links[at + 1] || links[0] || input).focus(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); (at > 0 ? links[at - 1] : input).focus(); }
  });
  box.querySelector('[data-finder-form]').addEventListener('submit', function (e) {
    e.preventDefault();
    var first = list.querySelector('a');
    if (first) first.click();
  });
})();
`;
