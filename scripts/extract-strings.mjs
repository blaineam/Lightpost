#!/usr/bin/env node
// Collects every piece of interface text from the editor's source, so that no
// language can silently fall behind. Run: node scripts/extract-strings.mjs

import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { CATEGORIES } from '../engine/audit.js';
import { CHEER_EFFECTS, OCCASIONS } from '../engine/cheer.js';
import { CARD_LAYOUTS, CARD_PRESETS, CARD_TONES, SHEETS } from '../engine/cards.js';
import { FONT_PAIRS } from '../engine/fonts.js';
import { GOALS } from '../engine/goals.js';
import { PROOF_ADVICE } from '../engine/proofread.js';
import { MENU_FIELDS, PAGE_MENU_FIELDS, SECTIONS, STYLE_FIELDS } from '../engine/schema.js';
import { STARTERS } from '../engine/starters.js';
import { BACKGROUND_CHOICES, BACKGROUND_ICONS } from '../engine/backdrops.js';
import { FAMILIES, PALETTES, TAGS } from '../engine/catalog.js';
import { LAYOUTS } from '../engine/layouts.js';
import { EYEBROWS, HEADLINE_SIZES, THEMES } from '../engine/theme.js';
import { TOOLBOX } from '../engine/toolbox.js';
import { ENGINE_ROOT, isMain } from './build.mjs';

/** Files whose text can appear in the editor. */
export const SOURCES = [
  'engine/audit.js', 'engine/commerce.js', 'engine/health.js', 'engine/lock.js', 'engine/model.js', 'engine/private.js',
<<<<<<< HEAD
  'engine/goals.js', 'engine/proofread.js', 'engine/qr.js', 'engine/resume-coach.js', 'engine/seo.js', 'engine/translate.js', 'engine/zip.js', 'engine/csv.js', 'engine/diff.js', 'engine/backup.js',
=======
  'engine/goals.js', 'engine/interview.js', 'studio/js/update-note.js', 'studio/js/panels/interview.js', 'engine/proofread.js', 'engine/qr.js', 'engine/resume-coach.js', 'engine/seo.js', 'engine/translate.js', 'engine/zip.js', 'engine/csv.js',
>>>>>>> 50b285f (Weekly site check-up, update pull requests with migrations, and a first-run interview)
  'studio/js/app.js', 'studio/js/forms.js', 'studio/js/github.js', 'studio/js/media.js', 'studio/js/project.js', 'studio/js/preview.js', 'studio/js/richtext.js', 'studio/js/stock.js', 'studio/js/panels/stock.js', 'studio/js/panels/gallery.js',
  'studio/js/panels/cards.js', 'studio/js/panels/cheer.js', 'studio/js/panels/look.js', 'studio/js/panels/extras.js', 'studio/js/panels/guide.js', 'studio/js/panels/insights.js', 'studio/js/panels/languages.js', 'studio/js/panels/library.js', 'studio/js/panels/photos.js', 'studio/js/panels/page.js',
  'studio/js/panels/publish.js', 'studio/js/panels/online.js', 'studio/js/panels/history.js', 'studio/js/panels/helper.js', 'studio/js/domain.js', 'studio/js/panels/qr.js', 'studio/js/panels/settings.js', 'studio/js/panels/welcome.js',
];

/**
 * A small scanner for string and template literals. Template substitutions
 * become {0}, {1}. Comments and regular expressions are skipped.
 */
