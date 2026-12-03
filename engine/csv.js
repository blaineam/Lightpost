// Product catalogs as spreadsheets: export, edit in any spreadsheet app,
// import again.

export const PRODUCT_COLUMNS = ['name', 'price', 'category', 'description', 'details', 'url', 'badge', 'soldOut'];

export function parseCsv(text, delimiter = ',') {
  const rows = [];
  let row = [];
  let value = '';
  let quoted = false;
  const input = String(text ?? '').replace(/^﻿/, '');
  for (let i = 0; i < input.length; i++) {
    const c = input[i];
    if (quoted) {
      if (c === '"' && input[i + 1] === '"') {
        value += '"';
        i++;
      } else if (c === '"') quoted = false;
      else value += c;
    } else if (c === '"' && value === '') quoted = true;
    else if (c === delimiter) {
      row.push(value);
      value = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && input[i + 1] === '\n') i++;
      rows.push([...row, value]);
      row = [];
      value = '';
    } else value += c;
  }
  if (value || row.length) rows.push([...row, value]);
  return rows.filter((r) => r.some((x) => x.trim()));
}

function cell(value) {
  let text = String(value ?? '');
  // Spreadsheet apps run cells starting with these as formulas.
  if (/^[=+\-@\t]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** Rows of cells as a CSV file's text. */
export const rowsToCsv = (rows) => `${rows.map((row) => row.map(cell).join(',')).join('\r\n')}\r\n`;

export function productsToCsv(items) {
  const rows = items.map((item) => PRODUCT_COLUMNS.map((c) => cell(c === 'soldOut' ? (item.soldOut ? 'yes' : '') : item[c])).join(','));
  return `${[PRODUCT_COLUMNS.join(','), ...rows].join('\r\n')}\r\n`;
}

/** Rows keyed by whichever known columns the sheet has, in any order. */
export function productsFromCsv(text) {
  const [header, ...rows] = parseCsv(text);
  if (!header) throw new Error('That file is empty.');
  const names = header.map((h) => h.trim().toLowerCase());
  const columns = PRODUCT_COLUMNS.map((c) => [c, names.indexOf(c.toLowerCase())]).filter(([, i]) => i >= 0);
  if (!columns.some(([c]) => c === 'name')) throw new Error('The first row must contain column names, including “name”.');
  return rows.map((row) => {
    const item = {};
    for (const [column, index] of columns) {
      const value = (row[index] ?? '').replace(/^'(?=[=+\-@\t])/, '');
      item[column] = column === 'soldOut' ? /^(yes|true|1|x|sold ?out)$/i.test(value.trim()) : value;
    }
    return item;
  });
}

export const TRANSLATION_COLUMNS = ['key', 'page', 'what', 'original', 'translation'];

/** One row per text, for a translator to fill in the last column. */
export function translationsToCsv(strings, given = {}) {
  const rows = strings.map((x) => [x.key, x.group, x.label, x.value, given[x.key] ?? ''].map(cell).join(','));
  return `${[TRANSLATION_COLUMNS.join(','), ...rows].join('\r\n')}\r\n`;
}

/**
 * The texts a translated sheet holds, as [key, text] pairs. Rows with an empty
 * translation are skipped, so a half-finished sheet never erases earlier work.
 */
export function translationsFromCsv(text) {
  const [header, ...rows] = parseCsv(text);
  if (!header) throw new Error('That file is empty.');
  const names = header.map((h) => h.trim().toLowerCase());
  const at = { key: names.indexOf('key'), translation: names.indexOf('translation') };
  if (at.key < 0 || at.translation < 0) throw new Error('The first row must contain the columns “key” and “translation”.');
  const unquote = (value) => value.replace(/^'(?=[=+\-@\t])/, '');
  return rows
    .map((row) => [(row[at.key] ?? '').trim(), unquote(row[at.translation] ?? '')])
    .filter(([key, value]) => key && value.trim());
}
