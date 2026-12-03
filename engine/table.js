// The "Table" section: a grid of words typed or pasted from a spreadsheet.
// People paste tab-separated cells (from Excel, Numbers, Sheets), comma
// separated lines (a CSV) or lines with | between the cells; all three work.

import { parseCsv } from './csv.js';

export const MAX_COLUMNS = 12;
export const MAX_ROWS = 200;

/** Which separator a pasted block uses: tabs win, then bars, then commas. */
export function delimiterOf(text) {
  if (text.includes('\t')) return '\t';
  if (/^[^\n]*\|/m.test(text)) return '|';
  return ',';
}

/**
 * Rows of cells, every row padded to the same width.
 * @param {string} text
 * @returns {string[][]}
 */
export function parseTable(text) {
  const rows = rawRows(text).map((row) => row.slice(0, MAX_COLUMNS)).slice(0, MAX_ROWS + 1);
  const width = Math.max(0, ...rows.map((row) => row.length));
  return rows.map((row) => [...row, ...Array(width - row.length).fill('')]);
}

function rawRows(text) {
  const source = String(text ?? '').replace(/\r\n?/g, '\n').trim();
  if (!source) return [];
  const delimiter = delimiterOf(source);
  return (delimiter === '|' ? source.split('\n').map((line) => line.split('|')) : parseCsv(source, delimiter)).map((row) => row.map((cell) => cell.trim()));
}

/** What is wrong with a table: 'empty', 'big' (cut off) or 'ragged' (rows differ in length), else ''. */
export function tableProblem(text) {
  const rows = rawRows(text);
  if (!rows.length) return 'empty';
  if (rows.length > MAX_ROWS + 1 || rows.some((row) => row.length > MAX_COLUMNS)) return 'big';
  if (rows.some((row) => row.length !== rows[0].length)) return 'ragged';
  return '';
}

const NUMBER = /^[-+−(]?[$€£¥]?\s?[-+−]?\d[\d,.\s']*%?\)?$/;

/** True for 1,200 or $4.50 or 12% or (3), the things that line up by their digits. */
export const isNumber = (cell) => NUMBER.test(cell.trim());

/**
 * One alignment per column: what the owner asked for, else right for a
 * column of numbers and left for everything else.
 * @param {string} wanted words like "left | right | center", blank for automatic
 * @param {string[][]} body
 * @param {number} width
 */
export function alignments(wanted, body, width) {
  const asked = String(wanted ?? '').split(/[|,\n]/).map((x) => x.trim().toLowerCase());
  return Array.from({ length: width }, (_, i) => {
    if (['left', 'center', 'right'].includes(asked[i])) return asked[i];
    const cells = body.map((row) => row[i]).filter(Boolean);
    return cells.length && cells.every(isNumber) ? 'right' : 'left';
  });
}