export function literals(source) {
  const out = [];
  let i = 0;
  let previous = '';
  const unescape = (c) => ({ n: '\n', t: '\t', r: '' })[c] ?? c;
  const string = (quote) => {
    let value = '';
    for (i++; i < source.length && source[i] !== quote; i++) {
      if (source[i] === '\\') {
        i++;
        if (source[i] === 'u') {
          const hex = /^u\{?([0-9a-fA-F]{2,6})\}?/.exec(source.slice(i));
          if (hex) {
            value += String.fromCodePoint(parseInt(hex[1], 16));
            i += hex[0].length - 1;
            continue;
          }
        }
        value += unescape(source[i]);
      } else value += source[i];
    }
    i++;
    return value;
  };
  const template = () => {
    let value = '';
    let slot = 0;
    for (i++; i < source.length && source[i] !== '`'; i++) {
      if (source[i] === '\\') value += unescape(source[++i]);
      else if (source[i] === '$' && source[i + 1] === '{') {
        i += 2;
        code(true);
        value += `{${slot++}}`;
      } else value += source[i];
    }
    i++;
    return value;
  };
  const code = (inSubstitution) => {
    let depth = 0;
    while (i < source.length) {
      const c = source[i];
      if (inSubstitution && c === '}' && depth === 0) return;
      if (c === '/' && source[i + 1] === '/') {
        while (i < source.length && source[i] !== '\n') i++;
      } else if (c === '/' && source[i + 1] === '*') {
        i = source.indexOf('*/', i + 2) + 2;
      } else if (c === '/' && /^(|[(,=:[!&|?{};+\-*%<>~^]|return)$/.test(previous)) {
        let inClass = false;
        for (i++; i < source.length && (inClass || source[i] !== '/') && source[i] !== '\n'; i++) {
          if (source[i] === '\\') i++;
          else if (source[i] === '[') inClass = true;
          else if (source[i] === ']') inClass = false;
        }
        i++;
        previous = 'value';
      } else if (c === "'" || c === '"') {
        out.push(string(c));
        previous = 'value';
      } else if (c === '`') {
        out.push(template());
        previous = 'value';
        // The loop in template() leaves i after the closing backtick.
      } else {
        if (c === '{') depth++;
        else if (c === '}') depth--;
        const word = /^[A-Za-z_$][\w$]*/.exec(source.slice(i));
        if (word) {
          previous = word[0] === 'return' ? 'return' : 'value';
          i += word[0].length;
          continue;
        }
        if (/\S/.test(c)) previous = /[\])\d]/.test(c) ? 'value' : c;
        i++;
      }
    }
    return undefined;
  };
  code(false);
  return out;
}

