// Controls for the richer features: locked downloads, private pages, product
// spreadsheets, the résumé coach and the advanced code boxes.

import { raw, tr } from '../i18n.js';
import { parseTable } from '../../../engine/table.js';
import { productsFromCsv, productsToCsv, rowsToCsv } from '../../../engine/csv.js';
import { unlocker } from '../../../engine/lock.js';
import { customDomains } from '../../../engine/model.js';
import { MIN_PASSWORD, openMedia, openPage } from '../../../engine/private.js';
import { coachResume } from '../../../engine/resume-coach.js';
import { slugify } from '../../../engine/safe.js';
import { ACCESS_MODES, SECTIONS, cleanFields } from '../../../engine/schema.js';
import { button, check, field, h, input, select, textarea } from '../dom.js';

const toggleOpen = (app, key) => (event) => {
  if (event.target === event.currentTarget) app.open[event.target.open ? 'add' : 'delete'](key);
};
export const box = (app, key, title, ...children) =>
  h('details', { class: 'box', open: app.open.has(key), ontoggle: toggleOpen(app, key) }, h('summary', {}, title), ...children);

export function copyRow(app, label, value) {
  const control = input(value, () => {}, { readonly: true, onfocus: (e) => e.target.select() });
  return h('div', {}, field(label, control), button('Copy', () => app.copy(value), { 'aria-label': `Copy ${label}` }));
}

/* ---------- locked downloads ---------- */

export function sellerKeySetup(app, done) {
  app.openDialog('Your seller key', (close) => {
    const fresh = unlocker.createSellerKey();
    const problem = h('p', { class: 'problem', role: 'alert' });
    let saved = false;
    let pasted = '';
    const use = async (value) => {
      try {
        await app.project.setSellerKey(value);
        close();
        done();
      } catch (error) {
        problem.textContent = tr(error.message);
      }
    };
    return h(
      'div',
      {},
      h('p', {}, 'This one private key locks every file you sell. It stays on this device and is never part of your website. ', h('strong', {}, 'If you lose it, you cannot make new unlock links or codes. '), 'Save it in a password manager now.'),
      copyRow(app, 'Your new seller key', fresh),
      check('I have saved this key somewhere safe', false, (on) => {
        saved = on;
      }),
      button('Use this new key', () => {
        if (saved) use(fresh);
        else problem.textContent = tr('Save the key first, then tick the box.');
      }, { class: 'primary' }),
      h('hr', {}),
      field('Already have a seller key? Paste it', input('', (v) => {
        pasted = v;
      }, { type: 'password', autocomplete: 'off' })),
      button('Use my existing key', () => use(pasted)),
      problem,
    );
  });
}

/** The address a payment provider should show after a successful payment. */
export function unlockLink(app, id, key) {
  const page = app.site.pages.find((p) => p.sections.some((s) => s.type === 'unlock' && s.good === id));
  const base = app.liveUrl;
  return base && page ? `${base}${page.slug ? `${page.slug}/` : ''}#key=${id}.${unlocker.toText(key)}` : '';
}

