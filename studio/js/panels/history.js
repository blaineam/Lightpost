// Confidence around publishing: a "What will change" review before anything
// goes online, and a timeline of earlier versions (published ones from GitHub,
// and drafts kept on this device) that can be read and restored.

import { describe, diffSites, outline, summarize } from '../../../engine/diff.js';
import { mediaPaths, normalizeSite } from '../../../engine/model.js';
import { button, h } from '../dom.js';
import { raw, tr } from '../i18n.js';
import { checkup } from './publish.js';
import { checkSite } from '../../../engine/health.js';

const say = (text) => raw(text);
const when = (date) => new Date(date).toLocaleString();

/** Pages and sections of a version, read-only. */
function outlineList(site) {
  const pages = outline(site);
  return h(
    'ul',
    { class: 'outline' },
    pages.map((page) => h(
      'li',
      {},
      h('strong', {}, raw(page.title)),
      h('ul', {}, page.sections.map((s) => h('li', {}, raw(tr(s.word) + s.more), s.hidden ? h('small', {}, ' ', tr('(hidden)')) : null))),
    )),
  );
}

function changeList(app, result, close) {
  if (result.empty) return h('p', { class: 'help' }, 'Nothing is different from what is online.');
  const here = (pageId) => app.site.pages.some((p) => p.id === pageId);
  return h(
    'ul',
    { class: 'changes' },
    result.changes.map((change) => h(
      'li',
      { class: change.kind },
      say(describe(change, tr)),
      change.pageId && here(change.pageId)
        ? button('Show me', () => {
          close();
          app.goTo({ pageId: change.pageId, sectionId: change.sectionId });
        }, { class: 'quiet' })
        : null,
    )),
  );
}

/** Compare the draft with what is online, then let the owner publish. */
export function reviewPublish(app) {
  app.openDialog('What will change', (close) => {
    const body = h('div', {}, h('p', { class: 'help', role: 'status' }, 'Comparing with what is online…'));
    const go = button('Publish now', () => {
      close();
      app.publish();
    }, { class: 'primary', dataset: { choice: 'publish' } });
    const actions = h('div', { class: 'row' }, go, button('Not yet', close, { dataset: { choice: 'cancel' } }));
    app.reviewed = (async () => {
      try {
        const online = await app.project.peek();
        const result = diffSites(online, await app.project.seal(app.site));
        const worth = checkSite(app.site, { sizes: app.project.sizes() }).filter((issue) => issue.level !== 'tip');
        body.replaceChildren(
          h('p', {}, h('strong', {}, raw(summarize(result, tr)))),
          changeList(app, result, close),
          worth.length ? h('div', { class: 'golive' }, h('h3', {}, 'Before you go live'), checkup(app, worth, close)) : null,
        );
      } catch (error) {
        body.replaceChildren(h('p', { class: 'help' }, 'We could not compare with the online version, so we cannot list what will change.'), h('p', { class: 'problem' }, raw(tr(error.message))));
      }
    })();
    return h('div', {}, body, h('p', { class: 'help' }, 'Publishing replaces the online version. You can come back to this one in History.'), actions);
  });
  return app.reviewed;
}

