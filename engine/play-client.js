// What runs in the visitor's browser for polls, quizzes, surveys, calculators, checklists,
// flashcards and the two games (the markup is engine/play.js). Like runtime.js, each function
// is serialised into the site's one script, so each must be self-contained: no imports and no
// names from outside. Nothing here is needed to read a page; it only makes the pieces work.

/**
 * Work out a formula like "hours * 25 + if(rush, 40, 0)" with the given numbers. No code is run:
 * it reads numbers, names, + - * / % ^, comparisons, brackets and a few functions. Anything it
 * cannot make sense of, or a division by zero, gives NaN.
 */
export function evaluateFormula(source, values) {
  const tokens = String(source).match(/\d+\.?\d*|\.\d+|[A-Za-z_]\w*|<=|>=|==|!=|[-+*/%^(),<>]|\S/g) ?? [];
  let at = 0;
  const functions = {
    min: Math.min, max: Math.max, round: Math.round, floor: Math.floor, ceil: Math.ceil, abs: Math.abs, sqrt: Math.sqrt, pow: Math.pow,
  };
  const peek = () => tokens[at];
  const take = () => tokens[at++];
  const bad = () => { throw new Error('formula'); };
  const expect = (token) => (take() === token ? true : bad());

  const compare = () => {
    let left = sum();
    while (['<', '>', '<=', '>=', '==', '!='].includes(peek())) {
      const op = take();
      const right = sum();
      left = Number({ '<': left < right, '>': left > right, '<=': left <= right, '>=': left >= right, '==': left === right, '!=': left !== right }[op]);
    }
    return left;
  };
  const sum = () => {
    let left = product();
    while (peek() === '+' || peek() === '-') left = take() === '+' ? left + product() : left - product();
    return left;
  };
  const product = () => {
    let left = unary();
    while (peek() === '*' || peek() === '/' || peek() === '%') {
      const op = take();
      const right = unary();
      if (op !== '*' && right === 0) bad();
      left = op === '*' ? left * right : op === '/' ? left / right : left % right;
    }
    return left;
  };
  const power = () => {
    const base = atom();
    return peek() === '^' ? (take(), base ** unary()) : base;
  };
  const unary = () => (peek() === '-' ? (take(), -unary()) : peek() === '+' ? (take(), unary()) : power());
  const atom = () => {
    const token = take();
    if (token === undefined) return bad();
    if (/^[\d.]/.test(token)) return Number(token);
    if (token === '(') {
      const inner = compare();
      expect(')');
      return inner;
    }
    if (!/^[A-Za-z_]/.test(token)) return bad();
    if (peek() !== '(') return Object.hasOwn(values, token) ? Number(values[token]) : bad();
    take();
    const args = [];
    if (peek() !== ')') {
      do args.push(compare()); while (peek() === ',' && take());
    }
    expect(')');
    if (token === 'if') return args.length === 3 ? (args[0] ? args[1] : args[2]) : bad();
    return Object.hasOwn(functions, token) && args.length ? functions[token](...args) : bad();
  };

  try {
    const answer = compare();
    return at === tokens.length && Number.isFinite(answer) ? answer : NaN;
  } catch {
    return NaN;
  }
}

