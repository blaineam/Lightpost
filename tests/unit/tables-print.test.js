// The Table section (paste from a spreadsheet) and the print stylesheet.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';

import { parseCsv } from '../../engine/csv.js';
import { buildCss } from '../../engine/css.js';
import { checkSite } from '../../engine/health.js';
import { createSection, normalizeSite } from '../../engine/model.js';
import { renderPage } from '../../engine/render.js';
import { searchIndex } from '../../engine/search.js';
import { alignments, delimiterOf, isNumber, parseTable, tableProblem } from '../../engine/table.js';
import { translatableStrings } from '../../engine/translate.js';

const site = (sections, extra = {}) => normalizeSite({ meta: { name: 'T', url: 'https://t.example.net' }, pages: [{ sections }], ...extra });
const table = (data = {}) => createSection('datatable', data);
const html = (s) => renderPage(s, s.pages[0], { asset: (p) => p, page: () => '#', inlineCss: 'body{}', editing: false });
const doc = (s) => new JSDOM(html(s)).window.document;

test('pasted spreadsheets, CSV and bar-separated text all become the same grid', () => {
  assert.deepEqual(parseTable('a\tb\n1\t2'), [['a', 'b'], ['1', '2']]);
  assert.deepEqual(parseTable('a,b\r\n"x, y",2\r\n'), [['a', 'b'], ['x, y', '2']]);
  assert.deepEqual(parseTable('a | b\n1'), [['a', 'b'], ['1', '']], 'short rows are padded');
  assert.deepEqual(parseTable('"a\nb"\tc'), [['a\nb', 'c']], 'quoted tab cells keep their line break');
  assert.deepEqual(parseTable('  '), []);
  assert.deepEqual(parseTable(undefined), []);
  assert.equal(delimiterOf('a,b'), ',');
  assert.equal(delimiterOf('a|b'), '|');
  assert.equal(delimiterOf('a\tb|c'), '\t');
  assert.deepEqual(parseCsv('a;b', ';'), [['a', 'b']]);
  const wide = parseTable(Array.from({ length: 300 }, () => Array.from({ length: 20 }, (_, i) => i).join('\t')).join('\n'));
  assert.equal(wide.length, 201);
  assert.equal(wide[0].length, 12);
});

test('numbers line up on the right unless the owner chose otherwise', () => {
  for (const yes of ['1', '1,200', '$4.50', '12%', '(3)', '-7', '€ 9,99']) assert.ok(isNumber(yes), yes);
  for (const no of ['Mon', '9:00', '', 'a1']) assert.ok(!isNumber(no), no);
  assert.deepEqual(alignments('', [['a', '1'], ['b', '22']], 2), ['left', 'right']);
  assert.deepEqual(alignments('center | left', [['a', '1']], 2), ['center', 'left']);
  assert.deepEqual(alignments('wrong', [[]], 1), ['left'], 'an empty column is text');
  assert.deepEqual(alignments(undefined, [], 0), []);
});

test('the table is real, accessible markup', () => {
  const s = site([table({ heading: 'Hours', caption: 'Opening hours', data: 'Day\tOpens\tFee\nMonday\t9:00\t$5\nSunday <b>\t10:00\t$12', rowHeads: true, striped: true })]);
  const d = doc(s);
  assert.equal(d.querySelector('caption').textContent, 'Opening hours');
  assert.equal(d.querySelectorAll('thead th[scope=col]').length, 3);
  assert.equal(d.querySelectorAll('tbody th[scope=row]').length, 2);
  assert.ok(d.querySelector('.data-table.is-striped'));
  assert.ok(d.querySelector('.table-scroll[role=region][tabindex="0"][aria-label="Opening hours"]'));
  assert.ok(d.querySelector('tbody td.t-end'), 'the fee column is numeric');
  assert.ok(!d.querySelector('b'), 'cells are escaped');
  assert.match(html(s), /Sunday &lt;b&gt;/);
});

test('without a header row, with a stacked phone layout and small print', () => {
  const s = site([table({ data: 'a,1\nb,2', rowHeads: false, header: false, phone: 'stack', note: 'Prices vary', align: 'right | center' })]);
  const d = doc(s);
  assert.ok(!d.querySelector('thead'));
  assert.ok(d.querySelector('.data-table.is-stacked'));
  assert.ok(!d.querySelector('td[data-label]'), 'no header means no labels');
  assert.equal(d.querySelector('td.t-end').textContent, 'a');
  assert.ok(d.querySelector('td.t-center'));
  assert.equal(d.querySelector('.smallprint').textContent, 'Prices vary');
  const labelled = doc(site([table({ data: 'Day,Open\nMon,9', rowHeads: false, phone: 'stack' })]));
  assert.equal(labelled.querySelector('td[data-label="Open"]').textContent, '9');
});

