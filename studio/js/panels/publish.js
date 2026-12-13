// Getting online: the check-up, one-button publishing to GitHub, or a ZIP for
// any other host.

import { raw, tr } from '../i18n.js';
import { canPublish, checkSite } from '../../../engine/health.js';
import { button, check, field, h, input, select } from '../dom.js';
import { guessRepo, tokenUrl } from '../github.js';
import { helperCard } from './helper.js';
import { hostedBox } from './hosted.js';
import { onlineBox } from './online.js';
import { updateNote } from '../update-note.js';

export const GUIDES = 'https://github.com/blaineam/lightpost/blob/main/docs';

export const external = (href, text, attrs = {}) => h('a', { href, target: '_blank', rel: 'noopener', ...attrs }, text);
const guide = (file, text) => external(`${GUIDES}/${file}`, text);

export function checkup(app, issues, close = null) {
  if (!issues.length) return h('p', { class: 'badge good' }, '✓ Everything looks ready');
  const order = { error: 0, warning: 1, tip: 2 };
  const words = { error: 'Must fix', warning: 'Worth fixing', tip: 'Tip' };
  return h(
    'ul',
    { class: 'issues' },
    [...issues].sort((a, b) => order[a.level] - order[b.level]).map((issue) =>
      h(
        'li',
        { class: issue.level },
        h('strong', {}, `${words[issue.level]}: `),
        issue.message,
        issue.pageId ? button('Show me', () => {
          close?.();
          app.goTo(issue);
        }, { class: 'quiet' }) : null,
      )),
  );
}

export function connectForm(app, { onDone, submitLabel = 'Connect' } = {}) {
  // On a shared copy of the editor, other pages on that address could read a
  // saved token, so saving it is opt-in.
  const shared = Boolean(app.config.shared);
  // If the settings never loaded we cannot tell, so we do not remember.
  const own = !shared && typeof app.config.repo === 'string';
  const state = { repo: app.connectDraft.repo || app.config.repo || guessRepo(app.env.window.location), token: '', remember: own };
  const problem = h('p', { class: 'problem', role: 'alert' });
  const submit = h('button', { type: 'submit', class: 'primary' }, submitLabel);
  return h(
    'form',
    {
      class: 'connect',
      onsubmit: async (event) => {
        event.preventDefault();
        problem.textContent = '';
        submit.disabled = true;
        try {
          await app.project.connect(state);
          await onDone();
        } catch (error) {
          problem.textContent = tr(error.message);
        }
        submit.disabled = false;
      },
    },
    field('Your website’s repository', input(state.repo, (v) => {
      state.repo = v;
      app.connectDraft.repo = v;
    }, { placeholder: 'your-name/my-website', autocapitalize: 'off', spellcheck: 'false' })),
    field('Access token', input('', (v) => {
      state.token = v;
    }, { type: 'password', placeholder: 'github_pat_…', autocomplete: 'off' }), 'It is stored only in this browser and sent only to GitHub.'),
    shared ? h('p', { class: 'help' }, 'This copy of the editor is hosted for everyone to try. Once your website is online, edit it at your own address instead (add studio/ to the end).') : null,
    check('Remember me on this device (leave off on a shared computer)', state.remember, (v) => {
      state.remember = v;
    }),
    problem,
    submit,
  );
}

export function connectSteps(app, options) {
  return h(
    'div',
    {},
    h(
      'ol',
      { class: 'steps' },
      h('li', {}, external('https://github.com/signup', 'Create a free GitHub account'), ' if you do not have one.'),
      h('li', {}, external('https://github.com/blaineam/lightpost/generate', 'Make your own copy of Lightpost'), ' (“Create a new repository”). Choose Public: free hosting needs it.'),
      h('li', {}, external(tokenUrl(), 'Create your access token'), '. Under “Repository access” pick “Only select repositories” and choose your website. Press “Generate token” and copy it.'),
      h('li', {}, 'Paste the two things below.'),
    ),
    h('p', {}, guide('02-publish-with-github.md', 'Full walkthrough with every click')),
    connectForm(app, options),
  );
}