/** One line in the timeline. */
function revision(app, close, { title, detail, summary, load, restore, label, onPick, ref }) {
  const preview = h('div', { class: 'preview', hidden: true });
  const compare = h('div', { class: 'compare', hidden: true });
  const pagesBox = h('div', { class: 'pages', hidden: true });
  const line = h('small', {}, summary ?? '');
  const entry = h(
    'li',
    {},
    h(
      'div',
      { class: 'revision' },
      h(
        'span',
        {},
        h('label', { class: 'pick' }, h('input', { type: 'checkbox', 'aria-label': `Pick ${label} to compare`, onchange: (e) => onPick(e.target.checked, e.target) }), raw(title)),
        detail ? h('small', {}, raw(detail)) : null,
        line,
      ),
      h(
        'span',
        { class: 'row' },
        button('Preview', async () => {
          if (!preview.hidden) {
            preview.hidden = true;
            return;
          }
          try {
            preview.replaceChildren(outlineList(await load()));
          } catch (error) {
            preview.replaceChildren(h('p', { class: 'problem' }, raw(tr(error.message))));
          }
          preview.hidden = false;
        }, { 'aria-label': `Preview ${label}` }),
        button('Compare with my site', async () => {
          if (!compare.hidden) {
            compare.hidden = true;
            return;
          }
          try {
            const result = diffSites(await app.project.seal(app.site), await load());
            compare.replaceChildren(
              result.empty ? h('p', { class: 'help' }, 'This version is the same as what you have now.') : h('p', { class: 'help' }, 'Restoring this version would change:'),
              result.empty ? null : changeList(app, result, close),
            );
          } catch (error) {
            compare.replaceChildren(h('p', { class: 'problem' }, raw(tr(error.message))));
          }
          compare.hidden = false;
        }, { 'aria-label': `Compare ${label} with my site` }),
        restore ? button('Restore one page', async () => {
          if (!pagesBox.hidden) {
            pagesBox.hidden = true;
            return;
          }
          try {
            const from = await load();
            pagesBox.replaceChildren(
              h('p', { class: 'help' }, 'Choose a page to bring back. Only that page changes.'),
              h('ul', {}, from.pages.map((page) => h(
                'li',
                {},
                h('span', {}, raw(page.title), app.site.pages.some((p) => p.id === page.id) ? null : h('small', {}, ' ', tr('(not on your site now)'))),
                button('Restore this page', async () => {
                  if (!(await app.confirm('Put this page back the way it was in that version? The rest of your site is left alone, and Undo brings back what you had.', 'Restore page'))) return;
                  close();
                  await app.restorePage(from, page.id, ref);
                }, { 'aria-label': `Restore the page ${page.title}` }),
              ))),
            );
          } catch (error) {
            pagesBox.replaceChildren(h('p', { class: 'problem' }, raw(tr(error.message))));
          }
          pagesBox.hidden = false;
        }, { 'aria-label': `Restore one page from ${label}` }) : null,
        restore ? button('Restore', async () => {
          if (!(await app.confirm('Load this version into the editor? What is on screen now stays one Undo away, and nothing goes online until you publish.', 'Restore'))) return;
          close();
          await restore();
        }, { 'aria-label': `Restore ${label}` }) : null,
      ),
    ),
    preview,
    compare,
    pagesBox,
  );
  return { entry, line };
}

