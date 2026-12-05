import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';

import { scrub } from '../../helper-msix/store/scrub.mjs';
import { classify, clean, explain, runnerDetail, facts, factLines, prepare, reasonLines, redact, settings } from '../../helper-msix/store/prepare.mjs';

const GUID_A = '11111111-2222-4333-8444-555555555555';
const GUID_B = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
const SECRET = 'q8T~Zk3VnSecretValueThatMustNeverShow_1';
const ENV = { STORE_TENANT_ID: ` ${GUID_A}\n`, STORE_SELLER_ID: '1234567890 ', STORE_CLIENT_ID: GUID_B, STORE_CLIENT_SECRET: ` ${SECRET}\r\n` };

test('settings are cleaned, and the facts hold lengths and true/false only', () => {
  assert.equal(clean(' a b\n c '), 'abc');
  assert.equal(clean(undefined), '');
  const s = settings(ENV);
  assert.deepEqual(s, { tenant: GUID_A, seller: '1234567890', client: GUID_B, secret: SECRET });
  const f = facts(s);
  assert.deepEqual(f, { tenantLength: 36, sellerLength: 10, clientLength: 36, secretLength: SECRET.length, tenantIsGuid: true, clientIsGuid: true, sellerIsDigits: true, secretLooksLikeGuid: false });
  const text = factLines(f).join('\n');
  for (const value of [GUID_A, GUID_B, SECRET, '1234567890']) assert.ok(!text.includes(value), 'no value is printed');
  assert.match(text, /Client secret: 39 characters, looks like a GUID.*: no/);
  assert.equal(facts(settings({ STORE_CLIENT_SECRET: GUID_A })).secretLooksLikeGuid, true);
  const long = factLines(facts(settings({ STORE_CLIENT_SECRET: 'x'.repeat(250) }))).join('\n');
  assert.match(long, /Client secret: 100 characters/, 'a very long value is only said to be 100 or more');
  assert.match(factLines(facts(settings({ STORE_CLIENT_SECRET: GUID_A }))).join('\n'), /Secret ID, not the Value\): yes/);
  assert.equal(facts(settings({})).sellerIsDigits, false);
});

test('redact blanks every secret value, also URL-encoded, and leaves short or empty ones alone', () => {
  assert.equal(redact(`a ${SECRET} b ${encodeURIComponent(SECRET)}`, [SECRET, '']), 'a *** b ***');
  assert.equal(redact('x yz', ['x']), 'x yz');
  assert.equal(redact(undefined, [SECRET]), '');
});

test('the failure is told apart: Microsoft refused, or the settings are not valid', () => {
  assert.equal(classify('fail: Really failed to auth'), 'auth');
  assert.equal(classify('AADSTS7000215: Invalid client secret provided'), 'auth');
  assert.equal(classify("Ops, something doesn't seem to be right!"), 'config');
  assert.equal(classify('AADSTS90002: Tenant not found'), 'config');
  assert.equal(classify('the network fell over'), 'unknown');
  const good = facts(settings(ENV));
  assert.match(explain('auth', good), /Microsoft refused the Partner Center sign-in.*Value \(not the Secret ID\)/);
  assert.match(explain('config', good), /settings are not valid/);
  assert.match(explain('unknown', good), /did not say whether Microsoft refused it/);
  const bad = facts(settings({ STORE_TENANT_ID: 'x', STORE_SELLER_ID: 'abc', STORE_CLIENT_ID: 'y', STORE_CLIENT_SECRET: GUID_A }));
  const message = explain('config', bad);
  for (const slip of ['tenant ID is not a GUID', 'client ID is not a GUID', 'seller ID is not only digits', 'Secret ID']) assert.ok(message.includes(slip), slip);
  assert.match(explain('auth', facts(settings({}))), /client secret is empty/);
  assert.ok(!explain('auth', good).includes('Seen in the settings'), 'nothing odd, nothing said');
});

