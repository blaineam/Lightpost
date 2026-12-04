// The only JavaScript a published site ships (besides the owner's own). All of
// it is an enhancement: with scripts off, links, photos, menus, slides and
// videos still work. Each function is serialised into the build, so each must
// be self-contained.

import { cheerMatches, initCheer } from './cheer.js';
import { createUnlocker } from './lock.js';
import { qrLite } from './qr-lite.js';
import { initEvents } from './runtime-events.js';
import { evaluateFormula, initPlay } from './play-client.js';
import { initRecipes } from './recipe-client.js';

/** Reveal-on-scroll, parallax, word bands, sliders, comparisons, countdowns and
 *  catalog filters for everything inside `scope`. Safe to call again for
 *  content added later (an unlocked page). */
export function enhance(window, scope) {
  const { document } = window;
  // Lightpost's own wording, in the site's language when one is set.
  const say = (text, ...values) => (window.lightpostText?.[text] ?? text).replace(/\{(\d)\}/g, (m, i) => values[i] ?? m);
  const root = document.body;
  const calm = Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  const all = (selector) => [...scope.querySelectorAll(selector)];
  const canObserve = 'IntersectionObserver' in window;

  // Content is only hidden once we know we can show it again.
  const targets = all('[data-reveal]');
  if (targets.length && canObserve) {
    const observer = new window.IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            const el = entry.target;
            el.classList.add('is-in');
            observer.unobserve(el);
            // Drop the stagger so later hover effects respond at once.
            window.setTimeout(() => el.classList.add('is-done'), 1200);
          }
        }
      },
      { rootMargin: '0px 0px -6% 0px' },
    );
    root.classList.add('reveal-ready');
    targets.forEach((el) => observer.observe(el));
  }

  // Parallax photos and the gliding word bands share one scroll painter.
  const layers = all('[data-parallax]');
  const bands = all('[data-drift]');
  const floating = all('.floats').flatMap((section) => [...section.querySelectorAll('.hero__media,.split__media,.grid>li,.shots>li')]);
  if ((layers.length || bands.length || floating.length) && !calm) {
    root.classList.add('parallax-ready');
    let queued = false;
    const paint = () => {
      queued = false;
      const height = window.innerHeight || 800;
      // -1 (leaving at the top) .. 0 (centred) .. 1 (arriving at the bottom).
      const position = (el) => {
        const r = el.getBoundingClientRect();
        return Math.max(-1, Math.min(1, (r.top + r.height / 2 - height / 2) / ((height + r.height) / 2)));
      };
      for (const layer of layers) {
        const picture = layer.firstElementChild;
        const p = position(layer.parentElement);
        const kind = layer.dataset.parallax;
        const shift = (amount) => `${(-p * amount).toFixed(3)}%`;
        const moves = {
          zoom: () => `scale(${(1 + ((1 - p) / 2) * 0.18).toFixed(4)})`,
          deep: () => `translate3d(0, ${shift(16)}, 0)`,
          reverse: () => `translate3d(0, ${shift(-11)}, 0)`,
          drift: () => `translate3d(${shift(9)}, 0, 0)`,
          turn: () => `rotate(${(p * 5).toFixed(3)}deg) scale(${(1.04 + Math.abs(p) * 0.05).toFixed(4)})`,
        };
        picture.style.transform = (moves[kind] ?? (() => `translate3d(0, ${shift(8)}, 0)`))();
      }
      // Neighbours travel at different speeds, which reads as depth.
      floating.forEach((el, i) => {
        el.style.transform = `translate3d(0, ${(position(el) * [26, 54, 38][i % 3]).toFixed(1)}px, 0)`;
      });
      bands.forEach((band, i) => {
        const shift = ((1 - position(band)) / 2) * 18;
        band.firstElementChild.style.transform = `translate3d(${(i % 2 ? shift - 18 : -shift).toFixed(3)}%, 0, 0)`;
      });
    };
    const request = () => {
      if (queued) return;
      queued = true;
      window.requestAnimationFrame(paint);
    };
    window.addEventListener('scroll', request, { passive: true });
    window.addEventListener('resize', request);
    paint();
  }

  // Background videos are silent loops: they play only while on screen, wait
  // for people who prefer less motion or less data, and can always be paused.
  for (const clip of all('video[data-bgvideo]')) {
    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = 'bgpause';
    let wanted = !calm && !window.navigator.connection?.saveData;
    let onScreen = !canObserve;
    const update = () => {
      toggle.toggleAttribute('data-paused', !wanted);
      toggle.setAttribute('aria-label', say(wanted ? 'Pause background video' : 'Play background video'));
      clip.muted = true;
      if (wanted && onScreen) clip.play()?.catch?.(() => {});
      else clip.pause();
    };
    toggle.addEventListener('click', () => {
      wanted = !wanted;
      update();
    });
    clip.closest('section').append(toggle);
    if (canObserve) {
      new window.IntersectionObserver((entries) => {
        onScreen = entries.at(-1).isIntersecting;
        update();
      }).observe(clip.closest('section'));
    }
    update();
  }

  for (const slider of all('[data-slider]')) {
    const track = slider.querySelector('.slider__track');
    const slides = [...track.children];
    if (slides.length < 2) continue;
    const fade = slider.dataset.transition === 'fade';
    const dots = slider.querySelector('.slider__dots');
    const play = slider.querySelector('.slider__play');
    let current = 0;
    const step = () => slides[1].offsetLeft - slides[0].offsetLeft;
    // With several slides in view there are fewer places to stop.
    const stops = () => {
      const size = step();
      const inView = size ? Math.max(1, Math.round(track.clientWidth / size)) : 1;
      return fade ? slides.length : Math.max(1, slides.length - inView + 1);
    };
    const mark = () => {
      [...dots.children].forEach((dot, i) => dot.setAttribute('aria-current', String(i === current)));
      if (fade) {
        slides.forEach((slide, i) => {
          slide.classList.toggle('is-current', i === current);
          slide.inert = i !== current;
        });
      }
    };
    const drawDots = () => {
      const count = stops();
      if (dots.children.length === count) return;
      dots.replaceChildren(...Array.from({ length: count }, (_, i) => {
        const dot = document.createElement('button');
        dot.type = 'button';
        dot.setAttribute('aria-label', say('Show slide {0}', i + 1));
        dot.addEventListener('click', () => go(i));
        return dot;
      }));
      current = Math.min(current, count - 1);
      mark();
    };
    const go = (index) => {
      const count = stops();
      current = ((index % count) + count) % count;
      if (!fade) track.scrollTo?.({ left: slides[current].offsetLeft - slides[0].offsetLeft, behavior: calm ? 'auto' : 'smooth' });
      mark();
    };
    if (fade) slider.classList.add('is-fade');
    slider.classList.add('is-ready');
    drawDots();
    mark();
    window.addEventListener('resize', drawDots);
    slider.querySelector('.slider__prev').addEventListener('click', () => go(current - 1));
    slider.querySelector('.slider__next').addEventListener('click', () => go(current + 1));
    track.addEventListener('keydown', (event) => {
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      event.preventDefault();
      go(current + (event.key === 'ArrowLeft' ? -1 : 1));
    });
    if (fade) {
      let startX = null;
      track.addEventListener('pointerdown', (event) => {
        startX = event.clientX;
      });
      track.addEventListener('pointerup', (event) => {
        const moved = startX === null ? 0 : event.clientX - startX;
        startX = null;
        if (Math.abs(moved) > 50) go(current + (moved < 0 ? 1 : -1));
      });
    } else {
      track.addEventListener('scroll', () => {
        if (!step()) return;
        current = Math.max(0, Math.min(stops() - 1, Math.round(track.scrollLeft / step())));
        mark();
      }, { passive: true });
    }

    const seconds = Number(slider.dataset.autoplay);
    if (play) {
      // Motion starts only for people who have not asked for less of it.
      let paused = calm || !seconds;
      let held = false;
      const label = () => {
        play.toggleAttribute('data-paused', paused);
        play.setAttribute('aria-label', say(paused ? 'Play slideshow' : 'Pause slideshow'));
      };
      play.addEventListener('click', () => {
        paused = !paused;
        label();
      });
      for (const [on, value] of [['mouseenter', true], ['mouseleave', false], ['focusin', true], ['focusout', false]]) {
        track.addEventListener(on, () => {
          held = value;
        });
      }
      label();
      if (seconds) {
        window.setInterval(() => {
          if (!paused && !held && !document.hidden) go(current + 1);
        }, seconds * 1000);
      }
    }
  }

  for (const box of all('[data-compare]')) {
    const range = box.querySelector('input');
    const set = () => box.style.setProperty('--pos', `${range.value}%`);
    box.classList.add('is-ready');
    range.addEventListener('input', set);
    set();
  }

  for (const box of all('[data-countdown]')) {
    const end = new Date(box.dataset.countdown).getTime();
    const done = box.querySelector('.count__done');
    const units = box.querySelector('.count__units');
    let timer;
    const tick = () => {
      const left = Math.max(0, Math.floor((end - Date.now()) / 1000));
      const values = { d: Math.floor(left / 86400), h: Math.floor(left / 3600) % 24, m: Math.floor(left / 60) % 60, s: left % 60 };
      for (const [key, value] of Object.entries(values)) units.querySelector(`[data-unit="${key}"]`).textContent = String(value);
      if (!left) {
        // A deadline that has passed says so; it never quietly restarts.
        box.classList.remove('is-ready');
        done.hidden = false;
        window.clearInterval(timer);
      }
    };
    box.classList.add('is-ready');
    timer = window.setInterval(tick, 1000);
    tick();
  }

  // Tabs: one panel at a time, arrow keys between them.
  for (const [n, box] of all('[data-tabs]').entries()) {
    const panels = [...box.children];
    if (panels.length < 2) continue;
    const bar = document.createElement('div');
    bar.className = 'tabs-bar';
    bar.setAttribute('role', 'tablist');
    const buttons = panels.map((panel, i) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.id = `tab-${n}-${i}`;
      button.setAttribute('role', 'tab');
      button.setAttribute('aria-controls', panel.id);
      button.textContent = panel.querySelector('.tab__title')?.textContent ?? String(i + 1);
      panel.setAttribute('role', 'tabpanel');
      panel.setAttribute('aria-labelledby', button.id);
      panel.tabIndex = 0;
      bar.append(button);
      return button;
    });
    const pick = (index, focus) => {
      const at = (index + panels.length) % panels.length;
      panels.forEach((panel, i) => {
        panel.hidden = i !== at;
        buttons[i].setAttribute('aria-selected', String(i === at));
        buttons[i].tabIndex = i === at ? 0 : -1;
      });
      if (focus) buttons[at].focus();
    };
    bar.addEventListener('click', (event) => {
      const at = buttons.indexOf(event.target.closest('[role="tab"]'));
      if (at >= 0) pick(at);
    });
    bar.addEventListener('keydown', (event) => {
      const at = buttons.indexOf(event.target);
      // Tabs read from the right in right to left languages.
      const step = document.documentElement.dir === 'rtl' ? -1 : 1;
      const to = { ArrowRight: at + step, ArrowLeft: at - step, Home: 0, End: panels.length - 1 }[event.key];
      if (to === undefined) return;
      event.preventDefault();
      pick(to, true);
    });
    box.classList.add('is-ready');
    box.prepend(bar);
    pick(0);
  }

  // Tables whose owner lets visitors search: typing hides the rows without the words.
  for (const box of all('[data-filter]')) {
    const table = box.nextElementSibling?.querySelector('tbody');
    if (!table) continue;
    const input = box.querySelector('input');
    const none = box.querySelector('.table-filter__none');
    const status = box.querySelector('[data-count]');
    input.addEventListener('input', () => {
      const words = input.value.toLowerCase().split(/\s+/).filter(Boolean);
      let shown = 0;
      for (const row of table.rows) {
        const text = row.textContent.toLowerCase();
        row.hidden = !words.every((word) => text.includes(word));
        if (!row.hidden) shown += 1;
      }
      none.hidden = shown > 0;
      status.textContent = words.length ? status.dataset.count.replace('{n}', shown) : '';
    });
    box.hidden = false;
  }

  // Tables whose owner lets visitors sort: each column name becomes a button
  // that cycles ascending, descending, and back to the written order.
  for (const table of all('table[data-sort]')) {
    const body = table.tBodies[0];
    const heads = [...table.querySelectorAll('thead th')];
    const original = [...body.rows];
    const plain = /^[-+−(]?[$€£¥]?\s?[-+−]?\d[\d,.\s']*%?\)?$/;
    // 2026-03-05, 5 March 2026, Mar 5, 2026: dates sort by the day they name, not by spelling.
    const dated = /^(\d{4}-\d{2}-\d{2}([T ][\d:]+)?|\d{1,2} [A-Za-z]{3,9}\.? \d{4}|[A-Za-z]{3,9}\.? \d{1,2},? \d{4})$/;
    const value = (row, at) => {
      const text = (row.cells[at]?.textContent ?? '').trim();
      if (dated.test(text) && !Number.isNaN(Date.parse(text))) return Date.parse(text);
      return plain.test(text) ? Number(text.replace(/^\((.*)\)$/, '-$1').replace('−', '-').replace(/[^\d.-]/g, '')) : text;
    };
    heads.forEach((head, at) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'sort';
      button.append(...head.childNodes);
      head.append(button);
      head.setAttribute('aria-sort', 'none');
      button.addEventListener('click', () => {
        const next = { none: 'ascending', ascending: 'descending', descending: 'none' }[head.getAttribute('aria-sort')];
        for (const other of heads) other.setAttribute('aria-sort', 'none');
        head.setAttribute('aria-sort', next);
        const rows = next === 'none' ? original : [...original].sort((a, b) => {
          const [x, y] = [value(a, at), value(b, at)];
          const [nx, ny] = [typeof x === 'number', typeof y === 'number'];
          const order = nx && ny ? x - y : nx !== ny ? (nx ? -1 : 1) : String(x).localeCompare(String(y), undefined, { numeric: true, sensitivity: 'base' });
          return next === 'ascending' ? order : -order;
        });
        body.append(...rows);
      });
    });
  }

  for (const button of all('[data-copy]')) {
    if (!window.navigator.clipboard) continue;
    button.hidden = false;
    const label = button.textContent;
    button.addEventListener('click', () => {
      window.navigator.clipboard.writeText(button.previousElementSibling.textContent).then(() => {
        button.textContent = say('Copied');
        window.setTimeout(() => { button.textContent = label; }, 2000);
      }, () => {});
    });
  }

  // Light and dark, by the visitor's choice (kept on their device only).
  for (const button of all('[data-theme-switch]')) {
    const root = document.documentElement;
    const start = button.dataset.themeSwitch;
    const now = () => root.dataset.theme || (start === 'auto' ? (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : start);
    const paint = () => {
      const dark = now() === 'dark';
      button.dataset.state = dark ? 'dark' : 'light';
      button.querySelector('.sr-only').textContent = say(dark ? 'Switch to light theme' : 'Switch to dark theme');
    };
    button.hidden = false;
    paint();
    button.addEventListener('click', () => {
      const next = now() === 'dark' ? 'light' : 'dark';
      root.dataset.theme = next;
      try {
        window.localStorage.setItem('porchlight-theme', next);
      } catch {
        // Private windows may refuse; it still changes for this visit.
      }
      paint();
    });
  }

  // “/” opens the search, as on many sites.
  document.addEventListener('keydown', (event) => {
    if (event.key !== '/' || event.metaKey || event.ctrlKey || event.altKey || event.target.closest?.('input, textarea, select, [contenteditable]')) return;
    const open = document.querySelector('[data-site-search]');
    if (open && !open.hidden) {
      event.preventDefault();
      open.click();
    }
  });

  // Search the site's own words: a small box over the page.
  for (const button of all('[data-site-search]')) {
    button.hidden = false;
    let box = null;
    let words = null;
    button.addEventListener('click', async () => {
      if (!box) {
        box = document.createElement('dialog');
        box.className = 'finder';
        box.setAttribute('aria-label', say('Search this site'));
        const form = document.createElement('form');
        form.className = 'finder__box';
        form.method = 'dialog';
        const input = document.createElement('input');
        input.type = 'search';
        input.setAttribute('aria-label', say('Search this site'));
        input.placeholder = say('Search this site');
        const close = document.createElement('button');
        close.className = 'btn btn--ghost btn--small';
        close.textContent = say('Close');
        form.append(input, close);
        const list = document.createElement('ul');
        list.className = 'finder__list';
        const note = document.createElement('p');
        note.className = 'finder__none';
        note.setAttribute('role', 'status');
        box.append(form, list, note);
        document.body.append(box);
        const root = new URL('../', new URL(button.dataset.siteSearch, window.location.href));
        // Higher is better: a match in the title beats one in the words, and
        // the start of a word beats the middle of one. Every term must match.
        const rank = (entry, terms) => {
          const title = ` ${entry.h.toLowerCase()}`;
          const page = ` ${entry.p.toLowerCase()}`;
          const text = ` ${entry.x.toLowerCase()}`;
          let total = 0;
          for (const term of terms) {
            let points = 0;
            if (title === ` ${term}`) points += 12;
            else if (title.includes(` ${term}`)) points += 8;
            else if (title.includes(term)) points += 4;
            if (page.includes(term)) points += 2;
            if (text.includes(` ${term}`)) points += 2;
            else if (text.includes(term)) points += 1;
            if (!points) return 0;
            total += points;
          }
          return total;
        };
        // The matched words in bold, with no markup ever built from the page's text.
        const mark = (into, text, terms) => {
          const lower = text.toLowerCase();
          const spans = terms.map((t) => [lower.indexOf(t), t.length]).filter(([at]) => at >= 0).sort((x, y) => x[0] - y[0]);
          let from = 0;
          for (const [at, length] of spans) {
            if (at < from) continue;
            into.append(document.createTextNode(text.slice(from, at)));
            const bold = document.createElement('mark');
            bold.textContent = text.slice(at, at + length);
            into.append(bold);
            from = at + length;
          }
          into.append(document.createTextNode(text.slice(from)));
        };
        const snippet = (entry, terms) => {
          const lower = entry.x.toLowerCase();
          const at = Math.min(...terms.map((t) => lower.indexOf(t)).filter((n) => n >= 0), Infinity);
          if (at === Infinity) return entry.x.slice(0, 90);
          const start = Math.max(0, at - 40);
          return `${start ? '…' : ''}${entry.x.slice(start, start + 110)}${start + 110 < entry.x.length ? '…' : ''}`;
        };
        const show = () => {
          const terms = input.value.toLowerCase().split(/\s+/).filter(Boolean);
          list.replaceChildren();
          note.textContent = '';
          if (!terms.length || !words) return;
          const found = words
            .map((entry) => [rank(entry, terms), entry])
            .filter(([points]) => points)
            .sort((x, y) => y[0] - x[0])
            .slice(0, 8)
            .map(([, entry]) => entry);
          for (const entry of found) {
            const item = document.createElement('li');
            const link = document.createElement('a');
            link.href = new URL(entry.u, root).href;
            const title = document.createElement('span');
            mark(title, entry.h, terms);
            const where = document.createElement('small');
            where.textContent = entry.p;
            const around = document.createElement('small');
            around.className = 'finder__snippet';
            mark(around, snippet(entry, terms), terms);
            link.append(title, where, around);
            link.addEventListener('click', () => box.close());
            item.append(link);
            list.append(item);
          }
          note.textContent = found.length ? say(found.length === 1 ? '1 result' : '{0} results', found.length) : say('Nothing matches. Try another word.');
        };
        input.addEventListener('input', show);
        // A search box would only clear itself on the first press.
        input.addEventListener('keydown', (event) => {
          if (event.key === 'Escape') box.close();
          // The arrow keys walk the results, and Enter takes the best one.
          if (event.key === 'ArrowDown') {
            event.preventDefault();
            list.querySelector('a')?.focus();
          }
        });
        form.addEventListener('submit', (event) => {
          event.preventDefault();
          list.querySelector('a')?.click();
        });
        list.addEventListener('keydown', (event) => {
          const links = [...list.querySelectorAll('a')];
          const at = links.indexOf(document.activeElement);
          if (!['ArrowDown', 'ArrowUp'].includes(event.key) || at < 0) return;
          event.preventDefault();
          (links[at + (event.key === 'ArrowDown' ? 1 : -1)] ?? input).focus();
        });
        box.addEventListener('click', (event) => event.target === box && box.close());
        try {
          words = await (await window.fetch(button.dataset.siteSearch)).json();
        } catch {
          words = [];
        }
      }
      box.showModal();
      box.querySelector('input').focus();
    });
  }

  // A long gallery shows its first photos until asked for the rest. Choosing a
  // category or an order means looking through all of them.
  for (const more of all('[data-show-all]')) {
    const list = scope.querySelector(`[data-gallery="${more.dataset.showAll}"]`);
    list.classList.add('is-capped');
    more.hidden = false;
    const open = () => {
      list.classList.remove('is-capped');
      more.hidden = true;
    };
    more.addEventListener('click', open);
    const section = more.closest('section');
    section.addEventListener('change', (event) => event.target.matches('[data-sort]') && open());
    section.addEventListener('click', (event) => event.target.closest('[data-filter]') && open());
  }

  // Gallery sorting: rearranges the photos already on the page.
  for (const tools of all('[data-gallery-tools]')) {
    tools.hidden = false;
    const sort = tools.querySelector('[data-sort]');
    if (!sort) continue;
    const list = scope.querySelector(`[data-gallery="${sort.dataset.sort}"]`);
    const original = [...list.children];
    const words = (item) => item.querySelector('figcaption')?.textContent || item.querySelector('img')?.alt || '';
    sort.addEventListener('change', () => {
      let order = [...original];
      if (sort.value === 'az') order.sort((a, b) => words(a).localeCompare(words(b)));
      if (sort.value === 'reverse') order.reverse();
      if (sort.value === 'shuffle') {
        for (let i = order.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [order[i], order[j]] = [order[j], order[i]];
        }
      }
      list.append(...order);
    });
  }

  for (const tools of all('[data-catalog]')) {
    const section = tools.closest('section');
    const products = [...section.querySelectorAll('[data-item]')];
    const search = tools.querySelector('input');
    const status = tools.querySelector('[role="status"]');
    const chips = [...tools.querySelectorAll('[data-filter]')];
    let category = '';
    const apply = () => {
      const words = (search?.value ?? '').trim().toLowerCase().split(/\s+/).filter(Boolean);
      let shown = 0;
      for (const product of products) {
        const match = (!category || product.dataset.category === category) && words.every((w) => product.dataset.search.includes(w));
        product.hidden = !match;
        if (match) {
          shown += 1;
          product.classList.add('is-in');
        }
      }
      status.textContent = shown === products.length ? '' : shown ? say('Showing {0} of {1}', shown, products.length) : say('Nothing matches. Try another word.');
    };
    search?.addEventListener('input', apply);
    for (const chip of chips) {
      chip.addEventListener('click', () => {
        category = chip.dataset.filter;
        chips.forEach((c) => c.setAttribute('aria-pressed', String(c === chip)));
        apply();
      });
    }
    tools.hidden = false;
  }

  // "Save as PDF" uses the browser's own print dialog: real, selectable text.
  for (const holder of all('[data-print]')) {
    holder.querySelector('button').addEventListener('click', () => window.print());
    holder.hidden = false;
  }

  // Campaign tags (utm_...) travel with sign-ups so you can see what worked.
  const campaign = [...new URLSearchParams(window.location.search)].filter(([key]) => /^utm_[a-z_]{1,20}$/.test(key));
  for (const form of all('form[data-utm]')) {
    for (const [key, value] of campaign) {
      const input = document.createElement('input');
      input.type = 'hidden';
      input.name = key;
      input.value = value.slice(0, 120);
      form.append(input);
    }
  }
}

export function initSite(window, enhanceScope = enhance) {
  const { document } = window;
  // Lightpost's own wording, in the site's language when one is set.
  const say = (text, ...values) => (window.lightpostText?.[text] ?? text).replace(/\{(\d)\}/g, (m, i) => values[i] ?? m);
  const root = document.body;
  enhanceScope(window, document);

  // A see-through header turns solid once the page has moved under it.
  const clear = document.querySelector('.site-header--clear.is-over.is-sticky');
  if (clear) {
    const settle = () => clear.classList.toggle('is-stuck', window.scrollY > 80);
    window.addEventListener('scroll', settle, { passive: true });
    settle();
  }

  // A form with no service behind it hands the message to the visitor's own email app.
  document.addEventListener('submit', (event) => {
    const form = event.target.closest && event.target.closest('form[data-mailto]');
    if (!form) return;
    event.preventDefault();
    const value = (name) => (form.elements[name] ? form.elements[name].value.trim() : '');
    const body = `${value('body')}\n\n${value('name')} <${value('email')}>`;
    const hand = document.createElement('a');
    hand.href = `mailto:${form.dataset.mailto}?subject=${encodeURIComponent(value('subject'))}&body=${encodeURIComponent(body)}`;
    document.body.append(hand);
    hand.click();
    hand.remove();
  });

  // Forms, sign-ups and the help desk talk to the owner's own Lightpost server; a visit is counted without cookies.
  const asked = (url, body) => window.fetch(url, { method: body ? 'POST' : 'GET', ...(body && { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }) })
    .then(async (response) => {
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error ?? 'server');
      return data;
    });
  const fieldsOf = (form) => Object.fromEntries([...form.elements].filter((x) => x.name && x.type !== 'submit' && x.type !== 'checkbox' && x.name !== '_hp').map((x) => [x.name, x.value.trim()]));
  const say2 = (form, text, bad) => {
    const note = form.querySelector('.form__status');
    if (note) {
      note.textContent = text;
      note.classList.toggle('is-bad', Boolean(bad));
    }
  };
  const failed = () => say('Something went wrong. Please try again in a moment.');
  const hp = (form) => (form.elements._hp ? form.elements._hp.value : '');

  const thread = async (holder, base, token) => {
    const box = holder.querySelector('[data-help-thread]');
    const open = holder.querySelector('[data-help-open]');
    box.replaceChildren();
    try {
      const ticket = await asked(`${base}/t/${token}`);
      open.hidden = true;
      box.hidden = false;
      const add = (tag, text, className) => {
        const el = document.createElement(tag);
        el.textContent = text;
        if (className) el.className = className;
        box.append(el);
        return el;
      };
      add('h3', ticket.subject);
      const keep = add('p', say('Keep this link. It is how you will see our answer:'), 'fineprint');
      const link = add('input', '', 'help__link');
      // The sentence above the link is the link's name for a screen reader.
      keep.id = `lp-help-keep-${token.slice(0, 8)}`;
      link.setAttribute('aria-labelledby', keep.id);
      link.readOnly = true;
      link.value = `${window.location.origin}${window.location.pathname}#ticket=${token}`;
      link.addEventListener('focus', () => link.select());
      const list = document.createElement('ul');
      list.className = 'help__messages';
      for (const m of ticket.messages) {
        const item = document.createElement('li');
        item.className = `help__message help__message--${m.from}`;
        const who = document.createElement('strong');
        who.textContent = m.from === 'owner' ? say('From us') : say('You');
        const when = document.createElement('time');
        when.textContent = new Date(m.at).toLocaleString(document.documentElement.lang || undefined);
        const body = document.createElement('p');
        body.textContent = m.body;
        item.append(who, ' ', when, body);
        list.append(item);
      }
      box.append(list);
      if (ticket.status === 'closed') add('p', say('This request is closed. Send a reply to open it again.'), 'fineprint');
      const form = document.createElement('form');
      form.className = 'form';
      const label = document.createElement('label');
      label.textContent = say('Your reply');
      const area = document.createElement('textarea');
      area.rows = 4;
      area.required = true;
      area.id = `${holder.id || 'help'}-reply`;
      label.htmlFor = area.id;
      const send = document.createElement('button');
      send.className = 'btn';
      send.type = 'submit';
      send.textContent = say('Send reply');
      const status = document.createElement('p');
      status.className = 'form__status';
      status.setAttribute('role', 'status');
      form.append(label, area, send, status);
      form.addEventListener('submit', async (event) => {
        event.preventDefault();
        send.disabled = true;
        status.textContent = say('Sending…');
        try {
          await asked(`${base}/t/${token}/reply`, { message: area.value.trim() });
          await thread(holder, base, token);
        } catch {
          send.disabled = false;
          status.textContent = failed();
        }
      });
      box.append(form);
    } catch {
      box.hidden = false;
      const note = document.createElement('p');
      note.textContent = say('We could not find that request.');
      box.append(note);
    }
  };

  for (const holder of document.querySelectorAll('[data-edge-help]')) {
    const token = /(?:^|[#&])ticket=([\w-]{20,64})/.exec(window.location.hash)?.[1];
    if (token) thread(holder, holder.dataset.edgeHelp, token);
  }

  document.addEventListener('submit', async (event) => {
    const form = event.target.closest && event.target.closest('form[data-edge-form], form[data-edge-signup], form[data-help-open]');
    if (!form) return;
    event.preventDefault();
    const button = form.querySelector('button[type=submit]');
    button.disabled = true;
    say2(form, say('Sending…'));
    try {
      if (form.dataset.helpOpen !== undefined) {
        const holder = form.closest('[data-edge-help]');
        const made = await asked(`${holder.dataset.edgeHelp}/t`, { ...fieldsOf(form), _hp: hp(form) });
        window.history.replaceState(null, '', `#ticket=${made.token}`);
        await thread(holder, holder.dataset.edgeHelp, made.token);
      } else if (form.dataset.edgeSignup) {
        const { email = '', name = '' } = fieldsOf(form);
        const agreed = form.querySelector('.consent span');
        await asked(form.dataset.edgeSignup, { email, name, consent: form.elements.consent ? form.elements.consent.checked : false, consentText: agreed ? agreed.textContent : '', source: window.location.pathname, _hp: hp(form) });
        form.reset();
        say2(form, form.dataset.edgeSent);
      } else {
        await asked(form.dataset.edgeForm, { fields: fieldsOf(form), _hp: hp(form) });
        form.reset();
        say2(form, form.dataset.edgeSent);
      }
    } catch {
      say2(form, failed(), true);
    }
    button.disabled = false;
  });

  // One small note per page view: the page and where the visitor came from, nothing else, unless they asked not to be counted.
  const counter = document.querySelector('meta[name="lightpost-edge"]');
  const nav = window.navigator;
  if (counter && nav.doNotTrack !== '1' && !nav.globalPrivacyControl) {
    const note = JSON.stringify({ path: window.location.pathname, referrer: document.referrer });
    if (!(nav.sendBeacon && nav.sendBeacon(`${counter.content}/v`, note))) window.fetch(`${counter.content}/v`, { method: 'POST', body: note, keepalive: true }).catch(() => {});
  }

  // Click-to-load players: no third party hears from a visitor until they ask.
  document.addEventListener('click', (event) => {
    const play = event.target.closest('.embed__play');
    if (!play || event.metaKey || event.ctrlKey || event.shiftKey) return;
    const box = play.closest('[data-embed]');
    const frame = document.createElement('iframe');
    frame.src = box.dataset.embed;
    frame.title = box.dataset.title;
    frame.allow = 'autoplay; encrypted-media; fullscreen; picture-in-picture';
    frame.allowFullscreen = true;
    frame.referrerPolicy = 'strict-origin-when-cross-origin';
    event.preventDefault();
    box.replaceChildren(frame);
    frame.focus();
  });

  // Mega menus: one open at a time, closed by Escape, a tap outside or choosing a link.
  const panels = Array.from(document.querySelectorAll('.nav .mega'));
  if (panels.length) {
    const closeAll = (except) => { for (const p of panels) if (p !== except) p.open = false; };
    for (const p of panels) p.addEventListener('toggle', () => { if (p.open) closeAll(p); });
    document.addEventListener('keydown', (event) => {
      const open = panels.find((p) => p.open);
      if (event.key === 'Escape' && open) {
        open.open = false;
        open.querySelector('summary').focus();
      }
    });
    document.addEventListener('click', (event) => {
      for (const p of panels) if (p.open && (!p.contains(event.target) || event.target.closest('a'))) p.open = false;
    });
  }

  // Close the phone menu with Escape or a tap outside.
  const menu = document.querySelector('.menu-toggle');
  if (menu) {
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && menu.open) {
        menu.open = false;
        menu.querySelector('summary').focus();
      }
    });
    document.addEventListener('click', (event) => {
      if (menu.open && (!menu.contains(event.target) || event.target.closest('a'))) menu.open = false;
    });
  }

  // Full-screen photo viewer on a native <dialog> (focus trap and Esc built in).
  let dialog;
  let group = [];
  let position = 0;
  const show = (index) => {
    position = (index + group.length) % group.length;
    const link = group[position];
    const img = dialog.querySelector('img');
    img.src = link.href;
    img.alt = link.querySelector('img').alt;
    dialog.querySelector('.lightbox__caption').textContent = link.dataset.caption || '';
    dialog.querySelector('.lightbox__count').textContent = `${position + 1} / ${group.length}`;
  };
  // The viewer's slideshow moves only when someone presses play.
  let timer = 0;
  const playing = (on) => {
    window.clearInterval(timer);
    timer = on ? window.setInterval(() => show(position + 1), 4000) : 0;
    const button = dialog.querySelector('[data-act="play"]');
    button.hidden = group.length < 2;
    button.textContent = say(on ? 'Pause slideshow' : 'Play slideshow');
  };
  // Photos filtered out of sight are not part of the show.
  const photos = (id) => [...document.querySelectorAll(`a[data-lightbox="${id}"]`)].filter((a) => !a.closest('[hidden]'));
  const open = (id, link, play) => {
    if (!dialog) build();
    if (typeof dialog.showModal !== 'function') return false;
    group = photos(id);
    if (!group.length) return false;
    show(Math.max(0, group.indexOf(link)));
    dialog.showModal();
    playing(play);
    return true;
  };
  const build = () => {
    dialog = document.createElement('dialog');
    dialog.className = 'lightbox';
    dialog.setAttribute('aria-label', say('Photo viewer'));
    dialog.innerHTML =
      '<div class="lightbox__bar"><span class="lightbox__count" aria-live="polite"></span><button type="button" data-act="play"></button><button type="button" data-act="close">Close</button></div><img alt=""><div class="lightbox__foot"><button type="button" data-act="prev" aria-label="Previous photo">&#8249;</button><p class="lightbox__caption"></p><button type="button" data-act="next" aria-label="Next photo">&#8250;</button></div>';
    dialog.querySelector('[data-act="close"]').textContent = say('Close');
    dialog.querySelector('[data-act="prev"]').setAttribute('aria-label', say('Previous photo'));
    dialog.querySelector('[data-act="next"]').setAttribute('aria-label', say('Next photo'));
    dialog.addEventListener('click', (event) => {
      const act = event.target.dataset.act;
      if (act === 'play') playing(!timer);
      if (act === 'close') dialog.close();
      // Stepping by hand stops the show.
      if (act === 'prev' || act === 'next') {
        playing(false);
        show(position + (act === 'next' ? 1 : -1));
      }
    });
    dialog.addEventListener('keydown', (event) => {
      const step = document.documentElement.dir === 'rtl' ? -1 : 1;
      if (event.key === 'ArrowLeft') show(position - step);
      if (event.key === 'ArrowRight') show(position + step);
    });
    let startX = null;
    dialog.addEventListener('pointerdown', (event) => {
      startX = event.clientX;
    });
    dialog.addEventListener('pointerup', (event) => {
      const moved = startX === null ? 0 : event.clientX - startX;
      startX = null;
      const step = document.documentElement.dir === 'rtl' ? -1 : 1;
      if (Math.abs(moved) > 60) show(position + step * (moved < 0 ? 1 : -1));
    });
    dialog.addEventListener('close', () => playing(false));
    root.append(dialog);
  };
  document.addEventListener('click', (event) => {
    const start = event.target.closest('[data-play]');
    if (start) {
      open(start.dataset.play, null, true);
      return;
    }
    const link = event.target.closest('a[data-lightbox]');
    if (!link || event.metaKey || event.ctrlKey || event.shiftKey) return;
    if (open(link.dataset.lightbox, link, false)) event.preventDefault();
  });
}

