#!/usr/bin/env node
// The Lightpost Helper's Microsoft Store submission, built through Microsoft's `msstore` command-line
// tool: category, the nine listings with their screenshots, and the package.
//
//   node helper-msix/store/ms-submit.mjs <LightpostHelper-x.y.z-x64.msix> [--dry-run] [--commit]
//
// Without --commit it only prepares the draft: pressing Submit in Partner Center (or running the
// script again with --commit) is a separate step. With --commit it commits the draft, which sends
// it to certification, and waits to see the commit was accepted.
//
// msstore must be configured (`msstore reconfigure …`; the release workflow does it from secrets).
// If the app has no API draft yet, one is made with `msstore publish --noCommit`. The first
// submission of an app also needs its Partner Center pages (Properties, Pricing, Age ratings) filled
// by hand once; later submissions copy them from the last published one.
import { spawnSync } from 'node:child_process';
import { closeSync, fstatSync, mkdirSync, mkdtempSync, openSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { mergeListings, mergePackages } from './payload.mjs';
import { scrub } from './scrub.mjs';

const APP = process.env.STORE_APP_ID || '9PMPBWLH4X17';
const here = fileURLToPath(new URL('.', import.meta.url));
const [bundle] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const dryRun = process.argv.includes('--dry-run');
const commit = process.argv.includes('--commit');
const usage = 'use: ms-submit.mjs <package.msix> [--dry-run] [--commit]';
if (!bundle) throw new Error(usage);

/** Reads a regular file through one open descriptor: the type check and the read cannot be split by a swap. */
function readRegularFile(path) {
  const fd = openSync(path, 'r');
  try {
    const info = fstatSync(fd);
    if (!info.isFile()) throw new Error(usage);
    return { bytes: readFileSync(fd), size: info.size };
  } finally {
    closeSync(fd);
  }
}
const bundleBytes = readRegularFile(bundle).bytes;

/** The draft's upload address must be Microsoft's Azure blob storage, over https, before anything is sent. */
function uploadUrl(value) {
  let url;
  try { url = new URL(value); } catch { throw new Error('the draft upload address is not a URL'); }
  if (url.protocol !== 'https:' || !url.hostname.endsWith('.blob.core.windows.net')) throw new Error(`the draft upload address is not Microsoft's blob storage (${url.hostname})`);
  return url;
}

// Listing language → the Store API's language code.
const API = { 'en-us': 'en-us', 'de-de': 'de', 'es-es': 'es', 'fr-fr': 'fr', 'it-it': 'it', 'ja-jp': 'ja', 'ko-kr': 'ko', 'pt-br': 'pt-br', 'zh-hans': 'zh-cn' };
const NOTES = `Lightpost Helper is a free, open-source program that a Lightpost website owner runs on their own PC to put their site on their own domain, and to edit or publish it. It is a desktop (full trust) app because it starts a small web server on 127.0.0.1 only (a random port, reachable only from this PC, with a per-run secret) and opens its page in the default browser. It contacts the internet only when the owner presses a button: GitHub (their own repository, with their own token), Cloudflare (their own account, to search for or buy a domain), and public DNS over HTTPS (cloudflare-dns.com) to check their records. Keys and tokens are used for one request and never stored. No account, no ads, no analytics. The window that opens shows the program's address. Source: https://github.com/blaineam/lightpost`;

const ms = (args) => {
  const r = spawnSync('msstore', args, { encoding: 'utf8', maxBuffer: 512 * 1024 * 1024 });
  if (r.status !== 0) {
    // The tool hides the service's reason unless asked for verbose output. Show everything it said, from both
    // runs and both streams, with the signed upload address and the secrets blanked out.
    const verbose = spawnSync('msstore', [...args, '-v'], { encoding: 'utf8', maxBuffer: 512 * 1024 * 1024 });
    const said = (x) => `${x.stdout ?? ''}\n${x.stderr ?? ''}${x.error ? `\n${x.error.message}` : ''}`.trim();
    throw new Error(scrub(`msstore ${args[0]} ${args[1] ?? ''} failed (${r.status ?? r.signal})\n--- what it printed:\n${said(r).slice(-3000)}\n--- what it printed with -v (${verbose.status}):\n${said(verbose).slice(-6000)}`));
  }
  return r.stdout;
};
/** A JPEG screenshot as the PNG the Store takes: sips on a Mac, ImageMagick elsewhere. */
function toPng(from, to) {
  for (const [command, args] of [['sips', ['-s', 'format', 'png', from, '--out', to]], ['magick', [from, to]], ['convert', [from, to]]]) {
    const r = spawnSync(command, args, { encoding: 'utf8' });
    if (!r.error && r.status === 0) return;
  }
  throw new Error(`could not convert ${from} to PNG (install ImageMagick)`);
}
const draft = () => { const t = ms(['submission', 'get', APP]); return JSON.parse(t.slice(t.indexOf('{'))); };

// Everything local first: the PNGs the Store wants (JPEG in the repository) and the zip to upload.
const work = mkdtempSync(join(tmpdir(), 'lightpost-helper-ms-'));
const stage = join(work, 'zip');
mkdirSync(stage);
writeFileSync(join(stage, basename(bundle)), bundleBytes);
const listings = {};
for (const [language, code] of Object.entries(API)) {
  const text = JSON.parse(readFileSync(join(here, 'listings', `${language}.json`), 'utf8'));
  const headlines = JSON.parse(readFileSync(join(here, 'headlines.json'), 'utf8'))[language];
  const images = [];
  for (const file of readdirSync(join(here, 'shots', language)).filter((f) => f.endsWith('.jpg')).sort()) {
    const name = `${code}-${file.replace(/\.jpg$/, '.png')}`;
    toPng(join(here, 'shots', language, file), join(stage, name));
    images.push({ FileName: name, FileStatus: 'PendingUpload', ImageType: 'Screenshot', Description: headlines[file.replace(/\.jpg$/, '')] });
  }
  listings[code] = {
    BaseListing: {
      Title: text.title, ShortDescription: text.short, Description: text.description,
      Keywords: text.terms, Features: text.features, Images: images,
    },
  };
}
const zip = join(work, 'package.zip');
const z = spawnSync('zip', ['-q', '-r', zip, '.'], { cwd: stage, encoding: 'utf8' });
if (z.status !== 0) throw new Error(`zip failed: ${z.stderr}`);
const upload = readRegularFile(zip);
console.log(`ready: ${Object.keys(listings).length} languages, ${(upload.size / 1e6).toFixed(1)} MB to upload`);
if (dryRun) process.exit(0);

let sub;
try {
  sub = draft();
} catch {
  sub = null;
}
if (!sub?.FileUploadUrl) {
  // No API draft yet. This stops at a prompt it cannot show without a terminal; the draft is made before that.
  console.log('making a draft with msstore publish --noCommit');
  spawnSync('msstore', ['publish', bundle, '-id', APP, '--noCommit'], { encoding: 'utf8', input: '', maxBuffer: 512 * 1024 * 1024 });
  sub = draft();
}
if (!sub.FileUploadUrl) throw new Error('this draft has no upload address: it was made in Partner Center. Delete it there, then run this again.');
sub.ApplicationCategory = 'DeveloperTools';
// The draft starts as a copy of the last published submission; the API wants its packages and pictures kept or marked for deletion.
sub.Listings = mergeListings(sub.Listings, listings);
sub.NotesForCertification = NOTES;
// Windows desktop only (the package's TargetDeviceFamily is Windows.Desktop); the service wants all four set.
sub.AllowTargetFutureDeviceFamilies = { Desktop: true, Mobile: false, Xbox: false, Holographic: false };
sub.AllowMicrosoftDecideAppAvailabilityToFutureDeviceFamilies = false;
sub.ApplicationPackages = mergePackages(sub.ApplicationPackages, basename(bundle));
console.log(`updating the draft (${(JSON.stringify(sub).length / 1024).toFixed(0)} KB of text)`);
ms(['submission', 'update', APP, JSON.stringify(sub)]);
console.log('draft updated');

// The zip goes to the draft's blob address (a short-lived signed URL: never printed).
const response = await fetch(uploadUrl(sub.FileUploadUrl), { method: 'PUT', headers: { 'x-ms-blob-type': 'BlockBlob' }, body: upload.bytes });
if (!response.ok) throw new Error(`upload failed: ${response.status} ${await response.text().then((t) => t.slice(0, 300))}`);
console.log('uploaded');
const after = draft();
console.log('packages:', JSON.stringify((after.ApplicationPackages || []).map((p) => [p.FileName, p.FileStatus])));
console.log('languages:', Object.keys(after.Listings || {}).join(', '));

if (!commit) {
  console.log('not committed: submit it in Partner Center, or run this again with --commit');
  process.exit(0);
}

// Commit: the draft goes to certification. The service takes a few minutes to say whether it accepted it.
console.log(ms(['submission', 'publish', APP]).trim().split('\n').at(-1));
for (let i = 0; i < 30; i++) {
  await new Promise((resolve) => setTimeout(resolve, 20_000));
  const now = draft();
  const state = now.Status;
  console.log(`status: ${state}`);
  if (state === 'CommitFailed') throw new Error(`the commit failed: ${JSON.stringify(now.StatusDetails?.Errors ?? [])}\nOpen the submission in Partner Center to see why (often a page that needs filling by hand).`);
  if (state !== 'CommitStarted' && state !== 'PendingCommit') {
    console.log('committed: the submission is now in certification');
    process.exit(0);
  }
}
console.log('still committing after 10 minutes; check Partner Center');