/** Start every poll, quiz, survey, calculator, checklist, flashcard set and game on the page. */
export function initPlay(window) {
  const { document } = window;
  const lang = document.documentElement.lang || undefined;

  const make = (tag, cls, words, attrs) => {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (words !== undefined) el.textContent = words;
    for (const [name, value] of Object.entries(attrs ?? {})) el.setAttribute(name, value);
    return el;
  };
  const fmt = (cfg, words, ...values) => (cfg.ui[words] ?? words).replace(/\{(\d)\}/g, (m, i) => values[i] ?? m);
  const store = {
    get(key) {
      try { return window.localStorage.getItem(key); } catch { return null; }
    },
    set(key, value) {
      try { window.localStorage.setItem(key, value); } catch { /* it is simply not remembered */ }
    },
  };
  const voter = () => {
    let id = store.get('lightpost-voter');
    if (!id) {
      id = [...window.crypto.getRandomValues(new Uint8Array(12))].map((b) => b.toString(16).padStart(2, '0')).join('');
      store.set('lightpost-voter', id);
    }
    return id;
  };
  const tell = (app, words) => { app.querySelector('.play__live').textContent = words; };
  const shuffled = (list) => {
    const out = [...list];
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  };

  /** Keep a result on the owner's server, when there is one. Answers whether it was kept. */
  const record = (app, cfg, payload) => {
    if (!cfg.edge) return Promise.resolve({ ok: false, data: {} });
    const trap = app.querySelector('[name=_hp]');
    return window.fetch(cfg.edge, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ kind: cfg.kind, voter: voter(), ...payload, _hp: trap ? trap.value : '' }) })
      .then(async (response) => ({ ok: response.ok, data: await response.json().catch(() => ({})) }))
      .catch(() => ({ ok: false, data: {} }));
  };

  const share = (app, cfg, words) => {
    const url = window.location.href.split('#')[0];
    const nav = window.navigator;
    if (nav.share) return nav.share({ text: words, url }).catch(() => {});
    return (nav.clipboard ? nav.clipboard.writeText(`${words} ${url}`) : Promise.reject(new Error('no clipboard'))).then(() => tell(app, cfg.ui['Copied to your clipboard.'] ?? 'Copied to your clipboard.'), () => {});
  };

  /** A picture of a result to keep or post: a plain card (SVG), saved from the page with nothing sent anywhere. */
  const picture = (app, cfg) => {
    const esc = (t) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
    const lines = [];
    let line = '';
    for (const word of String(app.dataset.shareText).split(/\s+/)) {
      if (line && (line + ' ' + word).length > 26) { lines.push(line); line = word; } else line = line ? `${line} ${word}` : word;
    }
    lines.push(line);
    const shown = lines.slice(0, 6);
    const text = shown.map((t, i) => `<text x="80" y="${230 + i * 84}" font-size="64" font-weight="700" fill="#ffffff">${esc(t)}</text>`).join('');
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630" role="img" aria-label="${esc(String(app.dataset.shareText))}"><rect width="1200" height="630" fill="#1f2430"/><rect x="80" y="80" width="120" height="8" fill="#7fb7ff"/><text x="80" y="140" font-size="36" fill="#c9d1e0">${esc(cfg.title)}</text>${text}</svg>`;
    const link = make('a', '', undefined, { href: window.URL.createObjectURL(new window.Blob([svg], { type: 'image/svg+xml' })), download: `${cfg.key}-result.svg` });
    document.body.append(link);
    link.click();
    link.remove();
    tell(app, fmt(cfg, 'Saved to your downloads.'));
  };

  const bars = (cfg, rows, total) => {
    const list = make('ul', 'play__bars');
    for (const row of rows) {
      const percent = total ? Math.round((row.count / total) * 100) : 0;
      const item = make('li', 'play__bar');
      const fill = make('span', 'play__fill');
      fill.style.setProperty('--w', `${percent}%`);
      const track = make('span', 'play__track', undefined, { 'aria-hidden': 'true' });
      track.append(fill);
      item.append(make('span', 'play__label', row.label), track, make('span', 'play__num', `${percent}% · ${row.count === 1 ? fmt(cfg, '1 vote') : fmt(cfg, '{0} votes', row.count)}`));
      list.append(item);
    }
    return list;
  };

  // ---- a poll ----------------------------------------------------------------------------
  const poll = (app, cfg) => {
    const form = app.querySelector('form');
    const box = app.querySelector('.play__results');
    const thanks = app.querySelector('.play__thanks');
    const memory = `lightpost-poll-${cfg.key}`;
    const closed = Boolean(cfg.closes) && new Date().toISOString().slice(0, 10) > cfg.closes;
    const showResults = async () => {
      try {
        const response = await window.fetch(`${cfg.edge}/results`);
        const data = await response.json();
        box.replaceChildren(make('h3', '', fmt(cfg, 'Results')), bars(cfg, cfg.options.map((label, i) => ({ label, count: data.counts?.[i] ?? 0 })), data.total ?? 0), make('p', 'fineprint', fmt(cfg, data.total === 1 ? '1 vote' : '{0} votes', data.total ?? 0)));
        box.hidden = false;
      } catch {
        box.hidden = true;
      }
    };
    // After a vote the button the visitor pressed is gone, so focus goes to what replaced it.
    const finish = async (words, moveFocus = false) => {
      form.hidden = true;
      thanks.textContent = words;
      thanks.hidden = false;
      tell(app, words);
      if (cfg.results !== 'hidden') await showResults();
      if (moveFocus) {
        const target = box.hidden ? thanks : box;
        target.tabIndex = -1;
        target.focus();
      }
    };
    if (closed) finish(fmt(cfg, 'This poll is closed.'));
    else if (store.get(memory)) finish(fmt(cfg, 'You have already voted. Here are the results.'));
    else if (cfg.results === 'always') showResults();
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const picked = [...form.querySelectorAll('input:checked')].map((x) => x.value);
      if (!picked.length) return tell(app, fmt(cfg, 'Choose at least one answer.'));
      const button = form.querySelector('button');
      button.disabled = true;
      tell(app, fmt(cfg, 'Sending…'));
      const sent = await record(app, cfg, { answers: { c: picked } });
      button.disabled = false;
      if (!sent.ok) return tell(app, fmt(cfg, 'Something went wrong. Please try again in a moment.'));
      store.set(memory, '1');
      return finish(sent.data.duplicate ? fmt(cfg, 'You have already voted. Here are the results.') : cfg.thanks, true);
    });
  };

  // ---- one question at a time, or all at once: quizzes, surveys and the picker --------------
  const asker = (app, cfg, { all, answerOf, blank, route, check, finish }) => {
    const form = app.querySelector('form');
    let questions = [...app.querySelectorAll('.play__q')];
    const back = form.querySelector('[data-back]');
    const next = form.querySelector('[data-next]');
    const progress = form.querySelector('.play__progress');
    const submitWords = next.textContent;
    let path = [0];
    let checked = false;
    const here = () => path.at(-1);
    const upcoming = () => route(here(), answerOf(here()));
    const lastOne = () => all || upcoming() === 'end' || upcoming() >= questions.length;
    const show = () => {
      questions.forEach((q, i) => { q.hidden = !all && i !== here(); });
      back.hidden = all || path.length < 2 || checked;
      progress.hidden = all;
      progress.textContent = fmt(cfg, 'Question {0} of {1}', path.length, questions.length);
      const checking = cfg.kind === 'quiz' && !all;
      next.textContent = checking ? (checked ? fmt(cfg, lastOne() ? 'See my score' : 'Next question') : submitWords) : lastOne() ? submitWords : fmt(cfg, 'Next');
    };
    const problem = (i, on) => {
      const note = questions[i].querySelector('.play__problem');
      if (note) note.hidden = !on;
    };
    const focusFirst = () => {
      const first = questions[here()].querySelector('input, select, textarea');
      if (first) first.focus();
    };
    form.addEventListener('input', () => { problem(here(), false); show(); });
    back.addEventListener('click', () => { path = path.slice(0, -1); show(); focusFirst(); });
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      const open = all ? questions.map((_, i) => i) : [here()];
      const must = (i) => cfg.questions[i].required || cfg.kind === 'picker' || (cfg.kind === 'quiz' && !all);
      const missing = open.find((i) => must(i) && blank(answerOf(i)));
      if (missing !== undefined) {
        problem(missing, true);
        tell(app, fmt(cfg, 'Please answer this question.'));
        const input = questions[missing].querySelector('input, select, textarea');
        return input.focus();
      }
      if (check && !all && !checked) {
        checked = true;
        check(here(), answerOf(here()));
        return show();
      }
      checked = false;
      if (lastOne()) return finish(all ? questions.map((_, i) => i) : path);
      path.push(upcoming());
      show();
      return focusFirst();
    });
    app.addEventListener('lightpost-reset', () => { questions = [...app.querySelectorAll('.play__q')]; path = [0]; checked = false; show(); });
    show();
  };

  const valueOf = (question) => {
    const checks = [...question.querySelectorAll('input:checked')];
    if (checks.length) return question.querySelector('input[type=checkbox]') ? checks.map((x) => x.value) : checks[0].value;
    const field = question.querySelector('input:not([type=radio]):not([type=checkbox]), select, textarea');
    return field ? field.value.trim() : '';
  };
  const empty = (value) => value === '' || (Array.isArray(value) && !value.length);
  const normal = (text) => String(text).toLowerCase().normalize('NFC').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

  const resultFor = (app, shown, words) => {
    const box = app.querySelector('.play__result');
    app.querySelector('form').hidden = true;
    box.hidden = false;
    for (const tier of box.querySelectorAll('[data-tier]')) tier.hidden = tier.dataset.tier !== String(shown);
    const score = box.querySelector('[data-score]');
    if (score) score.textContent = words;
    tell(app, words);
    box.focus();
    return box;
  };
  const restart = (app) => {
    const form = app.querySelector('form');
    form.reset();
    form.hidden = false;
    app.querySelector('.play__result').hidden = true;
    for (const note of app.querySelectorAll('.play__why, .play__problem')) note.hidden = true;
    for (const field of form.querySelectorAll('input, select, textarea')) field.disabled = false;
    app.dispatchEvent(new window.Event('lightpost-reset'));
    const first = form.querySelector('input, select, textarea');
    if (first) first.focus();
  };

  // ---- a quiz ------------------------------------------------------------------------------
  const quiz = (app, cfg) => {
    let questions = [...app.querySelectorAll('.play__q')];
    // A bank of questions: mixed up and/or only some asked. Each keeps its own number (data-q), so
    // answers, scores and the editor's results still refer to the question the owner wrote.
    const bank = questions.map((li, i) => ({ li, spec: cfg.questions[i] }));
    const deal = () => {
      let hand = cfg.shuffle ? shuffled(bank) : [...bank];
      if (cfg.pick && cfg.pick < hand.length) hand = hand.slice(0, cfg.pick);
      for (const { li } of bank) {
        for (const field of li.querySelectorAll('input, select, textarea')) {
          field.disabled = false;
          field.checked = false;
          if (field.type === 'text') field.value = '';
        }
        li.querySelector('.play__why').hidden = true;
        if (cfg.shuffle) {
          const fieldset = li.querySelector('fieldset');
          for (const label of shuffled([...fieldset.querySelectorAll('.play__choice')])) fieldset.append(label);
        }
      }
      app.querySelector('.play__list').replaceChildren(...hand.map((x) => x.li));
      questions = hand.map((x) => x.li);
      cfg.questions = hand.map((x) => x.spec);
    };
    if (cfg.shuffle || cfg.pick) {
      deal();
      app.addEventListener('lightpost-reset', deal);
    }
    const right = (i, value) => {
      const q = cfg.questions[i];
      if (q.type === 'text') return q.ok.includes(normal(value));
      const picked = (Array.isArray(value) ? value : value === '' ? [] : [value]).map(Number).sort((a, b) => a - b);
      return picked.length === q.ok.length && picked.every((n, k) => n === q.ok[k]);
    };
    const valueAt = (i) => valueOf(questions[i]);
    const check = (i, value) => {
      const good = right(i, value);
      const note = questions[i].querySelector('.play__why');
      note.textContent = [fmt(cfg, good ? 'Correct!' : 'Not quite.'), good ? '' : fmt(cfg, 'The right answer: {0}', cfg.questions[i].answer), cfg.questions[i].explain].filter(Boolean).join(' ');
      note.classList.toggle('is-right', good);
      note.hidden = false;
      for (const field of questions[i].querySelectorAll('input, select, textarea')) field.disabled = true;
      tell(app, note.textContent);
    };
    const limit = Number(cfg.time) || 0;
    const timerBox = app.querySelector('.play__timer');
    const clock = app.querySelector('[data-clock]');
    let left = limit;
    let ticking = null;
    const clockText = () => fmt(cfg, 'Time left: {0}', `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`);
    const stopClock = () => { window.clearInterval(ticking); ticking = null; };
    const conclude = (timedOut) => {
      stopClock();
      const marks = questions.map((_, i) => right(i, valueAt(i)));
      const score = marks.filter(Boolean).length;
      const percent = questions.length ? (score / questions.length) * 100 : 0;
      const tier = cfg.tiers.findIndex((t) => percent >= t.from);
      const words = (timedOut ? `${fmt(cfg, 'Time is up.')} ` : '') + fmt(cfg, 'You scored {0} of {1}', score, questions.length);
      const box = resultFor(app, tier, words);
      const prize = box.querySelector('[data-reward]');
      if (prize) prize.hidden = percent < cfg.pass;
      const review = box.querySelector('[data-review]');
      review.replaceChildren();
      if (cfg.review) {
        questions.forEach((q, i) => {
          const item = make('li', marks[i] ? 'is-right' : 'is-wrong');
          item.append(make('strong', '', q.querySelector('legend').textContent), make('span', '', ` ${fmt(cfg, marks[i] ? 'Correct!' : 'Not quite.')}`));
          if (!marks[i]) item.append(make('span', '', ` ${fmt(cfg, 'The right answer: {0}', cfg.questions[i].answer)}`));
          review.append(item);
        });
      }
      const answers = Object.fromEntries(questions.map((q, i) => [`q${Number(q.dataset.q) + 1}`, valueAt(i)]));
      const nick = app.querySelector('[name=nick]');
      if (nick && nick.value.trim()) answers.nick = nick.value.trim().slice(0, 20);
      const sent = record(app, cfg, { answers, score, max: questions.length, result: tier >= 0 ? cfg.tiers[tier].title.slice(0, 100) : '' });
      const board = app.querySelector('[data-board]');
      if (board) {
        sent.then((done) => (done.ok ? window.fetch(`${cfg.edge}/top`).then((r) => r.json()) : { items: [] })).catch(() => ({ items: [] })).then((top) => {
          const items = top.items ?? [];
          board.querySelector('ol').replaceChildren(...items.map((row) => make('li', '', fmt(cfg, '{0}: {1} of {2}', row.nick, row.score, row.max))));
          board.hidden = !items.length;
        });
      }
      app.dataset.shareText = fmt(cfg, 'I scored {0} of {1} on “{2}”.', score, questions.length, cfg.title);
    };
    const finish = () => conclude(false);
    if (limit) {
      const form = app.querySelector('form');
      const more = app.querySelector('[data-moretime]');
      const paint = () => {
        clock.textContent = clockText();
        if (!ticking) clock.append(make('span', 'fineprint', ` ${fmt(cfg, 'The clock starts when you answer the first question.')}`));
      };
      const begin = (event) => {
        if (ticking || more.checked || (event.target.name === 'nick')) return;
        paint();
        ticking = window.setInterval(() => {
          left -= 1;
          paint();
          if (left === 30 || left === 10) tell(app, clockText());
          if (left <= 0) conclude(true);
        }, 1000);
      };
      timerBox.hidden = false;
      paint();
      form.addEventListener('input', begin);
      more.addEventListener('change', () => {
        if (more.checked) { stopClock(); clock.textContent = fmt(cfg, 'Clock off.'); tell(app, clock.textContent); }
      });
      app.addEventListener('lightpost-reset', () => {
        stopClock();
        left = limit;
        paint();
      });
    }
    app.addEventListener('lightpost-reset', () => {
      const board = app.querySelector('[data-board]');
      if (board) board.hidden = true;
    });
    asker(app, cfg, { all: cfg.mode === 'all', answerOf: valueAt, blank: empty, route: (i) => i + 1, check: cfg.mode === 'all' ? null : check, finish });
    app.querySelector('[data-again]').addEventListener('click', () => restart(app));
    const shareButton = app.querySelector('[data-share]');
    if (shareButton) shareButton.addEventListener('click', () => share(app, cfg, app.dataset.shareText));
    const cardButton = app.querySelector('[data-card]');
    if (cardButton) cardButton.addEventListener('click', () => picture(app, cfg));
  };

  // ---- a survey ----------------------------------------------------------------------------
  const survey = (app, cfg) => {
    const questions = [...app.querySelectorAll('.play__q')];
    if (cfg.closes && new Date().toISOString().slice(0, 10) > cfg.closes) {
      const form = app.querySelector('form');
      form.hidden = true;
      form.before(make('p', 'play__closed', fmt(cfg, 'This survey is closed.')));
      return;
    }
    // Answers typed so far are kept on this device only, so closing the page does not lose them.
    // They are cleared once the answers are sent.
    const draftKey = `lightpost-draft-${cfg.key}`;
    const fields = () => [...app.querySelectorAll('.play__q input, .play__q select, .play__q textarea')];
    const draft = {};
    try { Object.assign(draft, JSON.parse(store.get(draftKey) || '{}')); } catch { /* a broken note is ignored */ }
    if (Object.keys(draft).length) {
      for (const field of fields()) {
        const kept = [].concat(draft[field.name] ?? []);
        if (field.type === 'radio' || field.type === 'checkbox') field.checked = kept.includes(field.value);
        else field.value = kept[0] ?? '';
      }
      tell(app, fmt(cfg, 'Your earlier answers were restored.'));
    }
    app.querySelector('form').addEventListener('input', () => {
      const now = {};
      for (const field of fields()) {
        if (field.type === 'radio' || field.type === 'checkbox') { if (field.checked) now[field.name] = [...(now[field.name] ?? []), field.value]; } else if (field.value) now[field.name] = field.value;
      }
      store.set(draftKey, JSON.stringify(now));
    });
    app.addEventListener('lightpost-reset', () => store.set(draftKey, ''));
    const valueAt = (i) => {
      const raw = valueOf(questions[i]);
      const type = cfg.questions[i].type;
      const words = (v) => cfg.questions[i].options[Number(v)] ?? v;
      if (type === 'choice' || type === 'dropdown') return raw === '' ? '' : words(raw);
      if (type === 'multiple') return Array.isArray(raw) ? raw.map(words) : [];
      return raw;
    };
    const route = (i, value) => {
      const mine = Array.isArray(value) ? value : [value];
      for (const rule of cfg.questions[i].branch) {
        const hit = mine.some((v) => (rule.op ? v !== '' && { '<': Number(v) < rule.value, '>': Number(v) > rule.value, '<=': Number(v) <= rule.value, '>=': Number(v) >= rule.value }[rule.op] : normal(v) === rule.is));
        if (hit) return rule.to;
      }
      return i + 1;
    };
    const finish = async (path) => {
      const answers = {};
      for (const i of path) if (!empty(valueAt(i))) answers[`q${i + 1}`] = valueAt(i);
      const form = app.querySelector('form');
      const buttons = form.querySelectorAll('button');
      buttons.forEach((b) => { b.disabled = true; });
      tell(app, fmt(cfg, 'Sending…'));
      if (cfg.edge) {
        const sent = await record(app, cfg, { answers });
        if (!sent.ok) {
          buttons.forEach((b) => { b.disabled = false; });
          return tell(app, fmt(cfg, 'Something went wrong. Please try again in a moment.'));
        }
      } else {
        const body = path.map((i) => `${cfg.questions[i].label}\n${[].concat(answers[`q${i + 1}`] ?? '').join(', ')}`).join('\n\n');
        window.location.href = `mailto:${cfg.email}?subject=${encodeURIComponent(fmt(cfg, 'Answers to “{0}”', cfg.title))}&body=${encodeURIComponent(body)}`;
        tell(app, fmt(cfg, 'Your email app will open with your answers, ready to send.'));
      }
      store.set(draftKey, '');
      form.hidden = true;
      const box = app.querySelector('.play__result');
      box.hidden = false;
      box.focus();
      return buttons.forEach((b) => { b.disabled = false; });
    };
    asker(app, cfg, { all: false, answerOf: valueAt, blank: empty, route, finish });
  };

  // ---- "which one are you" -------------------------------------------------------------------
  const picker = (app, cfg) => {
    const questions = [...app.querySelectorAll('.play__q')];
    const valueAt = (i) => valueOf(questions[i]);
    const finish = () => {
      const points = cfg.results.map(() => 0);
      questions.forEach((_, i) => { for (const to of cfg.questions[i].answers[Number(valueAt(i))]) points[to] += 1; });
      const best = points.indexOf(Math.max(...points));
      const words = fmt(cfg, 'You are: {0}', cfg.results[best]);
      resultFor(app, best, words);
      record(app, cfg, { answers: Object.fromEntries(questions.map((_, i) => [`q${i + 1}`, valueAt(i)])), result: cfg.results[best].slice(0, 100) });
      app.dataset.shareText = fmt(cfg, 'I got “{0}” on “{1}”.', cfg.results[best], cfg.title);
    };
    asker(app, cfg, { all: false, answerOf: valueAt, blank: empty, route: (i) => i + 1, finish });
    app.querySelector('[data-again]').addEventListener('click', () => restart(app));
    const shareButton = app.querySelector('[data-share]');
    if (shareButton) shareButton.addEventListener('click', () => share(app, cfg, app.dataset.shareText));
    const cardButton = app.querySelector('[data-card]');
    if (cardButton) cardButton.addEventListener('click', () => picture(app, cfg));
  };

  // ---- a calculator ----------------------------------------------------------------------------
  const calculator = (app, cfg) => {
    const form = app.querySelector('form');
    const outputs = [...app.querySelectorAll('output')];
    const show = (value, o) => {
      if (!Number.isFinite(value)) return '—';
      const digits = o.decimals === null ? {} : { minimumFractionDigits: o.decimals, maximumFractionDigits: o.decimals };
      if (o.format === 'money') return new window.Intl.NumberFormat(lang, { style: 'currency', currency: cfg.currency, ...digits }).format(value);
      if (o.format === 'percent') return new window.Intl.NumberFormat(lang, { style: 'percent', maximumFractionDigits: 1, ...(o.decimals === null ? {} : digits) }).format(value);
      return new window.Intl.NumberFormat(lang, o.decimals === null ? { maximumFractionDigits: 2 } : digits).format(value);
    };
    const work = () => {
      const values = {};
      for (const x of cfg.inputs) values[x.key] = Number(form.elements.namedItem(x.key).value);
      cfg.outputs.forEach((o, i) => {
        const value = evaluateFormula(o.formula, values);
        if (o.key) values[o.key] = value;
        outputs[i].textContent = show(value, o);
      });
    };
    form.addEventListener('input', work);
    form.addEventListener('submit', (event) => event.preventDefault());
    work();
  };

  // ---- a checklist -----------------------------------------------------------------------------
  const checklist = (app, cfg) => {
    const boxes = [...app.querySelectorAll('.play__checks input')];
    const meter = app.querySelector('progress');
    const count = app.querySelector('[data-count]');
    const memory = `lightpost-check-${cfg.key}`;
    const update = () => {
      const done = boxes.filter((b) => b.checked).length;
      meter.value = done;
      meter.setAttribute('aria-label', fmt(cfg, '{0} of {1} done', done, cfg.total));
      count.textContent = fmt(cfg, '{0} of {1} done', done, cfg.total);
      if (cfg.remember) store.set(memory, JSON.stringify(boxes.map((b) => b.checked)));
    };
    if (cfg.remember) {
      let saved = [];
      try { saved = JSON.parse(store.get(memory) ?? '[]'); } catch { saved = []; }
      boxes.forEach((b, i) => { b.checked = saved[i] === true; });
    }
    for (const box of boxes) box.addEventListener('change', update);
    app.querySelector('[data-clear]').addEventListener('click', () => { boxes.forEach((b) => { b.checked = false; }); update(); });
    app.querySelector('[data-print-list]').addEventListener('click', () => window.print());
    update();
  };

  // ---- flashcards ------------------------------------------------------------------------------
  const flashcards = (app, cfg) => {
    const cards = [...app.querySelectorAll('.play__fc')].map((li) => ({ front: li.firstElementChild.textContent, back: li.lastElementChild.textContent }));
    if (!cards.length) return;
    const list = app.querySelector('.play__cardlist');
    list.classList.add('is-printed');
    const deck = make('div', 'play__deck');
    const card = make('button', 'play__card', '', { type: 'button' });
    const side = make('span', 'sr-only');
    const face = make('span', 'play__face');
    card.append(side, face);
    // The card's own words are its name (so they can be spoken to a screen reader or voice control); what pressing does is a hint.
    const hint = make('span', 'sr-only', '', { id: `${cfg.key}-hint` });
    card.setAttribute('aria-describedby', hint.id);
    const count = make('p', 'play__progress');
    const row = make('div', 'play__actions');
    const act = (words, handler, cls = 'btn btn--ghost') => {
      const b = make('button', cls, fmt(cfg, words), { type: 'button' });
      b.addEventListener('click', handler);
      return b;
    };
    const summary = make('p', 'play__score', '', { hidden: '' });
    let order = cards.map((_, i) => i);
    let at = 0;
    let flipped = false;
    let known = new Set();
    const paint = () => {
      const c = cards[order[at]];
      face.textContent = flipped ? c.back : c.front;
      side.textContent = fmt(cfg, flipped ? 'Answer' : 'Question');
      hint.textContent = fmt(cfg, flipped ? 'Show the question' : 'Show the answer');
      count.textContent = fmt(cfg, 'Card {0} of {1}', at + 1, order.length);
      card.classList.toggle('is-back', flipped);
    };
    const start = (indices) => {
      order = cfg.shuffle ? shuffled(indices) : indices;
      at = 0;
      flipped = false;
      known = new Set();
      summary.hidden = true;
      card.hidden = false;
      paint();
    };
    const move = (step) => {
      at = (at + step + order.length) % order.length;
      flipped = false;
      paint();
    };
    const mark = (yes) => {
      if (yes) known.add(order[at]); else known.delete(order[at]);
      if (at < order.length - 1) return move(1);
      summary.textContent = fmt(cfg, 'You knew {0} of {1}.', known.size, order.length);
      summary.hidden = false;
      card.hidden = true;
      tell(app, summary.textContent);
      return undefined;
    };
    card.addEventListener('click', () => { flipped = !flipped; paint(); });
    const missed = act('Practise the ones I missed', () => start(order.filter((i) => !known.has(i))));
    row.append(act('Previous card', () => move(-1)), act('Next card', () => move(1)), act('I knew it', () => mark(true), 'btn'), act('Not yet', () => mark(false)), act('Shuffle', () => { order = shuffled(order); at = 0; flipped = false; paint(); }), missed, act('Start again', () => start(cards.map((_, i) => i))));
    deck.append(count, card, hint, summary, row);
    list.after(deck);
    start(cards.map((_, i) => i));
  };

  // ---- the memory game ----------------------------------------------------------------------------
  const memory = (app, cfg) => {
    const faces = cfg.pairs.flatMap((pair, i) => [{ pair: i, text: pair[0] }, { pair: i, text: pair[1] }]);
    const memoryKey = `lightpost-best-${cfg.key}`;
    const board = make('ul', 'play__grid');
    board.style.setProperty('--cols', String(cfg.columns));
    const status = make('p', 'play__progress');
    const done = make('div', 'play__result');
    app.querySelector('.play__pairlist').after(board, status, done);
    let buttons = [];
    let open = [];
    let moves = 0;
    let found = 0;
    const label = (b, i, state) => b.setAttribute('aria-label', state === 'down' ? fmt(cfg, 'Card {0}, face down', i + 1) : fmt(cfg, state === 'matched' ? 'Card {0}: {1}, matched' : 'Card {0}: {1}', i + 1, b.dataset.text));
    const start = () => {
      board.replaceChildren();
      done.replaceChildren();
      done.hidden = true;
      open = [];
      moves = 0;
      found = 0;
      status.textContent = fmt(cfg, 'Moves: {0}', 0);
      buttons = shuffled(faces).map((f, i) => {
        const b = make('button', 'play__tile', '', { type: 'button' });
        b.dataset.pair = String(f.pair);
        b.dataset.text = f.text;
        b.dataset.state = 'down';
        label(b, i, 'down');
        b.addEventListener('click', () => flip(b, i));
        const li = make('li');
        li.append(b);
        board.append(li);
        return b;
      });
    };
    const flip = (b, i) => {
      if (b.dataset.state !== 'down' || open.length === 2) return;
      b.dataset.state = 'up';
      b.textContent = b.dataset.text;
      label(b, i, 'up');
      open.push([b, i]);
      if (open.length < 2) return;
      moves += 1;
      status.textContent = fmt(cfg, 'Moves: {0}', moves);
      const [[a, ai], [c, ci]] = open;
      if (a.dataset.pair === c.dataset.pair) {
        for (const [x, xi] of open) { x.dataset.state = 'matched'; label(x, xi, 'matched'); }
        open = [];
        found += 1;
        tell(app, fmt(cfg, 'Match!'));
        if (found === cfg.pairs.length) win();
      } else {
        tell(app, fmt(cfg, 'Not a match.'));
        window.setTimeout(() => {
          for (const [x, xi] of [[a, ai], [c, ci]]) { x.dataset.state = 'down'; x.textContent = ''; label(x, xi, 'down'); }
          open = [];
        }, 900);
      }
    };
    const win = () => {
      const best = Number(store.get(memoryKey)) || 0;
      if (!best || moves < best) store.set(memoryKey, String(moves));
      done.append(make('p', 'play__score', fmt(cfg, 'You found every pair in {0} moves.', moves)), make('p', 'fineprint', fmt(cfg, 'Best: {0}', Math.min(moves, best || moves))));
      const again = make('button', 'btn', fmt(cfg, 'Play again'), { type: 'button' });
      again.addEventListener('click', () => { start(); buttons[0].focus(); });
      done.append(again);
      done.hidden = false;
      tell(app, `${fmt(cfg, 'You found every pair in {0} moves.', moves)}`);
      record(app, cfg, { answers: {}, score: moves, max: faces.length, result: 'won' });
    };
    start();
  };

  // ---- the word guessing game -----------------------------------------------------------------------
  const wordgame = (app, cfg) => {
    if (!cfg.words.length) return;
    const pick = cfg.daily ? Math.floor(Date.now() / 86400000) % cfg.words.length : Math.floor(Math.random() * cfg.words.length);
    const target = cfg.words[pick];
    const letters = Array.from(target.word);
    const form = make('form', 'play__form', undefined, { novalidate: '' });
    const id = `${cfg.key}-guess`;
    const label = make('label', '', fmt(cfg, 'Your guess'), { for: id });
    const field = make('input', 'play__input', '', { id, type: 'text', maxlength: String(letters.length), autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false' });
    const go = make('button', 'btn', fmt(cfg, 'Guess'), { type: 'submit' });
    const rows = make('ol', 'play__rows');
    const count = make('p', 'play__progress');
    const note = make('p', 'play__score', '', { hidden: '' });
    if (target.hint) form.append(make('p', 'fineprint', fmt(cfg, 'Hint: {0}', target.hint)));
    form.append(label, field, go);
    app.querySelector('.play__live').before(form, count, rows, note);
    let tries = 0;
    const words = ['Correct place', 'In the word, but in another place', 'Not in the word'];
    count.textContent = fmt(cfg, 'Try {0} of {1}', 1, cfg.tries);
    const end = (won) => {
      field.disabled = true;
      go.disabled = true;
      note.textContent = won ? fmt(cfg, 'You got it in {0} of {1} tries.', tries, cfg.tries) : fmt(cfg, 'The word was “{0}”.', target.word);
      note.hidden = false;
      tell(app, note.textContent);
      record(app, cfg, { answers: {}, score: tries, max: cfg.tries, result: won ? 'won' : 'lost' });
    };
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      const guess = Array.from(field.value.toLowerCase().normalize('NFC').replace(/[^\p{L}]/gu, ''));
      if (guess.length !== letters.length) return tell(app, fmt(cfg, 'Enter a word of {0} letters.', letters.length));
      tries += 1;
      const state = guess.map((c, i) => (c === letters[i] ? 0 : 2));
      const left = letters.filter((c, i) => state[i] !== 0);
      guess.forEach((c, i) => {
        const spot = state[i] === 0 ? -1 : left.indexOf(c);
        if (spot >= 0) { state[i] = 1; left.splice(spot, 1); }
      });
      const row = make('li', 'play__row');
      guess.forEach((c, i) => {
        const cell = make('span', 'play__letter', c, { 'data-state': ['hit', 'near', 'miss'][state[i]] });
        cell.append(make('span', 'sr-only', ` ${fmt(cfg, words[state[i]])}`));
        row.append(cell);
      });
      rows.append(row);
      field.value = '';
      count.textContent = fmt(cfg, 'Try {0} of {1}', Math.min(tries + 1, cfg.tries), cfg.tries);
      if (state.every((x) => x === 0)) return end(true);
      if (tries >= cfg.tries) return end(false);
      return field.focus();
    });
  };

  const kinds = { poll, quiz, survey, picker, calculator, checklist, flashcards, memory, wordgame };
  for (const app of document.querySelectorAll('[data-play]')) {
    const cfg = JSON.parse(app.dataset.cfg);
    app.classList.add('is-live');
    kinds[cfg.kind](app, cfg);
  }
}
