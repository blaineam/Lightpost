// The markup of the five event sections (events, booking, rsvp, eventtickets, registry). The pages
// only carry the shell and the facts the owner typed; the counting and the live "what is left"
// come from the owner's own edge Worker, through engine/runtime-events.js.

import { clockOf, count, edgeKey, eventIcs, giftKeys, icsHref, isDay, parseHours, upcoming } from './events.js';
import { esc, plainText, cleanUrl, slugify } from './safe.js';

const time = (language, clock) => {
  const [hour, minute] = clock.split(':').map(Number);
  return new Intl.DateTimeFormat(language, { timeStyle: 'short', timeZone: 'UTC' }).format(Date.UTC(1970, 0, 1, hour, minute));
};
const day = (language, value, options) => new Intl.DateTimeFormat(language, { ...options, timeZone: 'UTC' }).format(new Date(`${value}T00:00:00Z`));

/** The sections that use the edge but have no server address yet: nothing for visitors, a hint for the owner. */
const waiting = (h, cls) => (h.ctx.editing
  ? { cls, html: '<div class="wrap wrap--narrow"><p class="empty">Set up your Lightpost server in the Grow tab, then send your setup from the Events panel. Until then, visitors will not see this section.</p></div>' }
  : { cls, html: '' });

const spot = (h, s, route) => `${h.edge.url}/${route}/${esc(edgeKey(s.id))}`;
const sent = (h, text) => ` data-edge-sent="${esc(h.t(text))}"`;
const hp = (h, id) => `<div class="hp" aria-hidden="true"><label for="${id('company')}">${esc(h.t('Leave empty'))}</label><input id="${id('company')}" name="_hp" tabindex="-1" autocomplete="off"></div>`;
const status = '<p class="form__status" role="status" aria-live="polite"></p>';