export function goodControl(spec, value, onChange, app) {
  const media = app.site.media[value];
  const delivery = h('div', {});

  const protect = async () => {
    if (!(await app.project.sellerKey())) {
      sellerKeySetup(app, protect);
      return;
    }
    const [file] = await app.env.pickFiles({ accept: '', multiple: false });
    if (!file) return;
    const title = await app.ask('What should buyers see this called?', file.name.replace(/\.[^.]+$/, ''));
    if (!title) return;
    try {
      const id = await app.addLocked(file, title);
      onChange(id);
    } catch (error) {
      app.toast(error.message, { tone: 'bad' });
    }
  };

  const showDelivery = async () => {
    const sellerKey = await app.project.sellerKey();
    if (!sellerKey) {
      sellerKeySetup(app, showDelivery);
      return;
    }
    const key = await unlocker.productKey(sellerKey, media.salt, value);
    const link = unlockLink(app, value, key);
    let email = '';
    const result = h('div', { role: 'status' });
    delivery.replaceChildren(
      h('h3', {}, '1. Automatic delivery'),
      link
        ? copyRow(app, 'Unlock link (set as your payment link’s after-payment page)', link)
        : h('p', { class: 'help' }, 'Add your website address in Settings (or publish once) to get the link.'),
      h('p', { class: 'help' }, 'Everyone who pays gets this same link, so a buyer could pass it on. In Stripe: Payment Links → After payment → “Don’t show confirmation page”, then paste the link.'),
      h('h3', {}, '2. A personal code for one buyer'),
      field('Buyer’s email', input('', (v) => {
        email = v;
      }, { inputmode: 'email', autocapitalize: 'off' }), 'Send the code yourself. It only works together with this email address.'),
      button('Make their code', async () => {
        if (!/.+@.+\..+/.test(email)) {
          result.replaceChildren(h('p', { class: 'problem' }, 'Type the buyer’s email address.'));
          return;
        }
        result.replaceChildren(h('p', {}, 'Making the code…'));
        result.replaceChildren(copyRow(app, `Code for ${email.trim()}`, await unlocker.personalCode(key, email, value)));
      }),
      result,
    );
  };

  return h(
    'fieldset',
    { class: 'field' },
    h('legend', {}, spec.label),
    media?.kind === 'locked' ? h('p', {}, '🔒 ', h('strong', {}, raw(media.name))) : null,
    h('div', { class: 'row' }, button(media ? 'Replace the file' : 'Choose a file to lock', protect), media ? button('Delivery links and codes', showDelivery, { class: 'primary' }) : null, media ? button('Remove', () => onChange(''), { class: 'quiet' }) : null),
    h('p', { class: 'help' }, 'The file is encrypted on this device before it is saved. Honest limits: a website cannot check who paid, and nobody can stop a buyer sharing a file after unlocking it.'),
    delivery,
  );
}

/* ---------- private pages ---------- */

export function lockedPage(app, page) {
  let password = '';
  const problem = h('p', { class: 'problem', role: 'alert' });
  return [
    h('h2', {}, '🔒 ', raw(page.title)),
    h(
      'form',
      {
        onsubmit: async (event) => {
          event.preventDefault();
          problem.textContent = tr('Opening…');
          try {
            const sections = await openPage(page, password);
            app.openPrivate(page.id, password, sections, await openMedia(page, password, app.project.files));
          } catch (error) {
            problem.textContent = tr(error.message);
          }
        },
      },
      field('Password for this page', input('', (v) => {
        password = v;
      }, { type: 'password', autocomplete: 'current-password' })),
      h('button', { type: 'submit', class: 'primary' }, 'Unlock to edit'),
      problem,
    ),
    h('p', { class: 'help' }, 'Without the password this page cannot be recovered. You can still delete it.'),
  ];
}

export function privacyControls(app, page) {
  const edit = (fn) => app.update((d) => fn(d.pages.find((p) => p.id === page.id)), { rerender: true });
  let password = '';
  const problem = h('p', { class: 'problem', role: 'alert' });
  const parts = [
    check('Unlisted: only people with the address will find it', page.unlisted, (on) => edit((p) => {
      p.unlisted = on;
    })),
    field('Who can see this page', select(ACCESS_MODES.map(([v, label]) => [v, label]), page.access, (v) => edit((p) => {
      p.access = v;
    }))),
    page.access && page.access !== 'members' ? field('Level, group or product name', input(page.accessName, (v) => edit((p) => {
      p.accessName = v.toLowerCase().replace(/[^a-z0-9,-]/g, '');
    }), { placeholder: 'plus' })) : null,
    check('Landing page: hide the menu so there is one clear action', page.focus, (on) => edit((p) => {
      p.focus = on;
    })),
  ];
  if (page.private) {
    parts.push(
      h('p', {}, '🔒 This page is password protected.'),
      button('Remove the password', () => {
        app.project.passwords.delete(page.id);
        edit((p) => {
          p.private = false;
        });
      }),
    );
  } else {
    parts.push(
      field('Protect with a password', input('', (v) => {
        password = v;
      }, { type: 'password', autocomplete: 'new-password' }), `At least ${MIN_PASSWORD} characters. A few unrelated words work well.`),
      button('Lock this page', () => {
        if (password.length < MIN_PASSWORD) {
          problem.textContent = tr(`Use at least ${MIN_PASSWORD} characters.`);
          return;
        }
        app.lockPage(page.id, password);
        app.toast('Page locked. Its words are encrypted whenever your site is saved or published.');
      }),
      problem,
      h('p', { class: 'help' }, 'Words, links, and the photos, videos and files used only on this page are encrypted. Anything also used elsewhere, such as your logo, stays public, as do page names. Whatever you published earlier may remain in your repository’s history. Custom HTML embeds are left off private pages. Locking clears your undo history.'),
    );
  }
  return parts;
}