function statusBox(app) {
  const { deploy } = app;
  if (!deploy) return null;
  const messages = {
    saving: deploy.detail,
    waiting: 'Saved! Waiting for GitHub to start building…',
    building: 'Saved! GitHub is building your website. This usually takes a minute or two.',
    live: '🎉 Your website is live.',
    failed: 'GitHub could not finish publishing. The most common cause is that Settings → Pages → Source is not set to “GitHub Actions”.',
    slow: 'Your changes are saved. GitHub is taking a while: check the log for progress.',
    saved: 'Your changes are saved to GitHub.',
    error: deploy.detail,
  };
  return h(
    'div',
    { class: `status status--${deploy.state}`, role: 'status' },
    h('p', {}, messages[deploy.state]),
    deploy.state === 'live' && app.liveUrl ? h('p', {}, external(app.liveUrl, `Visit ${app.liveUrl}`)) : null,
    deploy.url ? h('p', {}, external(deploy.url, 'See the build log')) : null,
  );
}

function versions(app) {
  const list = h('div', {});
  const load = button('Earlier versions', async () => {
    list.replaceChildren(h('p', {}, 'Loading…'));
    try {
      const items = await app.project.github.history();
      list.replaceChildren(
        h('p', { class: 'help' }, 'Restoring loads that version here. Press Publish to put it back online.'),
        h('ul', { class: 'versions' }, items.map((v) => h(
          'li',
          {},
          h('span', {}, new Date(v.date).toLocaleString(), h('small', {}, raw(v.message))),
          button('Restore', () => app.restoreVersion(v.sha), { 'aria-label': `Restore version from ${new Date(v.date).toLocaleString()}` }),
        ))),
      );
    } catch (error) {
      list.replaceChildren(h('p', { class: 'problem' }, error.message));
    }
  });
  return h('div', {}, load, list);
}

export function draftsBox(app) {
  const list = h('ul', { class: 'versions' });
  let name = '';
  const draw = async () => {
    const drafts = await app.project.drafts();
    list.replaceChildren(...drafts.map((d) => h(
      'li',
      {},
      h('span', {}, raw(d.name), h('small', {}, new Date(d.updated).toLocaleString())),
      h(
        'span',
        { class: 'row' },
        button('Open', () => app.openDraft(d.id), { 'aria-label': `Open draft ${d.name}` }),
        button('Update', () => app.saveDraft(d.name, d.id), { 'aria-label': `Update draft ${d.name} with what is on screen` }),
        button('Delete', () => app.deleteDraft(d), { class: 'quiet danger', 'aria-label': `Delete draft ${d.name}` }),
      ),
    )));
  };
  app.draftsReady = draw();
  return h(
    'div',
    {},
    h('h3', {}, 'Drafts'),
    h('p', { class: 'help' }, 'Try ideas safely. A draft is a saved copy; opening one can be undone. Only what is on screen gets published.'),
    h('div', { class: 'row' }, input('', (v) => {
      name = v;
    }, { placeholder: 'Holiday version', 'aria-label': 'Draft name' }), button('Save as draft', () => app.saveDraft(name))),
    list,
  );
}

/** When the last backup was made, and how often to be reminded. Filled in once the device answers. */
function backupSchedule(app) {
  const last = h('p', { class: 'help', role: 'status' }, '');
  const box = h('div', {}, last);
  app.project.backupSchedule().then(({ last: when, every }) => {
    last.textContent = when ? `Last backup: ${new Date(when).toLocaleDateString()}.` : 'No backup made on this device yet.';
    box.append(
      field(
        'Remind me to back up',
        select([['0', 'Never'], ['7', 'Every week'], ['30', 'Every month']], String(every), (value) => app.project.setBackupEvery(value)),
      ),
    );
  });
  return box;
}

