// The owner's inbox and visitor counts, read from their own Lightpost server (edge/worker.js).
// The admin key is typed here; it is kept only for this visit unless the owner asks to remember it.

import { h, button, check, field, input, textarea } from '../dom.js';
import { raw, tr } from '../i18n.js';

/** Calls to the server with the admin key. Answers JSON, or the text of a download. */
export function edgeClient({ fetch, base, key }) {
  const call = async (method, path, body) => {
    const response = await fetch(`${base}${path}`, {
      method,
      headers: { authorization: `Bearer ${key}`, ...(body && { 'content-type': 'application/json' }) },
      ...(body && { body: JSON.stringify(body) }),
    });
    if (!response.ok) throw new Error(response.status === 401 ? 'key' : response.status === 409 ? 'conflict' : response.status === 429 ? 'rate' : 'server');
    return response.headers.get('content-type')?.startsWith('text/csv') ? response.text() : response.json();
  };
  return { get: (path) => call('GET', path), post: (path, body = {}) => call('POST', path, body), put: (path, body = {}) => call('PUT', path, body), remove: (path) => call('DELETE', path) };
}

export const remembered = (window) => {
  try {
    return window.localStorage.getItem('lightpost-edge-key') ?? '';
  } catch {
    return '';
  }
};
export const remember = (window, key) => {
  try {
    if (key) window.localStorage.setItem('lightpost-edge-key', key);
    else window.localStorage.removeItem('lightpost-edge-key');
  } catch { /* the key is simply not kept */ }
};

const when = (at) => new Date(at).toLocaleString();
const list = (items, empty, row) => (items.length ? h('ul', { class: 'inbox__list' }, items.map(row)) : h('p', { class: 'help' }, empty));
const counts = (row) => raw(`${row.views} · ${row.visitors}`);

/** Saves a download the browser way. */
export function save(app, name, text) {
  const { window } = app.env;
  const link = h('a', { href: window.URL.createObjectURL(new window.Blob([text], { type: 'text/csv' })), download: name });
  window.document.body.append(link);
  link.click();
  link.remove();
}

