// The script behind the booking, RSVP, ticket and gift registry sections. It only talks to the
// owner's own edge Worker (see docs/edge-api.md) and sets no cookies. Like the rest of the runtime
// it is serialised into the page, so it must be self-contained.

/** Wires every event section on the page. `qr` makes the picture of a ticket's code (engine/qr-lite.js). */
export function initEvents(window, qr = () => '') {
  const { document } = window;
  const say = (text, ...values) => (window.lightpostText?.[text] ?? text).replace(/\{(\d)\}/g, (m, i) => values[i] ?? m);
  const lang = document.documentElement.lang || undefined;
  // The language of any email the server sends this guest (it knows these nine, and falls back to English).
  const mailLang = /^pt/i.test(lang ?? '') ? 'pt-BR' : /^zh/i.test(lang ?? '') ? 'zh-Hans' : String(lang ?? 'en').slice(0, 2).toLowerCase();
  const ask = (url, body) => window.fetch(url, { method: body ? 'POST' : 'GET', ...(body && { headers: { 'content-type': 'application/json' }, body: JSON.stringify({ lang: mailLang, ...body }) }) })
    .then(async (response) => {
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw Object.assign(new Error(data.error ?? 'server'), { code: data.error ?? 'server' });
      return data;
    });
  const el = (tag, attrs = {}, ...kids) => {
    const node = document.createElement(tag);
    for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, value);
    node.append(...kids);
    return node;
  };
  let serial = 0;
  /** A label and the field it names. */
  const labelled = (text, control) => {
    control.id = `lp-event-${++serial}`;
    return [el('label', { for: control.id }, text), control];
  };
  const input = (name, attrs = {}) => el('input', { name, ...attrs });
  const honey = () => el('div', { class: 'hp', 'aria-hidden': 'true' }, input('_hp', { tabindex: '-1', autocomplete: 'off' }));
  const note = () => el('p', { class: 'form__status', role: 'status', 'aria-live': 'polite' });
  const show = (target, text, bad) => {
    target.textContent = text;
    target.classList.toggle('is-bad', Boolean(bad));
    target.setAttribute('aria-live', bad ? 'assertive' : 'polite');
  };
  /** Put new words in a box after something a guest did, and move focus to them so a screen reader says them. */
  const settle = (box, ...kids) => {
    box.replaceChildren(...kids);
    const first = box.firstElementChild;
    if (first) {
      first.setAttribute('tabindex', '-1');
      first.focus();
    }
  };
  /** A message that could not load, with a way to try again. */
  const unreachable = (again) => {
    const retry = el('button', { class: 'btn btn--ghost', type: 'button' }, say('Try again'));
    retry.addEventListener('click', again);
    return el('div', { class: 'empty', role: 'alert' }, el('p', {}, say('Something went wrong. Please try again in a moment.')), retry);
  };
  /** The address that holds a waiting list, from the address of the section it belongs to. */
  const waitUrl = (base) => base.replace(/\/(b|rsvp|tix)\/([^/]+)$/, (m, kind, id) => `/wait/${{ b: 'booking', rsvp: 'rsvp', tix: 'tickets' }[kind]}/${id}`);
  /** "Tell me if a place opens": a short form for a full time, a full event or a sold-out ticket. */
  const waitForm = (base, item, { quantity = 1, name = '', email = '', before = [] } = {}) => {
    const status = note();
    const form = el('form', { class: 'form wait' });
    form.append(el('h3', { class: 'wait__title' }, say('Join the waiting list')), ...before, ...labelled(say('Your name'), input('name', { autocomplete: 'name', required: '', value: name })), ...labelled(say('Your email'), input('email', { type: 'email', autocomplete: 'email', required: '', value: email })), honey(), el('button', { class: 'btn', type: 'submit' }, say('Tell me if a place opens')), status);
    submitting(form, async () => {
      await ask(waitUrl(base), { item: typeof item === 'function' ? item(form) : item, quantity, name: form.elements.name.value.trim(), email: form.elements.email.value.trim(), _hp: form.elements._hp.value })
        .catch((error) => { throw new Error(fail(error)); });
      settle(form, el('p', {}, say('Thank you. We will email you if a place opens up.')));
    }, status);
    return form;
  };
  /** A calendar file for a booking, as a link that needs no server. Times are the clock on the wall where the guest goes. */
  const calendarLink = (what, day, time, minutes) => {
    const clean = (text) => String(text).replace(/[\\;,]/g, '\\$&').replace(/\r?\n/g, '\\n');
    const stamp = (ms) => new Date(ms).toISOString().replace(/[-:]|\.\d+/g, '').slice(0, 15);
    const start = Date.parse(`${day}T${time}:00Z`);
    const file = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Lightpost//Booking//EN', 'BEGIN:VEVENT', `UID:${day}-${time.replace(':', '')}-${window.location.hostname}@lightpost`, `DTSTAMP:${stamp(Date.now())}Z`, `DTSTART:${stamp(start)}`, `DTEND:${stamp(start + (minutes || 60) * 60000)}`, `SUMMARY:${clean(what)}`, 'END:VEVENT', 'END:VCALENDAR', ''].join('\r\n');
    return el('a', { class: 'btn btn--ghost', href: `data:text/calendar;charset=utf-8,${encodeURIComponent(file)}`, download: 'booking.ics' }, say('Add to calendar'));
  };
  const hash = (name) => new RegExp(`(?:^|[#&])${name}=([\\w-]{43})`).exec(window.location.hash)?.[1];
  const pageLink = (name, token) => `${window.location.origin}${window.location.pathname}#${name}=${token}`;
  const linkBox = (text, address) => {
    // The sentence above the link is the link's name for a screen reader.
    const note = el('p', { class: 'fineprint', id: `lp-event-${++serial}` }, text);
    const box = el('input', { class: 'help__link', readonly: '', value: address, 'aria-labelledby': note.id });
    box.addEventListener('focus', () => box.select());
    return [note, box];
  };
  const fail = (error, words = {}) => say(words[error.code] ?? (error.code === 'rate_limited' ? 'Too many tries. Please wait a little and try again.' : 'Something went wrong. Please try again in a moment.'));
  const option = (value, text, disabled = false) => {
    const o = el('option', { value }, text);
    o.disabled = disabled;
    return o;
  };
  const plain = (value, options) => new window.Intl.DateTimeFormat(lang, { timeZone: 'UTC', ...options }).format(value);
  const clock = (text) => plain(Date.UTC(1970, 0, 1, Number(text.slice(0, 2)), Number(text.slice(3))), { timeStyle: 'short' });
  const submitting = (form, work, status) => form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const button = form.querySelector('button[type=submit]');
    // A browser takes focus away from a button that is switched off; give it back when it is on again.
    const hadFocus = document.activeElement === button;
    button.disabled = true;
    show(status, say('Sending…'));
    try {
      await work();
    } catch (error) {
      show(status, error.message, true);
    }
    button.disabled = false;
    if (hadFocus && button.isConnected && (!document.activeElement || document.activeElement === document.body)) button.focus();
  });

  // ---- booking ----
  for (const box of document.querySelectorAll('[data-lp-book]')) {
    const base = box.dataset.lpBook;
    const words = { unavailable: 'Sorry, that time was just taken. Please pick another.' };
    // Links from before the manage page was added still say "cancel".
    const holding = hash('manage') ?? hash('cancel');
    const finish = (...kids) => box.replaceChildren(...kids);
    const when = (day, time) => `${plain(Date.parse(`${day}T00:00:00Z`), { dateStyle: 'full' })}, ${clock(time)}`;
    /** A booking a guest holds: what it is, and what they can do to it. */
    const manage = (mine, headline) => {
      const status = note();
      const go = el('button', { class: 'btn btn--ghost', type: 'button' }, say('Cancel this booking'));
      go.addEventListener('click', async () => {
        go.disabled = true;
        try {
          await ask(`${base}/cancel`, { token: holding });
          settle(box, el('p', {}, say('Your booking was cancelled.')));
        } catch (error) {
          go.disabled = false;
          show(status, fail(error, { not_found: 'We could not find that booking.' }), true);
        }
      });
      const change = el('button', { class: 'btn btn--ghost', type: 'button' }, say('Change the time'));
      change.addEventListener('click', () => ask(`${base}?days=28`).then((data) => choose(data, mine), () => show(status, fail({}), true)));
      const room = mine.resource ? ` · ${mine.resource}` : '';
      settle(box, el('p', { class: 'book__chosen' }, `${headline ? `${headline} ` : ''}${when(mine.day, mine.time)}${room}`), el('p', { class: 'actions' }, calendarLink(mine.title || window.document.title, mine.day, mine.time, mine.slot), change, go), status);
    };
    const choose = (data, mine) => {
      const open = data.days.filter((d) => d.slots.length);
      if (!open.length) return finish(el('p', { class: 'empty' }, say('There are no free times in the coming weeks.')));
      const days = el('div', { class: 'book__days', role: 'group', 'aria-label': say('Choose a day') });
      const times = el('div', { class: 'book__times', role: 'group', 'aria-label': say('Choose a time') });
      let form = el('form', { hidden: '' });
      const pressed = (group, button) => {
        for (const b of group.children) b.setAttribute('aria-pressed', String(b === button));
      };
      const replaceForm = (next) => {
        form.replaceWith(next);
        form = next;
        return next;
      };
      const pick = (day, slot) => {
        const rooms = (slot.rooms ?? []).filter((r) => r.left > 0);
        const status = note();
        const room = rooms.length ? el('select', { name: 'resource', required: '' }, ...rooms.map((r) => option(r.name, r.name))) : null;
        const next = replaceForm(el('form', { class: 'form book__form' }));
        if (mine) {
          // Changing a booking needs nothing but the new time (and room).
          next.append(el('p', { class: 'book__chosen' }, when(day, slot.time)), ...(room ? labelled(say('Room'), room) : []), el('button', { class: 'btn', type: 'submit' }, say('Move my booking here')), status);
          submitting(next, async () => {
            const moved = await ask(`${base}/move`, { token: holding, day, time: slot.time, resource: room ? room.value : '' }).catch((error) => { throw new Error(fail(error, words)); });
            manage({ ...mine, day: moved.day, time: moved.time, resource: moved.resource }, say('Your booking was moved.'));
          }, status);
          return;
        }
        next.append(
          el('p', { class: 'book__chosen' }, when(day, slot.time)),
          ...(room ? labelled(say('Room'), room) : []),
          ...labelled(say('Your name'), input('name', { autocomplete: 'name', required: '' })),
          ...labelled(say('Your email'), input('email', { type: 'email', autocomplete: 'email', required: '' })),
          ...labelled(say('Your phone (optional)'), input('phone', { type: 'tel', autocomplete: 'tel' })),
          ...labelled(say('Anything we should know?'), el('textarea', { name: 'note', rows: '3' })),
          honey(), el('button', { class: 'btn', type: 'submit' }, box.dataset.button), status,
        );
        const control = (name) => next.elements[name];
        submitting(next, async () => {
          const made = await ask(base, { day, time: slot.time, resource: room ? room.value : '', name: control('name').value.trim(), email: control('email').value.trim(), phone: control('phone').value.trim(), note: control('note').value.trim(), _hp: control('_hp').value }).catch((error) => { throw new Error(fail(error, words)); });
          settle(box, el('p', { class: 'form__status' }, box.dataset.edgeSent), calendarLink(data.title || window.document.title, day, slot.time, data.slot), ...linkBox(say('To see, change or cancel it, open this link:'), pageLink('manage', made.token)));
        }, status);
      };
      const showTimes = (day, button) => {
        pressed(days, button);
        replaceForm(el('form', { hidden: '' }));
        times.replaceChildren(...day.slots.map((slot) => {
          const full = slot.left <= 0;
          const b = el('button', { class: `btn btn--ghost${full ? ' is-full' : ''}`, type: 'button', 'aria-pressed': 'false' }, full ? `${clock(slot.time)} · ${say('Full')}` : clock(slot.time));
          b.addEventListener('click', () => {
            pressed(times, b);
            if (!full) return pick(day.day, slot);
            // A full time can still be asked about, but not while changing a booking.
            return replaceForm(mine ? el('p', { class: 'fineprint' }, say('Sorry, that time was just taken. Please pick another.')) : waitForm(base, `${day.day}|${slot.time}`));
          });
          return b;
        }));
      };
      for (const day of open) {
        const b = el('button', { class: 'btn btn--ghost', type: 'button', 'aria-pressed': 'false' }, plain(Date.parse(`${day.day}T00:00:00Z`), { weekday: 'short', month: 'short', day: 'numeric' }));
        b.addEventListener('click', () => showTimes(day, b));
        days.append(b);
      }
      return finish(days, times, form);
    };
    const load = () => {
      finish(el('p', { class: 'empty', 'aria-busy': 'true' }, say('Loading…')));
      if (holding) {
        ask(`${base}/${holding}`).then((mine) => manage(mine), () => finish(el('p', {}, say('We could not find that booking.'))));
      } else {
        ask(`${base}?days=28`).then((data) => choose(data), () => finish(unreachable(load)));
      }
    };
    load();
  }

  // ---- RSVP ----
  for (const form of document.querySelectorAll('form[data-lp-rsvp]')) {
    const status = form.querySelector('.form__status');
    const yes = form.querySelector('[data-yes]');
    const guests = form.elements.guests;
    const people = [...form.querySelectorAll('[data-person]')];
    let queue = null;
    const attending = () => form.elements.attending.value;
    const refresh = () => {
      yes.hidden = attending() === 'no';
      const extra = yes.hidden || !guests ? 0 : Number(guests.value) - 1;
      people.forEach((fieldset, i) => {
        fieldset.hidden = i >= extra;
        fieldset.querySelector('input').required = i < extra;
      });
    };
    form.addEventListener('change', refresh);
    refresh();
    // A guest's personal link opens the form with their answer filled in, to change it.
    const mine = hash('rsvp');
    let links = [];
    if (mine) {
      ask(`${form.dataset.lpRsvp}/${mine}`).then((was) => {
        const fill = (name, value) => { if (form.elements[name]) form.elements[name].value = value ?? ''; };
        fill('name', was.name);
        fill('email', was.email);
        form.elements.email.readOnly = true;
        const radio = form.querySelector(`input[name=attending][value=${was.attending}]`);
        if (radio) radio.checked = true;
        fill('guests', String(Math.max(1, was.party.length)));
        fill('meal', was.party[0]?.meal);
        was.party.slice(1).forEach((p, i) => { fill(`guest${i}`, p.name); fill(`meal${i}`, p.meal); });
        fill('note', was.note);
        refresh();
        // Where the owner has put them, if they have.
        if (was.seat) form.before(el('p', { class: 'book__chosen', role: 'status' }, say('Your seat or table: {0}', was.seat)));
      }, () => show(status, say('We could not find that answer.'), true));
    }
    submitting(form, async () => {
      const mealOf = (name) => (form.elements[name] ? form.elements[name].value : '');
      const party = people.filter((p) => !p.hidden).map((p, i) => ({ name: form.elements[`guest${i}`].value.trim(), meal: mealOf(`meal${i}`) }));
      const made = await ask(mine ? `${form.dataset.lpRsvp}/change` : form.dataset.lpRsvp, { ...(mine && { token: mine }), name: form.elements.name.value.trim(), email: form.elements.email.value.trim(), attending: attending(), meal: yes.hidden ? '' : mealOf('meal'), party: yes.hidden ? [] : party, note: form.elements.note.value.trim(), _hp: form.elements._hp.value })
        .catch((error) => {
          // A full event can still keep a waiting list; the same name and email are carried over.
          if (error.code === 'full' && !queue) {
            queue = waitForm(form.dataset.lpRsvp, '', { name: form.elements.name.value.trim(), email: form.elements.email.value.trim() });
            form.after(queue);
          }
          throw new Error(fail(error, { full: 'Sorry, there is no more room.', closed: 'Sorry, the answers are closed.' }));
        });
      show(status, form.dataset.edgeSent);
      // The first answer from an address comes with a personal link to look at it again.
      if (made.token) {
        links.forEach((node) => node.remove());
        links = linkBox(say('Keep this link to see or change your answer:'), pageLink('rsvp', made.token));
        status.after(...links);
      }
    }, status);
  }

  // ---- tickets ----
  for (const box of document.querySelectorAll('[data-lp-tickets]')) {
    const base = box.dataset.lpTickets;
    const finish = (...kids) => box.replaceChildren(...kids);
    const receipt = (ticket, token) => {
      const words = say('Your ticket code is {0}. Show it at the door.', ticket.code);
      const parts = [el('p', { class: 'tix__code' }, words), el('p', {}, `${ticket.ticket} × ${ticket.quantity}`)];
      // The same code as a picture, for the door's camera.
      const picture = el('div', { class: 'tix__qr' });
      picture.innerHTML = qr(ticket.code, words);
      if (picture.firstChild) parts.push(picture);
      if (ticket.payUrl && /^https:\/\//.test(ticket.payUrl)) parts.push(el('p', {}, el('a', { class: 'btn', href: ticket.payUrl, rel: 'noopener' }, say('Pay now'))));
      // A free or not yet paid ticket can be given back from here (the second press does it); a paid one is the organiser's to cancel.
      const rest = [];
      if (ticket.status === 'unpaid' || ticket.status === 'confirmed') {
        const status = note();
        const give = el('button', { class: 'btn btn--ghost', type: 'button' }, say('Cancel this ticket'));
        let sure = false;
        give.addEventListener('click', async () => {
          if (!sure) {
            sure = true;
            give.textContent = say('Press again to cancel this ticket.');
            return;
          }
          give.disabled = true;
          try {
            await ask(`${base}/cancel`, { token });
            settle(box, el('p', {}, say('Your ticket was cancelled.')));
          } catch (error) {
            sure = false;
            give.disabled = false;
            give.textContent = say('Cancel this ticket');
            show(status, fail(error, { paid: 'This ticket is already paid for. Please ask the organiser to cancel it.' }), true);
          }
        });
        rest.push(el('p', { class: 'actions' }, give), status);
      }
      // Any ticket can be handed to someone else: it gets a new code and link, which are emailed to them, and this link stops working.
      const pass = el('form', { class: 'form', hidden: '' });
      const passStatus = note();
      pass.append(...labelled(say('Their name'), input('name', { autocomplete: 'off', required: '' })), ...labelled(say('Their email'), input('email', { type: 'email', autocomplete: 'off', required: '' })), honey(), el('button', { class: 'btn', type: 'submit' }, say('Send the ticket')), passStatus);
      const hand = el('button', { class: 'btn btn--ghost', type: 'button' }, say('Give this ticket to someone else'));
      hand.addEventListener('click', () => {
        pass.hidden = false;
        hand.hidden = true;
        pass.elements.name.focus();
      });
      submitting(pass, async () => {
        const to = pass.elements.name.value.trim();
        await ask(`${base}/transfer`, { token, name: to, email: pass.elements.email.value.trim(), _hp: pass.elements._hp.value })
          .catch((error) => { throw new Error(fail(error, { used: 'This ticket was already used at the door.' })); });
        settle(box, el('p', {}, say('Your ticket was given to {0}. This link no longer works.', to)));
      }, passStatus);
      rest.push(el('p', { class: 'actions' }, hand), pass);
      settle(box, ...parts, ...linkBox(say('Keep this link to see your ticket again:'), pageLink('ticket', token)), ...rest);
    };
    const token = hash('ticket');
    if (token) {
      ask(`${base}/${token}`).then((ticket) => receipt(ticket, token)).catch(() => finish(el('p', {}, say('We could not find that ticket.'))));
      continue;
    }
    const load = () => ask(base).then((data) => {
      const kind = el('select', { name: 'type', required: '' });
      for (const t of data.types) {
        const gone = t.left === 0;
        kind.append(option(t.key, `${t.name}${t.free ? ` · ${say('Free')}` : t.price ? ` · ${t.price}` : ''}${gone ? ` · ${say('Sold out')}` : t.left === null ? '' : ` · ${say('{0} left', t.left)}`}`, gone));
      }
      const amount = el('select', { name: 'quantity' });
      const status = note();
      const form = el('form', { class: 'form' });
      const fill = () => {
        const t = data.types.find((x) => x.key === kind.value) ?? data.types[0];
        const most = Math.max(1, Math.min(t.perOrder, t.left ?? t.perOrder));
        amount.replaceChildren(...Array.from({ length: most }, (_, i) => option(String(i + 1), String(i + 1))));
      };
      kind.addEventListener('change', fill);
      // Anything sold out can still keep a waiting list.
      const gone = data.types.filter((t) => t.left === 0);
      const queue = () => {
        const pick = el('select', { name: 'which', required: '' }, ...gone.map((t) => option(t.key, t.name)));
        return waitForm(base, (f) => f.elements.which.value, { before: labelled(say('Tickets'), pick) });
      };
      const first = data.types.findIndex((t) => t.left !== 0);
      if (first < 0) return finish(el('p', { class: 'empty' }, say('Sold out')), queue());
      kind.selectedIndex = first;
      fill();
      form.append(...labelled(say('Tickets'), kind), ...labelled(say('How many?'), amount), ...labelled(say('Your name'), input('name', { autocomplete: 'name', required: '' })), ...labelled(say('Your email'), input('email', { type: 'email', autocomplete: 'email', required: '' })), honey(), el('button', { class: 'btn', type: 'submit' }, box.dataset.button), status);
      submitting(form, async () => {
        const made = await ask(base, { type: kind.value, quantity: Number(amount.value), name: form.elements.name.value.trim(), email: form.elements.email.value.trim(), _hp: form.elements._hp.value })
          .catch((error) => { throw new Error(fail(error, { sold_out: 'Sorry, there are not enough tickets left.' })); });
        const type = data.types.find((x) => x.key === kind.value);
        receipt({ code: made.code, payUrl: made.payUrl, status: made.status, ticket: type.name, quantity: Number(amount.value) }, made.token);
      }, status);
      return finish(...(gone.length ? [form, queue()] : [form]));
    }).catch(() => finish(unreachable(load)));
    load();
  }

  // ---- gift registry ----
  for (const list of document.querySelectorAll('[data-lp-registry]')) {
    const base = list.dataset.lpRegistry;
    const storeKey = `lightpost-gift-${list.dataset.id}`;
    const mine = () => {
      try {
        return JSON.parse(window.localStorage.getItem(storeKey) ?? '{}');
      } catch {
        return {};
      }
    };
    const keep = (item, claim) => {
      try {
        const all = mine();
        all[item] = claim;
        window.localStorage.setItem(storeKey, JSON.stringify(all));
      } catch { /* the choice is simply not remembered on this device */ }
    };
    // `landOn` names the gift the visitor just acted on: what they pressed is gone once the list is
    // drawn again, so focus goes to that gift's status line rather than to the top of the page.
    const load = (landOn) => ask(base).then((data) => {
      for (const gift of list.querySelectorAll('[data-gift]')) {
        const item = data.items.find((i) => i.key === gift.dataset.gift);
        const state = gift.querySelector('.gift__state');
        if (!item) continue;
        const chosen = item.reserved + item.purchased;
        const label = item.group ? (item.pledged > 0 ? say('{0} chipping in', item.pledged) : say('Available')) : item.left > 0 ? (item.wanted > 1 ? say('{0} of {1} chosen', chosen, item.wanted) : say('Available')) : item.purchased >= item.wanted ? say('Bought') : say('Reserved');
        const status = note();
        const named = gift.querySelector('.gift__name')?.textContent ?? '';
        const act = (text, work) => {
          const b = el('button', { class: 'btn btn--ghost', type: 'button', 'aria-label': `${text}: ${named}` }, text);
          b.addEventListener('click', async () => {
            b.disabled = true;
            try {
              await work();
              await load(item.key);
            } catch (error) {
              b.disabled = false;
              show(status, fail(error, { taken: 'Sorry, someone just chose that gift.' }), true);
            }
          });
          return b;
        };
        const claim = mine()[item.key];
        const buttons = [];
        if (claim) {
          if (claim.kind === 'reserved') buttons.push(act(say('Mark as bought'), async () => { await ask(`${base}/change`, { token: claim.token, kind: 'purchased' }); keep(item.key, { ...claim, kind: 'purchased' }); }));
          buttons.push(act(say('Give it back'), async () => { await ask(`${base}/change`, { token: claim.token, kind: 'released' }); keep(item.key, null); }));
        } else if (item.left > 0) {
          for (const [kind, text] of item.group ? [['pledged', say('I will chip in')]] : [['reserved', say('Reserve this gift')], ['purchased', say('I bought this gift')]]) {
            const b = el('button', { class: 'btn btn--ghost', type: 'button', 'aria-label': `${text}: ${named}` }, text);
            b.addEventListener('click', () => {
              const form = el('form', { class: 'form gift__form' });
              const many = el('select', { name: 'quantity' }, ...Array.from({ length: item.left }, (_, i) => option(String(i + 1), String(i + 1))));
              form.append(...labelled(say('Your name'), input('name', { autocomplete: 'name', required: '' })), ...labelled(say('Your email'), input('email', { type: 'email', autocomplete: 'email', required: '' })), ...(item.left > 1 ? labelled(say('How many?'), many) : []), ...(item.group ? labelled(say('What you will give (optional)'), input('amount')) : []), honey(), el('button', { class: 'btn', type: 'submit' }, say('Confirm')), status);
              submitting(form, async () => {
                const made = await ask(`${base}/item/${item.key}`, { kind, quantity: Number(many.value || 1), name: form.elements.name.value.trim(), email: form.elements.email.value.trim(), ...(item.group && { note: form.elements.amount.value.trim() }), _hp: form.elements._hp.value })
                  .catch((error) => { throw new Error(fail(error, { taken: 'Sorry, someone just chose that gift.' })); });
                keep(item.key, { token: made.token, kind });
                await load(item.key);
              }, status);
              state.replaceChildren(form);
              // The button that opened the form is gone, so the visitor starts in the form.
              form.elements.name.focus();
            });
            buttons.push(b);
          }
        }
        state.replaceChildren(el('p', { class: 'gift__status' }, label), ...buttons, status);
      }
      const landing = landOn && [...list.querySelectorAll('[data-gift]')].find((g) => g.dataset.gift === landOn)?.querySelector('.gift__status');
      if (landing) {
        landing.setAttribute('tabindex', '-1');
        landing.focus();
      }
    });
    const trouble = unreachable(() => load().then(() => trouble.remove()).catch(() => {}));
    load().catch(() => list.before(trouble));
  }
}
