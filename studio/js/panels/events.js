// Bookings, RSVPs, tickets and the gift registry, managed from the owner's own Lightpost server
// (edge/worker.js). The sections' setup is sent from here, and each list can be downloaded as a
// spreadsheet or printed for the door.

import { edgeSections, edgeSetup, giftKeys } from '../../../engine/events.js';
import { publicUrl } from '../../../engine/build.js';
import { esc, plainText } from '../../../engine/safe.js';
import { button, check, field, h, input, select, textarea } from '../dom.js';
import { raw, tr } from '../i18n.js';
import { edgeClient, remember, remembered, save } from './inbox.js';

const STATUS = {
  booked: 'Booked', cancelled: 'Cancelled', confirmed: 'Confirmed', unpaid: 'Unpaid', paid: 'Paid', yes: 'Yes', no: 'No', maybe: 'Maybe', reserved: 'Reserved', purchased: 'Bought', pledged: 'Chipping in',
};
const word = (status) => (STATUS[status] ? tr(STATUS[status]) : status);

/** Who a message to the guests can go to, for each kind of section. */
const AUDIENCES = {
  rsvp: [['some', 'Everyone who said yes'], ['all', 'Everyone who answered']],
  tickets: [['some', 'Everyone with a free or paid ticket'], ['all', 'Everyone with an order']],
  booking: [['some', 'Everyone with an upcoming booking']],
};
const WAIT_HEAD = ['Name', 'Email', 'For', 'How many', 'Told'];

/** What each kind of section lists: where to read it, its columns, and what the owner can do with a row. */
const KINDS = {
  booking: {
    path: (id, today) => `/admin/bookings?id=${id}&from=${today}&limit=200`,
    head: ['Day', 'Time', 'Room', 'Name', 'Email', 'Phone', 'Note', 'Status'],
    row: (b) => [b.day, b.time, b.resource, b.name, b.email, b.phone, b.note, word(b.status)],
    actions: (b, api) => (b.status === 'booked' ? [['Cancel', () => api.post(`/admin/bookings/${b.id}/cancel`)]] : []),
    sheet: 'bookings',
  },
  rsvp: {
    path: (id) => `/admin/rsvps?id=${id}&limit=200`,
    head: ['Name', 'Email', 'Answer', 'People', 'Meals', 'Seat or table', 'Note'],
    row: (r) => [r.name, r.email, word(r.attending), r.guests, r.party.map((p) => (p.meal ? `${p.name} (${p.meal})` : p.name)).join('; '), r.seat, r.note],
    seats: true,
    actions: (r, api) => [['Delete', () => api.remove(`/admin/rsvps/${r.id}`)]],
    summary: (data) => `${tr('People coming')}: ${data.attending}`,
    sheet: 'rsvps',
  },
  tickets: {
    path: (id) => `/admin/orders?id=${id}&limit=200`,
    head: ['Code', 'Name', 'Email', 'Ticket', 'People', 'Status', 'Checked in'],
    row: (o) => [o.code, o.name, o.email, o.type, o.quantity, word(o.status), `${o.checked_in} / ${o.quantity}`],
    actions: (o, api) => (o.status === 'cancelled' ? [] : [
      o.status === 'paid' ? ['Mark unpaid', () => api.post(`/admin/orders/${o.id}/unpaid`)] : ['Mark paid', () => api.post(`/admin/orders/${o.id}/paid`)],
      ['Check in all', () => api.post(`/admin/orders/${o.id}/checkin`, {})],
      ['Cancel', () => api.post(`/admin/orders/${o.id}/cancel`)],
    ]),
    sheet: 'orders',
    door: true,
  },
  registry: {
    path: (id) => `/admin/claims?id=${id}&limit=200`,
    head: ['Gift', 'How many', 'Status', 'Name', 'Email', 'Note'],
    row: (c) => [c.item, c.quantity, word(c.kind), c.name, c.email, c.note],
    actions: (c, api) => [...(c.kind === 'reserved' ? [['Mark as bought', () => api.post(`/admin/claims/${c.id}/bought`)]] : []), ['Remove', () => api.remove(`/admin/claims/${c.id}`)]],
    sheet: 'registry',
    thanks: true,
  },
};

/** One line for each guest who chose gifts, with what they chose, for writing thank-you notes (the same grouping as the spreadsheet). */
export function thanksOf(claims, section) {
  const names = new Map(giftKeys(section).map((key, i) => [key, section.items.filter((g) => g.name)[i]?.name ?? key]));
  const people = new Map();
  for (const c of claims) {
    const who = people.get(c.email) ?? [c.name, c.email, []];
    who[2].push(`${names.get(c.item) ?? c.item}${c.quantity > 1 ? ` ×${c.quantity}` : ''}${c.kind === 'purchased' ? '' : ` (${tr(c.kind === 'pledged' ? 'Chipping in' : 'Reserved')})`}`);
    people.set(c.email, who);
  }
  return [...people.values()].sort((a, b) => a[0].localeCompare(b[0])).map(([name, mail, gifts]) => [name, mail, gifts.join('; ')]);
}

