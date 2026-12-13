// The editor application. Everything environmental (network, storage, canvas,
// downloads) is injected, so the whole app can be driven in tests.

import { publicUrl } from '../../engine/build.js';
import { restorePage } from '../../engine/diff.js';
import { createFromDesign } from '../../engine/goals.js';
import { samplePath } from '../../engine/samples.js';
import { createStarter } from '../../engine/starters.js';
import { createPage, createSection, mediaPaths, newId, uniqueSlug } from '../../engine/model.js';
import { findSecrets } from '../../engine/secrets.js';
import { checkSite, canPublish } from '../../engine/health.js';
import { slugify } from '../../engine/safe.js';
import { LANGUAGES } from '../../engine/i18n.js';
import { button, field, h, input, select, svg, uid } from './dom.js';
import { raw, setLanguage, tr, uiLanguage } from './i18n.js';
import { ACCEPT, lockDownload, processFile } from './media.js';
import { createProject } from './project.js';
import { createPreview } from './preview.js';
import { createStock } from './stock.js';
import { stockSearch } from './panels/stock.js';
import { createFormatBar } from './formatbar.js';
import { createStore, setPath } from './store.js';
import { brandPanel, designPanel } from './panels/look.js';
import { reviewCode } from './panels/extras.js';
import { libraryPanel } from './panels/library.js';
import { pagePanel } from './panels/page.js';
import { checkBackup, openHistory, reviewPublish } from './panels/history.js';
import { publishPanel } from './panels/publish.js';
import { qrPanel } from './panels/qr.js';
import { settingsPanel } from './panels/settings.js';
import { buildFromInterview } from '../../engine/interview.js';
import { welcomeScreen } from './panels/welcome.js';
import { growPanel, scoresPanel } from './panels/insights.js';
import { cardsPanel } from './panels/cards.js';

export const TABS = [
  ['page', 'Pages', pagePanel],
  ['design', 'Design', designPanel],
  ['brand', 'Brand', brandPanel],
  ['library', 'Photos', libraryPanel],
  ['qr', 'QR code', qrPanel],
  ['cards', 'Cards', cardsPanel],
  ['grow', 'Grow', growPanel],
  ['scores', 'Scores', scoresPanel],
  ['settings', 'Settings', settingsPanel],
  ['publish', 'Publish', publishPanel],
];

const DEVICES = { phone: 390, tablet: 820, desktop: 1280 };

const drawn = (paths) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
const TAB_ICONS = {
  page: drawn('<path d="M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6"/>'),
  design: drawn('<path d="M12 3a9 9 0 1 0 0 18c1.5 0 2-1 1.500-2s0-2.500 2-2.500H18a3 3 0 0 0 3-3C21 7.5 17 3 12 3Z"/><path d="M7.500 11.500h.01M10 7.500h.01M14.500 7.500h.01" stroke-width="2.600"/>'),
  brand: drawn('<path d="m12 3 2.500 5.500 6 .7-4.500 4 1.200 6L12 16.200 6.800 19.200 8 13.200l-4.500-4 6-.7z"/>'),
  library: drawn('<rect x="3.500" y="4.500" width="17" height="15" rx="3"/><circle cx="9" cy="10" r="1.600"/><path d="m5 18 5-4.500 3.500 3 2.500-2 4.500 4"/>'),
  qr: drawn('<path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2h-2zM20 14v.01M18 18h2v2M14 20h.01"/>'),
  cards: drawn('<rect x="3" y="6" width="18" height="12" rx="2.500"/><path d="M7 10h6M7 14h3M16 13.500h1.500"/>'),
  grow: drawn('<path d="M4 20h16M6 16l4-5 3.500 3L19 7M14.500 7H19v4.500"/>'),
  scores: drawn('<path d="M4.500 17a8.500 8.500 0 1 1 15 0M12 13.500l4-4"/><circle cx="12" cy="13.500" r="1.300"/>'),
  settings: drawn('<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2.200"/><circle cx="8" cy="17" r="2.200"/>'),
  publish: drawn('<path d="M12 15V4m-4.500 4L12 3.500 16.500 8M5 14v4.500A1.500 1.500 0 0 0 6.500 20h11a1.500 1.500 0 0 0 1.500-1.500V14"/>'),
};
// Build it, then share it, then launch it.
const NEW_GROUP = new Set(['qr', 'scores']);

export function pagesAddress(repo) {
  if (!repo) return '';
  const [owner, name] = repo.split('/');
  const host = `${owner.toLowerCase()}.github.io`;
  return name.toLowerCase() === host ? `https://${host}/` : `https://${host}/${name}/`;
}

