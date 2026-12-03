// What recipes do in the visitor's browser, on top of the page that already reads fine without
// it: change the servings and the amounts follow, switch between US and metric, cook mode (large
// text, tick things off, the screen stays awake), a shopping list built from any number of
// recipes, favourites kept on the device, and search and filters for the index.
//
// initRecipes is written out whole into the site's script, so it must stand alone: it may use
// only what it declares itself.

export function initRecipes(window) {
  const document = window.document;
  const say = (text, ...values) => (window.lightpostText?.[text] ?? text).replace(/\{(\d)\}/g, (m, i) => values[i] ?? m);
  const keep = (key, fallback) => {
    try {
      return JSON.parse(window.localStorage.getItem(key)) ?? fallback;
    } catch {
      return fallback;
    }
  };
  const save = (key, value) => {
    try {
      window.localStorage.setItem(key, JSON.stringify(value));
    } catch {
      // Private browsing: it simply is not remembered.
    }
  };
  const all = (selector, root = document) => [...root.querySelectorAll(selector)];
  const make = (tag, props = {}, text = '') => {
    const el = document.createElement(tag);
    Object.assign(el, props);
    el.textContent = text;
    return el;
  };

  // ---- amounts ------------------------------------------------------------------------------
  const VOLUME = { tsp: 5, tbsp: 15, floz: 30, cup: 240, pint: 480, quart: 960, gallon: 3840, ml: 1, l: 1000 };
  const MASS = { oz: 28.35, lb: 453.6, g: 1, kg: 1000 };
  const METRIC = ['ml', 'l', 'g', 'kg'];
  const NAMES = { tsp: ['tsp', 'tsp'], tbsp: ['tbsp', 'tbsp'], cup: ['cup', 'cups'], floz: ['fl oz', 'fl oz'], oz: ['oz', 'oz'], lb: ['lb', 'lb'], g: ['g', 'g'], kg: ['kg', 'kg'], ml: ['ml', 'ml'], l: ['l', 'l'] };
  const GLYPHS = [[0, ''], [1 / 8, '⅛'], [1 / 4, '¼'], [1 / 3, '⅓'], [3 / 8, '⅜'], [1 / 2, '½'], [5 / 8, '⅝'], [2 / 3, '⅔'], [3 / 4, '¾'], [7 / 8, '⅞'], [1, '']];

  /** 1.5 → "1 ½". */
  const fraction = (n) => {
    const whole = Math.floor(n);
    const near = GLYPHS.reduce((a, b) => (Math.abs(b[0] - (n - whole)) < Math.abs(a[0] - (n - whole)) ? b : a));
    if (Math.abs(near[0] - (n - whole)) > 0.07) return String(Math.round(n * 10) / 10);
    const carry = near[0] === 1 ? 1 : 0;
    const words = `${whole + carry || ''}${whole + carry && near[1] ? ' ' : ''}${near[1]}`;
    return words || '0';
  };
  /** 1234 → "1230"; 12.34 → "12"; 1.234 → "1.2". */
  const decimal = (n) => String(n >= 100 ? Math.round(n / 5) * 5 : n >= 10 ? Math.round(n) : n >= 1 ? Math.round(n * 10) / 10 : Math.round(n * 100) / 100);

  /** An amount and its unit, in the system asked for ('' keeps what the owner wrote). */
  const express = (q, unit, one, many, system) => {
    const kind = unit in VOLUME ? VOLUME : unit in MASS ? MASS : null;
    if (!kind) return { q, label: q > 1 ? many : one, metric: false };
    const base = q * kind[unit];
    const volume = kind === VOLUME;
    const metricUnit = METRIC.includes(unit);
    let target = unit;
    if (system === 'metric' || (!system && metricUnit)) target = volume ? (base >= 1000 ? 'l' : 'ml') : (base >= 1000 ? 'kg' : 'g');
    else if (system === 'us' && metricUnit && base >= (volume ? 5 : 14)) target = volume ? (base >= 236 ? 'cup' : base >= 14 ? 'tbsp' : 'tsp') : (base >= 400 ? 'lb' : 'oz');
    const value = target === unit ? q : base / kind[target];
    const words = target === unit ? [one, many] : NAMES[target];
    return { q: value, label: value > 1 ? words[1] : words[0], metric: METRIC.includes(target) };
  };
  const figure = (q, metric) => (metric ? decimal(q) : fraction(q));

  /** The words that stand for an amount: "1 ½ cups", "2–3 cloves", "200 g". */
  const amountText = (q, qmax, unit, one, many, system) => {
    const top = express(qmax || q, unit, one, many, system);
    if (!unit) return qmax ? `${fraction(q)}–${fraction(qmax)}` : fraction(q);
    const low = qmax ? express(q, unit, one, many, system).q : 0;
    const first = qmax ? `${figure(low, top.metric)}–` : '';
    return `${first}${figure(top.q, top.metric)} ${top.label}`;
  };

  // ---- one recipe ---------------------------------------------------------------------------
  const prefs = { system: keep('lp-recipe-units', '') };
  const favourites = () => keep('lp-recipe-favs', {});
  const mine = [];

  const rows = (article) => all('.recipe__ingredients li', article).map((li) => {
    const rq = li.querySelector('.rq');
    return { li, rq, rw: li.querySelector('.rw'), ri: li.querySelector('.ri'), q: rq ? Number(rq.dataset.q) : 0, qmax: rq ? Number(rq.dataset.qmax || 0) : 0, unit: rq?.dataset.u ?? '', one: rq?.dataset.one ?? '', many: rq?.dataset.many ?? '' };
  });

  /** Redraw the amounts for the chosen number of servings and unit system. */
  const redraw = (article, people) => {
    const factor = people / (Number(article.dataset.servings) || people);
    for (const row of rows(article)) {
      if (!row.rq) continue;
      const original = row.rq.dataset.original ?? (row.rq.dataset.original = row.rq.textContent);
      const q = row.q * factor;
      const qmax = row.qmax * factor;
      row.rq.textContent = factor === 1 && !prefs.system ? original : amountText(q, qmax, row.unit, row.one, row.many, prefs.system);
      if (row.rw) row.rw.textContent = (qmax || q) > 1 ? row.rw.dataset.many : row.rw.dataset.one;
    }
    // Oven temperatures in the steps follow the unit switch, unless the owner wrote both.
    for (const step of all('.recipe__text', article)) {
      const walker = document.createTreeWalker(step, 4);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        node.original ??= node.data;
        node.data = node.original.replace(/(?<![\d.(])(\d+(?:\.\d+)?)\s*°\s*([CF])\b(?!\s*\()/g, (found, n, unit) => {
          if (prefs.system === 'metric' && unit === 'F') return `${Math.round(((n - 32) * 5) / 9 / 5) * 5}°C`;
          if (prefs.system === 'us' && unit === 'C') return `${Math.round(((n * 9) / 5 + 32) / 5) * 5}°F`;
          return found;
        });
      }
    }
    const count = article.querySelector('.recipe__count');
    if (count) count.textContent = people;
    return factor;
  };
  const people = (article) => Number(article.querySelector('.recipe__people')?.value) || Number(article.dataset.servings) || 1;
  const announce = (article, words) => {
    const live = article.querySelector('.recipe__live');
    if (live) live.textContent = words;
  };

  const markSystems = () => all('.recipe__unit').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.system === prefs.system)));

  let wake = null;
  const stopCooking = (article) => {
    article.classList.remove('is-cooking');
    document.body.classList.remove('lp-cooking');
    const button = article.querySelector('.recipe__cook');
    button.setAttribute('aria-pressed', 'false');
    button.textContent = say('Cook mode');
    wake?.release?.();
    wake = null;
    announce(article, '');
  };
  const startCooking = async (article) => {
    article.classList.add('is-cooking');
    document.body.classList.add('lp-cooking');
    const button = article.querySelector('.recipe__cook');
    button.setAttribute('aria-pressed', 'true');
    button.textContent = say('Leave cook mode');
    for (const li of all('.recipe__ingredients li, .recipe__steps li', article)) {
      if (li.querySelector('.recipe__tick')) continue;
      const box = make('input', { type: 'checkbox', className: 'recipe__tick' });
      box.setAttribute('aria-label', say('Done: {0}', li.textContent.trim().slice(0, 60)));
      box.addEventListener('change', () => li.classList.toggle('is-done', box.checked));
      li.prepend(box);
    }
    try {
      wake = await window.navigator.wakeLock.request('screen');
      announce(article, say('The screen will stay on while you cook.'));
    } catch {
      announce(article, say('Your browser cannot keep the screen on, so it may dim.'));
    }
  };

  const setupRecipe = (article) => {
    const tools = article.querySelector('[data-tools]');
    if (!tools) return;
    tools.hidden = false;
    mine.push(article);
    const input = article.querySelector('.recipe__people');
    const apply = () => {
      const n = Math.min(999, Math.max(1, Math.round(Number(input.value)) || 1));
      input.value = n;
      redraw(article, n);
      announce(article, say('Amounts changed for {0} servings.', n));
    };
    if (input) {
      input.addEventListener('change', apply);
      for (const step of all('.recipe__step', article)) {
        step.addEventListener('click', () => {
          input.value = Number(input.value) + Number(step.dataset.dir);
          apply();
        });
      }
    }
    all('.recipe__unit', article).forEach((button) => button.addEventListener('click', () => {
      prefs.system = button.dataset.system;
      save('lp-recipe-units', prefs.system);
      mine.forEach((other) => redraw(other, people(other)));
      markSystems();
      renderLists();
    }));
    markSystems();
    if (prefs.system) redraw(article, people(article));

    article.querySelector('.recipe__cook')?.addEventListener('click', () => (article.classList.contains('is-cooking') ? stopCooking(article) : startCooking(article)));
    article.querySelector('.recipe__print')?.addEventListener('click', () => window.print());
    const fav = article.querySelector('.recipe__fav');
    if (fav) {
      const paint = () => {
        const on = article.dataset.url in favourites();
        fav.setAttribute('aria-pressed', String(on));
        fav.textContent = say(on ? 'Saved as a favourite' : 'Save as a favourite');
      };
      fav.addEventListener('click', () => {
        const list = favourites();
        if (article.dataset.url in list) delete list[article.dataset.url];
        else list[article.dataset.url] = article.dataset.title;
        save('lp-recipe-favs', list);
        paint();
      });
      paint();
    }
    const add = article.querySelector('.recipe__add');
    if (add) {
      add.addEventListener('click', () => {
        const n = people(article);
        const factor = n / (Number(article.dataset.servings) || n);
        const lines = rows(article).map((row) => ({ q: row.q * factor, qmax: row.qmax * factor, unit: row.unit, one: row.one, many: row.many, name: (row.ri?.textContent ?? '').trim(), word: row.rw ? [row.rw.dataset.one, row.rw.dataset.many, row.rw.textContent] : null }));
        const list = keep('lp-recipe-list', []).filter((x) => x.url !== article.dataset.url);
        list.push({ url: article.dataset.url, title: article.dataset.title, lines });
        save('lp-recipe-list', list);
        announce(article, say('Added to your shopping list.'));
        renderLists();
      });
    }
  };

  // ---- the shopping list --------------------------------------------------------------------
  const plural = (line, q) => (line.word ? line.name.replace(line.word[2], q > 1 ? line.word[1] : line.word[0]) : line.name);
  const lineText = (line, merged) => `${line.q ? `${amountText(merged.q, merged.qmax, line.unit, line.one, line.many, prefs.system)} ` : ''}${plural(line, merged.qmax || merged.q)}`.trim();
  const merge = (items, together) => {
    const out = new Map();
    for (const item of items) {
      for (const line of item.lines) {
        const key = together ? `${plural(line, 1).toLowerCase()}|${line.unit}` : `${out.size}#`;
        const found = out.get(key);
        if (found) {
          found.q += line.q;
          found.qmax += line.qmax || line.q;
        } else out.set(key, { line, q: line.q, qmax: line.qmax || line.q });
      }
    }
    return [...out.values()];
  };

  function renderLists() {
    const items = keep('lp-recipe-list', []);
    const done = keep('lp-recipe-done', {});
    all('.recipe__viewlist').forEach((a) => { a.hidden = !items.length; });
    renderPlan(items);
    for (const box of all('[data-shoplist]')) {
      const standalone = box.hasAttribute('data-standalone');
      const wrap = box.closest('[data-shopping]');
      if (wrap) wrap.hidden = !items.length;
      box.textContent = '';
      if (!items.length) {
        if (standalone) box.append(make('p', { className: 'empty' }, box.dataset.empty));
        continue;
      }
      const together = box.dataset.merge !== '0';
      const status = make('p', { className: 'recipe__live', role: 'status' });
      status.setAttribute('aria-live', 'polite');
      const list = make('ul', { className: 'shoplist__items' });
      for (const row of merge(items, together)) {
        const li = make('li');
        const id = `shop-${Math.random().toString(36).slice(2, 9)}`;
        const check = make('input', { type: 'checkbox', id, checked: Boolean(done[row.line.name.toLowerCase()]) });
        check.addEventListener('change', () => {
          const marks = keep('lp-recipe-done', {});
          if (check.checked) marks[row.line.name.toLowerCase()] = 1;
          else delete marks[row.line.name.toLowerCase()];
          save('lp-recipe-done', marks);
          li.classList.toggle('is-done', check.checked);
        });
        li.classList.toggle('is-done', check.checked);
        const label = make('label', {}, lineText(row.line, { q: row.q, qmax: row.qmax > row.q ? row.qmax : 0 }));
        label.htmlFor = id;
        li.append(check, label);
        list.append(li);
      }
      const from = make('ul', { className: 'shoplist__from' });
      for (const item of items) {
        const li = make('li');
        const a = make('a', { href: item.url }, item.title);
        const remove = make('button', { type: 'button', className: 'btn btn--ghost btn--small' }, say('Remove {0}', item.title));
        remove.addEventListener('click', () => {
          save('lp-recipe-list', keep('lp-recipe-list', []).filter((x) => x.url !== item.url));
          renderLists();
        });
        li.append(a, remove);
        from.append(li);
      }
      const asText = [...list.children].map((li) => `- ${li.querySelector('label').textContent}`).join('\n');
      const tools = make('div', { className: 'shoplist__tools' });
      const copy = make('button', { type: 'button', className: 'btn btn--ghost btn--small' }, say('Copy list'));
      copy.addEventListener('click', async () => {
        try {
          await window.navigator.clipboard.writeText(asText);
          status.textContent = say('Copied to your clipboard.');
        } catch {
          status.textContent = asText;
        }
      });
      const print = make('button', { type: 'button', className: 'btn btn--ghost btn--small' }, say('Print list'));
      print.addEventListener('click', () => window.print());
      const clear = make('button', { type: 'button', className: 'btn btn--ghost btn--small' }, say('Clear list'));
      clear.addEventListener('click', () => {
        save('lp-recipe-list', []);
        save('lp-recipe-done', {});
        renderLists();
        all('.recipe__live').forEach((x) => { x.textContent = say('Your list was cleared.'); });
      });
      tools.append(copy, print, clear);
      box.append(list, make('h3', { className: 'shoplist__fromhead' }, say('From these recipes')), from, tools, status);
    }
  }

  /** The week planner: each day takes one of the recipes on the list. */
  const renderPlan = (items) => {
    for (const box of all('[data-plan]')) {
      box.hidden = !items.length;
      const holder = box.querySelector('[data-plan-days]');
      holder.textContent = '';
      const plan = keep('lp-recipe-plan', {});
      JSON.parse(box.dataset.days).forEach((day, i) => {
        const row = make('p', { className: 'shoplist__day' });
        const id = `plan-${i}`;
        const select = make('select', { id });
        select.append(make('option', { value: '' }, box.dataset.none), ...items.map((item) => make('option', { value: item.url }, item.title)));
        select.value = items.some((item) => item.url === plan[i]) ? plan[i] : '';
        select.addEventListener('change', () => {
          const now = keep('lp-recipe-plan', {});
          if (select.value) now[i] = select.value;
          else delete now[i];
          save('lp-recipe-plan', now);
        });
        const label = make('label', { htmlFor: id }, day);
        row.append(label, select);
        holder.append(row);
      });
    }
  };

  // ---- the index ----------------------------------------------------------------------------
  const setupIndex = (form) => {
    form.hidden = false;
    const cards = all('[data-recipe-card]');
    const none = document.querySelector('[data-none]');
    const control = (name) => form.querySelector(`[data-filter="${name}"]`);
    for (const card of cards) {
      const heart = make('button', { type: 'button', className: 'recipe-card__fav' });
      const paint = () => {
        const on = card.dataset.url in favourites();
        heart.setAttribute('aria-pressed', String(on));
        heart.textContent = say(on ? 'Saved as a favourite' : 'Save as a favourite');
      };
      heart.addEventListener('click', () => {
        const list = favourites();
        if (card.dataset.url in list) delete list[card.dataset.url];
        else list[card.dataset.url] = card.dataset.title;
        save('lp-recipe-favs', list);
        paint();
        filter();
      });
      paint();
      card.append(heart);
    }
    function filter() {
      const words = control('find').value.toLowerCase().split(/\s+/).filter(Boolean);
      const picks = ['course', 'cuisine', 'diet', 'tags'].map((name) => [name, control(name)?.value ?? '']);
      const liked = control('favorites').checked ? favourites() : null;
      let shown = 0;
      for (const card of cards) {
        const ok = words.every((w) => card.dataset.find.includes(w))
          && picks.every(([name, value]) => !value || card.dataset[name].includes(`|${value}|`))
          && (!liked || card.dataset.url in liked);
        card.hidden = !ok;
        shown += ok ? 1 : 0;
      }
      all('.recipe-grid').forEach((grid) => {
        const empty = !all('[data-recipe-card]:not([hidden])', grid).length;
        grid.hidden = empty;
        if (grid.previousElementSibling?.matches('.recipe-group')) grid.previousElementSibling.hidden = empty;
      });
      if (none) none.hidden = shown > 0;
      form.querySelector('.recipe-filter__count').textContent = shown === 1 ? say('1 recipe shown') : say('{0} recipes shown', shown);
    }
    form.addEventListener('input', filter);
    form.addEventListener('change', filter);
    form.addEventListener('submit', (event) => event.preventDefault());
    form.querySelector('[data-clear]').addEventListener('click', () => {
      form.reset();
      filter();
    });
    filter();
  };

  all('[data-recipe]').forEach(setupRecipe);
  all('[data-recipe-filter]').forEach(setupIndex);
  document.addEventListener('keydown', (event) => {
    const cooking = document.querySelector('.recipe.is-cooking');
    if (event.key === 'Escape' && cooking) stopCooking(cooking);
  });
  document.addEventListener('visibilitychange', async () => {
    const cooking = document.querySelector('.recipe.is-cooking');
    if (cooking && document.visibilityState === 'visible' && !wake) {
      try {
        wake = await window.navigator.wakeLock.request('screen');
      } catch {
        wake = null;
      }
    }
  });
  renderLists();
}