/** A page of its own, ready for the printer: big text, a box to tick, no screen styling. */
export function printHtml(title, head, rows, { boxes = false } = {}) {
  const cell = (tag, value) => `<${tag}>${esc(String(value ?? ''))}</${tag}>`;
  const lines = rows.map((r) => `<tr>${boxes ? '<td class="box">☐</td>' : ''}${r.map((v) => cell('td', v)).join('')}</tr>`).join('');
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>body{font:14px/1.4 system-ui,sans-serif;margin:1.5cm;color:#000}h1{font-size:20px}table{border-collapse:collapse;width:100%}th,td{border-bottom:1px solid #999;padding:6px 8px;text-align:left;vertical-align:top}th{border-bottom:2px solid #000}.box{font-size:18px;width:1.5em}tr{break-inside:avoid}</style></head><body><h1>${esc(title)}</h1><table><thead><tr>${boxes ? '<th></th>' : ''}${head.map((v) => cell('th', v)).join('')}</tr></thead><tbody>${lines}</tbody></table></body></html>`;
}

export function eventsPanel(app) {
  const { window } = app.env;
  let key = remembered(window);
  let keep = Boolean(key);
  let chosen = '';
  // What the door check-in last said, kept when the list is refreshed beneath it.
  let doorNote = '';
  // The list is drawn again after a check-in, and the field the staff member was typing in is replaced.
  // At a door the next ticket comes at once, so focus goes back to the new field.
  let backToDoor = false;
  const status = h('p', { class: 'help', role: 'status' });
  const problem = h('p', { class: 'problem', role: 'alert' });
  const body = h('div', {});
  const picker = h('div', {});
  const sections = () => edgeSections(app.site);
  const fail = (error) => {
    problem.textContent = tr(error.message === 'key' ? 'That key is not right.' : error.message === 'address' ? 'Add your server address above first.' : 'Could not reach your server. Check the address and the key.');
  };
  const client = () => {
    if (!app.site.edge.url) throw new Error('address');
    return edgeClient({ fetch: app.env.fetch, base: app.site.edge.url, key });
  };
  const attempt = async (work) => {
    problem.textContent = '';
    try {
      await work(client());
    } catch (error) {
      fail(error);
    }
  };

  const send = () => attempt(async (api) => {
    status.textContent = '';
    const found = sections();
    for (const item of found) await api.post(`/admin/cfg/${item.kind}/${item.id}`, edgeSetup(item, publicUrl(app.site)));
    remember(window, keep ? key : '');
    status.textContent = found.length ? tr('Sent. Your server now knows {0} sections.', found.length) : tr('Add a Booking, RSVP, Event tickets or Gift registry section first.');
  });

  const show = () => attempt(async (api) => {
    const item = sections().find((x) => `${x.kind}/${x.id}` === chosen) ?? sections()[0];
    if (!item) {
      body.replaceChildren(h('p', { class: 'help' }, 'Add a Booking, RSVP, Event tickets or Gift registry section first.'));
      return;
    }
    const kind = KINDS[item.kind];
    const data = await api.get(kind.path(item.id, new Date().toISOString().slice(0, 10)));
    remember(window, keep ? key : '');
    const rows = data.items;
    const title = `${item.page}: ${plainText(item.section.heading) || tr(item.section.type)}`;
    const again = () => show();
    // A seat or table for each guest, kept as soon as it is saved.
    const seatBox = (r, api) => {
      const box = h('input', { type: 'text', value: r.seat, maxlength: '60', 'aria-label': tr('Seat or table') });
      return h('span', {}, box, ' ', act('Save seat', () => api.post(`/admin/rsvps/${r.id}/seat`, { seat: box.value.trim() })));
    };
    const act = (label, work) => button(label, async () => { await attempt(work); again(); });
    const table = rows.length
      ? h('table', { class: 'inbox__table' }, h('thead', {}, h('tr', {}, kind.head.map((c) => h('th', {}, c)), h('th', {}))), h('tbody', {}, rows.map((r) => h('tr', {}, kind.row(r).map((c) => h('td', {}, raw(c))), h('td', {}, kind.seats ? seatBox(r, api) : null, kind.actions(r, api).map(([label, work]) => act(label, work)))))))
      : h('p', { class: 'help' }, 'Nothing yet.');
    const waiting = item.kind === 'registry' ? [] : (await api.get(`/admin/waitlist?id=${item.id}&limit=200`)).items.filter((w) => w.kind === item.kind);
    const line = h('table', { class: 'inbox__table' }, h('thead', {}, h('tr', {}, WAIT_HEAD.map((c) => h('th', {}, c)), h('th', {}))), h('tbody', {}, waiting.map((w) => h('tr', {}, [w.name, w.email, w.item, w.quantity, w.notified ? tr('Told') : ''].map((c) => h('td', {}, raw(c))), h('td', {}, act('Remove', () => api.remove(`/admin/waitlist/${w.id}`)))))));
    // A message to the people on this list, sent from the owner's own server, one email each.
    const mail = { subject: '', message: '', audience: 'some', replyTo: '' };
    const mailNote = h('p', { role: 'status', class: 'help' });
    let armed = false;
    const sendButton = button('Send the message', () => attempt(async (c) => {
      if (!mail.subject.trim() || !mail.message.trim()) {
        mailNote.textContent = tr('Write a subject and a message first.');
        return;
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail.replyTo.trim())) {
        mailNote.textContent = tr('Add the address where replies should go.');
        return;
      }
      // The first press only asks; the second sends.
      if (!armed) {
        armed = true;
        sendButton.textContent = tr('Press again to send it to everyone chosen');
        return;
      }
      armed = false;
      sendButton.textContent = tr('Send the message');
      try {
        const done = await c.post('/admin/notify', { id: item.id, kind: item.kind, audience: mail.audience, replyTo: mail.replyTo.trim(), subject: mail.subject.trim(), message: mail.message.trim() });
        mailNote.textContent = tr('Sent to {0} of {1} people.', done.sent, done.total);
      } catch (error) {
        if (error.message === 'key') throw error;
        mailNote.textContent = tr(error.message === 'rate' ? 'Too many messages today or this hour. Try again later.' : 'Your server cannot send email yet. Set it up in the Helper first.');
      }
    }));
    const mailBox = item.kind === 'registry' ? null : h('div', { class: 'inbox__section' },
      h('h4', {}, 'Message your guests'),
      h('p', { class: 'help' }, 'For messages about this event only, such as a change of time or place, parking, or a reminder. Not for marketing or newsletters. Guests gave you their address for this event, and every email tells them why they are getting it.'),
      field('Who gets it?', select(AUDIENCES[item.kind].map(([value, label]) => [value, tr(label)]), mail.audience, (v) => { mail.audience = v; }), 'Sent from your own server, one email each. Guests never see each other.'),
      field('Replies go to', input('', (v) => { mail.replyTo = v; }, { type: 'email', autocomplete: 'email' }), 'Guests who answer the email reach this address. Your site name is added to the subject and the foot of every email.'),
      field('Subject', input('', (v) => { mail.subject = v; })),
      field('Message', textarea('', (v) => { mail.message = v; }, { rows: 4 })),
      sendButton, mailNote);
    // The owner's own calendar: a private address a calendar app can subscribe to.
    const feed = item.kind === 'booking' ? `${app.site.edge.url.replace(/\/$/, '')}${(await api.get(`/admin/calendar?id=${item.id}`)).path}` : '';
    const rotate = feed ? button('Make a new address', () => attempt(async (c) => { await c.post(`/admin/calendar/rotate?id=${item.id}`, {}); again(); })) : null;
    const feedBox = feed ? h('input', { type: 'text', readonly: '', value: feed, class: 'help__link' }) : null;
    if (feedBox) feedBox.addEventListener('focus', () => feedBox.select());
    const code = h('input', { type: 'text', autocomplete: 'off', spellcheck: 'false' });
    code.addEventListener('keydown', (event) => { if (event.key === 'Enter') checkIn(); });
    const checkIn = () => attempt(async (c) => {
      try {
        const done = await c.post('/admin/checkin', { code: code.value.replace(/[^A-Za-z0-9]/g, '').toUpperCase(), id: item.id });
        doorNote = `${done.name}: ${done.checkedIn} / ${done.quantity}${done.already ? ` (${tr('already checked in')}: ${done.already})` : ''}`;
        backToDoor = true;
        again();
      } catch (error) {
        if (error.message === 'key') throw error;
        doorNote = tr('That code is not on the list.');
        door.textContent = doorNote;
      }
    });
    // The phone or laptop camera reads the QR code on a ticket, where the browser can (BarcodeDetector).
    const scanner = Boolean(window.BarcodeDetector && window.navigator.mediaDevices?.getUserMedia);
    const camera = h('div', {});
    const scan = async () => {
      let stream;
      try {
        stream = await window.navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      } catch {
        problem.textContent = tr('The camera could not be opened. Type the code instead.');
        return;
      }
      const video = h('video', { playsinline: '', muted: '', 'aria-label': tr('Camera') });
      video.srcObject = stream;
      const stop = () => {
        stream.getTracks().forEach((track) => track.stop());
        camera.replaceChildren();
      };
      camera.replaceChildren(video, button('Stop the camera', stop));
      await video.play();
      const detector = new window.BarcodeDetector({ formats: ['qr_code'] });
      const look = async () => {
        if (!camera.contains(video)) return;
        const found = await detector.detect(video).catch(() => []);
        if (found[0]) {
          code.value = found[0].rawValue;
          stop();
          checkIn();
        } else {
          window.setTimeout(look, 250);
        }
      };
      look();
    };
    const door = h('p', { role: 'status' }, raw(doorNote));
    body.replaceChildren(
      h('h4', {}, raw(title)),
      kind.summary ? h('p', {}, raw(kind.summary(data))) : null,
      table,
      rows.length ? h('p', {}, button('Download spreadsheet', () => attempt(async (c) => save(app, `${kind.sheet}.csv`, await c.get(`/admin/export/${kind.sheet}?id=${item.id}`)))), ' ', button('Print the list', () => {
        const page = window.open('', '_blank');
        if (!page) {
          problem.textContent = tr('Allow pop-ups to print.');
          return;
        }
        page.document.write(printHtml(title, kind.head.map((c) => tr(c)), rows.map(kind.row), { boxes: Boolean(kind.door) }));
        page.document.close();
        page.print();
      })) : null,
      rows.length && kind.thanks ? h('p', {}, button('Download thank-you list', () => attempt(async (c) => save(app, 'thanks.csv', await c.get(`/admin/export/thanks?id=${item.id}`)))), ' ', button('Print the thank-you list', () => {
        const page = window.open('', '_blank');
        if (!page) {
          problem.textContent = tr('Allow pop-ups to print.');
          return;
        }
        page.document.write(printHtml(title, [tr('Name'), tr('Email'), tr('Gifts')], thanksOf(rows, item.section), { boxes: true }));
        page.document.close();
        page.print();
      })) : null,
      waiting.length ? h('h4', {}, 'Waiting list') : null,
      waiting.length ? line : null,
      waiting.length ? h('p', {}, button('Download waiting list', () => attempt(async (c) => save(app, 'waitlist.csv', await c.get(`/admin/export/waitlist?id=${item.id}`))))) : null,
      mailBox,
      feed ? field('Calendar address', feedBox, 'Add this address to Apple Calendar, Google Calendar or Outlook to see your bookings there. Anyone who has the address can read the bookings, so keep it private.') : null,
      feed ? h('p', {}, h('a', { class: 'btn', href: feed.replace(/^https?:/, 'webcal:') }, tr('Open in my calendar app'))) : null,
      rotate ? h('p', { class: 'help' }, rotate, ' ', tr('The old address stops working at once. Do this if it was shared by mistake.')) : null,
      kind.door ? h('div', { class: 'inbox__section inbox__door' }, field('Code at the door', code, 'Type or scan the code on the ticket.'), button('Check in', checkIn), scanner ? button('Scan with the camera', scan) : h('p', { class: 'help' }, 'This browser cannot read QR codes with the camera. Type or paste the short code printed under the QR code on the ticket instead.'), camera, door) : null,
    );
    if (backToDoor) {
      backToDoor = false;
      code.focus();
    }
  });

  const chooser = () => {
    const found = sections();
    chosen = found.some((x) => `${x.kind}/${x.id}` === chosen) ? chosen : found[0] ? `${found[0].kind}/${found[0].id}` : '';
    picker.replaceChildren(found.length ? field('Which section?', select(found.map((x) => [`${x.kind}/${x.id}`, `${x.page}: ${plainText(x.section.heading) || tr(x.section.type)}`]), chosen, (v) => { chosen = v; }), 'Every Booking, RSVP, Event tickets and Gift registry section on your site.') : h('p', { class: 'help' }, 'Add a Booking, RSVP, Event tickets or Gift registry section first.'));
  };
  chooser();

  return h(
    'div',
    { class: 'inbox' },
    h('p', { class: 'help' }, 'After you change a section, send your setup so your own server knows the opening hours, limits and gifts. Guests see only counts; their names stay with you.'),
    field('Admin key', input(key, (v) => { key = v.trim(); }, { type: 'password', autocomplete: 'off', placeholder: 'lp_…' }), 'The key the Helper showed you when it set up your server.'),
    check('Remember the key on this computer', keep, (on) => { keep = on; }),
    button('Send my setup to my server', send),
    status,
    problem,
    button('Refresh the list of sections', chooser),
    picker,
    button('Show guests and orders', show),
    body,
  );
}
