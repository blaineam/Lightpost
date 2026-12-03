// Events, bookings, RSVPs, tickets and the gift registry: what the sections mean, shared by the
// build, the editor and the check-up. The counting itself happens on the owner's own edge Worker
// (edge/worker.js), which is sent a "setup" made from these sections (edgeSetups).

import { plainText, slugify } from './safe.js';

/** Section types that talk to the edge Worker, and the kind of setup each one sends. */
export const EDGE_KINDS = { booking: 'booking', rsvp: 'rsvp', eventtickets: 'tickets', registry: 'registry' };

/** The name the edge knows a section by: letters, digits, - and _ only. */
export const edgeKey = (id) => String(id).replace(/[^A-Za-z0-9_-]/g, '-').slice(0, 40) || 'item';

/** A whole number from text, or the fallback; never below 0. */
export const count = (value, fallback = 0) => {
  const n = Number.parseInt(String(value ?? '').trim(), 10);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
};

const lines = (text) => String(text ?? '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);

/** Stable names for the things in a list: the words, made plain, with a number if two are alike. */
export function keysFor(names, fallback = 'item') {
  const taken = new Set();
  return names.map((name, i) => {
    const base = slugify(name, `${fallback}-${i + 1}`).slice(0, 36);
    let key = base;
    for (let n = 2; taken.has(key); n++) key = `${base}-${n}`;
    taken.add(key);
    return key;
  });
}

// ---- opening hours ---------------------------------------------------------------------

const WEEKDAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

/** "9:00", "9", "5pm" or "17.30" as "HH:MM", or ''. */
export function clockOf(text) {
  const m = /^(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm)?$/i.exec(String(text ?? '').trim());
  if (!m) return '';
  let hour = Number(m[1]);
  const minute = Number(m[2] ?? 0);
  if (m[3]) {
    if (hour < 1 || hour > 12) return '';
    hour = (hour % 12) + (m[3].toLowerCase() === 'pm' ? 12 : 0);
  }
  return hour > 23 || minute > 59 ? '' : `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

const dayNumbers = (text) => {
  const out = [];
  for (const part of text.toLowerCase().split(/[,&]| and /).map((p) => p.trim()).filter(Boolean)) {
    const [from, to = from] = part.split(/\s*[-–]\s*/).map((d) => WEEKDAYS.indexOf(d.slice(0, 3)));
    if (from < 0 || to < 0) return null;
    // A span may wrap past Saturday ("Fri-Mon").
    for (let d = from; ; d = (d + 1) % 7) {
      out.push(d);
      if (d === to) break;
    }
  }
  return out.length ? out : null;
};

/**
 * Opening hours typed one line per group of days, such as "Mon-Fri 9:00-12:00, 13:00-17:00".
 * Answers `{ hours: { 1: [["09:00","12:00"], …] }, problems: [the lines it could not read] }`.
 */
export function parseHours(text) {
  const hours = {};
  const problems = [];
  for (const line of lines(text)) {
    const m = /^([A-Za-z][A-Za-z\s,&–-]*?)\s+(\d.*)$/.exec(line);
    const days = m && dayNumbers(m[1]);
    const ranges = m ? m[2].split(',').map((r) => r.split(/\s*[-–]\s*|\s+to\s+/).map(clockOf)) : [];
    if (!days || !ranges.length || ranges.some((r) => r.length !== 2 || !r[0] || !r[1] || r[0] >= r[1])) {
      problems.push(line);
      continue;
    }
    for (const d of days) hours[d] = [...(hours[d] ?? []), ...ranges].slice(0, 3);
  }
  return { hours, problems };
}

/** Days off typed as dates (2026-12-25), one per line or separated by commas. */
export function parseDays(text) {
  const days = [];
  const problems = [];
  for (const part of String(text ?? '').split(/[\n,;]+/).map((p) => p.trim()).filter(Boolean)) {
    if (isDay(part)) days.push(part);
    else problems.push(part);
  }
  return { days: [...new Set(days)].slice(0, 200), problems };
}

/** A real calendar date as YYYY-MM-DD. */
export function isDay(value) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value ?? ''));
  if (!m) return false;
  const date = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return date.toISOString().slice(0, 10) === value;
}

/** Whether a zone name is one this computer knows (so the editor can warn before the Worker refuses it). */
export function knownZone(zone) {
  try {
    new Intl.DateTimeFormat('en', { timeZone: zone }).format(0);
    return true;
  } catch {
    return false;
  }
}

// ---- events and the calendar file -------------------------------------------------------

/** Events that have a readable date, soonest first; past ones only when asked for. */
const DAY_MS = 86_400_000;
const dayMs = (day) => Date.parse(`${day}T00:00:00Z`);
const dayText = (ms) => new Date(ms).toISOString().slice(0, 10);

/**
 * The dates an event happens on: its own, then (when it repeats every week, every two weeks or every month on the same date)
 * each one after it, up to the day it stops. A month with no such date (the 31st) is skipped. Dates that ended before `from` are
 * not counted, and at most 60 are made, so an event begun years ago still shows its next ones.
 */
export function occurrences(event, from = '') {
  const step = { weekly: 7, biweekly: 14 }[event.repeat];
  if (!isDay(event.date) || (!step && event.repeat !== 'monthly')) return [event];
  const stop = isDay(event.until) ? event.until : '9999-12-31';
  const length = isDay(event.endDate) && event.endDate > event.date ? dayMs(event.endDate) - dayMs(event.date) : 0;
  const first = new Date(dayMs(event.date));
  const made = [];
  for (let n = 0; made.length < 60 && n < 5000; n++) {
    const at = step
      ? dayMs(event.date) + n * step * DAY_MS
      : Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + n, first.getUTCDate());
    const day = dayText(at);
    if (day > stop) break;
    // Adding months to the 31st spills into the next month: that month has no such date.
    if (!step && new Date(at).getUTCDate() !== first.getUTCDate()) continue;
    const end = length ? dayText(at + length) : day;
    if (end >= from) made.push({ ...event, date: day, ...(length && { endDate: end }) });
  }
  return made;
}

export function upcoming(items, { today = new Date().toISOString().slice(0, 10), past = false } = {}) {
  const dated = items.flatMap((e) => occurrences(e, past ? '' : today)).filter((e) => isDay(e.date));
  return dated.filter((e) => past || (e.endDate && isDay(e.endDate) ? e.endDate : e.date) >= today).sort((a, b) => (a.date + (clockOf(a.time) || '')).localeCompare(b.date + (clockOf(b.time) || '')));
}

const escapeText = (value) => String(value ?? '').replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/[,;]/g, '\\$&');
/** Lines longer than 75 bytes are folded, as the calendar format requires. */
const fold = (line) => {
  const out = [];
  let rest = line;
  while (rest.length > 70) {
    out.push(rest.slice(0, 70));
    rest = ` ${rest.slice(70)}`;
  }
  return [...out, rest].join('\r\n');
};
const compact = (day, time = '') => `${day.replaceAll('-', '')}${time ? `T${time.replace(':', '')}00` : ''}`;
const nextDay = (day) => new Date(Date.parse(`${day}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);

/** One event as the text of an .ics calendar file. Times are "floating": the clock time at the place. */
export function eventIcs(event, { uid = '', stamp = new Date().toISOString() } = {}) {
  const start = clockOf(event.time);
  const end = clockOf(event.endTime);
  const when = start
    ? [`DTSTART:${compact(event.date, start)}`, `DTEND:${compact(event.date, end && end > start ? end : start)}`]
    : [`DTSTART;VALUE=DATE:${compact(event.date)}`, `DTEND;VALUE=DATE:${compact(nextDay(event.date))}`];
  const place = [event.place, event.address].filter(Boolean).join(', ');
  return `${[
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Lightpost//Events//EN', 'CALSCALE:GREGORIAN', 'BEGIN:VEVENT',
    `UID:${uid || `${slugify(event.title, 'event')}-${event.date}`}@lightpost`,
    `DTSTAMP:${stamp.replace(/[-:]|\.\d+/g, '')}`,
    ...when,
    fold(`SUMMARY:${escapeText(plainText(event.title))}`),
    ...(place ? [fold(`LOCATION:${escapeText(place)}`)] : []),
    ...(event.text ? [fold(`DESCRIPTION:${escapeText(plainText(event.text))}`)] : []),
    'END:VEVENT', 'END:VCALENDAR',
  ].join('\r\n')}\r\n`;
}

/** The calendar file as a link that downloads it without any server. */
export const icsHref = (ics) => `data:text/calendar;charset=utf-8,${encodeURIComponent(ics)}`;

// ---- what the edge Worker is told ------------------------------------------------------

/** Every section of the site that needs a setup on the edge, as `{ kind, id, section, page }`. */
export function edgeSections(site) {
  const out = [];
  for (const page of site.pages) {
    for (const section of page.sections) {
      if (EDGE_KINDS[section.type] && !section.hidden) out.push({ kind: EDGE_KINDS[section.type], id: edgeKey(section.id), section, page: page.title, slug: page.slug ?? '' });
    }
  }
  return out;
}

const named = (list) => list.filter((x) => x.name);
const mealsOf = (text) => lines(text).slice(0, 12);

/** The setup the edge Worker keeps for one section (see docs/edge-api.md). */
export function edgeSetup({ kind, section: s, slug = '' }, base = '') {
  const title = plainText(s.heading ?? '');
  // Where guests find this section: it lets the server email them a link back (confirmations, reminders).
  const page = /^https:\/\//.test(base) ? `${base}${slug ? `${slug}/` : ''}` : '';
  const date = isDay(String(s.eventDate ?? '').trim()) ? s.eventDate.trim() : '';
  if (kind === 'booking') {
    return {
      title,
      page,
      zone: String(s.zone ?? '').trim() || 'UTC',
      slot: count(s.slot, 30),
      hours: parseHours(s.hours).hours,
      closed: parseDays(s.closed).days,
      resources: lines(s.rooms).slice(0, 20),
      capacity: Math.max(1, count(s.capacity, 1)),
      lead: count(s.lead, 0),
      ahead: Math.max(1, count(s.ahead, 60)),
    };
  }
  if (kind === 'rsvp') {
    return { title, page, date, capacity: count(s.capacity), maxGuests: Math.max(1, count(s.maxGuests, 1)), meals: mealsOf(s.meals), deadline: isDay(String(s.deadline ?? '').trim()) ? s.deadline.trim() : '' };
  }
  if (kind === 'tickets') {
    const keys = typeKeys(s);
    return {
      title,
      page,
      date,
      types: named(s.types).map((t, i) => ({ key: keys[i], name: t.name, price: t.price ?? '', free: t.free === true, limit: count(t.limit), perOrder: Math.min(20, Math.max(1, count(t.perOrder, 10))), payUrl: t.payUrl && /^https:\/\//.test(t.payUrl) ? t.payUrl : '' })),
    };
  }
  const keys = giftKeys(s);
  return { title, items: named(s.items).map((i, n) => ({ key: keys[n], name: i.name, url: i.url && /^https:\/\//.test(i.url) ? i.url : '', price: i.price ?? '', wanted: Math.max(1, count(i.wanted, 1)), group: i.group === true })) };
}

/** What the page's script needs to name a ticket type or gift, matching the setup above. */
export const typeKeys = (s) => keysFor(named(s.types).map((t) => t.name), 'ticket');
export const giftKeys = (s) => keysFor(named(s.items).map((i) => i.name), 'gift');

/** Whether any page has a section that needs the event script on the page. */
export const usesEvents = (site) => site.pages.some((p) => p.sections.some((s) => !s.hidden && ['booking', 'rsvp', 'eventtickets', 'registry'].includes(s.type)));