/** Does this literal read as something a person would see? */
export function isInterfaceText(value) {
  const text = value.trim();
  const letters = text.replace(/\{\d+\}/g, '').replace(/[^\p{L}]/gu, '');
  if (letters.length < 2 || text.length > 600 || /\n/.test(text)) return false;
  // Code, markup, styles, addresses, paths and identifiers.
  if (/[<>]|=>|\{[^\d}]|\$\{|^[#.[:@/\\(&|?*%-]|^https?:|^[a-z]+:\S*$|\w\/\w+\/|\.(js|json|css|svg|png|html|csv|zip|webp)\b$|^\d|;$|^[\w-]+\.[\w-]+$/.test(text)) return false;
  if (/^(application|text|image|video|audio|font)\//.test(text)) return false;
  if (/\[type=/.test(text) || /\w="[^"]*"/.test(text)) return false;
  // Key names, link attributes and selector lists are code.
  if (/^(Escape|noopener noreferrer)$/.test(text) || /^(input|button|select), /.test(text)) return false;
  if (/\b(var\(|rgba?\(|px\b|rem\b|translate|scale\(|inset\b|solid\b)/.test(text)) return false;
  // One lowercase or camelCase token is an identifier, not a sentence.
  if (!/\s/.test(text) && !/^\p{Lu}\p{Ll}+[.:…!?]?$/u.test(text)) return false;
  // Lists of class names.
  if (/^[a-z][\w-]*( [a-z][\w-]*)+$/.test(text) && /--|__|btn|quiet|primary|wide/.test(text)) return false;
  return true;
}

/** Labels that live in data: form fields, section types, themes and tools. */
export function dataStrings() {
  const out = [];
  const add = (...values) => out.push(...values.filter(Boolean));
  const field = (f) => {
    add(f.label, f.help, f.itemName);
    // Placeholders that are examples of words, not of addresses or codes.
    if (f.placeholder && /\s/.test(f.placeholder) && !/https?:|\d{4}/.test(f.placeholder)) add(f.placeholder.replace(/\n/g, ' '));
    for (const [, label] of f.options ?? []) if (!/^(UTC|\d)/.test(label)) add(label);
    (f.fields ?? []).forEach(field);
  };
  for (const def of Object.values(SECTIONS)) {
    add(def.label, def.description);
    def.fields.forEach(field);
  }
  STYLE_FIELDS.forEach(field);
  PAGE_MENU_FIELDS.forEach(field);
  MENU_FIELDS.forEach(field);
  add(...Object.values(EYEBROWS), ...Object.values(HEADLINE_SIZES));
  for (const item of Object.values(OCCASIONS)) add(item.label, item.when);
  add(...Object.values(CHEER_EFFECTS));
  for (const item of [...Object.values(THEMES), ...Object.values(STARTERS), ...Object.values(FAMILIES).filter((f) => f.note)]) add(item.label, item.note);
  // Names that are single short words, which the scanner alone would skip.
  const title = (word) => word[0].toUpperCase() + word.slice(1);
  add(...Object.values(PALETTES).map((p) => p.label), ...TAGS.map(title), ...BACKGROUND_ICONS.map(title), ...BACKGROUND_CHOICES.map(([, label]) => label));
  for (const part of Object.values(LAYOUTS)) add(part.label, ...Object.values(part.options).map((o) => o.label));
  for (const pair of Object.values(FONT_PAIRS)) add(pair.label);
  for (const [, label] of CATEGORIES) add(label);
  for (const goal of GOALS) {
    add(goal.label, goal.note);
    for (const design of goal.designs) add(design.label, design.note);
  }
  for (const item of [...Object.values(CARD_PRESETS), ...Object.values(SHEETS)]) add(item.label);
  for (const [, label] of [...CARD_LAYOUTS, ...CARD_TONES]) add(label);
  add(...Object.values(PROOF_ADVICE), 'Editor language', 'Page: {0}', 'Section: {0} (on {1})', 'Download: {0}');
  for (const group of TOOLBOX) {
    add(group.title);
    for (const item of group.items) add(item.note);
  }
  return out;
}

/** The interface text in some source files. */
async function textIn(root, files) {
  const found = new Set();
  for (const file of files) {
    // Word lists the résumé coach matches against are not interface text.
    const source = (await readFile(join(root, file), 'utf8')).replace(/^const (ACTION_VERBS|CLICHES) = .*$/gm, '');
    for (const value of literals(source)) {
      if (isInterfaceText(value)) found.add(value.trim());
    }
  }
  return found;
}

export async function extract(root = ENGINE_ROOT) {
  const found = new Set(dataStrings().map((s) => s.trim()).filter((s) => !/\n/.test(s) && /\p{L}{2}/u.test(s)));
  for (const value of await textIn(root, SOURCES)) found.add(value);
  return [...found].sort((a, b) => a.localeCompare(b, 'en'));
}

/** Files whose text the Helper shows (the Helper page, what it reports, and the DNS and GitHub wording it shares with the editor). */
export const HELPER_SOURCES = ['scripts/helper-page.mjs', 'scripts/helper-setup.mjs', 'scripts/helper-folder.mjs', 'scripts/helper-edge.mjs', 'scripts/cloudflare.mjs', 'engine/health.js', 'studio/js/domain.js', 'studio/js/github.js'];

export async function extractHelper(root = ENGINE_ROOT) {
  return [...await textIn(root, HELPER_SOURCES)].sort((a, b) => a.localeCompare(b, 'en'));
}

if (isMain(import.meta.url)) {
  extract().then((strings) => console.log(JSON.stringify(strings, null, 1)));
}