/** The timeline of earlier versions. */
export function openHistory(app) {
  const { project } = app;
  app.openDialog('History', (close) => {
    const published = h('ul', { class: 'versions' });
    const drafts = h('ul', { class: 'versions' });
    const backed = h('ul', { class: 'versions' });
    const message = h('p', { class: 'help', role: 'status' });
    // Any two versions or drafts can be compared with each other.
    const picks = [];
    const result = h('div', { class: 'compare-two', hidden: true });
    const both = button('Compare the two I picked', async () => {
      const [from, to] = picks;
      try {
        const change = diffSites(await from.load(), await to.load());
        result.replaceChildren(
          h('p', {}, h('strong', {}, raw(tr('From {0} to {1}', from.label, to.label)))),
          change.empty ? h('p', { class: 'help' }, 'These two are the same.') : changeList(app, change, close),
        );
      } catch (error) {
        result.replaceChildren(h('p', { class: 'problem' }, raw(tr(error.message))));
      }
      result.hidden = false;
    }, { disabled: true });
    const pick = (item) => (checked) => {
      if (checked) picks.push(item);
      else picks.splice(picks.indexOf(item), 1);
      both.disabled = picks.length !== 2;
      for (const other of root.querySelectorAll('.pick input')) other.disabled = picks.length >= 2 && !other.checked;
      result.hidden = true;
    };

    const root = h(
      'div',
      { class: 'history' },
      h('p', { class: 'help' }, 'Restoring loads a version here so you can look it over. It never changes what is online, and Undo brings back what you had.'),
      h('p', { class: 'row' }, both),
      result,
      h('h3', {}, 'Published versions'),
      message,
      published,
      h('h3', {}, 'Drafts on this device'),
      drafts,
      h('h3', {}, 'From your last backup'),
      backed,
    );
    const alive = () => root.isConnected;

    const sites = new Map();
    const siteAt = async (sha) => {
      if (!sites.has(sha)) sites.set(sha, await project.peek(sha));
      return sites.get(sha);
    };

    app.historyReady = (async () => {
      const current = await project.seal(app.site);
      const local = await project.drafts();
      drafts.replaceChildren(...local.map((d) => {
        const { entry, line } = revision(app, close, {
          title: d.name, detail: when(d.updated), label: d.name,
          load: () => project.openDraft(d.id),
          restore: () => app.openDraft(d.id),
          onPick: pick({ label: d.name, load: () => project.openDraft(d.id) }),
        });
        line.textContent = tr('If opened: {0}', summarize(diffSites(current, normalizeSite(d.site)), tr));
        return entry;
      }));
      if (!local.length) drafts.replaceChildren(h('li', {}, h('span', {}, 'No drafts yet. Save one from the Publish tab.')));

      const earlier = await project.backupRevisions();
      backed.replaceChildren(...earlier.map((r) => h('li', {}, h('span', {}, raw(when(r.date)), h('small', {}, raw(r.message))))));
      if (!earlier.length) backed.replaceChildren(h('li', {}, h('span', {}, 'Nothing yet. A backup keeps a list of published versions.')));

      if (!project.github) {
        message.textContent = tr('Connect to GitHub on the Publish tab to see published versions.');
        return;
      }
      let items;
      try {
        items = await project.github.history(15);
      } catch (error) {
        message.textContent = tr(error.message);
        return;
      }
      message.textContent = items.length ? '' : tr('Nothing has been published yet.');
      const lines = items.map((v, i) => {
        const { entry, line } = revision(app, close, {
          title: when(v.date), detail: v.message, label: when(v.date),
          load: () => siteAt(v.sha),
          restore: () => app.restoreVersion(v.sha),
          ref: v.sha,
          onPick: pick({ label: when(v.date), load: () => siteAt(v.sha) }),
        });
        published.append(entry);
        return [line, i];
      });
      // What each one changed: its site compared with the one before it.
      for (const [line, i] of lines) {
        if (!alive()) return;
        try {
          line.textContent = items[i + 1]
            ? summarize(diffSites(await siteAt(items[i + 1].sha), await siteAt(items[i].sha)), tr)
            : tr('The earliest version listed');
        } catch {
          line.textContent = tr('Could not read this version');
        }
      }
    })();
    return root;
  });
  return app.historyReady;
}

/** Show what a backup file holds and how it differs from the site on screen. Changes nothing. */
export function checkBackup(app, plan) {
  const { site } = plan;
  const lost = mediaPaths(site).filter((path) => !plan.media.has(path));
  const result = app.site ? diffSites(app.site, site) : null;
  app.openDialog('This backup', (close) => h(
    'div',
    { class: 'backup-check' },
    h('p', {}, raw(`“${site.meta.name}”`), plan.created ? ` · ${new Date(plan.created).toLocaleString()}` : null),
    h('p', { class: lost.length ? 'warn' : 'help' }, lost.length
      ? `This backup is missing ${lost.length} picture file(s). Restoring it would leave gaps.`
      : 'The file is complete and safe to restore.'),
    h('ul', { class: 'contents' },
      h('li', {}, `${site.pages.length} page(s)`),
      h('li', {}, `${plan.media.size} picture file(s)`),
      h('li', {}, `${plan.drafts.length} draft(s)`),
      h('li', {}, `${plan.revisions.length} published version(s) listed`)),
    plan.complete ? null : h('p', { class: 'help' }, 'This file has no list of contents, so it may be an older kind of backup.'),
    result ? [h('h4', {}, 'Compared with your site now'), result.empty ? h('p', { class: 'help' }, 'It matches your site now.') : changeList(app, result, close)] : null,
    h('p', { class: 'row' }, button('Close', close)),
  ));
}