export function inboxPanel(app) {
  const holder = h('div', { class: 'inbox' });
  const { window } = app.env;
  let key = remembered(window);
  let keep = Boolean(key);
  // What to say after the inbox is drawn again (an erase refreshes every list).
  let personNote = '';
  const body = h('div', {});
  const problem = h('p', { class: 'problem', role: 'alert' });
  const fail = (error) => {
    problem.textContent = tr(error.message === 'key' ? 'That key is not right.' : 'Could not reach your server. Check the address and the key.');
  };

  const section = (title, ...content) => h('section', { class: 'inbox__section' }, h('h4', {}, title), ...content);

  async function show() {
    problem.textContent = '';
    const base = app.site.edge.adminUrl || app.site.edge.url;
    if (!base) {
      problem.textContent = tr('Add your server address above first.');
      return;
    }
    // The editor's connection rule is fixed, so it can reach only workers.dev.
    if (!new URL(base).hostname.endsWith('.workers.dev')) {
      problem.textContent = tr('The editor can only read a server at a workers.dev address. Paste that address in “Address for reading your inbox in the editor” above.');
      return;
    }
    const api = edgeClient({ fetch: app.env.fetch, base, key });
    try {
      const [live, stats, forms, subscribers, tickets] = await Promise.all([
        api.get('/live'), api.get('/admin/stats?days=30'), api.get('/admin/forms?limit=50'), api.get('/admin/subscribers'), api.get('/admin/tickets?status=all&limit=50'),
      ]);
      remember(window, keep ? key : '');
      const month = stats.days.reduce((sum, d) => ({ views: sum.views + d.views, visitors: sum.visitors + d.visitors }), { views: 0, visitors: 0 });
      const again = () => show();
      const sendReply = async (id, text) => {
        try {
          await api.post(`/admin/tickets/${id}/reply`, { message: text });
          await openTicket(id);
        } catch (error) {
          fail(error);
        }
      };
      const thread = h('div', { class: 'inbox__thread' });
      async function openTicket(id) {
        const t = await api.get(`/admin/tickets/${id}`);
        const reply = textarea('', (v) => { text = v; }, { rows: 4 });
        let text = '';
        thread.replaceChildren(
          h('h5', {}, raw(`${t.subject} (${t.email})`)),
          h('ul', { class: 'inbox__list' }, t.messages.map((m) => h('li', {}, h('strong', {}, m.from === 'owner' ? 'You' : raw(t.name || t.email)), ' ', raw(when(m.at)), h('p', {}, raw(m.body))))),
          field('Your reply', reply),
          button('Send reply', () => text.trim() && sendReply(id, text.trim())),
          ' ',
          button(t.status === 'closed' ? 'Reopen request' : 'Close request', async () => {
            await api.post(`/admin/tickets/${id}/${t.status === 'closed' ? 'reopen' : 'close'}`);
            again();
          }),
        );
      }

      const lookup = { email: '', members: false };
      const result = h('p', { class: 'help', role: 'status' }, raw(personNote));
      personNote = '';
      const KINDS = [['forms', 'Messages from forms'], ['subscribers', 'Email sign-ups'], ['tickets', 'Help requests'], ['bookings', 'Bookings'], ['rsvps', 'Replies to invitations'], ['orders', 'Orders'], ['claims', 'Gift claims'], ['members', 'Members']];
      const summary = (counts) => KINDS.filter(([key]) => counts[key]).map(([key, label]) => `${tr(label)}: ${counts[key]}`).join(' · ');
      const person = async (erase) => {
        if (!lookup.email) return;
        result.textContent = '';
        try {
          // The address goes in the request's body, never in a web address, where it could be logged or remembered.
          if (!erase) {
            const found = await api.post('/admin/person/export', { email: lookup.email });
            const counts = Object.fromEntries(KINDS.map(([key]) => [key, found[key].length]));
            result.textContent = summary(counts) || tr('Nothing found.');
          } else {
            if (!window.confirm(tr('Erase everything you hold about {0}? This cannot be undone.', lookup.email))) return;
            const done = await api.post('/admin/person/erase', { email: lookup.email, members: lookup.members });
            personNote = `${summary(done.deleted) ? tr('Erased: {0}.', summary(done.deleted)) : tr('Nothing found.')}${done.membersKept ? ` ${tr('A member account is kept. Tick “Also remove their member account” to remove it too.')}` : ''}`;
            again();
          }
        } catch (error) {
          if (error.message === 'conflict') problem.textContent = tr('A subscription of theirs is still running, so nothing was erased. Cancel it first, then erase again.');
          else fail(error.message === 'key' ? error : new Error('server'));
        }
      };
      body.replaceChildren(
        section(
          'Visitors',
          h('p', {}, raw(`${tr('Right now')}: ${live.live} · ${tr('Today')}: ${live.today.views} / ${live.today.visitors} · ${tr('Last 30 days')}: ${month.views} / ${month.visitors}`)),
          h('p', { class: 'help' }, 'Views, then visitors.'),
          list(live.topPages, 'Nothing yet.', (p) => h('li', {}, raw(`${p.path}  `), counts(p))),
          list(live.topReferrers.filter((r) => r.referrer), '', (r) => h('li', {}, raw(`${r.referrer}  `), counts(r))),
        ),
        section(
          'Help requests',
          list(tickets.items, 'Nothing yet.', (t) => h('li', {}, button(`${t.awaitingReply ? '● ' : ''}${t.subject}`, () => openTicket(t.id).catch(fail), { class: 'link' }), ' ', raw(`${t.email} · ${t.status}`))),
          thread,
        ),
        section(
          'Messages from forms',
          list(forms.items, 'Nothing yet.', (f) => h('li', {}, h('strong', {}, raw(f.formId)), ' ', raw(when(f.at)), h('p', {}, raw(Object.entries(f.fields).map(([k, v]) => `${k}: ${v}`).join('\n'))), button('Delete', async () => { await api.remove(`/admin/forms/${f.id}`); again(); }))),
          forms.items.length ? button('Download spreadsheet', async () => save(app, 'messages.csv', await api.get('/admin/export/forms'))) : null,
        ),
        section(
          'Email sign-ups',
          list(subscribers.items, 'Nothing yet.', (s) => h('li', {}, raw(`${s.email} · ${when(s.at)} · ${s.status}`), ' ', button('Delete', async () => { await api.remove(`/admin/subscribers/${encodeURIComponent(s.email)}`); again(); }))),
          subscribers.items.length ? button('Download spreadsheet', async () => save(app, 'subscribers.csv', await api.get('/admin/export/subscribers'))) : null,
        ),
        section(
          'Everything about one person',
          h('p', { class: 'help' }, 'See, or erase, what this server holds under one email address, in forms, sign-ups, requests, bookings, replies, orders and gifts. A member account is removed only if you tick the box.'),
          field('Their email address', input('', (v) => { lookup.email = v.trim(); }, { type: 'email', autocomplete: 'off' })),
          check('Also remove their member account', false, (on) => { lookup.members = on; }),
          button('Show what you hold', () => person(false)),
          ' ',
          button('Erase it', () => person(true)),
          result,
        ),
      );
    } catch (error) {
      fail(error);
    }
  }

  holder.append(
    field('Admin key', input(key, (v) => { key = v.trim(); }, { type: 'password', autocomplete: 'off', placeholder: 'lp_…' }), 'The key the Helper showed you when it set up your server.'),
    check('Remember the key on this computer', keep, (on) => { keep = on; }),
    button('Show my inbox', show),
    problem,
    body,
  );
  return holder;
}
