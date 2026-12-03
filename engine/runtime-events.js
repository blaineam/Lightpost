// The script behind the booking, RSVP, ticket and gift registry sections. It only talks to the
// owner's own edge Worker (see docs/edge-api.md) and sets no cookies. Like the rest of the runtime
// it is serialised into the page, so it must be self-contained.

/** Wires every event section on the page. */
export function initEvents(window) {
  const { document } = window;
  const say = (text, ...values) => (window.lightpostText?.[text] ?? text).replace(/\{(\d)\}/g, (m, i) => values[i] ?? m);
  const lang = document.documentElement.lang || undefined;
  const ask = (url, body) => window.fetch(url, { method: body ? 'POST' : 'GET', ...(body && { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }) })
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
  };
  const hash = (name) => new RegExp(`(?:^|[#&])${name}=([\\w-]{43})`).exec(window.location.hash)?.[1];
  const pageLink = (name, token) => `${window.location.origin}${window.location.pathname}#${name}=${token}`;
  const linkBox = (text, address) => {
    const box = el('input', { class: 'help__link', readonly: '', value: address });
    box.addEventListener('focus', () => box.select());
    return [el('p', { class: 'fineprint' }, text), box];
  };
  const fail = (error, words = {}) => say(words[error.code] ?? 'Something went wrong. Please try again in a moment.');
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
    button.disabled = true;
    show(status, say('Sending…'));
    try {
      await work();
    } catch (error) {
      show(status, error.message, true);
    }
    button.disabled = false;
  });

  // ---- booking ----
  for (const box of document.querySelectorAll('[data-lp-book]')) {
    const base = box.dataset.lpBook;
    const words = { unavailable: 'Sorry, that time was just taken. Please pick another.' };
    const cancelling = hash('cancel');
    const finish = (...kids) => box.replaceChildren(...kids);
    const cancelPage = () => {
      const status = note();
      const go = el('button', { class: 'btn', type: 'button' }, say('Cancel this booking'));
      go.addEventListener('click', async () => {
        go.disabled = true;
        try {
          await ask(`${base}/cancel`, { token: cancelling });
          finish(el('p', {}, say('Your booking was cancelled.')));
        } catch {
          go.disabled = false;
          show(status, say('We could not find that booking.'), true);
        }
      });
      finish(go, status);
    };
    const choose = (data) => {
      const open = data.days.filter((d) => d.slots.some((s) => s.left > 0));
      if (!open.length) return finish(el('p', { class: 'empty' }, say('There are no free times in the coming weeks.')));
      const days = el('div', { class: 'book__days', role: 'group', 'aria-label': say('Choose a day') });
      const times = el('div', { class: 'book__times', role: 'group', 'aria-label': say('Choose a time') });
      let form = el('form', { hidden: '' });
      const pressed = (group, button) => {
        for (const b of group.children) b.setAttribute('aria-pressed', String(b === button));
      };
      const pick = (day, slot) => {
        const rooms = (slot.rooms ?? []).filter((r) => r.left > 0);
        const status = note();
        const room = rooms.length ? el('select', { name: 'resource', required: '' }, ...rooms.map((r) => option(r.name, r.name))) : null;
        const fields = [
          el('p', { class: 'book__chosen' }, `${plain(Date.parse(`${day}T00:00:00Z`), { dateStyle: 'full' })}, ${clock(slot.time)}`),
          ...(room ? labelled(say('Room'), room) : []),
          ...labelled(say('Your name'), input('name', { autocomplete: 'name', required: '' })),
          ...labelled(say('Your email'), input('email', { type: 'email', autocomplete: 'email', required: '' })),
          ...labelled(say('Your phone (optional)'), input('phone', { type: 'tel', autocomplete: 'tel' })),
          ...labelled(say('Anything we should know?'), el('textarea', { name: 'note', rows: '3' })),
          honey(), el('button', { class: 'btn', type: 'submit' }, box.dataset.button), status,
        ];
        const next = el('form', { class: 'form book__form' });
        next.append(...fields);
        form.replaceWith(next);
        form = next;
        const control = (name) => next.elements[name];
        submitting(next, async () => {
          const made = await ask(base, { day, time: slot.time, resource: room ? room.value : '', name: control('name').value.trim(), email: control('email').value.trim(), phone: control('phone').value.trim(), note: control('note').value.trim(), _hp: control('_hp').value }).catch((error) => { throw new Error(fail(error, words)); });
          finish(el('p', { class: 'form__status' }, box.dataset.edgeSent), ...linkBox(say('To cancel, open this link:'), pageLink('cancel', made.token)));
        }, status);
      };
      const showTimes = (day, button) => {
        pressed(days, button);
        form.hidden = true;
        times.replaceChildren(...day.slots.filter((s) => s.left > 0).map((slot) => {
          const b = el('button', { class: 'btn btn--ghost', type: 'button', 'aria-pressed': 'false' }, clock(slot.time));
          b.addEventListener('click', () => {
            pressed(times, b);
            pick(day.day, slot);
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
    if (cancelling) cancelPage();
    else ask(`${base}?days=28`).then(choose).catch(() => finish(el('p', { class: 'empty' }, say('Something went wrong. Please try again in a moment.'))));
  }

  // ---- RSVP ----
  for (const form of document.querySelectorAll('form[data-lp-rsvp]')) {
    const status = form.querySelector('.form__status');
    const yes = form.querySelector('[data-yes]');
    const guests = form.elements.guests;
    const people = [...form.querySelectorAll('[data-person]')];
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
    submitting(form, async () => {
      const mealOf = (name) => (form.elements[name] ? form.elements[name].value : '');
      const party = people.filter((p) => !p.hidden).map((p, i) => ({ name: form.elements[`guest${i}`].value.trim(), meal: mealOf(`meal${i}`) }));
      await ask(form.dataset.lpRsvp, { name: form.elements.name.value.trim(), email: form.elements.email.value.trim(), attending: attending(), meal: yes.hidden ? '' : mealOf('meal'), party: yes.hidden ? [] : party, note: form.elements.note.value.trim(), _hp: form.elements._hp.value })
        .catch((error) => { throw new Error(fail(error, { full: 'Sorry, there is no more room.', closed: 'Sorry, the answers are closed.' })); });
      show(status, form.dataset.edgeSent);
    }, status);
  }

  // ---- tickets ----
  for (const box of document.querySelectorAll('[data-lp-tickets]')) {
    const base = box.dataset.lpTickets;
    const finish = (...kids) => box.replaceChildren(...kids);
    const receipt = (ticket, token) => {
      const parts = [el('p', { class: 'tix__code' }, say('Your ticket code is {0}. Show it at the door.', ticket.code)), el('p', {}, `${ticket.ticket} × ${ticket.quantity}`)];
      if (ticket.payUrl && /^https:\/\//.test(ticket.payUrl)) parts.push(el('p', {}, el('a', { class: 'btn', href: ticket.payUrl, rel: 'noopener' }, say('Pay now'))));
      finish(...parts, ...linkBox(say('Keep this link to see your ticket again:'), pageLink('ticket', token)));
    };
    const token = hash('ticket');
    if (token) {
      ask(`${base}/${token}`).then((ticket) => receipt(ticket, token)).catch(() => finish(el('p', {}, say('We could not find that ticket.'))));
      continue;
    }
    ask(base).then((data) => {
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
      const first = data.types.findIndex((t) => t.left !== 0);
      if (first < 0) return finish(el('p', { class: 'empty' }, say('Sold out')));
      kind.selectedIndex = first;
      fill();
      form.append(...labelled(say('Tickets'), kind), ...labelled(say('How many?'), amount), ...labelled(say('Your name'), input('name', { autocomplete: 'name', required: '' })), ...labelled(say('Your email'), input('email', { type: 'email', autocomplete: 'email', required: '' })), honey(), el('button', { class: 'btn', type: 'submit' }, box.dataset.button), status);
      submitting(form, async () => {
        const made = await ask(base, { type: kind.value, quantity: Number(amount.value), name: form.elements.name.value.trim(), email: form.elements.email.value.trim(), _hp: form.elements._hp.value })
          .catch((error) => { throw new Error(fail(error, { sold_out: 'Sorry, there are not enough tickets left.' })); });
        const type = data.types.find((x) => x.key === kind.value);
        receipt({ code: made.code, payUrl: made.payUrl, ticket: type.name, quantity: Number(amount.value) }, made.token);
      }, status);
      return finish(form);
    }).catch(() => finish(el('p', { class: 'empty' }, say('Something went wrong. Please try again in a moment.'))));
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
    const load = () => ask(base).then((data) => {
      for (const gift of list.querySelectorAll('[data-gift]')) {
        const item = data.items.find((i) => i.key === gift.dataset.gift);
        const state = gift.querySelector('.gift__state');
        if (!item) continue;
        const chosen = item.reserved + item.purchased;
        const label = item.left > 0 ? (item.wanted > 1 ? say('{0} of {1} chosen', chosen, item.wanted) : say('Available')) : item.purchased >= item.wanted ? say('Bought') : say('Reserved');
        const status = note();
        const act = (text, work) => {
          const b = el('button', { class: 'btn btn--ghost', type: 'button' }, text);
          b.addEventListener('click', async () => {
            b.disabled = true;
            try {
              await work();
              await load();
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
          for (const [kind, text] of [['reserved', say('Reserve this gift')], ['purchased', say('I bought this gift')]]) {
            const b = el('button', { class: 'btn btn--ghost', type: 'button' }, text);
            b.addEventListener('click', () => {
              const form = el('form', { class: 'form gift__form' });
              const many = el('select', { name: 'quantity' }, ...Array.from({ length: item.left }, (_, i) => option(String(i + 1), String(i + 1))));
              form.append(...labelled(say('Your name'), input('name', { autocomplete: 'name', required: '' })), ...labelled(say('Your email'), input('email', { type: 'email', autocomplete: 'email', required: '' })), ...(item.left > 1 ? labelled(say('How many?'), many) : []), honey(), el('button', { class: 'btn', type: 'submit' }, say('Confirm')), status);
              submitting(form, async () => {
                const made = await ask(`${base}/item/${item.key}`, { kind, quantity: Number(many.value || 1), name: form.elements.name.value.trim(), email: form.elements.email.value.trim(), _hp: form.elements._hp.value })
                  .catch((error) => { throw new Error(fail(error, { taken: 'Sorry, someone just chose that gift.' })); });
                keep(item.key, { token: made.token, kind });
                await load();
              }, status);
              state.replaceChildren(form);
            });
            buttons.push(b);
          }
        }
        state.replaceChildren(el('p', { class: 'gift__status' }, label), ...buttons, status);
      }
    });
    load().catch(() => {});
  }
}