test('a tool that cannot start here is told apart from bad settings, with the whole library sentence shown', () => {
  const wrapped = "fail: MSStore.CLI.Services.CLIConfigurator[0] Error while testing the\n  configuration. System.DllNotFoundException: Unable to load shared library\n  'libsecret-1.so.0' or one of its dependencies. \u001b[1mOps, something doesn't seem to be right!\u001b[0m";
  assert.equal(classify(wrapped), 'runner', 'ahead of the generic "something is not right"');
  assert.match(runnerDetail(wrapped, []), /Unable to load shared library 'libsecret-1\.so\.0' or one of its dependencies/);
  assert.equal(runnerDetail('all fine', []), '');
  assert.ok(!runnerDetail(`${wrapped} ${SECRET}`, [SECRET]).includes(SECRET));
  const good = facts(settings(ENV));
  assert.match(explain('runner', good), /could not run on this computer.*nothing is wrong with the Partner Center settings/);
  const out = [];
  assert.equal(prepare({ env: ENV, spawn: () => ({ status: 1, stdout: wrapped, stderr: '' }), log: (t) => out.push(t) }), 1);
  assert.match(out.join('\n'), /The tool said: .*libsecret-1\.so\.0/);
});

test('what msstore says is shown with the signed upload address and every secret blanked out', () => {
  const said = `PUT https://x.blob.core.windows.net/c/f.zip?sv=2020&sig=ABCdef%3D&se=2026 failed\n\u001b[31mfail\u001b[0m: bad secret ${SECRET} for ${GUID_B}`;
  const shown = scrub(said, ENV);
  assert.match(shown, /https:\/\/x\.blob\.core\.windows\.net\/c\/f\.zip\?\*\*\* failed/);
  assert.ok(!shown.includes('sig=') && !shown.includes(SECRET) && !shown.includes(GUID_B) && !shown.includes('\u001b'));
  assert.equal(scrub(undefined, {}), '');
  assert.equal(scrub('no secrets here', { STORE_CLIENT_SECRET: 'ab' }), 'no secrets here', 'a value too short to be a secret is left alone');
});