/** Password pages and locked downloads. */
export function initLocks(window, unlock, enhanceScope = enhance) {
  const { document } = window;
  // Lightpost's own wording, in the site's language when one is set.
  const say = (text, ...values) => (window.lightpostText?.[text] ?? text).replace(/\{(\d)\}/g, (m, i) => values[i] ?? m);
  const insecure = !window.crypto?.subtle;
  const explain = (error) => say(insecure ? 'This only works over a secure (https) address.' : error.message);

  for (const gate of document.querySelectorAll('[data-gate]')) {
    const form = gate.querySelector('form');
    const status = gate.querySelector('.gate__status');
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      status.textContent = say('Opening…');
      try {
        const key = await unlock.passwordKey(form.querySelector('input').value, gate.dataset.salt);
        let html = await unlock.openText(gate.dataset.gate, key, `page:${gate.dataset.page}`);
        // Pages with their own photos carry a list of encrypted files to open.
        if (html.startsWith('{')) {
          const sealed = JSON.parse(html);
          html = sealed.main;
          for (const asset of sealed.assets) {
            const response = await window.fetch(asset.url);
            if (!response.ok) throw new Error('A file on this page could not be opened.');
            const bytes = await unlock.openBytes(new Uint8Array(await response.arrayBuffer()), key, `asset:${gate.dataset.page}:${asset.n}`);
            html = html.split(asset.token).join(window.URL.createObjectURL(new window.Blob([bytes], { type: asset.type })));
          }
        }
        // This HTML was produced and encrypted by the owner's own editor.
        const holder = document.createElement('div');
        holder.innerHTML = html;
        const main = gate.parentElement;
        main.replaceChildren(...holder.childNodes);
        enhanceScope(window, main);
        main.focus();
      } catch (error) {
        status.textContent = explain(error);
      }
    });
  }

  const hash = new URLSearchParams(window.location.hash.slice(1));
  const linkKey = hash.get('key');
  const linkCode = hash.get('code');
  // Take the secret out of the address bar and history straight away.
  if (linkKey || linkCode) window.history.replaceState(null, '', window.location.pathname + window.location.search);

  for (const box of document.querySelectorAll('[data-unlock]')) {
    const product = box.dataset.product;
    const details = box.querySelector('details');
    const form = box.querySelector('form');
    const status = box.querySelector('.unlock__status');
    const result = box.querySelector('.unlock__result');
    const open = async (getKey) => {
      status.textContent = say('Unlocking…');
      try {
        const key = await getKey();
        const response = await window.fetch(box.dataset.unlock);
        if (!response.ok) throw new Error('The file could not be downloaded. Try again.');
        const file = await unlock.open(new Uint8Array(await response.arrayBuffer()), key, product);
        const link = result.querySelector('a');
        link.href = window.URL.createObjectURL(new window.Blob([file.bytes], { type: 'application/octet-stream' }));
        link.download = file.name;
        link.textContent = say('Save {0}', file.name);
        form.hidden = true;
        result.hidden = false;
        status.textContent = say('Unlocked. Save your file somewhere safe.');
        link.focus();
      } catch (error) {
        status.textContent = explain(error);
      }
    };
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      const value = (name) => form.querySelector(`[name="${name}"]`).value;
      open(() => unlock.keyFromCode(value('code'), value('email'), product));
    });
    // "#key=<product>.<key>" or "#code=<personal code>" opens the right box.
    const [target, secret] = (linkKey || '').split('.');
    if (secret && target === product) {
      details.open = true;
      open(async () => unlock.fromText(secret));
    } else if (linkCode) {
      details.open = true;
      form.querySelector('[name="code"]').value = linkCode;
      status.textContent = say('Now enter the email address you bought it with.');
    }
  }
}