export function createApp({ root, env }) {
  const { window } = env;
  const project = createProject({ db: env.db, fetch: env.fetch, URL: env.URL, studioBase: env.studioBase });
  const schedule = env.schedule ?? ((fn, ms) => window.setTimeout(fn, ms));
  const unschedule = env.unschedule ?? ((id) => window.clearTimeout(id));
  const delay = env.delay ?? ((ms) => new Promise((done) => window.setTimeout(done, ms)));

  let store = null;
  let preview = null;
  let panel = null;
  let shell = null;
  let toasts = null;
  const timers = {};
  let pending = Promise.resolve();
  let saving = Promise.resolve();

  const app = {
    env,
    project,
    config: {},
    connectDraft: {},
    open: new Set(),
    tab: 'page',
    pageId: '',
    selected: '',
    device: 'desktop',
    visitor: false,
    cheerPreview: '',
    view: 'edit',
    suggestions: [],
    deploy: null,
    busy: false,
    qr: null,
    cards: null,
    advancedOk: false,
    root,
    goal: '',
    guideHidden: false,
    downloaded: false,
    dismissed: new Set(),

    get site() {
      return store.site;
    },
    get page() {
      return store.site.pages.find((p) => p.id === app.pageId) ?? store.site.pages[0];
    },
    get liveUrl() {
      return publicUrl(store.site, app.config.siteUrl || pagesAddress(project.connection?.repo));
    },
    /** Resolves when queued saving and drawing has finished. */
    settled: () => pending,

    update(mutate, info = {}) {
      store.update(mutate, info);
    },
    undo() {
      store.undo();
    },
    redo() {
      store.redo();
    },

    toast(message, { action, onAction, tone = '' } = {}) {
      if (!toasts) return;
      const item = h('div', { class: `toast ${tone}` }, h('span', {}, message));
      if (action) {
        item.append(button(action, () => {
          item.remove();
          onAction();
        }));
      }
      item.append(button('×', () => item.remove(), { 'aria-label': 'Dismiss', class: 'quiet' }));
      toasts.append(item);
      while (toasts.children.length > 3) toasts.firstChild.remove();
      if (tone !== 'bad') schedule(() => item.remove(), 6000);
    },

    openDialog(title, build) {
      const id = uid('dialog');
      const dialog = h('dialog', { class: 'dialog', 'aria-labelledby': id });
      const close = () => {
        dialog.close?.();
        dialog.remove();
      };
      dialog.append(h('div', { class: 'dialog__head' }, h('h2', { id }, title), button('Close', close, { class: 'quiet' })), build(close));
      dialog.addEventListener('cancel', () => dialog.remove());
      root.append(dialog);
      if (dialog.showModal) dialog.showModal();
      else dialog.open = true;
      return { dialog, close };
    },

    /** Ask a question. Resolves to the chosen value, or '' if dismissed. */
    choose(message, choices) {
      return new Promise((resolve) => {
        const { dialog } = app.openDialog('Please confirm', (close) =>
          h('div', {}, h('p', {}, message), h('div', { class: 'row' }, choices.map(([value, label, cls]) => button(label, () => {
            resolve(value);
            close();
          }, { class: cls ?? '', dataset: { choice: value } })))),
        );
        dialog.addEventListener('close', () => resolve(''));
        dialog.addEventListener('cancel', () => resolve(''));
        dialog.querySelector('.dialog__head button').addEventListener('click', () => resolve(''));
      });
    },
    async confirm(message, yes = 'Yes') {
      return (await app.choose(message, [['yes', yes, 'primary'], ['no', 'Cancel']])) === 'yes';
    },

    /* ---------- media ---------- */

    /** How new photos are sized and watermarked on this device. */
    async photoSettings() {
      return { preset: 'standard', mark: null, ...(await env.db.get('photoDefaults')) };
    },
    savePhotoSettings: (settings) => env.db.set('photoDefaults', settings),
    /** A library picture decoded for drawing, or null when it cannot be read. */
    async loadPicture(id) {
      const file = store.site.media[id]?.files.at(-1);
      const bytes = file && (await project.read(file.path));
      if (!bytes) return null;
      return env.codecs.decode(new Blob([bytes], { type: file.type })).catch(() => null);
    },
    /** @param {{watermark?: boolean}} options  false for logos and free photos, which are never watermarked */
    async addFiles(files, kind, { watermark = true } = {}) {
      const ids = [];
      const saved = kind === 'image' ? await app.photoSettings() : {};
      const settings = watermark ? saved : { ...saved, mark: null };
      const logo = settings.mark?.mode === 'image' ? await app.loadPicture(settings.mark.logo) : null;
      const mark = settings.mark?.mode === 'image' && !logo ? null : settings.mark;
      for (const file of files) {
        try {
          const result = await processFile(file, env.codecs, { preset: settings.preset, mark, logo });
          if (result.entry.kind !== kind) throw new Error(`“${file.name}” is the wrong kind of file for this spot.`);
          for (const [path, bytes] of result.files) await project.put(path, bytes);
          await project.prepare([...result.files.keys()]);
          if (kind === 'image' && result.colors.length) app.lastColors = result.colors;
          store.update((d) => {
            d.media[result.id] = result.entry;
          });
          ids.push(result.id);
        } catch (error) {
          app.toast(error.message, { tone: 'bad' });
        }
      }
      logo?.close?.();
      return ids;
    },
    async uploadMany(kind, done) {
      const files = await env.pickFiles({ accept: ACCEPT[kind], multiple: true });
      if (!files.length) return;
      app.toast('Preparing your files…');
      const ids = await app.addFiles(files, kind);
      if (ids.length) done(ids);
    },
    findPhoto(done = () => app.refresh()) {
      app.openDialog('Find a free photo', (close) => stockSearch(app, (id) => {
        close();
        done(id);
      }));
    },
    pickMedia(kind, done) {
      const isLogo = app.tab === 'brand' && kind === 'image';
      const finish = (id) => {
        app.lastColors = null;
        done(id);
      };
      app.openDialog(`Choose ${kind === 'image' ? 'a picture' : `a ${kind} file`}`, (close) => {
        const mine = Object.entries(app.site.media).filter(([, m]) => m.kind === kind);
        return h(
          'div',
          {},
          button('Upload from this device', async () => {
            const [file] = await env.pickFiles({ accept: ACCEPT[kind], multiple: false });
            if (!file) return;
            const [id] = await app.addFiles([file], kind, { watermark: !isLogo });
            if (!id) return;
            close();
            if (isLogo) app.suggestions = app.lastColors ?? [];
            finish(id);
          }, { class: 'primary wide' }),
          kind === 'image' ? stockToggle((id) => {
            close();
            finish(id);
          }) : null,
          mine.length
            ? h('ul', { class: 'picker picker--media' }, mine.map(([id, m]) => h('li', {}, button(
              [m.kind === 'image' ? h('img', { alt: '', src: project.url(m.files[0].path) || undefined }) : null, h('span', {}, m.alt || m.name)],
              () => {
                close();
                finish(id);
              },
            ))))
            : null,
        );
      });
    },
    languagePicker() {
      return select(LANGUAGES.map(([code, label]) => [code, raw(label)]), uiLanguage(), (code) => app.setUiLanguage(code), { class: 'languages', 'aria-label': 'Editor language' });
    },
    async loadLanguage(tag) {
      const code = await setLanguage(tag, (lang) => project.dictionary(lang));
      env.window.document.documentElement.lang = code;
      return code;
    },
    async setUiLanguage(tag) {
      await app.loadLanguage(tag);
      await env.db.set('uiLanguage', uiLanguage());
      if (store) {
        buildShell();
        app.refresh();
        await app.draw();
      } else await app.start();
    },

    /** Ask for a short piece of text. Resolves to '' if cancelled. */
    ask(message, initial = '') {
      return new Promise((resolve) => {
        let value = initial;
        const { dialog } = app.openDialog('One quick thing', (close) => h(
          'form',
          {
            onsubmit: (event) => {
              event.preventDefault();
              resolve(value.trim());
              close();
            },
          },
          field(message, input(initial, (v) => {
            value = v;
          })),
          h('button', { type: 'submit', class: 'primary' }, 'OK'),
        ));
        dialog.addEventListener('cancel', () => resolve(''));
        dialog.querySelector('.dialog__head button').addEventListener('click', () => resolve(''));
      });
    },
    async copy(text) {
      try {
        await env.window.navigator.clipboard.writeText(text);
        app.toast('Copied.');
      } catch {
        app.toast('Could not copy automatically. Select the text and copy it.', { tone: 'bad' });
      }
    },
    async addLocked(file, title) {
      const result = await lockDownload(file, title, await project.sellerKey());
      for (const [path, bytes] of result.files) await project.put(path, bytes);
      store.update((d) => {
        d.media[result.id] = result.entry;
      });
      return result.id;
    },
    dismiss(id) {
      app.dismissed.add(id);
      env.db.set('dismissed', [...app.dismissed]).catch(() => {});
      app.refresh();
    },
    /** Show a private page's content for editing. Not an undo step. */
    async openPrivate(pageId, password, sections, media = {}) {
      project.passwords.set(pageId, password);
      await project.prepare(Object.values(media).flatMap((m) => m.files.map((f) => f.path)));
      store.amend((d) => {
        // The page's own photos come back into the library with it.
        for (const [id, entry] of Object.entries(media)) d.media[id] ??= entry;
        const page = d.pages.find((p) => p.id === pageId);
        page.sections = sections;
        page.protected = null;
      });
      app.draw();
    },
    /** Lock a page, forgetting undo steps that would put it back in the clear. */
    lockPage(pageId, password) {
      project.passwords.set(pageId, password);
      store.amend((d) => {
        d.pages.find((p) => p.id === pageId).private = true;
      });
    },
    addFunnel(kind) {
      if (kind === 'signup') {
        if (app.page.private && app.page.protected) {
          app.toast('Unlock that page first.');
          return;
        }
        const section = createSection('signup');
        app.update((d) => {
          d.pages.find((p) => p.id === app.page.id).sections.push(section);
        });
        app.select(section.id);
        app.draw();
        return;
      }
      const template = createStarter('funnel', store.site.meta.name);
      let landingId = '';
      app.update((d) => {
        for (const [i, page] of template.pages.entries()) {
          const title = i ? 'Thank you' : 'Free download';
          const copy = { ...createPage(title, page.sections.map((s) => ({ ...s, id: newId('s') }))), focus: true, unlisted: page.unlisted, inNav: false };
          copy.slug = uniqueSlug(title, d.pages.map((p) => p.slug));
          if (!i) landingId = copy.id;
          d.pages.push(copy);
        }
      });
      app.tab = 'page';
      app.showPage(landingId);
      app.toast('Added a landing page and a thank-you page. Neither shows in your menu.');
    },

    /* ---------- drafts ---------- */
    async saveDraft(name, id) {
      try {
        const draft = await project.saveDraft(name || `Draft ${new Date().toLocaleString()}`, store.site, id);
        app.toast(`Saved “${draft.name}”.`);
        app.refresh();
      } catch (error) {
        app.toast(error.message, { tone: 'bad' });
      }
    },
    async openDraft(id) {
      try {
        store.replace(await project.openDraft(id));
        app.toast('Draft opened.', { action: 'Undo', onAction: () => app.undo() });
      } catch (error) {
        app.toast(error.message, { tone: 'bad' });
      }
    },
    async deleteDraft(draft) {
      if (!(await app.confirm(`Delete the draft “${draft.name}”?`, 'Delete draft'))) return;
      await project.deleteDraft(draft.id);
      app.refresh();
    },
    async saveToFolder() {
      try {
        await project.saveToFolder(store.site);
        await app.flush();
        app.refresh();
        app.toast('Saved to your content folder.');
      } catch (error) {
        app.toast(error.message, { tone: 'bad' });
      }
    },

    rasterize: (markup, width, height, type, quality) => env.codecs.rasterize(markup, width, height, type, quality),
    download: (name, data, type) => env.download(name, data, type),

    /* ---------- navigation ---------- */

    showTab(tab) {
      app.tab = tab;
      app.view = 'edit';
      app.refresh();
      panel.scrollTop = 0;
    },
    showPage(id, anchor) {
      app.pageId = id;
      app.selected = '';
      app.refresh();
      app.draw().then(() => anchor && preview.scrollTo(anchor));
    },
    select(sectionId, { scroll = false } = {}) {
      app.selected = sectionId;
      app.tab = 'page';
      app.refresh();
      panel.scrollTop = 0;
      preview.select(sectionId, { scroll });
    },
    goTo({ pageId, sectionId, tab }) {
      if (tab === 'advanced') {
        app.open.add('advanced');
        app.showTab('settings');
        return;
      }
      if (!pageId && tab) {
        app.showTab(tab);
        return;
      }
      app.pageId = pageId;
      app.selected = sectionId ?? '';
      app.tab = 'page';
      app.view = 'edit';
      app.refresh();
      app.draw();
    },

    /* ---------- drawing ---------- */

    draw() {
      if (!preview) return Promise.resolve();
      const job = preview.render(store.site, app.page.id, { visitor: app.visitor, selected: app.selected, cheer: app.cheerPreview });
      pending = Promise.all([pending, job]).catch((error) => app.toast(`The preview hit a problem: ${error.message}`, { tone: 'bad' }));
      return pending;
    },
    refresh() {
      if (!shell || !store) return;
      if (!store.site.pages.some((p) => p.id === app.pageId)) app.pageId = store.site.pages[0].id;
      if (app.selected && !app.page.sections.some((s) => s.id === app.selected)) app.selected = '';
      const render = TABS.find(([id]) => id === app.tab)[2];
      const scroll = panel.scrollTop;
      const focused = window.document.activeElement?.closest?.('[data-field]')?.dataset.field;
      panel.replaceChildren(...render(app).flat(Infinity).filter(Boolean));
      panel.scrollTop = scroll;
      if (focused) panel.querySelector(`[data-field="${focused}"] :is(input, select, textarea)`)?.focus();
      for (const el of shell.querySelectorAll('[data-tab]')) el.setAttribute('aria-current', String(el.dataset.tab === app.tab));
      for (const el of shell.querySelectorAll('[data-device]')) el.setAttribute('aria-pressed', String(el.dataset.device === app.device));
      for (const el of shell.querySelectorAll('[data-view]')) el.setAttribute('aria-pressed', String(el.dataset.view === app.view));
      shell.querySelector('[data-act="visitor"]').setAttribute('aria-pressed', String(app.visitor));
      shell.dataset.view = app.view;
      app.updateChrome();
      app.fit();
    },
    updateChrome() {
      shell.querySelector('[data-act="undo"]').disabled = !store.canUndo;
      shell.querySelector('[data-act="redo"]').disabled = !store.canRedo;
      const label = !project.persistent
        ? 'Not saved: download a backup'
        : project.connection
          ? project.status.dirty ? 'Changes not published yet' : 'Published version'
          : 'Saved on this device';
      shell.querySelector('.save-state').textContent = tr(label);
    },
    /** Show phone and tablet widths at true size; scale desktop down to fit. */
    fit() {
      const stage = shell?.querySelector('.stage');
      const frame = shell?.querySelector('.stage iframe');
      if (!stage || !stage.clientWidth) return;
      const room = stage.clientWidth;
      const width = app.device === 'desktop' ? Math.max(room, DEVICES.desktop) : Math.min(DEVICES[app.device], room);
      const scale = Math.min(1, room / width);
      frame.style.width = `${width}px`;
      frame.style.height = `${stage.clientHeight / scale}px`;
      frame.style.transform = `scale(${scale})`;
      frame.style.left = `${Math.max(0, (room - width * scale) / 2)}px`;
    },

    /* ---------- project lifecycle ---------- */

    queueSave() {
      unschedule(timers.save);
      timers.save = schedule(() => app.flush(), 400);
    },
    flush() {
      unschedule(timers.save);
      // Saves run one after another so an older one can never land last.
      saving = saving.then(async () => {
        if (!store) return;
        try {
          await project.save(store.site, store.history());
        } catch (error) {
          const why = /private/.test(error.message) ? error.message : 'This browser could not save your work. Download a backup now (Publish tab).';
          app.toast(why, { tone: 'bad' });
        }
      });
      return saving;
    },
    mount(site, history) {
      store = createStore(site, { history });
      app.pageId = site.pages[0].id;
      app.selected = '';
      store.subscribe((_, info) => {
        project.status.dirty = true;
        app.queueSave();
        if (info.source === 'preview') {
          app.updateChrome();
          return;
        }
        if (info.rerender || info.source === 'history' || !info.key) app.refresh();
        else app.updateChrome();
        // Typing redraws shortly after the last keystroke.
        unschedule(timers.draw);
        timers.draw = schedule(() => app.draw(), info.key ? 150 : 0);
      });
      buildShell();
      app.refresh();
      return app.draw();
    },
    async openSite(site, { dirty = false } = {}) {
      project.status.dirty = dirty;
      await project.save(site);
      return app.mount(site);
    },
    /** Copy a new website's sample photos in, so they behave like uploads. */
    async keepSamples(site) {
      const missing = [];
      await Promise.all(Object.entries(site.media).filter(([, m]) => m.sample).map(async ([id, m]) => {
        try {
          for (const file of m.files) {
            const response = await env.fetch(new URL(`../${samplePath(file.path)}`, import.meta.url).href);
            if (!response.ok) throw new Error(response.statusText);
            await project.put(file.path, new Uint8Array(await response.arrayBuffer()));
          }
        } catch {
          missing.push(id);
        }
      }));
      // A photo that could not be fetched leaves its frame to the artwork.
      for (const id of missing) delete site.media[id];
    },
    async createFromGoal(goalId, designId, name) {
      const site = createFromDesign(goalId, designId, name);
      app.guideHidden = false;
      await app.keepSamples(site);
      await app.openSite(site, { dirty: true });
      app.toast('Your sample site is ready. The checklist will help you make it yours.');
    },
    /** The interview's answers become a starter site. */
    async createFromInterview(answers) {
      const site = buildFromInterview(answers);
      app.guideHidden = false;
      await env.db.set('interview', null).catch(() => {});
      await app.keepSamples(site);
      await app.openSite(site, { dirty: true });
      app.toast('Your starter site is ready, written from your answers. The checklist will help you finish it.');
    },
    hideGuide(hidden) {
      app.guideHidden = hidden;
      env.db.set('guideHidden', hidden).catch(() => {});
      app.refresh();
    },
    async createFrom(starterId, name) {
      const site = createStarter(starterId, name);
      await app.keepSamples(site);
      await app.openSite(site, { dirty: true });
    },
    async startOver() {
      if (!(await app.confirm('Start over? This removes the copy saved on this device, including photos that have not been published. Download a backup first if unsure.', 'Start over'))) return;
      unschedule(timers.save);
      unschedule(timers.draw);
      await project.reset();
      store = null;
      preview = null;
      shell = null;
      await app.start();
    },
    async openFromGitHub() {
      const site = await project.pull();
      await app.openSite(site);
      app.toast('Your website is open. Changes go live when you press Publish.');
    },
    /** After connecting from inside the editor: decide whose copy wins. */
    async afterConnect() {
      const choice = await app.choose(
        'Connected. Which version do you want to keep working on?',
        [['mine', 'What I have here', 'primary'], ['theirs', 'What is on GitHub']],
      );
      if (choice === 'theirs') {
        store.replace(await project.pull());
        project.status.dirty = false;
      } else if (choice === 'mine') {
        project.status.baseSha = await project.github.siteSha();
        project.status.dirty = true;
      } else {
        await project.disconnect();
      }
      await app.flush();
      app.refresh();
    },
    async pullLatest() {
      if (project.status.dirty && !(await app.confirm('Replace what is on this device with the version on GitHub? Your unpublished changes will be lost (you can still Undo).', 'Replace'))) return;
      try {
        store.replace(await project.pull());
        project.status.dirty = false;
        await app.flush();
        app.refresh();
        app.toast('You now have the latest version.');
      } catch (error) {
        app.toast(error.message, { tone: 'bad' });
      }
    },
    async restoreVersion(sha) {
      try {
        store.replace(await project.pull(sha));
        app.toast('Earlier version loaded. Press Publish to put it online.', { action: 'Undo', onAction: () => app.undo() });
      } catch (error) {
        app.toast(error.message, { tone: 'bad' });
      }
    },
    /** Bring one page back from an earlier version or draft; the rest of the site stays as it is. */
    async restorePage(from, pageId, ref) {
      const result = restorePage(store.site, from, pageId);
      if (!result) return;
      store.replace(result.site);
      app.toast(result.replaced ? 'That page was put back the way it was. Everything else is unchanged.' : 'That page was added back to your site.', { action: 'Undo', onAction: () => app.undo() });
      // Its pictures may only exist in the earlier published version.
      const lost = ref && project.github ? await project.bringPictures(mediaPaths(result.site, result.pictures), ref) : [];
      if (lost.length) app.toast(`${lost.length} picture(s) from that page could not be found. Add them again before you publish.`, { tone: 'bad' });
    },
    async disconnect() {
      if (!(await app.confirm('Disconnect from GitHub on this device? Your website stays online.', 'Disconnect'))) return;
      await project.disconnect();
      app.deploy = null;
      await app.flush();
      app.refresh();
    },

    /** The Publish button: show what will change online, then publish if the owner agrees. */
    async reviewPublish() {
      if (app.busy) return;
      if (!canPublish(checkSite(store.site, { sizes: project.sizes() }))) {
        app.showTab('publish');
        return;
      }
      await reviewPublish(app);
    },
    openHistory: () => openHistory(app),

    async publish({ force = false } = {}) {
      if (app.busy) return;
      if (!canPublish(checkSite(store.site, { sizes: project.sizes() }))) {
        app.showTab('publish');
        return;
      }
      app.busy = true;
      const progress = (detail) => {
        app.deploy = { state: 'saving', detail };
        if (app.tab === 'publish') app.refresh();
      };
      progress('Getting ready…');
      let result;
      try {
        // The published document must match what is on screen right now.
        const snapshot = store.site;
        result = await project.publish(snapshot, { force, onProgress: progress });
        if (store.site !== snapshot) project.status.dirty = true;
      } catch (error) {
        app.busy = false;
        app.deploy = { state: 'error', detail: error.message };
        app.refresh();
        if (error.code === 'conflict') await app.resolveConflict();
        return;
      }
      app.busy = false;
      await app.watchDeploy(result.commit);
    },
    async resolveConflict() {
      const choice = await app.choose(
        'The website was also changed on another device. Which version should win? The other one stays in “Earlier versions”.',
        [['mine', 'Publish what I have here', 'primary'], ['theirs', 'Load the other version']],
      );
      if (choice === 'mine') await app.publish({ force: true });
      else if (choice === 'theirs') {
        project.status.dirty = false;
        await app.pullLatest();
        app.deploy = null;
        app.refresh();
      }
    },
    async watchDeploy(commit, attempts = 60) {
      const show = (deploy) => {
        app.deploy = deploy;
        if (app.tab === 'publish') app.refresh();
        else app.updateChrome();
      };
      show({ state: 'waiting' });
      for (let i = 0; i < attempts; i++) {
        await delay(i ? 6000 : 3000);
        if (!project.github) return;
        let status;
        try {
          status = await project.github.deployment(commit);
        } catch {
          // Tokens without "Actions: read" can still publish.
          show({ state: 'saved' });
          return;
        }
        show(status);
        if (status.state === 'live' || status.state === 'failed') {
          app.toast(status.state === 'live' ? 'Your website is live.' : 'Publishing failed. See the Publish tab.', { tone: status.state === 'live' ? '' : 'bad' });
          return;
        }
      }
      show({ ...app.deploy, state: 'slow' });
    },

    async downloadWebsite({ offline = false } = {}) {
      let built;
      try {
        built = await project.website(store.site, { offline });
      } catch (error) {
        app.toast(error.message, { tone: 'bad' });
        return;
      }
      const { zip, missing } = built;
      app.download(`${slugify(store.site.meta.name, 'website')}-${offline ? 'offline' : 'website'}.zip`, zip, 'application/zip');
      app.downloaded = true;
      app.toast(missing.length ? `Downloaded, but ${missing.length} file(s) could not be found.` : 'Downloaded. Upload this ZIP to your web host.', { tone: missing.length ? 'bad' : '' });
    },
    async downloadBackup() {
      if (findSecrets(store.site).length) {
        app.toast('Your site contains something that looks like a secret key. Remove it before making a backup.', { tone: 'bad' });
        return;
      }
      // The list of published versions, when we can get it, travels with the backup.
      const revisions = await Promise.resolve(project.github?.history(50)).catch(() => []) ?? [];
      const { zip, missing, drafts } = await project.backup(store.site, { revisions });
      app.download(`${slugify(store.site.meta.name, 'website')}-backup.zip`, zip, 'application/zip');
      await project.markBackup();
      await app.draw();
      app.toast(missing.length ? `${missing.length} file(s) could not be included.` : `Backup saved, with ${drafts} draft(s). Keep it somewhere safe.`, { tone: missing.length ? 'bad' : '' });
    },    /** Open a backup file and show what is in it, without restoring anything. */
    async checkBackup() {
      const [file] = await env.pickFiles({ accept: '.zip,application/zip', multiple: false });
      if (!file) return;
      try {
        checkBackup(app, await project.inspectBackup(new Uint8Array(await file.arrayBuffer())));
      } catch (error) {
        app.toast(error.message, { tone: 'bad' });
      }
    },
    async restoreBackup() {
      const [file] = await env.pickFiles({ accept: '.zip,application/zip', multiple: false });
      if (!file) return;
      try {
        // Check everything first: nothing is replaced until the backup is known to be good.
        const plan = await project.inspectBackup(new Uint8Array(await file.arrayBuffer()));
        const { site } = plan;
        if (store && !(await app.confirm(`Restore “${site.meta.name}” from this backup? It has ${site.pages.length} page(s), ${plan.media.size} picture(s) and ${plan.drafts.length} draft(s). It replaces what is on screen; Undo brings that back.`, 'Restore'))) return;
        const mine = store?.site.custom ?? { js: '', domains: '' };
        const brought = ['js', 'domains'].some((key) => site.custom[key].trim() && site.custom[key] !== mine[key]);
        if (brought && !(await reviewCode(app, site.custom))) {
          Object.assign(site.custom, { js: mine.js, domains: mine.domains });
          app.toast('The code in that backup was left out.');
        }
        await project.applyBackup(plan);
        if (store) {
          store.replace(site);
          await app.flush();
        } else await app.openSite(site, { dirty: true });
        app.toast('Backup restored.', store ? { action: 'Undo', onAction: () => app.undo() } : {});
      } catch (error) {
        if (store) app.toast(error.message, { tone: 'bad' });
        else app.openDialog('Could not restore', () => h('p', {}, error.message));
      }
    },

    async start() {
      toasts = h('div', { class: 'toasts', role: 'status', 'aria-live': 'polite' });
      root.replaceChildren(h('p', { class: 'loading' }, 'Opening the editor…'), toasts);
      await app.loadLanguage((await env.db.get('uiLanguage')) || env.window.navigator.language);
      await project.restoreConnection();
      await project.detectLocal();
      app.dismissed = new Set((await env.db.get('dismissed')) ?? []);
      app.guideHidden = Boolean(await env.db.get('guideHidden'));
      const published = await project.published();
      app.config = published.config;
      let saved = null;
      try {
        saved = await project.saved();
      } catch (error) {
        app.toast(error.message, { tone: 'bad' });
      }
      // The Lightpost Hosted site links here with #hosted: take the visitor straight to the account request.
      const wantsHosted = env.window.location.hash === '#hosted' && !project.localMode;
      if (saved) {
        await app.mount(saved, await project.history());
        if (wantsHosted) {
          app.showTab('publish');
          env.schedule(() => root.querySelector('.hosted')?.scrollIntoView?.({ block: 'start' }), 0);
        }
        await app.syncOnStart();
        await app.remindBackup();
        return;
      }
      // A brand-new copy of the template still has its placeholder site.
      const real = published.site && published.site.meta.name !== 'My website' ? published.site : null;
      root.replaceChildren(welcomeScreen(app, { published: real, hosted: wantsHosted }), toasts);
    },
    /** A gentle nudge when the backup the person asked to be reminded about is overdue. */
    async remindBackup() {
      const { last, every } = await project.backupSchedule();
      if (!every || Date.now() - last < every * 86400000) return;
      app.toast(last ? `It has been more than ${every} days since your last backup.` : 'You have not made a backup yet.', { action: 'Back up now', onAction: () => app.downloadBackup() });
    },
    async syncOnStart() {
      if (!project.github) return;
      try {
        const result = await project.sync();
        if (result.action === 'updated') {
          store.reset(result.site);
          project.status.dirty = false;
          await app.flush();
          app.toast('Loaded the newest version of your website from GitHub.');
        } else if (result.action === 'conflict') {
          app.toast('This device has unpublished changes, and the website also changed elsewhere. You will be asked which to keep when you publish.');
        }
        await app.draw();
      } catch (error) {
        app.toast(error.message, { tone: 'bad' });
      }
    },
  };

  /** The search opens in place, inside the picture chooser. */
  function stockToggle(chosen) {
    const holder = h('div');
    holder.append(button('Find a free photo', () => holder.replaceChildren(stockSearch(app, chosen)), { class: 'wide' }));
    return holder;
  }

  function buildShell() {
    const toggle = (view) => button(view === 'edit' ? 'Edit' : 'Preview', () => {
      app.view = view;
      app.refresh();
    }, { dataset: { view } });
    const frame = h('iframe', { title: 'Live preview of your website' });
    panel = h('div', { class: 'panel', id: 'panel' });
    shell = h(
      'div',
      { class: 'studio' },
      h(
        'header',
        { class: 'topbar' },
        h('span', { class: 'topbar__brand' }, 'Lightpost'),
        h('span', { class: 'save-state', role: 'status' }),
        app.languagePicker(),
        h(
          'div',
          { class: 'topbar__tools' },
          button('Undo', () => app.undo(), { dataset: { act: 'undo' } }),
          button('Redo', () => app.redo(), { dataset: { act: 'redo' } }),
          h('span', { class: 'devices', role: 'group', 'aria-label': 'Preview size' }, Object.keys(DEVICES).map((d) => button(d[0].toUpperCase() + d.slice(1), () => {
            app.device = d;
            app.refresh();
          }, { dataset: { device: d } }))),
          button('Try it', () => {
            app.visitor = !app.visitor;
            app.view = 'preview';
            app.refresh();
            app.draw();
          }, { dataset: { act: 'visitor' }, title: 'Use the page like a visitor, with animations' }),
          button('Publish', () => app.showTab('publish'), { class: 'primary' }),
        ),
      ),
      h('nav', { class: 'tabs', 'aria-label': 'Editor sections' }, TABS.map(([id, label]) => [
        NEW_GROUP.has(id) ? h('span', { class: 'tabs__gap', 'aria-hidden': 'true' }) : null,
        button([svg(TAB_ICONS[id]), h('span', {}, label)], () => app.showTab(id), { dataset: { tab: id } }),
      ])),
      panel,
      h('main', { class: 'stage', id: 'main' }, h('h1', { class: 'sr-only' }, 'Website editor'), frame),
      h('div', { class: 'viewswitch', role: 'group', 'aria-label': 'Switch between editing and preview' }, toggle('edit'), toggle('preview')),
    );
    const bar = createFormatBar({ frame });
    shell.append(bar.el);
    app.formatBar = bar;
    root.replaceChildren(shell, toasts);
    preview = createPreview({
      bar,
      ask: (message) => app.ask(message),
      frame,
      project,
      frameReady: env.frameReady,
      onSelect(sectionId, path, inline) {
        const changed = app.selected !== sectionId || app.tab !== 'page';
        app.selected = sectionId;
        app.tab = 'page';
        const [, ...rest] = path.split('.');
        const parts = rest;
        // Open the list item that was tapped so its fields are visible.
        for (let i = 1; i < parts.length; i++) {
          if (/^\d+$/.test(parts[i])) app.open.add(parts.slice(0, i + 1).join('.'));
        }
        if (changed) app.refresh();
        preview.select(sectionId);
        if (path && !inline) {
          app.view = 'edit';
          app.refresh();
          const target = panel.querySelector(`[data-field="${parts.join('.')}"]`);
          target?.scrollIntoView?.({ block: 'center' });
          target?.querySelector('input, textarea, select, [contenteditable]')?.focus();
        }
      },
      onEdit(path, value) {
        const [first, ...rest] = path.split('.');
        app.update((d) => {
          const section = d.pages.flatMap((p) => p.sections).find((s) => s.id === first);
          if (section) setPath(section, rest.join('.'), value);
          else if (['meta.name', 'footer.text'].includes(path)) setPath(d, path, value);
        }, { key: path, source: 'preview' });
        // Mirror the change into the open form without rebuilding it.
        const control = panel.querySelector(`[data-field="${rest.join('.')}"] :is(input, textarea, .headline)`);
        if (control && app.selected === first) control.value = value;
      },
      onNavigate: (id, hash) => app.showPage(id, hash),
      // Tidy the page and bring the side panel up to date.
      onBlur: () => schedule(() => {
        app.refresh();
        app.draw();
      }, 0),
    });
  }

  app.stock = createStock({ fetch: env.fetch, db: env.db });

  window.addEventListener('keydown', (event) => {
    if (!store || !(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== 'z') return;
    // Text boxes keep their own native undo.
    if (event.target.matches?.('input, textarea, [contenteditable]')) return;
    event.preventDefault();
    if (event.shiftKey) app.redo();
    else app.undo();
  });
  window.addEventListener('resize', () => {
    app.fit();
    app.formatBar?.place();
  });
  window.addEventListener('pagehide', () => {
    if (store) app.flush();
  });

  return app;
}
