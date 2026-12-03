// "An update is available", shown quietly in Publish and Settings. It asks GitHub once per visit,
// never blocks anything, and shows nothing at all if it cannot tell.

import { VERSION } from '../../engine/version.js';
import { isNewer, latestVersion } from '../../engine/updates.js';
import { h } from './dom.js';
import { raw, tr } from './i18n.js';

export function updateNote(app) {
  const note = h('div', { class: 'box', dataset: { update: 'note' }, hidden: true, role: 'status' });
  app.latest ??= latestVersion(app.env.fetch);
  app.latest.then((latest) => {
    if (!latest || !isNewer(latest.version, VERSION)) return;
    note.hidden = false;
    note.replaceChildren(
      h('strong', {}, raw(tr('A newer Lightpost is ready: {0} (you have {1}).', latest.version, VERSION))),
      h('p', {}, 'To update: open your website’s page on GitHub, choose Actions, then “Update Lightpost”, then Run workflow. It opens a pull request that explains what changed. Nothing changes until you press Merge, and your own words and photos are never touched.'),
      latest.notes ? h('strong', {}, tr('What changed')) : null,
      latest.notes ? h('ul', { dataset: { update: 'notes' } }, ...latest.notes.map((line) => h('li', {}, line))) : null,
      h('p', {}, h('a', { href: latest.url, target: '_blank', rel: 'noopener' }, 'What is new')),
      h(
        'details',
        {},
        h('summary', {}, 'If something looks wrong after an update'),
        h('p', {}, 'On GitHub open Pull requests, then Closed, then the update, and press Revert. Merge the pull request it makes and your website goes back to how it was. Nothing you wrote is lost, because updates never change your content.'),
      ),
    );
  });
  return note;
}

/** Two links to the owner's own GitHub pages: run an update, or run a check-up now. */
export function workflowLinks(app) {
  const repo = app.project.connection?.repo;
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo ?? '')) return null;
  const page = (file) => `https://github.com/${repo}/actions/workflows/${file}`;
  return h(
    'div',
    { class: 'box', dataset: { update: 'links' } },
    h('strong', {}, 'Updates and check-ups'),
    h('p', { class: 'help' }, 'These open your website’s page on GitHub. Pressing Run workflow there starts it. Nothing is changed until you merge an update.'),
    h(
      'p',
      {},
      h('a', { class: 'button', href: page('update.yml'), target: '_blank', rel: 'noopener' }, 'Open the update page'),
      ' ',
      h('a', { class: 'button', href: page('healthcheck.yml'), target: '_blank', rel: 'noopener' }, 'Open the check-up page'),
    ),
  );
}