/** Applies a chosen theme before anything is drawn. */
export const THEME_SCRIPT = '(function(){try{var t=localStorage.getItem("porchlight-theme");if(t==="dark"||t==="light")document.documentElement.setAttribute("data-theme",t)}catch(e){}})();\n';

/**
 * Offer, or choose, the language a visitor's device asks for, when the site has
 * it. A language picked from the menu is remembered on the device and always
 * wins. Nothing is sent anywhere.
 */
export function initLanguage(window) {
  const { document } = window;
  const menu = document.querySelector('.langs[data-auto]');
  if (!menu) return;
  const links = Array.from(menu.querySelectorAll('a[hreflang]'));
  const here = links.find((a) => a.hasAttribute('aria-current')) || links[0];
  const store = (kind, key, value) => {
    try {
      if (value === undefined) return window[kind].getItem(key) || '';
      window[kind].setItem(key, value);
    } catch {
      // A private window may refuse; the choice then lasts for this visit only.
    }
    return '';
  };
  const keep = (code) => store('localStorage', 'lightpost-lang', code);
  links.forEach((a) => a.addEventListener('click', () => keep(a.hreflang)));
  const aliases = { 'zh-tw': 'zh-hant', 'zh-hk': 'zh-hant', 'zh-mo': 'zh-hant', 'zh-cn': 'zh-hans', 'zh-sg': 'zh-hans', zh: 'zh-hans', nn: 'nb', no: 'nb' };
  const find = (tag) => {
    const lower = String(tag).toLowerCase();
    const wanted = aliases[lower] || lower;
    const primary = wanted.split('-')[0];
    const same = (a) => a.hreflang.toLowerCase();
    // Simplified and Traditional Chinese are different writing, so one is never offered for the other.
    return links.find((a) => same(a) === wanted) || links.find((a) => same(a) === (aliases[primary] || primary)) || (primary !== 'zh' && links.find((a) => same(a).split('-')[0] === primary));
  };
  const saved = store('localStorage', 'lightpost-lang');
  const asked = saved ? [saved] : Array.from(window.navigator.languages && window.navigator.languages.length ? window.navigator.languages : [window.navigator.language]);
  let target;
  for (const tag of asked) {
    target = tag && find(tag);
    if (target) break;
  }
  if (!target || target === here) return;
  const within = document.referrer && new URL(document.referrer, window.location.href).origin === window.location.origin;
  if (menu.dataset.auto === 'switch') {
    // Only a visitor arriving from outside, and only once, so nobody is bounced back and forth.
    if (!within && !store('sessionStorage', 'lightpost-lang-sent')) {
      store('sessionStorage', 'lightpost-lang-sent', '1');
      window.location.replace(target.href);
    }
    return;
  }
  if (store('sessionStorage', 'lightpost-lang-asked')) return;
  store('sessionStorage', 'lightpost-lang-asked', '1');
  const bar = document.createElement('div');
  bar.className = 'lang-notice';
  bar.setAttribute('role', 'region');
  bar.setAttribute('aria-label', target.textContent);
  bar.lang = target.hreflang;
  const text = document.createElement('p');
  text.textContent = target.dataset.prompt || target.textContent;
  const go = document.createElement('a');
  go.className = 'btn';
  go.href = target.href;
  go.hreflang = target.hreflang;
  go.textContent = target.textContent;
  go.addEventListener('click', () => keep(target.hreflang));
  const stay = document.createElement('button');
  stay.type = 'button';
  stay.className = 'btn btn--ghost';
  stay.textContent = target.dataset.stay || 'OK';
  stay.addEventListener('click', () => {
    keep(here.hreflang);
    bar.remove();
  });
  bar.append(text, go, stay);
  document.body.append(bar);
}