test('the region is named by the heading, or by a word in the visitor’s language', () => {
  assert.equal(doc(site([table({ heading: 'Our *prices*', caption: '', data: 'a,b' })])).querySelector('[role=region]').getAttribute('aria-label'), 'Our prices');
  assert.equal(doc(site([table({ caption: '', heading: '', data: 'a,b' })])).querySelector('[role=region]').getAttribute('aria-label'), 'Table');
  assert.ok(!doc(site([table({ data: '' })])).querySelector('table'), 'an empty table draws nothing');
});

test('search, translation and the health check know about tables', () => {
  const s = site([table({ heading: 'Hours', caption: 'Opening hours', data: 'Day | Opens\nMonday | Nine' })]);
  const found = searchIndex(s);
  assert.match(found[0].x, /Monday/);
  const keys = translatableStrings(s).map((x) => x.key);
  const id = s.pages[0].sections[0].id;
  assert.ok(keys.includes(`${id}.caption`) && keys.includes(`${id}.data`));
  const warn = (data) => checkSite(site([table({ data })])).filter((i) => /the table|some rows/.test(i.message)).map((i) => i.message);
  assert.deepEqual(warn('a | b\n1 | 2'), []);
  assert.match(warn('')[0], /is empty/);
  assert.match(warn('a | b\n1')[0], /different number/);
  assert.match(warn(Array.from({ length: 14 }, (_, i) => i).join('|'))[0], /too big/);
  assert.equal(tableProblem('a|b'), '');
  assert.deepEqual(['', 'a|b\n1', '1,2,3,4,5,6,7,8,9,10,11,12,13'].map(tableProblem), ['empty', 'ragged', 'big']);
});

test('every published page carries the print rules', () => {
  const css = buildCss(site([table({ data: 'a,b' })]));
  const print = css.slice(css.indexOf('@page{margin:16mm'));
  assert.match(print, /@media print\{/);
  for (const rule of ['.site-header', '.banner', '.actionbar', '.cheer', 'break-inside:avoid', 'thead{display:table-header-group}', 'attr(href)', 'color:#111!important', '.lightbox']) {
    assert.ok(print.includes(rule), rule);
  }
  const resume = buildCss(site([createSection('resume', {})]));
  assert.ok(resume.lastIndexOf('@page{size:') > resume.indexOf('@page{margin:16mm'), 'the résumé’s own sheet wins');
});

test('a sortable table says so, and only when it has a header row', () => {
  assert.ok(doc(site([table({ data: 'a,b\n1,2', sortable: true })])).querySelector('table.is-sortable[data-sort]'));
  assert.ok(!doc(site([table({ data: 'a,b\n1,2', sortable: true, header: false })])).querySelector('[data-sort]'));
  assert.ok(!doc(site([table({ data: 'a,b\n1,2', sortable: false })])).querySelector('[data-sort]'));
});

test('a searchable table carries a hidden search box, translated', () => {
  const page = doc(site([table({ data: 'a,b\n1,2\n3,4', filterable: true })]));
  assert.ok(page.querySelector('[data-filter][hidden] input[type=search]'));
  assert.ok(!doc(site([table({ data: 'a,b\n1,2', filterable: true })])).querySelector('[data-filter]'), 'one row needs no search');
  assert.ok(!doc(site([table({ data: 'a,b\n1,2\n3,4', filterable: false })])).querySelector('[data-filter]'));
});

test('print rules leave out the live booking and ticket boxes and keep events together', () => {
  const css = buildCss(site([]));
  assert.match(css, /\.book,\.tix,\.book__wait/);
  assert.match(css, /\.event,\.gift\{break-inside:avoid/);
});

test('a total row becomes the table footer, and only when there is something to total', () => {
  const page = doc(site([table({ data: 'a,b\nx,1\ny,2\nTotal,3', totals: true, rowHeads: true })]));
  assert.equal(page.querySelectorAll('tbody tr').length, 2);
  assert.equal(page.querySelector('tfoot th[scope=row]').textContent, 'Total');
  assert.equal(page.querySelector('tfoot td').getAttribute('data-label'), 'b');
  assert.ok(!doc(site([table({ data: 'a,b\nTotal,3', totals: true })])).querySelector('tfoot'));
  assert.ok(!doc(site([table({ data: 'a,b\nx,1\nTotal,3', totals: false })])).querySelector('tfoot'));
});

test('a pinned first column is marked, except in the stacked phone layout', () => {
  assert.ok(doc(site([table({ data: 'a,b\n1,2', pinFirst: true })])).querySelector('.data-table.is-pinned'));
  assert.ok(!doc(site([table({ data: 'a,b\n1,2', pinFirst: true, phone: 'stack' })])).querySelector('.is-pinned'));
  assert.ok(!doc(site([table({ data: 'a,b\n1,2', pinFirst: false })])).querySelector('.is-pinned'));
  assert.match(buildCss(site([table({ data: 'a,b\n1,2' })])), /is-pinned :is\(th,td\):first-child\{position:static!important/);
});
