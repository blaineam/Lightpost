// "Put my website online": turns on free hosting for the connected repository and
// walks the owner through their own domain. Every call goes from this browser to
// GitHub with the owner's own token, so Lightpost never sees or stores the site.

import { button, field, h, input } from '../dom.js';
import { DNS_PROBLEMS as WORDS, DNS_STEPS, checkDomain, cleanHost, detectProvider, dnsRecords } from '../domain.js';
import { tr } from '../i18n.js';
import { helperCard } from './helper.js';

const external = (href, text) => h('a', { href, target: '_blank', rel: 'noopener' }, text);

function recordsTable(records) {
  return h(
    'table',
    { class: 'records' },
    h('thead', {}, h('tr', {}, ['Type', 'Name', 'Value'].map((t) => h('th', { scope: 'col' }, t)))),
    h('tbody', {}, records.map((r) => h('tr', {}, h('td', {}, r.type), h('td', {}, r.name), h('td', {}, h('code', {}, r.value))))),
  );
}

export function onlineBox(app) {
  const box = h('div', { class: 'online' });
  const { github, connection } = app.project;
  const owner = connection.repo.split('/')[0];
  const say = (text, bad = false) => h('p', { class: bad ? 'problem' : 'help', role: bad ? 'alert' : 'status' }, tr(text));
  let notice = null;

  const run = async (work, done) => {
    notice = null;
    try {
      await work();
      if (done) notice = say(done);
    } catch (error) {
      notice = say(error.message, true);
    }
    await draw();
  };

  async function draw() {
    let hosting;
    try {
      hosting = await github.hosting();
    } catch (error) {
      box.replaceChildren(say(error.message, true));
      return;
    }
    const parts = [h('h3', {}, 'Put my website online')];
    if (!hosting.enabled || !hosting.workflow) {
      parts.push(
        h('p', { class: 'help' }, 'One press turns on free hosting for your website and starts the first build. Needs a public repository.'),
        button('Turn on free hosting', () => run(async () => {
          await github.enableHosting();
          await github.buildNow().catch(() => {});
        }, 'Hosting is on. Your first build is starting: give it a minute or two, then press Publish.'), { class: 'primary wide' }),
      );
    } else {
      parts.push(h('p', {}, 'Free address: ', external(hosting.url, hosting.url)));
      parts.push(...domainStep(hosting));
    }
    if (notice) parts.push(notice);
    box.replaceChildren(...parts);
  }

  function domainStep(hosting) {
    let typed = hosting.domain;
    const steps = [h('h4', {}, 'Your own domain (optional)')];
    if (!hosting.domain) {
      steps.push(
        helperCard(app, { compact: true }),
        h(
          'ol',
          { class: 'steps' },
          h('li', {}, 'Buy a domain from any registrar. ', external('https://www.cloudflare.com/products/registrar/', 'Cloudflare Registrar'), ' sells at cost. You own it and renew it yourself.'),
          h('li', {}, 'Type it below. We tell GitHub, then show the records to add where you bought it.'),
        ),
        field('Your domain', input('', (v) => {
          typed = v;
        }, { placeholder: 'rosasbakery.com', autocapitalize: 'off', spellcheck: 'false' })),
        button('Use this domain', () => {
          const host = cleanHost(typed);
          if (!host) {
            notice = say('Type a domain like rosasbakery.com.', true);
            return draw();
          }
          return run(() => github.setDomain(host), 'Saved. Now add the records below where you bought the domain.');
        }, { class: 'primary' }),
      );
      return steps;
    }
    const records = dnsRecords(hosting.domain, owner);
    const result = h('div', {});
    const where = h('div', {});
    detectProvider(hosting.domain, app.env.fetch).then((provider) => {
      if (provider.name) where.replaceChildren(h('p', {}, `Your domain’s settings are at ${provider.name}. `, provider.url ? external(provider.url, `Open ${provider.name}`) : null), provider.where ? h('p', { class: 'help' }, provider.where) : null);
    });
    steps.push(
      h('p', {}, 'Domain: ', h('strong', {}, hosting.domain), hosting.httpsEnforced ? ' · secure address on' : ''),
      where,
      h('ol', { class: 'steps' }, DNS_STEPS.map((step) => h('li', {}, step))),
      recordsTable(records),
      result,
      h(
        'div',
        { class: 'row' },
        button('Check my records', async () => {
          result.replaceChildren(say('Checking…'));
          const found = await checkDomain(hosting.domain, owner, app.env.fetch);
          if (found.state !== 'ready') {
            result.replaceChildren(say(WORDS[found.state], true));
            return;
          }
          const latest = await github.hosting();
          if (latest.httpsEnforced) {
            result.replaceChildren(say('Everything is in place. Your domain is live.'));
            return;
          }
          if (latest.certificate !== 'approved') {
            result.replaceChildren(say('Your records are right. GitHub is making the security certificate, which can take up to an hour. Check again later.'));
            return;
          }
          await run(() => github.enforceHttps(), 'Your domain is live and uses the secure address.');
        }),
        button('Use the free address instead', () => run(() => github.setDomain(''), 'Back on the free address.'), { class: 'quiet' }),
      ),
    );
    return steps;
  }

  box.ready = draw();
  return box;
}
