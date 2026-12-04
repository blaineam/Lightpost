// The owner's members area: levels, who is signed up, what each person may open, who opened what, and the
// pages and files kept for members on the owner's own server (edge/worker.js). The admin key is the same
// one the inbox uses.

import { h, button, check, field, input, select } from '../dom.js';
import { raw, tr } from '../i18n.js';
import { memberContent, missingMembers, openMembers } from '../../../engine/members.js';
import { edgeClient, remember, remembered, save } from './inbox.js';

const PIECE = 500_000;
const when = (at) => (at ? new Date(at).toLocaleString() : '');
const toBase64 = (bytes) => {
  let text = '';
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(text);
};
const KINDS = [['tier', 'Level'], ['group', 'Group'], ['product', 'Product']];

export function membersPanel(app) {
  const { window } = app.env;
  const holder = h('div', { class: 'inbox members' });
  const body = h('div', {});
  const problem = h('p', { class: 'problem', role: 'alert' });
  const done = h('p', { class: 'help', role: 'status' });
  let key = remembered(window);
  let keep = Boolean(key);
  let query = '';
  let settings = { plans: [], notices: true, moderate: false };
  // Gift codes just made: shown until the next time the panel is opened.
  let fresh = '';
  const server = () => app.site.edge.adminUrl || app.site.edge.url;
  const client = () => edgeClient({ fetch: app.env.fetch, base: server(), key });
  const fail = (error) => {
    done.textContent = '';
    problem.textContent = tr(error.message === 'key' ? 'That key is not right.' : 'Could not reach your server. Check the address and the key.');
  };
  /** Run something against the server; say plainly when it fails. */
  const guard = async (work, message = '') => {
    problem.textContent = '';
    done.textContent = '';
    try {
      await work(client());
      if (message) done.textContent = tr(message);
    } catch (error) {
      fail(error);
    }
  };
  const base = () => {
    try {
      return new URL(app.liveUrl).pathname;
    } catch {
      return '/';
    }
  };
  const accountPath = () => {
    const home = app.site.pages.find((p) => p.sections.some((s) => s.type === 'account'));
    return `${base()}${home?.slug ? `${home.slug}/` : ''}`;
  };

  // ---- levels and plans ----
  function levels() {
    const rows = app.site.members.tiers.map((tier, i) => h(
      'li',
      {},
      input(tier.id, (v) => app.update((d) => { d.members.tiers[i].id = v.toLowerCase().replace(/[^a-z0-9-]/g, ''); }, { key: `tier-id:${i}` }), { 'aria-label': 'Short name', placeholder: 'plus' }),
      input(tier.label, (v) => app.update((d) => { d.members.tiers[i].label = v; }, { key: `tier-label:${i}` }), { 'aria-label': 'Name shown', placeholder: 'Plus' }),
      input(tier.url, (v) => app.update((d) => { d.members.tiers[i].url = v; }, { key: `tier-url:${i}` }), { 'aria-label': 'Your payment link for this level', placeholder: 'https://…', type: 'url' }),
      button('Remove', () => { app.update((d) => { d.members.tiers.splice(i, 1); }); render(); }, { class: 'quiet', 'aria-label': 'Remove this level' }),
    ));
    const plans = settings.plans.map((plan, i) => h(
      'li',
      {},
      input(plan.plan, (v) => { settings.plans[i].plan = v; }, { 'aria-label': 'Payment plan or price id', placeholder: 'price_1Abc…' }),
      select(KINDS, plan.kind, (v) => { settings.plans[i].kind = v; }, { 'aria-label': 'Gives' }),
      input(plan.name, (v) => { settings.plans[i].name = v.toLowerCase(); }, { 'aria-label': 'Level, group or product', placeholder: 'plus' }),
      button('Remove', () => { settings.plans.splice(i, 1); render(); }, { class: 'quiet', 'aria-label': 'Remove this plan' }),
    ));
    return h(
      'section',
      { class: 'inbox__section' },
      h('h4', {}, 'Levels'),
      h('p', { class: 'help' }, 'Lowest first. Someone on a higher level can open everything meant for a lower one. Give each level your own payment link, so visitors who need it can buy it.'),
      h('ul', { class: 'inbox__list' }, rows),
      button('Add a level', () => { app.update((d) => { d.members.tiers.push({ id: '', label: '', url: '' }); }); render(); }),
      h('h4', {}, 'Payments'),
      h('p', { class: 'help' }, 'When your payment provider reports a sale or a renewal, the plan or price it names gives access to a level, a group or a product. Access ends by itself when a subscription ends.'),
      h('ul', { class: 'inbox__list' }, plans),
      button('Add a plan', () => { settings.plans.push({ plan: '', kind: 'tier', name: '' }); render(); }),
      check('Anyone can sign up', app.site.members.signup, (on) => app.update((d) => { d.members.signup = on; })),
      check('Hold new comments until I approve them', settings.moderate, (on) => { settings.moderate = on; }),
      check('Email people when they join, when a payment fails and when their membership ends', settings.notices, (on) => { settings.notices = on; }),
      button('Save levels and plans to my server', () => guard((api) => api.post('/admin/members/settings', {
        signup: app.site.members.signup,
        siteName: app.site.meta.name,
        accountPath: accountPath(),
        tiers: app.site.members.tiers.filter((t) => t.id).map((t) => ({ id: t.id, label: t.label || t.id })),
        plans: settings.plans.filter((p) => p.plan && p.name),
        notices: settings.notices,
        moderate: settings.moderate,
        language: app.site.meta.language,
      }), 'Saved.')),
    );
  }

  // ---- the pages, sections and files kept for members ----
  async function send(api) {
    const { items, files } = memberContent(app.site, base(), new Date().toISOString().slice(0, 10));
    const sent = new Set();
    for (const item of items) {
      await api.put(`/admin/members/content/${item.id}`, { kind: item.kind, title: item.title || 'Members', rule: item.rule, html: item.html, source: item.source, ...(item.meta && { meta: item.meta }) });
      sent.add(item.id);
    }
    for (const file of files) {
      const bytes = await app.project.read(file.path);
      if (!bytes) throw new Error('missing');
      const text = toBase64(bytes);
      const total = Math.max(1, Math.ceil(text.length / PIECE));
      if (total > 8) throw new Error('large');
      for (let n = 0; n < total; n++) {
        await api.put(`/admin/members/content/${file.id}`, { kind: 'file', title: file.title, rule: file.rule, type: file.type, total, n, data: text.slice(n * PIECE, (n + 1) * PIECE) });
      }
      sent.add(file.id);
    }
    // The server keeps only what the site still locks, so a piece taken out of the members area stops being served.
    for (const old of (await api.get('/admin/members/content')).items) if (!sent.has(old.id)) await api.remove(`/admin/members/content/${old.id}`);
    return sent.size;
  }

  async function bring(api) {
    const wanted = {};
    const missing = missingMembers(app.site, await app.project.members.vault());
    for (const page of app.site.pages) {
      for (const id of [`p-${page.id}`, ...page.sections.map((s) => `s-${s.id}`)]) {
        if (!missing.length) break;
        let got = null;
        try {
          got = await api.get(`/admin/members/content/${id}`);
        } catch {
          continue;
        }
        const source = JSON.parse(got.source || '{}');
        wanted[id] = got.kind === 'page' ? { kind: 'page', sections: source.sections } : { kind: 'section', section: source.section };
      }
    }
    await app.project.members.remember(wanted);
    const opened = openMembers(app.site, await app.project.members.vault());
    app.update((d) => { d.pages = opened.pages; }, { rerender: true });
    return Object.keys(wanted).length;
  }

  function content() {
    const waiting = missingMembers(app.site, {});
    return h(
      'section',
      { class: 'inbox__section' },
      h('h4', {}, 'Pages, sections and files for members'),
      h('p', { class: 'help' }, 'Set “Who can see this” on a page (Page settings) or on any section. Those words and files are not published with your website. They stay on this computer and are sent to your own server, which hands them out only to people who may open them. Send them again after you change them.'),
      waiting.length ? h('p', { class: 'help' }, `${tr('Waiting for their words:')} ${waiting.join(', ')}`) : null,
      button('Send members-only content to my server', () => guard(async (api) => {
        const count = await send(api);
        done.textContent = tr('{0} pieces are on your server.', count);
      }), { class: 'primary' }),
      ' ',
      button('Bring it back from my server', () => guard(async (api) => {
        const count = await bring(api);
        done.textContent = tr('{0} pieces were brought back.', count);
      })),
    );
  }

  // ---- gift codes ----
  function gifts(items, api) {
    const form = { kind: 'tier', name: '', days: '30', valid: '', count: '1', to: '', note: '' };
    const shown = h('textarea', { class: 'members__codes', readonly: '', rows: 4, 'aria-label': 'New gift codes' });
    shown.value = fresh;
    shown.hidden = !fresh;
    const list = items.map((g) => h(
      'li',
      {},
      raw(`${g.kind}: ${g.name} · ${g.days ? tr('{0} days', g.days) : tr('no end')} · ${g.redeemed ? `${tr('Used')}${g.by ? ` · ${g.by}` : ''}` : g.expires && g.expires < Date.now() ? tr('Expired') : tr('Not used yet')}`),
      ' ',
      g.redeemed ? null : button('Withdraw', () => guard(async () => {
        await api.remove(`/admin/members/gifts/${g.id}`);
        await load();
      }), { class: 'quiet', 'aria-label': `Withdraw this ${g.kind} ${g.name} gift code` }),
    ));
    return h(
      'section',
      { class: 'inbox__section' },
      h('h4', {}, 'Gift codes'),
      h('p', { class: 'help' }, 'A gift code opens a level, group or product for a number of days, once. Sell or give them yourself, or have one emailed to a person. People enter it on their account page. Only the first time is the code shown.'),
      h(
        'div',
        { class: 'row' },
        select(KINDS, form.kind, (v) => { form.kind = v; }, { 'aria-label': 'Opens' }),
        input(form.name, (v) => { form.name = v.toLowerCase(); }, { 'aria-label': 'Level, group or product', placeholder: 'plus' }),
        input(form.days, (v) => { form.days = v; }, { type: 'number', min: '0', max: '3650', 'aria-label': 'Days it opens it for (0 for good)' }),
        input(form.count, (v) => { form.count = v; }, { type: 'number', min: '1', max: '100', 'aria-label': 'How many codes' }),
      ),
      h(
        'div',
        { class: 'row' },
        input(form.valid, (v) => { form.valid = v; }, { type: 'number', min: '0', max: '3650', 'aria-label': 'Days the code can be used for (empty for always)' }),
        input(form.to, (v) => { form.to = v; }, { type: 'email', 'aria-label': 'Email the code to (one code only)', placeholder: 'friend@example.com' }),
        input(form.note, (v) => { form.note = v; }, { 'aria-label': 'A line for the message', maxlength: '300' }),
      ),
      button('Make gift codes', () => guard(async () => {
        const made = await api.post('/admin/members/gifts', {
          kind: form.kind, name: form.name, days: Number(form.days) || 0, count: Number(form.count) || 1, ...(form.valid && { validDays: Number(form.valid) }),
          ...(form.to && { to: form.to }), ...(form.note && { note: form.note }), lang: window.document.documentElement.lang || 'en',
        });
        fresh = made.codes.join('\n');
        await load();
      }, 'Gift codes made. Copy them now: they are not shown again.')),
      shown,
      list.length ? h('ul', { class: 'inbox__list' }, list) : h('p', { class: 'help' }, 'No gift codes yet.'),
    );
  }

  // ---- comments ----
  function talk(items, api) {
    const change = (c, status) => guard(async () => {
      await api.post(`/admin/members/comments/${c.id}`, { status });
      await load();
    });
    const rows = items.map((c) => h(
      'li',
      {},
      raw(`${when(c.at)} · ${c.email} · ${c.thread} · ${tr(c.status === 'visible' ? 'Showing' : c.status === 'pending' ? 'Waiting for approval' : 'Hidden')}`),
      h('p', {}, c.body),
      h(
        'div',
        { class: 'row' },
        c.status === 'visible' ? button('Hide', () => change(c, 'hidden'), { 'aria-label': `Hide the comment by ${c.email}` }) : button('Show', () => change(c, 'visible'), { 'aria-label': `Show the comment by ${c.email}` }),
        button('Remove', () => guard(async () => {
          await api.remove(`/admin/members/comments/${c.id}`);
          await load();
        }), { class: 'quiet', 'aria-label': `Remove the comment by ${c.email}` }),
      ),
    ));
    return h(
      'section',
      { class: 'inbox__section' },
      h('h4', {}, 'Comments'),
      h('p', { class: 'help' }, 'Signed-in members can comment on a page with a Member comments section, and on posts when you switch it on in the News section. Only members see them, with a name and never an email address. Hide or remove what you do not want. Turn on “Hold new comments until I approve them” in Levels and payments.'),
      rows.length ? h('ul', { class: 'inbox__list' }, rows) : h('p', { class: 'help' }, 'No comments yet.'),
    );
  }

  // ---- people ----
  function person(m, api, again) {
    const kind = h('select', { 'aria-label': 'Kind' }, KINDS.map(([v, label]) => h('option', { value: v }, label)));
    let name = '';
    let until = '';
    return h(
      'li',
      {},
      h('strong', {}, raw(m.name ? `${m.name} <${m.email}>` : m.email)),
      ' ',
      raw(`${tr(m.status)} · ${when(m.seen) || tr('never signed in')}`),
      h('div', { class: 'row' }, m.access.map((a) => button(`${a.kind}: ${a.name}${a.until ? ` → ${new Date(a.until).toLocaleDateString()}` : ''} ×`, () => guard(async () => {
        await api.post(`/admin/members/${m.id}/revoke`, { kind: a.kind, name: a.name });
        again();
      }), { class: 'quiet', 'aria-label': `Take away ${a.kind} ${a.name}` }))),
      h(
        'div',
        { class: 'row' },
        kind,
        input('', (v) => { name = v.toLowerCase(); }, { 'aria-label': 'Name', placeholder: 'plus' }),
        input('', (v) => { until = v; }, { type: 'date', 'aria-label': 'Until (optional)' }),
        button('Give access', () => guard(async () => {
          await api.post(`/admin/members/${m.id}/grant`, { kind: kind.value, name, ...(until && { until }) });
          again();
        })),
      ),
      h(
        'div',
        { class: 'row' },
        button('Send an invitation', () => guard(async () => {
          const sent = await api.post(`/admin/members/${m.id}/invite`, { lang: window.document.documentElement.lang || 'en' });
          done.textContent = sent.mail ? tr('Invitation sent.') : tr('Your server cannot send email yet. Set up email in the Helper.');
        })),
        button(m.status === 'blocked' ? 'Allow again' : 'Block', () => guard(async () => {
          await api.post(`/admin/members/${m.id}`, { status: m.status === 'blocked' ? 'active' : 'blocked' });
          again();
        })),
        button('Delete', () => guard(async () => {
          await api.remove(`/admin/members/${m.id}`);
          again();
        }), { class: 'quiet' }),
      ),
    );
  }

  function people(found, api, again) {
    let email = '';
    let name = '';
    let tier = '';
    let invite = true;
    let inviteAll = false;
    return h(
      'section',
      { class: 'inbox__section' },
      h('h4', {}, 'People'),
      h('div', { class: 'row' }, input(query, (v) => { query = v; }, { 'aria-label': 'Search by name or email', placeholder: 'Search' }), button('Search', again)),
      found.items.length ? h('ul', { class: 'inbox__list' }, found.items.map((m) => person(m, api, again))) : h('p', { class: 'help' }, 'Nobody yet.'),
      h('p', { class: 'help' }, raw(`${found.total} ${tr('in all')}`)),
      h('h4', {}, 'Add someone'),
      field('Email address', input('', (v) => { email = v; }, { type: 'email' })),
      field('Name', input('', (v) => { name = v; })),
      field('Level (optional)', input('', (v) => { tier = v.toLowerCase(); }, { placeholder: 'plus' })),
      check('Send them an invitation', invite, (on) => { invite = on; }),
      button('Add', () => guard(async () => {
        await api.post('/admin/members', { email, name, ...(tier && { tier }), invite, lang: window.document.documentElement.lang || 'en' });
        again();
      })),
      h('h4', {}, 'Spreadsheets'),
      h('p', { class: 'help' }, 'Columns: email, name, tier, group, product, until. One person per row; people already here are updated, never duplicated.'),
      check('Email an invitation to the new people in the file (up to 50 at a time)', inviteAll, (on) => { inviteAll = on; }),
      button('Import people from a spreadsheet', () => guard(async () => {
        const [file] = await app.env.pickFiles({ accept: '.csv,text/csv', multiple: false });
        if (!file) return;
        const result = await api.post('/admin/members/import', { csv: await file.text(), invite: inviteAll, lang: window.document.documentElement.lang || 'en' });
        done.textContent = tr('{0} added, {1} updated, {2} skipped.', result.added, result.updated, result.skipped)
          + (inviteAll ? ` ${tr('{0} invited.', result.invited)}${result.notInvited ? ` ${tr('{0} more were not invited. Invite them from the list.', result.notInvited)}` : ''}` : '');
        again();
      })),
      ' ',
      button('Download people as a spreadsheet', () => guard(async () => save(app, 'members.csv', await api.get('/admin/export/members')))),
    );
  }

  function activity(log, api) {
    return h(
      'section',
      { class: 'inbox__section' },
      h('h4', {}, 'Who opened what'),
      log.items.length ? h('ul', { class: 'inbox__list' }, log.items.map((l) => h('li', {}, raw(`${when(l.at)} · ${l.email} · ${tr(l.what)} ${l.target}`)))) : h('p', { class: 'help' }, 'Nothing yet.'),
      log.items.length ? button('Download as a spreadsheet', () => guard(async () => save(app, 'access-log.csv', await api.get('/admin/export/access-log')))) : null,
    );
  }

  function testMail() {
    let to = '';
    return h(
      'div',
      { class: 'row' },
      input(to, (v) => { to = v; }, { type: 'email', 'aria-label': 'Send a test email to', placeholder: 'you@example.com' }),
      button('Send a test email', () => guard(async (api) => {
        const got = await api.post('/admin/members/test-mail', { to });
        done.textContent = got.sent ? tr('Test email sent. Check your inbox.') : tr('Your mail service did not accept it. Check its key and sender address in the Helper.');
      })),
    );
  }

  function setup(info) {
    const line = (ok, label) => h('li', {}, `${ok ? '✓' : '–'} ${tr(label)}`);
    return h(
      'section',
      { class: 'inbox__section' },
      h('h4', {}, 'Set up'),
      h('ul', { class: 'inbox__list' }, line(info.mail, 'Email for sign-in links'), line(info.stripe, 'Stripe sales and renewals'), line(info.gumroad, 'Gumroad sales'), line(info.hook, 'Other payment providers')),
      info.mail ? null : h('p', { class: 'help' }, 'Sign-in links are sent by email, through a mail service of your own. Add one in the Helper’s “Members” settings.'),
      info.mail ? testMail() : null,
    );
  }

  let current = null;
  function render() {
    if (!current) return;
    const { api, found, log, info, presents, talking } = current;
    const again = () => load();
    body.replaceChildren(setup(info), levels(), content(), people(found, api, again), gifts(presents, api), talk(talking, api), activity(log, api));
  }

  async function load() {
    problem.textContent = '';
    if (!server()) {
      problem.textContent = tr('Add your server address above first.');
      return;
    }
    const api = client();
    try {
      const [info, found, log, presents, talking] = await Promise.all([api.get('/admin/members/settings'), api.get(`/admin/members?limit=50&q=${encodeURIComponent(query)}`), api.get('/admin/members/log?limit=50'), api.get('/admin/members/gifts'), api.get('/admin/members/comments')]);
      remember(window, keep ? key : '');
      settings = { plans: info.plans, notices: info.notices, moderate: info.moderate };
      current = { api, found, log, info, presents: presents.items, talking: talking.items };
      render();
    } catch (error) {
      fail(error);
    }
  }

  holder.append(
    field('Admin key', input(key, (v) => { key = v.trim(); }, { type: 'password', autocomplete: 'off', placeholder: 'lp_…' }), 'The same key as for your inbox.'),
    check('Remember the key on this computer', keep, (on) => { keep = on; }),
    button('Open the members area', load),
    problem,
    done,
    body,
  );
  return holder;
}