test('ms-submit shows both runs of a failed msstore call through the scrubber', async () => {
  const { readFile: read } = await import('node:fs/promises');
  const submit = await read(new URL('../../helper-msix/store/ms-submit.mjs', import.meta.url), 'utf8');
  assert.match(submit, /import \{ scrub \} from '\.\/scrub\.mjs'/);
  assert.match(submit, /throw new Error\(scrub\(/);
  assert.match(submit, /said\(r\)[\s\S]*said\(verbose\)/, 'stdout and stderr of the first run and the verbose run');
});

test('the service’s reason is kept, with secrets blanked out, and a fallback shows the last lines', () => {
  const output = `Testing configuration...\nfail: Microsoft.Store.Auth[0]\n   Message: AADSTS7000215 secret ${SECRET} is wrong\nunrelated\n`;
  const lines = reasonLines(output, [SECRET]);
  assert.ok(lines.some((l) => l.includes('AADSTS7000215') && l.includes('***')));
  assert.ok(!lines.join('\n').includes(SECRET));
  assert.deepEqual(reasonLines('one\ntwo', []), ['one', 'two']);
  assert.equal(reasonLines('x'.repeat(1000) + ' error', []).at(0).length, 400);
});

test('prepare signs in with the cleaned values, and on failure explains without ever printing a secret', () => {
  const calls = [];
  const lines = [];
  const run = (stdout, status, extra = {}) => (command, args) => { calls.push([command, args]); return { status, stdout, stderr: '', ...extra }; };
  assert.equal(prepare({ env: ENV, spawn: run('ok', 0), log: (t) => lines.push(t) }), 0);
  assert.deepEqual(calls[0], ['msstore', ['reconfigure', '--tenantId', GUID_A, '--sellerId', '1234567890', '--clientId', GUID_B, '--clientSecret', SECRET, '-v']]);
  assert.equal(lines.at(-1), 'Signed in to Partner Center.');

  for (const [stdout, expected] of [['fail: Really failed to auth', /Microsoft refused/], ["Ops, something doesn't seem to be right!", /settings are not valid/], ['odd', /did not say/]]) {
    const out = [];
    assert.equal(prepare({ env: ENV, spawn: run(`${stdout} ${SECRET}`, 1, { stderr: `echo ${GUID_B}` }), log: (t) => out.push(t) }), 1);
    const all = out.join('\n');
    assert.match(all, /::error::/);
    assert.match(all, expected);
    for (const value of [SECRET, GUID_A, GUID_B, '1234567890']) assert.ok(!all.includes(value), 'no secret value in the log');
  }
  const missing = [];
  assert.equal(prepare({ env: {}, spawn: () => ({ status: null, error: new Error('spawn msstore ENOENT') }), log: (t) => missing.push(t) }), 1);
  assert.ok(missing.join('\n').includes('ENOENT'));
  assert.equal(prepare({ env: ENV, spawn: () => ({ status: 1 }), log: () => {} }), 1, 'no output at all is still a clear failure');
});

test('the workflow runs the script, and the secrets stay in the environment', async () => {
  const workflow = await readFile(new URL('../../.github/workflows/helper.yml', import.meta.url), 'utf8');
  assert.ok(!/msstore reconfigure/.test(workflow), 'the workflow no longer puts secrets on a command line');
  const action = await readFile(new URL('../../.github/actions/store-submit/action.yml', import.meta.url), 'utf8');
  const byHand = await readFile(new URL('../../.github/workflows/store-submit.yml', import.meta.url), 'utf8');
  assert.match(action, /node helper-msix\/store\/prepare\.mjs/);
  assert.match(action, /apt-get install --yes --no-install-recommends libsecret-1-0 gnome-keyring dbus dbus-x11/);
  assert.match(action, /dbus-run-session -- bash -c/);
  assert.match(action, /dbus-x11 imagemagick/, 'the runner has no image tool of its own');
  assert.match(action, /command -v magick \|\| command -v convert/, 'a missing tool is caught before the submission starts');
  assert.match(action, /\$tool" "\$shot" "\$RUNNER_TEMP\/check\.png"/, 'a real screenshot is converted as a smoke test');
  const { readFile: read } = await import('node:fs/promises');
  const submit = await read(new URL('../../helper-msix/store/ms-submit.mjs', import.meta.url), 'utf8');
  assert.match(submit, /\['magick', \[from, to\]\], \['convert', \[from, to\]\]/, 'ms-submit tries the tools the action can provide');
  assert.match(action, /sha256sum --check/, 'the download stays pinned');
  for (const text of [workflow, byHand]) {
    assert.match(text, /uses: \.\/\.github\/actions\/store-submit/, 'one shared set of steps');
    assert.ok(!/echo[^\n]*\$\{?STORE_(TENANT|SELLER|CLIENT)/.test(text), 'nothing echoes a secret');
  }
  assert.ok(!/echo[^\n]*\$\{?STORE_(TENANT|SELLER|CLIENT)/.test(action), 'nothing echoes a secret');
  assert.match(byHand, /workflow_dispatch:[\s\S]*run_id:[\s\S]*mode:[\s\S]*options: \[draft, commit\]\n        default: draft/);
  assert.match(byHand, /permissions:\n  contents: read\n  actions: read/);
  assert.match(byHand, /github\.ref == 'refs\/heads\/main'/);
  assert.match(byHand, /\*\[!0-9\]\*\) echo/, 'the run number is checked before use');
  for (const text of [workflow, byHand]) {
    for (const [, , ref] of text.matchAll(/uses: ([^\s.][^\s]*)@(\S+)/g)) assert.match(ref, /^[0-9a-f]{40}$/, 'actions are pinned by SHA');
  }
});

test('the update keeps what the draft copied: old packages and pictures come back marked for deletion, new ones are added once', async () => {
  const { mergeListings, mergePackages } = await import('../../helper-msix/store/payload.mjs');
  const oldExe = { Id: '2000000000101663598', FileName: 'lightpost-helper.exe', FileStatus: 'Uploaded', Architectures: ['X64'] };
  const packages = mergePackages([oldExe], 'LightpostHelper-0.3.1-x64.msix');
  assert.deepEqual(packages, [
    { ...oldExe, FileStatus: 'PendingDelete' },
    { FileName: 'LightpostHelper-0.3.1-x64.msix', FileStatus: 'PendingUpload', MinimumDirectXVersion: 'None', MinimumSystemRam: 'None' },
  ]);
  assert.equal(oldExe.FileStatus, 'Uploaded', 'the draft itself is not changed');
  // A rerun after a half-finished update: our own earlier entry (waiting to upload, or without an Id) is dropped, never doubled or carried.
  const published = { Id: '2000000000101663598', FileName: 'LightpostHelper-0.2.2-x64.msix', FileStatus: 'PendingDelete' };
  const leftover = { FileName: 'LightpostHelper-0.3.1-x64.msix', FileStatus: 'PendingUpload' };
  for (const earlier of [leftover, { ...leftover, FileStatus: 'Uploaded' }, { Id: '', FileName: 'LightpostHelper-0.3.0-x64.msix', FileStatus: 'Uploaded' }]) {
    const rerun = mergePackages([published, earlier], 'LightpostHelper-0.3.1-x64.msix');
    assert.deepEqual(rerun.map((p) => [p.FileName, p.FileStatus]), [['LightpostHelper-0.2.2-x64.msix', 'PendingDelete'], ['LightpostHelper-0.3.1-x64.msix', 'PendingUpload']], JSON.stringify(earlier));
    assert.ok(!('Id' in rerun.at(-1)), 'the new package has no Id yet');
  }
  assert.throws(() => mergePackages([{ Id: '1', FileName: 'LightpostHelper-0.3.1-x64.msix', FileStatus: 'Uploaded' }], 'LightpostHelper-0.3.1-x64.msix'), /already in this submission or the Store/);
  assert.deepEqual(mergePackages([null, published], 'n.msix').map((p) => p.FileName), [published.FileName, 'n.msix']);
  assert.deepEqual(mergePackages(undefined, 'a.msix').map((p) => p.FileName), ['a.msix']);
  assert.deepEqual(mergePackages(null, 'a.msix').length, 1);

  const ours = {
    'en-us': { BaseListing: { Title: 'New', Images: [{ FileName: 'en-us-1-find.png', FileStatus: 'PendingUpload' }, { FileName: 'en-us-2-owner.png', FileStatus: 'PendingUpload' }] } },
    de: { BaseListing: { Title: 'Neu', Images: [{ FileName: 'de-1-find.png', FileStatus: 'PendingUpload' }] } },
  };
  const draft = {
    'en-us': { BaseListing: { Title: 'Old', Keywords: ['kept'], TrailerAssets: 'x', Images: [{ FileName: 'en-us-1-find.png', FileStatus: 'Uploaded' }, { FileName: 'shot-old.png', FileStatus: 'Uploaded' }, { FileName: 'shot-gone.png', FileStatus: 'PendingDelete' }, { FileName: 'en-us-9-ours.png', FileStatus: 'PendingUpload' }, null] }, Other: 1 },
    fr: { BaseListing: { Title: 'Ancien', Images: [] } },
  };
  const merged = mergeListings(draft, ours);
  assert.deepEqual(merged['en-us'].BaseListing.Images.map((i) => [i.FileName, i.FileStatus]), [['shot-old.png', 'PendingDelete'], ['shot-gone.png', 'PendingDelete'], ['en-us-1-find.png', 'PendingUpload'], ['en-us-2-owner.png', 'PendingUpload']]);
  assert.equal(merged['en-us'].BaseListing.Title, 'New');
  assert.deepEqual(merged['en-us'].BaseListing.Keywords, ['kept'], 'fields we do not set stay as the draft has them');
  assert.equal(merged['en-us'].BaseListing.TrailerAssets, 'x');
  assert.equal(merged['en-us'].Other, 1);
  assert.deepEqual(merged.de.BaseListing.Images.map((i) => i.FileName), ['de-1-find.png'], 'a language the draft lacked is simply added');
  assert.deepEqual(merged.fr, draft.fr, 'a language only the draft has is passed on untouched');
  assert.equal(draft['en-us'].BaseListing.Title, 'Old', 'the draft itself is not changed');
  assert.deepEqual(Object.keys(mergeListings(undefined, ours)), ['en-us', 'de']);
  assert.deepEqual(mergeListings({ 'en-us': { BaseListing: { Images: 'odd' } } }, ours)['en-us'].BaseListing.Images.length, 2);
  const submit = await readFile(new URL('../../helper-msix/store/ms-submit.mjs', import.meta.url), 'utf8');
  assert.match(submit, /sub\.ApplicationPackages = mergePackages\(sub\.ApplicationPackages, basename\(bundle\)\)/);
  assert.match(submit, /sub\.Listings = mergeListings\(sub\.Listings, listings\)/);
});