export function publishPanel(app) {
  const issues = checkSite(app.site, { sizes: app.project.sizes() });
  const ready = canPublish(issues);
  const { connection } = app.project;

  const online = connection
    ? [
      h('p', {}, 'Connected to ', h('strong', {}, raw(connection.repo))),
      button(app.busy ? 'Publishing…' : 'Publish my website', () => app.reviewPublish(), { class: 'primary wide', disabled: !ready || app.busy }),
      ready ? null : h('p', { class: 'problem' }, 'Fix the items marked “Must fix” first.'),
      statusBox(app),
      onlineBox(app),
      h(
        'div',
        { class: 'row' },
        button('Get the latest from GitHub', () => app.pullLatest()),
        button('Disconnect', () => app.disconnect(), { class: 'quiet' }),
      ),
      versions(app),
    ]
    : [connectSteps(app, { onDone: () => app.afterConnect() })];

  const download = ready
    ? button('Download my website (.zip)', () => app.downloadWebsite(), { class: 'wide' })
    : h('p', { class: 'problem' }, 'Fix the items marked “Must fix” to download your website.');

  return [
    h('h2', {}, 'Publish'),
    updateNote(app),
    h('h3', {}, 'Check-up'),
    checkup(app, issues),
    h('p', {}, button('See accessibility, search and speed scores', () => app.showTab('scores'))),
    draftsBox(app),
    app.guideHidden && app.site.guide.goal ? button('Show the “Make it yours” checklist', () => app.hideGuide(false), { class: 'quiet' }) : null,
    app.project.localMode
      ? h('div', {}, h('h3', {}, 'Save to this folder'), h('p', { class: 'help' }, 'You are running Lightpost on this computer. This writes your site into the content folder. No internet needed.'), button('Save to folder', () => app.saveToFolder(), { class: 'primary wide', disabled: !ready }))
      : null,
    // Someone who has not connected yet is most likely new to all of this: lead with the easy way.
    connection ? null : helperCard(app),
    h('h3', {}, connection ? 'Publish from anywhere (recommended)' : 'Or set it up yourself'),
    h('p', { class: 'help' }, 'Free hosting on GitHub Pages, and you can edit from any computer, tablet or phone.'),
    ...online,
    h('h3', {}, 'Or download and upload it yourself'),
    h('p', { class: 'help' }, 'The ZIP is a finished website. Drag it into Cloudflare, or upload its contents to any web host or S3.'),
    download,
    ready ? button('Download for offline viewing (no web server needed)', () => app.downloadWebsite({ offline: true }), { class: 'wide' }) : null,
    h('p', { class: 'help' }, 'The offline copy opens straight from a folder or USB stick, so a site never has to be public. Password pages and locked downloads need a web address.'),
    h('ul', {}, h('li', {}, guide('03-publish-with-cloudflare.md', 'Cloudflare guide')), h('li', {}, guide('04-publish-with-s3.md', 'Amazon S3 guide')), h('li', {}, guide('05-your-own-domain.md', 'Use your own domain'))),
    // Optional paid hosting is offered only where the editor is on the web, since payment and sign-in come back to its address.
    app.project.localMode ? null : hostedBox(app),
    h('h3', {}, 'History and backup'),
    h('p', { class: 'help' }, app.project.persistent ? 'Your work saves automatically in this browser. A backup keeps it safe if the browser is cleared.' : 'This browser is not letting us save. Download a backup before you close this page.'),
    h('p', {}, button('See earlier versions and drafts', () => app.openHistory())),
    backupSchedule(app),
    h(
      'div',
      { class: 'row' },
      button('Back up my whole site', () => app.downloadBackup()),
      button('Restore from a backup', () => app.restoreBackup()),
      button('Check a backup file', () => app.checkBackup()),
    ),
    h('p', { class: 'help' }, 'A backup is one file with your pages, pictures, saved drafts and the list of published versions. Restoring checks the file first and changes nothing if it is not right.'),
  ];
}
