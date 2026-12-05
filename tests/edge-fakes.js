// A fake D1 for the edge Worker: one JavaScript function for each statement the Worker
// runs (keyed on its exact text), over plain in-memory tables. The same scenarios also
// run against real SQLite when this Node has it (see edge.test.js).

import { MIGRATIONS, MIGRATION_DONE, MIGRATION_TABLE } from '../edge/migrations.js';
import { SQL } from '../edge/worker.js';

export function fakeD1() {
  const t = { rate: new Map(), forms: [], subs: new Map(), seen: new Set(), daily: new Map(), recent: [], tickets: [], messages: [], play: [], tally: new Map(), playId: 0 };
  const done = (extra = {}) => ({ changes: 0, last_row_id: 0, ...extra });
  const removeWhere = (array, test) => {
    const before = array.length;
    array.splice(0, array.length, ...array.filter((x) => !test(x)));
    return done({ changes: before - array.length });
  };
  const handlers = {
    [SQL.RATE_PRUNE]: ([w]) => { for (const [k, v] of t.rate) if (v.window < w) t.rate.delete(k); return done(); },
    [SQL.RATE_HIT]: ([key, window]) => {
      const row = t.rate.get(key);
      t.rate.set(key, { window, count: row && row.window === window ? row.count + 1 : 1 });
      return done({ changes: 1 });
    },
    [SQL.RATE_GET]: ([key]) => ({ results: [{ count: t.rate.get(key).count }] }),
    [SQL.FORM_ADD]: ([form_id, fields, at]) => { t.forms.push({ id: t.forms.length + 1, form_id, fields, at, forwarded: 0 }); return done({ changes: 1, last_row_id: t.forms.length }); },
    [SQL.FORM_FORWARDED]: ([id]) => { t.forms.find((f) => f.id === id).forwarded = 1; return done({ changes: 1 }); },
    [SQL.FORM_LIST]: ([, form, n]) => ({ results: t.forms.filter((f) => !form || f.form_id === form).sort((a, b) => b.id - a.id).slice(0, n) }),
    [SQL.CHECK_MIGRATIONS]: () => ({ results: MIGRATIONS.map((m) => ({ name: m.name })) }),
    [SQL.CHECK_TABLES]: () => ({ results: ['forms', 'subscribers', 'tickets', 'daily'].map((name) => ({ name })) }),
    [SQL.PLAY_EXPIRE]: ([cutoff]) => removeWhere(t.play, (e) => e.kind !== 'poll' && e.at < cutoff),
    // The members' tables exist only in the real database; the fake has nothing there to tidy.
    [SQL.MEMBER_LOG_EXPIRE]: () => done(),
    [SQL.SESSIONS_EXPIRE]: () => done(),
    [SQL.LOGINS_EXPIRE]: () => done(),
    [SQL.FORM_EXPIRE]: ([cutoff]) => removeWhere(t.forms, (f) => f.at < cutoff),
    [SQL.MESSAGES_EXPIRE]: ([cutoff]) => removeWhere(t.messages, (m) => t.tickets.some((x) => x.id === m.ticket && x.status === 'closed' && x.updated < cutoff)),
    [SQL.TICKETS_EXPIRE]: ([cutoff]) => removeWhere(t.tickets, (x) => x.status === 'closed' && x.updated < cutoff),
    [SQL.FORM_DELETE]: ([id]) => removeWhere(t.forms, (f) => f.id === id),
    [SQL.SUB_ADD]: ([email, name, consent, consent_at, source]) => {
      if (t.subs.has(email)) return done();
      t.subs.set(email, { email, name, consent, consent_at, source, status: 'pending' });
      return done({ changes: 1 });
    },
    [SQL.SUB_GET]: ([email]) => ({ results: t.subs.has(email) ? [{ status: t.subs.get(email).status }] : [] }),
    [SQL.SUB_STATUS]: ([status, email]) => { t.subs.get(email).status = status; return done({ changes: 1 }); },
    [SQL.SUB_LIST]: ([n]) => ({ results: [...t.subs.values()].sort((a, b) => b.consent_at - a.consent_at).slice(0, n) }),
    [SQL.SUB_DELETE]: ([email]) => done({ changes: t.subs.delete(email) ? 1 : 0 }),
    [SQL.SEEN_ADD]: (args) => {
      const key = args.join('|');
      if (t.seen.has(key)) return done();
      t.seen.add(key);
      return done({ changes: 1 });
    },
    [SQL.SEEN_PRUNE]: ([day]) => { for (const k of t.seen) if (k.split('|')[0] < day) t.seen.delete(k); return done(); },
    [SQL.DAILY_HIT]: ([day, kind, key, visitors]) => {
      const id = `${day}|${kind}|${key}`;
      const row = t.daily.get(id) ?? { day, kind, key, views: 0, visitors: 0 };
      t.daily.set(id, { ...row, views: row.views + 1, visitors: row.visitors + visitors });
      return done({ changes: 1 });
    },
    [SQL.DAILY_SINCE]: ([day]) => ({ results: [...t.daily.values()].filter((r) => r.day >= day) }),
    [SQL.RECENT_ADD]: ([at, visitor, path]) => { t.recent.push({ at, visitor, path }); return done({ changes: 1 }); },
    [SQL.RECENT_PRUNE]: ([at]) => removeWhere(t.recent, (r) => r.at < at),
    [SQL.LIVE_COUNT]: ([at]) => ({ results: [{ n: new Set(t.recent.filter((r) => r.at >= at).map((r) => r.visitor)).size }] }),
    [SQL.TICKET_ADD]: ([token_hash, email, name, subject, at, updated]) => {
      t.tickets.push({ id: t.tickets.length + 1, token_hash, email, name, subject, status: 'open', at, updated });
      return done({ changes: 1, last_row_id: t.tickets.length });
    },
    [SQL.MESSAGE_ADD]: ([ticket, from_owner, body, at]) => { t.messages.push({ id: t.messages.length + 1, ticket, from_owner, body, at }); return done({ changes: 1 }); },
    [SQL.TICKET_BY_TOKEN]: ([hash]) => ({ results: t.tickets.filter((x) => x.token_hash === hash) }),
    [SQL.TICKET_BY_ID]: ([id]) => ({ results: t.tickets.filter((x) => x.id === id) }),
    [SQL.TICKET_MESSAGES]: ([id]) => ({ results: t.messages.filter((m) => m.ticket === id) }),
    [SQL.TICKET_LIST]: ([, status, n]) => ({
      results: t.tickets.filter((x) => status === 'all' || x.status === status).sort((a, b) => b.updated - a.updated).slice(0, n).map((x) => {
        const mine = t.messages.filter((m) => m.ticket === x.id);
        return { ...x, messages: mine.length, last_owner: mine.at(-1)?.from_owner };
      }),
    }),
    [SQL.PLAY_ADD]: ([play_id, kind, voter, answers, score, max, result, at]) => {
      if (kind === 'poll' && t.play.some((e) => e.kind === 'poll' && e.play_id === play_id && e.voter === voter)) return done();
      t.play.push({ id: ++t.playId, play_id, kind, voter, answers, score, max, result, at });
      return done({ changes: 1, last_row_id: t.playId });
    },
    [SQL.PLAY_TALLY]: ([play, choice]) => { t.tally.set(`${play}|${choice}`, (t.tally.get(`${play}|${choice}`) ?? 0) + 1); return done({ changes: 1 }); },
    [SQL.PLAY_TALLY_DOWN]: ([play, choice]) => { t.tally.set(`${play}|${choice}`, Math.max(0, (t.tally.get(`${play}|${choice}`) ?? 0) - 1)); return done({ changes: 1 }); },
    [SQL.PLAY_TALLY_GET]: ([play]) => ({ results: [...t.tally].filter(([k]) => k.startsWith(`${play}|`)).map(([k, n]) => ({ choice: k.split('|')[1], n })) }),
    [SQL.PLAY_TALLY_CLEAR]: ([play]) => { for (const k of t.tally.keys()) if (k.startsWith(`${play}|`)) t.tally.delete(k); return done(); },
    [SQL.PLAY_TOTAL]: ([play]) => ({ results: [{ n: t.play.filter((e) => e.play_id === play && e.kind === 'poll').length }] }),
    [SQL.PLAY_LIST]: ([play, n]) => ({ results: t.play.filter((e) => e.play_id === play).sort((a, b) => b.id - a.id).slice(0, n) }),
    [SQL.PLAY_TOP]: ([play]) => ({
      results: t.play.filter((e) => e.play_id === play && e.kind === 'quiz' && e.score !== null && JSON.parse(e.answers).nick)
        .sort((a, b) => b.score - a.score || a.id - b.id).slice(0, 10).map((e) => ({ nick: JSON.parse(e.answers).nick, score: e.score, max: e.max })),
    }),
    [SQL.PLAY_COUNT]: ([play]) => ({ results: [{ n: t.play.filter((e) => e.play_id === play).length }] }),
    [SQL.PLAY_SUMMARY]: () => {
      const groups = new Map();
      for (const e of t.play) {
        const g = groups.get(`${e.play_id}|${e.kind}`) ?? { play_id: e.play_id, kind: e.kind, total: 0, last: 0 };
        groups.set(`${e.play_id}|${e.kind}`, { ...g, total: g.total + 1, last: Math.max(g.last, e.at) });
      }
      return { results: [...groups.values()].sort((a, b) => b.last - a.last) };
    },
    [SQL.PLAY_GET]: ([id, play]) => ({ results: t.play.filter((e) => e.id === id && e.play_id === play) }),
    [SQL.PLAY_DELETE]: ([id, play]) => removeWhere(t.play, (e) => e.id === id && e.play_id === play),
    [SQL.PLAY_NICK_CLEAR]: ([id, play]) => {
      const e = t.play.find((x) => x.id === id && x.play_id === play);
      const a = JSON.parse(e.answers);
      delete a.nick;
      e.answers = JSON.stringify(a);
      return done({ changes: 1 });
    },
    [SQL.PLAY_BOARD_CLEAR]: ([play]) => {
      let changes = 0;
      for (const e of t.play) {
        const a = JSON.parse(e.answers);
        if (e.play_id === play && e.kind === 'quiz' && a.nick !== undefined) { delete a.nick; e.answers = JSON.stringify(a); changes++; }
      }
      return done({ changes });
    },
    [SQL.PLAY_CLEAR]: ([play]) => removeWhere(t.play, (e) => e.play_id === play),
    [SQL.TICKET_STATUS]: ([status, updated, id]) => { Object.assign(t.tickets.find((x) => x.id === id), { status, updated }); return done({ changes: 1 }); },
  };
  const statement = (sql) => {
    let args = [];
    const execute = () => {
      const handler = handlers[sql];
      if (!handler) throw new Error(`fake D1 does not know: ${sql}`);
      const out = handler(args);
      return { results: out.results ?? [], meta: { changes: out.changes ?? 0, last_row_id: out.last_row_id ?? 0 } };
    };
    const self = {
      bind: (...values) => { args = values; return self; },
      run: async () => execute(),
      first: async () => execute().results[0] ?? null,
      all: async () => execute(),
    };
    return self;
  };
  return { tables: t, prepare: statement, batch: async (statements) => Promise.all(statements.map((s) => s.all())) };
}

/** The same interface over real SQLite (node:sqlite), made from the real migrations. */
export function sqliteD1(DatabaseSync, migrations) {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(MIGRATION_TABLE);
  for (const migration of migrations) {
    for (const sql of migration.statements) sqlite.exec(sql);
    sqlite.prepare(MIGRATION_DONE).run(migration.name);
  }
  const statement = (sql) => {
    let args = [];
    const read = (stmt) => stmt.all(...args);
    const self = {
      bind: (...values) => { args = values; return self; },
      run: async () => {
        const stmt = sqlite.prepare(sql);
        const out = /^(?:\s*select|[^]*\sreturning\s)/i.test(sql) ? { results: read(stmt), meta: { changes: 0, last_row_id: 0 } } : (({ changes, lastInsertRowid }) => ({ results: [], meta: { changes: Number(changes), last_row_id: Number(lastInsertRowid) } }))(stmt.run(...args));
        return out;
      },
      first: async () => (await self.run()).results[0] ?? null,
      all: async () => self.run(),
    };
    return self;
  };
  return { prepare: statement, batch: async (statements) => { const out = []; for (const s of statements) out.push(await s.all()); return out; } };
}