export function eventSections({ sectionHead }) {
  return {
    events(h, s) {
      const language = h.site.meta.language;
      const today = h.ctx.today ?? new Date().toISOString().slice(0, 10);
      const shown = h.ctx.editing ? s.items.filter((e) => isDay(e.date)) : upcoming(s.items, { today, past: s.showPast });
      const items = shown.map((e) => {
        const start = clockOf(e.time);
        const end = clockOf(e.endTime);
        const when = start ? `${time(language, start)}${end && end > start ? ` – ${time(language, end)}` : ''}` : '';
        const place = [e.place, e.address].filter(Boolean).join(', ');
        const ics = s.calendar ? `<a class="btn btn--ghost" href="${icsHref(eventIcs(e, { uid: `${s.id}-${slugify(e.title, 'event')}-${e.date}` }))}" download="${esc(slugify(e.title, 'event'))}.ics">${esc(h.t('Add to calendar'))}</a>` : '';
        const more = cleanUrl(e.href) ? `<a class="textlink" href="${esc(cleanUrl(e.href))}">${esc(h.t('More information'))}</a>` : '';
        return `<li class="event" data-reveal><time class="event__date" datetime="${e.date}"><b>${esc(day(language, e.date, { day: 'numeric' }))}</b><span>${esc(day(language, e.date, { month: 'short' }))}</span></time><div class="event__body"><h3 class="event__title">${esc(plainText(e.title))}</h3><p class="event__when">${esc(day(language, e.date, { dateStyle: 'full' }))}${when ? ` · ${esc(when)}` : ''}</p>${place ? `<p class="event__place">${esc(place)}</p>` : ''}${e.text ? `<p class="event__text">${esc(plainText(e.text))}</p>` : ''}${ics || more ? `<p class="actions">${ics}${more}</p>` : ''}</div></li>`;
      }).join('');
      const body = items ? `<ul class="events">${items}</ul>` : h.ctx.editing ? '<p class="empty">Add an event with a date such as 2027-06-14.</p>' : '';
      return { cls: 'events-list', html: `<div class="wrap wrap--narrow">${sectionHead(h, s)}${body}</div>` };
    },

    booking(h, s) {
      if (!h.edge.url) return waiting(h, 'booking');
      h.edge.used = true;
      const label = s.buttonLabel || h.t('Book this time');
      const { problems } = parseHours(s.hours);
      const note = h.ctx.editing && (!s.hours.trim() || problems.length) ? '<p class="empty">Type your opening hours, one line for each group of days, such as Mon-Fri 9:00-17:00.</p>' : '';
      return { cls: 'booking', html: `<div class="wrap wrap--narrow">${sectionHead(h, s)}${note}<div class="book" data-lp-book="${spot(h, s, 'b')}" data-edge-sent="${esc(h.t('Thank you. Your booking is confirmed.'))}" data-button="${esc(label)}"><p class="empty book__wait">${esc(h.t('Loading…'))}</p></div></div>` };
    },

    rsvp(h, s) {
      if (!h.edge.url) return waiting(h, 'rsvp');
      h.edge.used = true;
      const id = (name) => `${s.id}-${name}`;
      const max = Math.max(1, count(s.maxGuests, 1));
      const meals = s.meals.split('\n').map((m) => m.trim()).filter(Boolean).slice(0, 12);
      const meal = (name, labelText) => (meals.length ? `<label for="${id(name)}">${esc(labelText)}</label><select id="${id(name)}" name="${name}"><option value="">${esc(h.t('Choose a meal'))}</option>${meals.map((m) => `<option>${esc(m)}</option>`).join('')}</select>` : '');
      const guests = max > 1 ? `<label for="${id('guests')}">${esc(h.t('How many people are coming, including you?'))}</label><select id="${id('guests')}" name="guests">${Array.from({ length: max }, (_, i) => `<option>${i + 1}</option>`).join('')}</select>` : '';
      const others = Array.from({ length: max - 1 }, (_, i) => `<fieldset class="rsvp__guest" data-person hidden><label for="${id(`guest${i}`)}">${esc(h.t('Name of guest {0}', i + 2))}</label><input id="${id(`guest${i}`)}" name="guest${i}" autocomplete="off">${meal(`meal${i}`, h.t('Meal for guest {0}', i + 2))}</fieldset>`).join('');
      const choice = (value, text, checked) => `<label class="consent"><input type="radio" name="attending" value="${value}"${checked ? ' checked' : ''}><span>${esc(h.t(text))}</span></label>`;
      const form = `<form class="form rsvp" data-lp-rsvp="${spot(h, s, 'rsvp')}"${sent(h, 'Thank you. We have your answer.')}><label for="${id('name')}">${esc(h.t('Your name'))}</label><input id="${id('name')}" name="name" autocomplete="name" required><label for="${id('email')}">${esc(h.t('Your email'))}</label><input id="${id('email')}" name="email" type="email" autocomplete="email" required><fieldset class="rsvp__answer"><legend>${esc(h.t('Will you come?'))}</legend>${choice('yes', 'Yes, I will be there', true)}${choice('no', 'No, I cannot come')}${choice('maybe', 'Maybe')}</fieldset><div data-yes>${guests}${meal('meal', h.t('Your meal'))}${others}</div><label for="${id('note')}">${esc(h.t('Anything we should know?'))}</label><textarea id="${id('note')}" name="note" rows="3"></textarea>${hp(h, id)}<button class="btn" type="submit">${esc(s.buttonLabel || h.t('Send my answer'))}</button>${status}<p class="fineprint">${esc(h.t('Answered before? Send this again with the same email to change your answer.'))}</p></form>`;
      return { cls: 'rsvp-section', html: `<div class="wrap wrap--narrow">${sectionHead(h, s)}${form}</div>` };
    },

    eventtickets(h, s) {
      if (!h.edge.url) return waiting(h, 'tickets');
      h.edge.used = true;
      const label = s.buttonLabel || h.t('Get tickets');
      return { cls: 'tickets', html: `<div class="wrap wrap--narrow">${sectionHead(h, s)}<div class="tix" data-lp-tickets="${spot(h, s, 'tix')}" data-button="${esc(label)}"><p class="empty tix__wait">${esc(h.t('Loading…'))}</p></div></div>` };
    },

    registry(h, s) {
      if (!h.edge.url) return waiting(h, 'registry');
      h.edge.used = true;
      // The words of each gift are on the page, so it reads without scripts; the counts are added live.
      const keys = giftKeys(s);
      const gifts = s.items.filter((g) => g.name).map((g, i) => {
        const url = cleanUrl(g.url);
        return `<li class="gift" data-gift="${esc(keys[i])}" data-wanted="${Math.max(1, count(g.wanted, 1))}"><div class="gift__body"><h3 class="gift__name">${esc(plainText(g.name))}</h3>${g.price ? `<p class="gift__price">${esc(g.price)}</p>` : ''}${url.startsWith('https://') ? `<p><a href="${esc(url)}" rel="noopener">${esc(h.t('Where to buy'))}</a></p>` : ''}</div><div class="gift__state"></div></li>`;
      }).join('');
      return { cls: 'registry', html: `<div class="wrap wrap--narrow">${sectionHead(h, s)}<ul class="gifts" data-lp-registry="${spot(h, s, 'gift')}" data-id="${esc(edgeKey(s.id))}"${sent(h, 'Thank you. We have noted it.')}>${gifts}</ul></div>` };
    },
  };
}