/**
 * Members: sign-in, the account page, and members-only pages and sections. Everything talks to the owner's
 * own Lightpost server. A locked piece is only ever fetched with the member's session, so a visitor who
 * may not open it never receives it. The sign-in link carries its secret after "#", which a browser never
 * sends anywhere, and it is taken out of the address bar at once.
 */
export function initMembers(window, enhanceScope = enhance) {
  const { document } = window;
  const say = (text, ...values) => (window.lightpostText?.[text] ?? text).replace(/\{(\d)\}/g, (m, i) => values[i] ?? m);
  const KEY = 'lightpost-member';
  const BACK = 'lightpost-return';
  const keep = (key, value, area = 'localStorage') => {
    try {
      if (value) window[area].setItem(key, value);
      else window[area].removeItem(key);
    } catch { /* it is simply not remembered */ }
  };
  const recall = (key, area = 'localStorage') => {
    try {
      return window[area].getItem(key);
    } catch {
      return null;
    }
  };
  const saved = () => {
    try {
      return JSON.parse(recall(KEY) ?? 'null');
    } catch {
      return null;
    }
  };
  const lang = document.documentElement.lang || undefined;
  const day = (ms) => new Date(ms).toLocaleDateString(lang);
  // A cookie works only where the server and the website are one site; anywhere else the session is kept here.
  const near = (edge) => {
    const here = window.location.hostname.replace(/^www\./, '');
    const there = new URL(edge).hostname;
    return there === here || there.endsWith(`.${here}`);
  };

  const call = async (edge, method, path, body, session = saved(), as = 'json') => {
    const headers = {};
    if (body !== undefined) headers['content-type'] = 'application/json';
    if (session?.token) headers.authorization = `Bearer ${session.token}`;
    else if (session?.csrf && method !== 'GET') headers['x-lp-csrf'] = session.csrf;
    try {
      const response = await window.fetch(edge + path, { method, headers, ...(session?.cookie && { credentials: 'include' }), ...(body !== undefined && { body: JSON.stringify(body) }) });
      const data = response.ok && as === 'blob' ? await response.blob() : await response.json().catch(() => ({}));
      return { ok: response.ok, status: response.status, data };
    } catch {
      return { ok: false, status: 0, data: {} };
    }
  };
  const remember = (edge, data) => keep(KEY, JSON.stringify({ edge, csrf: data.csrf, ...(data.session ? { token: data.session } : { cookie: true }) }));
  const forget = () => keep(KEY, '');
  const note = (where, text, bad) => {
    const el = where.querySelector('[data-lp-note]');
    if (el) {
      el.textContent = text;
      el.classList.toggle('is-bad', Boolean(bad));
    }
  };
  const failure = () => say('Something went wrong. Please try again in a moment.');
  const money = (cents, currency) => {
    try {
      const format = new Intl.NumberFormat(lang, { style: 'currency', currency: String(currency).toUpperCase() });
      return format.format(cents / 10 ** format.resolvedOptions().maximumFractionDigits);
    } catch {
      return `${cents / 100} ${currency}`;
    }
  };
  const element = (tag, text, className) => {
    const el = document.createElement(tag);
    if (text !== undefined) el.textContent = text;
    if (className) el.className = className;
    return el;
  };

  /** A locked file saved the browser way, fetched with the member's session. */
  const download = async (edge, id, name) => {
    const got = await call(edge, 'GET', `/m/c/${id}`, undefined, saved(), 'blob');
    if (!got.ok) return false;
    const link = Object.assign(document.createElement('a'), { href: window.URL.createObjectURL(got.data), download: name || '' });
    document.body.append(link);
    link.click();
    link.remove();
    return true;
  };

  /** A lesson (a locked post) can be marked done, and un-marked; the account page lists what is done. */
  const lesson = async (edge, id, after) => {
    const mine = await call(edge, 'GET', '/m/progress');
    let done = mine.ok && mine.data.items.some((p) => p.id === id);
    const row = element('p', undefined, 'progress');
    const button = Object.assign(element('button', undefined, 'btn btn--ghost btn--small'), { type: 'button' });
    const said = element('span');
    said.setAttribute('role', 'status');
    const paint = () => {
      button.textContent = done ? say('Done. Mark as not done') : say('Mark as done');
      button.setAttribute('aria-pressed', String(done));
    };
    paint();
    button.addEventListener('click', async () => {
      const got = await call(edge, 'POST', '/m/progress', { id, done: !done });
      said.textContent = got.ok ? '' : failure();
      if (got.ok) done = !done;
      paint();
    });
    row.append(button, ' ', said);
    after.after(row);
  };

  // ---- locked pages and sections ----
  const open = async (box) => {
    const edge = box.dataset.lpEdge;
    const status = (text) => note(box, text, true);
    const got = await call(edge, 'GET', `/m/c/${box.dataset.lpLock}`);
    if (got.status === 401 || got.status === 403) {
      if (got.status === 401) forget();
      const need = got.data.need ?? {};
      if (got.data.error === 'not_yet') {
        // Allowed in, but not yet: a scheduled post or the next lesson of a course.
        note(box, say('This opens on {0}.', day(got.data.available)));
      } else if (got.status === 403) {
        note(box, say('This is for {0} members.', need.label || need.name || ''));
        if (box.dataset.lpBuy && ![...box.querySelectorAll('.gate__actions a')].some((a) => a.getAttribute('href') === box.dataset.lpBuy)) {
          const buy = Object.assign(element('a', say('Get access'), 'btn'), { href: box.dataset.lpBuy });
          box.querySelector('.gate__actions')?.append(buy);
        }
      }
      return;
    }
    if (!got.ok) return status(failure());
    // This markup was made by the owner's own editor and is held on the owner's own server.
    const template = document.createElement('template');
    template.innerHTML = got.data.html;
    const fragment = template.content;
    const wanted = new Set();
    const ATTRS = ['src', 'srcset', 'poster', 'href'];
    for (const el of fragment.querySelectorAll('*')) {
      for (const attr of ATTRS) for (const m of (el.getAttribute(attr) ?? '').matchAll(/lpk-(a[0-9a-f]{12})-end/g)) if (el.localName !== 'a') wanted.add(m[1]);
    }
    const urls = new Map();
    await Promise.all([...wanted].map(async (id) => {
      const file = await call(edge, 'GET', `/m/c/${id}`, undefined, saved(), 'blob');
      if (file.ok) urls.set(id, window.URL.createObjectURL(file.data));
    }));
    for (const el of fragment.querySelectorAll('*')) {
      for (const attr of ATTRS) {
        const value = el.getAttribute(attr);
        if (value && el.localName !== 'a') el.setAttribute(attr, value.replace(/lpk-(a[0-9a-f]{12})-end/g, (all, id) => urls.get(id) ?? ''));
      }
    }
    for (const link of fragment.querySelectorAll('a[href^="lpk-"]')) {
      link.dataset.lpFile = /lpk-(a[0-9a-f]{12})-end/.exec(link.getAttribute('href'))?.[1] ?? '';
      link.dataset.lpEdge = edge;
      link.setAttribute('href', '#');
    }
    const section = box.closest('section') ?? box;
    const parent = section.parentElement;
    const added = [...fragment.children];
    section.replaceWith(fragment);
    enhanceScope(window, parent);
    if (box.dataset.lpPage === '1') parent.focus?.();
    if (/^o-/.test(box.dataset.lpLock) && added.length) await lesson(edge, box.dataset.lpLock, added.at(-1));
    return added;
  };

  document.addEventListener('click', async (event) => {
    const target = event.target.closest?.('[data-lp-file]');
    if (target) {
      event.preventDefault();
      const edge = target.dataset.lpEdge || document.querySelector('[data-lp-app],[data-lp-lock]')?.dataset.lpEdge;
      target.disabled = true;
      await download(edge, target.dataset.lpFile, target.getAttribute('download') || target.dataset.lpName);
      target.disabled = false;
    }
    const signin = event.target.closest?.('[data-lp-signin]');
    if (signin) keep(BACK, window.location.pathname + window.location.search, 'sessionStorage');
  });

  for (const box of document.querySelectorAll('[data-lp-lock]')) if (saved()) open(box);

  // ---- comments: for signed-in members only; the words come from the owner's server and are only ever set as text ----
  for (const box of document.querySelectorAll('[data-lp-comments]')) {
    const edge = box.dataset.lpEdge;
    const thread = encodeURIComponent(box.dataset.lpThread);
    const gate = box.querySelector('[data-lp-comments-gate]');
    const inner = box.querySelector('[data-lp-comments-box]');
    const listEl = box.querySelector('[data-lp-comments-list]');
    const writing = box.querySelector('[data-lp-comment-form]');
    const load = async () => {
      const got = saved() ? await call(edge, 'GET', `/m/comments?thread=${thread}`) : { ok: false, status: 401, data: {} };
      if (got.status === 401) forget();
      gate.hidden = got.ok;
      inner.hidden = !got.ok;
      if (!got.ok) {
        if (got.status !== 401) note(box, failure(), true);
        return;
      }
      listEl.replaceChildren(...(got.data.items.length ? got.data.items.map((c) => {
        const li = element('li', undefined, 'comments__item');
        li.append(element('strong', c.name || say('A member')), ` · ${day(c.at)}`, element('p', c.body));
        if (c.mine) {
          const gone = Object.assign(element('button', say('Delete'), 'btn btn--ghost btn--small'), { type: 'button' });
          gone.setAttribute('aria-label', say('Delete my comment'));
          gone.addEventListener('click', async () => {
            await call(edge, 'DELETE', `/m/comments/${c.id}`);
            load();
          });
          li.append(gone);
        }
        return li;
      }) : [element('li', say('No comments yet.'))]));
    };
    writing.addEventListener('submit', async (event) => {
      event.preventDefault();
      const got = await call(edge, 'POST', '/m/comments', { thread: decodeURIComponent(thread), body: writing.elements.body.value });
      if (!got.ok) return note(writing, got.status === 429 ? say('Too many tries. Please wait a while.') : failure(), true);
      writing.reset();
      note(writing, got.data.pending ? say('Thank you. Your comment will show once it has been approved.') : '');
      load();
    });
    load();
    // Signing in or out on the account section of this same page shows or hides the comments at once.
    window.addEventListener('lightpost-member', load);
  }

  // ---- the account page ----
  for (const app of document.querySelectorAll('[data-lp-app]')) {
    const edge = app.dataset.lpEdge;
    const home = app.dataset.lpHome;
    const pane = (name) => app.querySelector(`[data-lp-pane="${name}"]`);
    const form = (name) => app.querySelector(`[${name}]`);
    const list = (name) => app.querySelector(`[${name}]`);
    const values = (el) => Object.fromEntries([...el.elements].filter((x) => x.name && x.name !== '_hp' && x.type !== 'submit').map((x) => [x.name, x.value.trim()]));
    let who = null;

    // True from the moment a visitor signs in until their account is on screen: the sign-in form they
    // were using is hidden then, so focus is given to the account's first line rather than lost.
    let justArrived = false;
    const show = (signedIn) => {
      pane('in').hidden = signedIn;
      pane('out').hidden = !signedIn;
      const line = signedIn && justArrived ? app.querySelector('[data-lp-who]') : null;
      if (line) {
        justArrived = false;
        line.setAttribute('tabindex', '-1');
        line.focus();
      }
    };
    const arrive = (data) => {
      justArrived = true;
      remember(edge, data);
      window.dispatchEvent(new window.Event('lightpost-member'));
      const back = recall(BACK, 'sessionStorage');
      keep(BACK, '', 'sessionStorage');
      if (back && back !== window.location.pathname) window.location.assign(back);
      else refresh();
    };
    const sendLink = async (url, body) => call(edge, 'POST', url, body, null);
    const close = (response, where) => {
      if (response.ok) return true;
      note(where, response.status === 0 || response.status >= 500 ? failure() : say('That link or code did not work. It may have expired or been used already. Enter your email above to get a new one.'), true);
      // A link that failed leaves the visitor at the sign-in form, ready to ask for another.
      app.querySelector('[data-lp-login] [name=email]').focus();
      return false;
    };

    const fill = async () => {
      const mine = await call(edge, 'GET', '/m/me');
      if (!mine.ok) {
        forget();
        show(false);
        return;
      }
      who = mine.data.member;
      app.querySelector('[data-lp-who]').textContent = say('Signed in as {0}', who.email);
      const profile = form('data-lp-profile');
      profile.elements.name.value = who.name;
      for (const input of profile.elements) if (input.name.startsWith('p:')) input.value = who.profile[input.name.slice(2)] ?? '';
      const access = list('data-lp-access');
      access.replaceChildren(...(mine.data.access.length ? mine.data.access.map((a) => element('li', a.label + (a.until ? ` · ${say('Ends on {0}', day(a.until))}` : ''))) : [element('li', say('No memberships yet.'))]));
      const current = form('data-lp-newpassword');
      if (current) for (const el of current.querySelectorAll('[data-lp-current],[name=current]')) el.hidden = !who.hasPassword;
      show(true);
      const progress = list('data-lp-progress');
      if (progress) {
        const got = await call(edge, 'GET', '/m/progress');
        const done = got.ok ? got.data.items : [];
        progress.closest('section').hidden = !done.length;
        progress.replaceChildren(...done.map((p) => element('li', `${p.title} · ${day(p.at)}`)));
      }
      const spoken = list('data-lp-mycomments');
      if (spoken) {
        const got = await call(edge, 'GET', '/m/comments/mine');
        const said = got.ok ? got.data.items : [];
        spoken.closest('section').hidden = !said.length;
        spoken.replaceChildren(...said.map((c) => {
          const li = element('li', `${c.thread} · ${day(c.at)}${c.status === 'visible' ? '' : ` · ${say('Not showing')}`}`);
          li.append(element('p', c.text));
          const gone = Object.assign(element('button', say('Delete'), 'btn btn--ghost btn--small'), { type: 'button' });
          gone.setAttribute('aria-label', say('Delete my comment'));
          gone.addEventListener('click', async () => {
            await call(edge, 'DELETE', `/m/comments/${c.id}`);
            fill();
          });
          li.append(gone);
          return li;
        }));
      }
      const orders = list('data-lp-orders');
      if (orders) {
        const got = await call(edge, 'GET', '/m/orders');
        orders.replaceChildren(...(got.ok && got.data.items.length ? got.data.items.map((o) => {
          const li = element('li');
          li.append(element('strong', o.title), ` · ${money(o.amount, o.currency)} · ${day(o.at)} · ${say(o.status === 'paid' ? 'Paid' : 'Refunded')}`);
          for (const file of o.downloads) {
            const button = Object.assign(element('button', say('Download {0}', file.title), 'btn btn--ghost btn--small'), { type: 'button' });
            Object.assign(button.dataset, { lpFile: file.id, lpEdge: edge, lpName: file.title });
            li.append(' ', button);
          }
          return li;
        }) : [element('li', say('No orders yet.'))]));
      }
      const subs = list('data-lp-subs');
      if (subs) {
        const got = await call(edge, 'GET', '/m/subscriptions');
        subs.replaceChildren(...(got.ok && got.data.items.length ? got.data.items.map((s) => {
          const li = element('li');
          const state = s.status === 'cancelled' ? say('Cancelled') : s.status === 'past_due' ? say('Payment overdue') : s.cancelAtEnd ? say('Ends on {0}', day(s.renews)) : say('Renews on {0}', day(s.renews));
          li.append(element('strong', s.plan), ` · ${state}`);
          const act = (label, path, after) => {
            const button = Object.assign(element('button', label, 'btn btn--ghost btn--small'), { type: 'button' });
            button.addEventListener('click', async () => {
              button.disabled = true;
              const done = await call(edge, 'POST', `/m/subscriptions/${s.id}/${path}`, {});
              if (!done.ok) note(app, failure(), true);
              else if (done.data.url) window.open(done.data.url, '_blank', 'noopener');
              else await after();
              button.disabled = false;
            });
            li.append(' ', button);
          };
          if (s.status !== 'cancelled') act(s.cancelAtEnd ? say('Resume subscription') : say('Cancel subscription'), s.cancelAtEnd ? 'resume' : 'cancel', fill);
          if (s.manage) act(say('Update payment details'), 'portal', fill);
          return li;
        }) : [element('li', say('No subscriptions.'))]));
      }
    };
    const refresh = async () => {
      if (saved()) await fill();
      else show(false);
    };

    form('data-lp-login').addEventListener('submit', async (event) => {
      event.preventDefault();
      const el = event.target;
      note(el, say('Sending…'));
      const answer = await sendLink('/m/login', { email: el.elements.email.value.trim(), name: el.elements.name?.value.trim() ?? '', next: home, lang: document.documentElement.lang, _hp: el.elements._hp.value });
      if (!answer.ok) return note(el, answer.status === 429 ? say('Too many tries. Please wait a while.') : failure(), true);
      who = { email: el.elements.email.value.trim() };
      note(el, say('Check your email. We sent a link and a code. Open the link on this device, or type the code below.'));
      form('data-lp-code').hidden = false;
      form('data-lp-code').elements.code.focus();
    });
    form('data-lp-code').addEventListener('submit', async (event) => {
      event.preventDefault();
      const el = event.target;
      const got = await sendLink('/m/verify', { email: who?.email ?? '', code: el.elements.code.value, cookie: near(edge) });
      if (close(got, el)) arrive(got.data);
    });
    const withPassword = form('data-lp-password-login');
    withPassword?.addEventListener('submit', async (event) => {
      event.preventDefault();
      const el = event.target;
      const got = await sendLink('/m/login', { email: el.elements.email.value.trim(), password: el.elements.password.value, cookie: near(edge) });
      if (got.ok) arrive(got.data);
      else note(el, got.status === 401 ? say('That email or password is not right.') : failure(), true);
    });
    form('data-lp-profile').addEventListener('submit', async (event) => {
      event.preventDefault();
      const all = values(event.target);
      const profile = Object.fromEntries(Object.entries(all).filter(([k]) => k.startsWith('p:')).map(([k, v]) => [k.slice(2), v]));
      const got = await call(edge, 'POST', '/m/me', { name: all.name, profile });
      note(event.target, got.ok ? app.dataset.lpSaved : failure(), !got.ok);
    });
    form('data-lp-newpassword')?.addEventListener('submit', async (event) => {
      event.preventDefault();
      const got = await call(edge, 'POST', '/m/password', values(event.target));
      note(event.target, got.ok ? app.dataset.lpSaved : got.status === 401 ? say('That email or password is not right.') : failure(), !got.ok);
      if (got.ok) event.target.reset();
    });
    form('data-lp-newemail').addEventListener('submit', async (event) => {
      event.preventDefault();
      const got = await call(edge, 'POST', '/m/email', { email: event.target.elements.email.value.trim(), next: home, lang: document.documentElement.lang });
      note(event.target, got.ok ? say('Check the new address for a confirmation link.') : failure(), !got.ok);
    });
    form('data-lp-redeem')?.addEventListener('submit', async (event) => {
      event.preventDefault();
      const got = await call(edge, 'POST', '/m/redeem', { code: event.target.elements.code.value });
      note(event.target, got.ok ? say('Your gift was added.') : got.status === 404 ? say('That gift code did not work. It may be mistyped, used or expired.') : got.status === 429 ? say('Too many tries. Please wait a while.') : failure(), !got.ok);
      if (got.ok) {
        event.target.reset();
        fill();
      }
    });
    const leave = async (path, method = 'POST', body) => {
      const got = await call(edge, method, path, body);
      forget();
      show(false);
      window.dispatchEvent(new window.Event('lightpost-member'));
      return got;
    };
    const feedLink = list('data-lp-feed-link');
    form('data-lp-feed-make')?.addEventListener('click', async () => {
      const got = await call(edge, 'POST', '/m/feed', {});
      if (!got.ok) return note(feedLink.parentElement, failure(), true);
      feedLink.value = got.data.url;
      feedLink.hidden = false;
      feedLink.select();
      note(feedLink.parentElement, '');
    });
    form('data-lp-feed-stop')?.addEventListener('click', async () => {
      const got = await call(edge, 'DELETE', '/m/feed');
      feedLink.hidden = true;
      feedLink.value = '';
      note(feedLink.parentElement, got.ok ? say('Your private feed is switched off.') : failure(), !got.ok);
    });
    form('data-lp-export')?.addEventListener('click', async (event) => {
      const got = await call(edge, 'GET', '/m/export');
      if (!got.ok) return note(event.target.closest('section'), failure(), true);
      const url = window.URL.createObjectURL(new window.Blob([JSON.stringify(got.data, null, 2)], { type: 'application/json' }));
      Object.assign(document.createElement('a'), { href: url, download: 'my-data.json' }).click();
      window.setTimeout(() => window.URL.revokeObjectURL(url), 1000);
      note(event.target.closest('section'), say('Your data was downloaded.'));
    });
    form('data-lp-logout').addEventListener('click', () => leave('/m/logout'));
    form('data-lp-logout-all').addEventListener('click', () => leave('/m/logout-all'));
    form('data-lp-delete').addEventListener('click', async (event) => {
      if (!window.confirm(event.target.dataset.confirm)) return;
      const got = await call(edge, 'DELETE', '/m/me', { confirm: true });
      if (got.ok) {
        forget();
        show(false);
        window.dispatchEvent(new window.Event('lightpost-member'));
        note(pane('in'), say('Your account was deleted.'));
      } else note(app, got.status === 409 ? say('Your subscription is still running. Cancel it first, then delete your account.') : failure(), true);
    });

    // A sign-in link: the secret is in the part of the address the server never sees, and goes at once.
    const link = /(?:^|[#&])lp=([\w-]{43})/.exec(window.location.hash)?.[1];
    if (link) {
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
      show(false);
      sendLink('/m/verify', { token: link, cookie: near(edge) }).then((got) => {
        if (close(got, pane('in'))) arrive(got.data);
      });
    } else refresh();
  }
}

export function runtimeScript({ locks = false, strings = null, cheer = null, languages = false, events = false, play = false, members = false, recipes = false } = {}) {
  const words = strings ? `window.lightpostText = ${JSON.stringify(strings).replace(/</g, '\\u003c')};` : '';
  const parts = [words, enhance.toString(), initSite.toString()].filter(Boolean);
  let run = 'initSite(window, enhance);';
  if (locks) {
    parts.push(createUnlocker.toString(), initLocks.toString());
    run += '\ninitLocks(window, createUnlocker(window.crypto), enhance);';
  }
  if (events) {
    parts.push(qrLite.toString(), initEvents.toString());
    run += '\ninitEvents(window, qrLite);';
  }
  if (members) {
    parts.push(initMembers.toString());
    run += '\ninitMembers(window, enhance);';
  }
  if (languages) {
    parts.push(initLanguage.toString());
    run += '\ninitLanguage(window);';
  }
  if (play) {
    parts.push(evaluateFormula.toString(), initPlay.toString());
    run += '\ninitPlay(window);';
  }
  if (recipes) {
    parts.push(initRecipes.toString());
    run += '\ninitRecipes(window);';
  }
  if (cheer) {
    parts.push(cheerMatches.toString(), initCheer.toString());
    run += `\ninitCheer(window, ${JSON.stringify(cheer).replace(/</g, '\\u003c')}, cheerMatches);`;
  }
  return `(function () {\n${parts.join('\n')}\n${run}\n})();\n`;
}