/* ---------- product spreadsheets ---------- */

export function catalogTools(app, section, change) {
  return h(
    'div',
    { class: 'field' },
    h('p', { class: 'help' }, 'Lots of products? Edit them in any spreadsheet app.'),
    h(
      'div',
      { class: 'row' },
      button('Export spreadsheet (CSV)', () => app.download(`${slugify(section.heading, 'products')}.csv`, productsToCsv(section.items), 'text/csv')),
      button('Import spreadsheet', async () => {
        const [file] = await app.env.pickFiles({ accept: '.csv,text/csv', multiple: false });
        if (!file) return;
        try {
          const spec = SECTIONS.products.fields.find((f) => f.key === 'items');
          const rows = productsFromCsv(await file.text());
          // Photos and choices stay attached to products with the same name.
          const byName = new Map(section.items.map((x) => [x.name.trim().toLowerCase(), x]));
          change('items', rows.map((row) => cleanFields(spec.fields, { ...byName.get(row.name.trim().toLowerCase()), ...row })), true);
          app.toast(`Imported ${rows.length} products.`, { action: 'Undo', onAction: () => app.undo() });
        } catch (error) {
          app.toast(error.message, { tone: 'bad' });
        }
      }),
    ),
  );
}

/** Fill a table from a spreadsheet file, or save it as one. */
export function tableTools(app, section, change) {
  return h(
    'div',
    { class: 'field' },
    h('p', { class: 'help' }, 'Have it in a spreadsheet? Import the CSV file, or paste the cells into the box below.'),
    h(
      'div',
      { class: 'row' },
      button('Import a CSV file', async () => {
        const [file] = await app.env.pickFiles({ accept: '.csv,.tsv,.txt,text/csv', multiple: false });
        if (!file) return;
        const words = await file.text();
        if (!parseTable(words).length) return app.toast('That file is empty.', { tone: 'bad' });
        change('data', words, true);
        app.toast('Table imported.', { action: 'Undo', onAction: () => app.undo() });
      }),
      button('Export table (CSV)', () => app.download(`${slugify(section.caption || section.heading, 'table')}.csv`, rowsToCsv(parseTable(section.data)), 'text/csv')),
    ),
  );
}

/* ---------- résumé coach ---------- */

export function coachBox(app, section) {
  const result = coachResume(section);
  const tips = result.tips.filter((t) => !app.dismissed.has(`${section.id}:${t.id}`));
  return h(
    'div',
    { class: 'coach' },
    box(
      app,
      'coach',
      tips.length ? `Résumé coach: ${result.score}/100 · ideas: ${tips.length}` : `Résumé coach: ${result.score}/100 · looking good`,
      h('p', { class: 'help' }, `Words: ${result.words} · pages: ${result.pages}. Suggestions only; checked on this device.`),
      result.strengths.length ? h('ul', { class: 'coach__good' }, result.strengths.map((s) => h('li', {}, `✓ ${s}`))) : null,
      h('ul', { class: 'coach__tips' }, tips.map((t) => h(
        'li',
        {},
        h('span', {}, h('strong', {}, `${t.area}: `), t.text),
        button('Hide', () => {
          app.dismiss(`${section.id}:${t.id}`);
        }, { class: 'quiet', 'aria-label': `Hide tip: ${t.text}` }),
      ))),
    ),
  );
}

/* ---------- advanced: your own code ---------- */

/** Someone else's code could take over the site. True only if knowingly kept. */
export function reviewCode(app, custom) {
  return new Promise((resolve) => {
    let typed = '';
    const problem = h('p', { class: 'problem', role: 'alert' });
    const { dialog } = app.openDialog('This backup contains code', (close) => {
      const answer = (keep) => {
        resolve(keep);
        close();
      };
      return h(
        'div',
        {},
        h('p', { class: 'danger-zone' }, 'JavaScript on your site could read your saved GitHub token and take over your site. If someone else gave you this backup, leave the code out.'),
        custom.js.trim() ? h('pre', { class: 'code-review', tabindex: '0' }, raw(custom.js)) : null,
        custom.domains.trim() ? h('pre', { class: 'code-review', tabindex: '0' }, raw(custom.domains)) : null,
        button('Restore without the code', () => answer(false), { class: 'primary wide' }),
        field('Type I UNDERSTAND to continue', input('', (v) => {
          typed = v;
        }, { autocapitalize: 'characters' })),
        button('Keep the code', () => {
          if (typed.trim().toUpperCase() !== 'I UNDERSTAND') {
            problem.textContent = tr('Type the words exactly to continue.');
            return;
          }
          answer(true);
        }),
        problem,
      );
    });
    // Closing the question any other way leaves the code out.
    dialog.addEventListener('close', () => resolve(false));
    dialog.addEventListener('cancel', () => resolve(false));
    dialog.querySelector('.dialog__head button').addEventListener('click', () => resolve(false));
  });
}

export function advancedControls(app) {
  const { custom } = app.site;
  const unlocked = app.advancedOk || custom.css.trim() || custom.js.trim();
  if (!unlocked) {
    let typed = '';
    const problem = h('p', { class: 'problem', role: 'alert' });
    return box(
      app,
      'advanced',
      'Advanced: your own CSS and JavaScript',
      h('div', { class: 'danger-zone' }, h('p', {}, h('strong', {}, 'Warning: this can break your website, and a bad script can stay broken for every visitor until you fix it.')), h('p', {}, 'It can also undo the accessibility, security and layout protections. JavaScript on your site runs at the same web address as this editor, so code you did not write could read your saved GitHub token and take over your site. Only paste code you fully trust.')),
      field('Type I UNDERSTAND to continue', input('', (v) => {
        typed = v;
      }, { autocapitalize: 'characters' })),
      button('Show the code boxes', () => {
        if (typed.trim().toUpperCase() !== 'I UNDERSTAND') {
          problem.textContent = tr('Type the words exactly to continue.');
          return;
        }
        app.advancedOk = true;
        app.refresh();
      }),
      problem,
    );
  }
  const set = (key) => (value) => app.update((d) => {
    d.custom[key] = value;
  }, { key: `custom.${key}` });
  return box(
    app,
    'advanced',
    'Advanced: your own CSS and JavaScript',
    h('p', { class: 'danger-zone' }, 'Your code can break your website. If something goes wrong, delete it here (the editor never runs your JavaScript) or restore an earlier version.'),
    field('Custom CSS', textarea(custom.css, set('css'), { rows: 10, class: 'code', spellcheck: 'false' }), 'Applied after the theme, and shown in the preview.'),
    field('Custom JavaScript', textarea(custom.js, set('js'), { rows: 10, class: 'code', spellcheck: 'false' }), 'Only runs on the published site. Never on password or unlock pages.'),
    field('Outside web addresses your code may load (one per line)', textarea(custom.domains, set('domains'), { rows: 3, class: 'code', placeholder: 'cdn.example.com' }), customDomains(custom.domains).length ? `Allowed: ${customDomains(custom.domains).join(', ')}` : 'Everything else is blocked.'),
    button('Remove all custom code', () => app.update((d) => {
      d.custom = { css: '', js: '', domains: '' };
    }, { rerender: true }), { class: 'quiet danger' }),
  );
}
