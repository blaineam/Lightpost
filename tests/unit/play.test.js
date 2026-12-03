// Polls, quizzes, surveys and small interactive pieces: what the owner's lines mean, the page
// they make, the numbers the editor shows and the pre-publish advice.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { buildSite } from '../../engine/build.js';
import { checkSite } from '../../engine/health.js';
import { createSection, normalizeSite } from '../../engine/model.js';
import {
  PLAY_SITE_STRINGS, PLAY_TYPES, RECORDING_TYPES, answerWords, calculatorConfig, linesOf, normalizeAnswer, parseBranches, parseChecklist, parsePairs, parsePicks, parseWords,
  pickerQuestions, playKey, playProblems, questionLabels, quizQuestions, quizTiers, renderPlay, responsesCsv, summarize, surveyQuestions,
} from '../../engine/play.js';
import { renderPage } from '../../engine/render.js';
import { runtimeScript } from '../../engine/runtime.js';
import { SECTIONS } from '../../engine/schema.js';
import { SITE_STRINGS } from '../../engine/site-text.js';

const EDGE = 'https://edge.example';
const context = { asset: (p) => p, page: () => './', product: () => '#' };
const section = (type, props) => createSection(type, props);
const siteWith = (sections, edge = EDGE) => normalizeSite({ edge: { url: edge }, pages: [{ sections }] });
const html = (sections, options = {}) => {
  const site = siteWith(sections, options.edge ?? EDGE);
  return renderPage(site, site.pages[0], { ...context, ...options.ctx });
};

test('every interactive type is a section the editor can add, with a sample that holds up', () => {
  for (const type of PLAY_TYPES) {
    assert.ok(SECTIONS[type], type);
    assert.ok(SECTIONS[type].label && SECTIONS[type].description && SECTIONS[type].sample);
    const made = section(type, SECTIONS[type].sample);
    assert.equal(made.type, type);
    assert.doesNotThrow(() => html([made]));
  }
  assert.deepEqual(RECORDING_TYPES.filter((t) => !PLAY_TYPES.includes(t)), []);
  assert.ok(PLAY_SITE_STRINGS.every((s) => SITE_STRINGS.includes(s)));
});

test('lines, numbers and answers are read leniently', () => {
  assert.deepEqual(linesOf(' a \n\n b '), ['a', 'b']);
  assert.deepEqual(linesOf(undefined), []);
  assert.equal(playKey('s-ab12/x y'), 's-ab12-x-y');
  assert.equal(playKey(''), 'play');
  assert.deepEqual(parsePicks('3, 1;1 9 x 0', 3), [0, 2]);
  assert.deepEqual(parsePicks(undefined, 3), []);
  assert.equal(normalizeAnswer('  Paris, France! '), 'paris france');
  assert.equal(normalizeAnswer(undefined), '');

  const rules = parseBranches('Yes -> 3\n<=2 -> end\n>3.5 -> 1\nnonsense\n -> 2\nNo -> 99\nNo -> end\nHmm -> x', 4);
  assert.deepEqual(rules, [{ is: 'yes', to: 2 }, { op: '<=', value: 2, to: 'end' }, { op: '>', value: 3.5, to: 0 }, { is: 'no', to: 'end' }]);

  assert.deepEqual(parsePairs('A | a\nB\n | x\nC | '), [{ front: 'A', back: 'a' }, { front: 'B', back: 'B' }, { front: 'C', back: 'C' }]);
  assert.equal(parsePairs('1\n2\n3', 2).length, 2);
  assert.deepEqual(parseWords('Garden | Grows\nRose\nGARDEN\nab\ntoo-long-a-word-here\nbridge'), [{ word: 'garden', hint: 'Grows' }, { word: 'rose', hint: '' }, { word: 'bridge', hint: '' }]);
  assert.deepEqual(parseChecklist('Loose\n# One\na\nb\n## Two\n# Empty'), [{ title: '', items: ['Loose'] }, { title: 'One', items: ['a', 'b'] }, { title: 'Two', items: [] }].filter((g) => g.items.length));
});

test('quiz questions need a right answer; tiers are best first', () => {
  const s = section('quiz', {
    questions: [
      { question: 'Single', type: 'single', options: 'a\nb\nc', correct: '2, 3', explain: 'why' },
      { question: 'Many', type: 'multiple', options: 'a\nb\nc', correct: '3,1', explain: '' },
      { question: 'Typed', type: 'text', options: 'ignored', correct: 'Paris | City of Light', explain: '' },
      { question: 'Typed none', type: 'text', options: '', correct: '', explain: '' },
      { question: 'Too few', type: 'multiple', options: 'only', correct: '1', explain: '' },
      { question: 'No right', type: 'single', options: 'a\nb', correct: '9', explain: '' },
      { question: '', type: 'single', options: 'a\nb', correct: '1', explain: '' },
    ],
    tiers: [{ from: '50', title: 'Half', text: '' }, { from: 'x', title: 'Start', text: 'Again' }, { from: '150', title: 'Top', text: '' }, { from: '5', title: '', text: '' }],
  });
  const q = quizQuestions(s);
  assert.deepEqual(q.map((x) => [x.type, x.ok, x.answer]), [['single', [1], 'b'], ['multiple', [0, 2], 'a, c'], ['text', ['paris', 'city of light'], 'Paris']]);
  assert.deepEqual(quizTiers(s).map((t) => [t.from, t.title]), [[100, 'Top'], [50, 'Half'], [0, 'Start']]);
});

test('survey and picker questions keep choices and rules', () => {
  const s = section('survey', { questions: [
    { label: 'One', type: 'choice', options: 'a\nb', required: true, low: '', high: '', branch: 'a -> 2' },
    { label: 'Two', type: 'dropdown', options: 'only', required: false, low: '', high: '', branch: '' },
    { label: '', type: 'text', options: '', required: false, low: '', high: '', branch: '' },
    { label: 'Three', type: 'text', options: 'ignored', required: false, low: '', high: '', branch: '' },
  ] });
  const q = surveyQuestions(s);
  assert.deepEqual(q.map((x) => [x.type, x.options, x.required]), [['choice', ['a', 'b'], true], ['text', [], false], ['text', [], false]]);
  assert.deepEqual(q[0].branch, [{ is: 'a', to: 1 }]);

  const p = section('picker', {
    questions: [{ question: 'Q', answers: 'A -> 2\nB -> 9\nC\n -> 1\nD -> 1,2' }, { question: 'Few', answers: 'x' }, { question: '', answers: 'x\ny' }],
    results: [{ title: 'R1', text: '', image: '' }, { title: 'R2', text: '', image: '' }, { title: '', text: 'x', image: '' }],
  });
  assert.deepEqual(pickerQuestions(p), [{ question: 'Q', answers: [{ text: 'A', to: [1] }, { text: 'B', to: [0] }, { text: 'C', to: [0] }, { text: 'D', to: [0, 1] }] }]);
  assert.deepEqual(pickerQuestions(section('picker', { questions: [{ question: 'Q', answers: 'A -> 1\nB' }], results: [] })).length, 1);
});

test('a calculator keeps clean names, numbers and choices', () => {
  const c = calculatorConfig(section('calculator', {
    inputs: [
      { key: ' 9h-our s', label: 'Hours', kind: 'number', value: '', min: '1', max: 'x', step: '0.5', unit: 'h', options: '' },
      { key: 'size', label: 'Size', kind: 'choice', value: '', min: '', max: '', step: '', unit: '', options: 'S = 10\nL = 20\nOdd\nX = y' },
      { key: 'plain', label: 'Plain', kind: 'choice', value: '3', min: '', max: '', step: '', unit: '', options: '' },
      { key: '', label: 'No key', kind: 'number' },
      { key: 'k', label: '', kind: 'number' },
    ],
    outputs: [{ key: 'out', label: 'Out', formula: ' hours * 2 ', format: 'money', decimals: '1' }, { label: 'No formula', formula: '' }],
    currency: 'gbp',
  }));
  assert.deepEqual(c.inputs.map((x) => [x.key, x.kind, x.value, x.min, x.max, x.step]), [['hours', 'number', 0, 1, null, 0.5], ['size', 'choice', 0, null, null, null], ['plain', 'number', 3, null, null, null]]);
  assert.deepEqual(c.inputs[1].options, [{ label: 'S', value: 10 }, { label: 'L', value: 20 }, { label: 'Odd', value: 0 }, { label: 'X', value: 0 }]);
  assert.deepEqual(c.outputs, [{ key: 'out', label: 'Out', formula: 'hours * 2', format: 'money', decimals: 1 }]);
  assert.equal(c.currency, 'GBP');
});

test('each piece renders readable markup first, with its settings for the script', () => {
  const page = html([
    section('poll', { question: 'Lunch?', options: 'Pizza\nTacos', multiple: true, results: 'always', closes: '2031-01-01', buttonLabel: 'Cast it' }),
    section('quiz', { heading: 'Quiz', questions: [{ question: 'Q1', type: 'text', options: '', correct: 'x', explain: '' }, { question: 'Q2', type: 'multiple', options: 'a\nb', correct: '1', explain: '' }, { question: 'Q3', type: 'single', options: 'a\nb', correct: '1', explain: '' }], tiers: [{ from: '0', title: 'Okay', text: 'Fine' }] }),
    section('survey', { questions: [{ label: 'Rate', type: 'rating', options: '', required: true, low: '', high: '', branch: '' }, { label: 'Scale', type: 'scale', options: '', required: false, low: 'A', high: 'B', branch: '' }, { label: 'Long', type: 'longtext', options: '', required: false, low: '', high: '', branch: '' }, { label: 'Pick', type: 'dropdown', options: 'a\nb', required: false, low: '', high: '', branch: '' }, { label: 'Yes?', type: 'yesno', options: '', required: false, low: '', high: '', branch: '' }, { label: 'Num', type: 'number', options: '', required: false, low: '', high: '', branch: '' }, { label: 'When', type: 'date', options: '', required: false, low: '', high: '', branch: '' }, { label: 'Name', type: 'text', options: '', required: false, low: '', high: '', branch: '' }, { label: 'Some', type: 'multiple', options: 'a\nb', required: false, low: '', high: '', branch: '' }], thanks: 'Thanks' }),
    section('picker', { questions: [{ question: 'Q', answers: 'a -> 1\nb -> 2' }], results: [{ title: 'One', text: 'First', image: '' }, { title: 'Two', text: '', image: '' }] }),
    section('calculator', { inputs: [{ key: 'n', label: 'N', kind: 'number', value: '1', min: '', max: '', step: '', unit: 'kg', options: '' }, { key: 'c', label: 'C', kind: 'choice', options: 'a = 1', value: '', min: '', max: '', step: '', unit: '' }], outputs: [{ key: '', label: 'Out', formula: 'n * c', format: 'number', decimals: '' }], note: 'Small' }),
    section('checklist', { items: '# Group\nOne\nTwo' }),
    section('flashcards', { cards: 'Front | Back' }),
    section('memory', { pairs: 'A | B\nC' }),
    section('wordgame', { words: 'garden | Hint' }),
  ]);
  assert.equal((page.match(/data-play="/g) ?? []).length, 9);
  assert.match(page, /data-play="poll"/);
  assert.match(page, /<input type="checkbox" name="[^"]+-c" value="1">/);
  assert.match(page, /Cast it/);
  assert.match(page, /class="play__scale"/);
  assert.match(page, /Poor|Low/);
  assert.match(page, /<ol class="play__list">/);
  assert.match(page, /class="play__cardlist"/);
  assert.match(page, /class="play__pairlist"/);
  assert.match(page, /<progress class="play__meter"/);
  assert.match(page, /This needs JavaScript to run/);
  // The answers' own edge address, and the honeypot, are only there with a server.
  assert.match(page, /https:\/\/edge\.example\/p\//);
  assert.match(page, /name="_hp"/);
  assert.match(page, /connect-src[^;]*https:\/\/edge\.example/);
  const without = html([section('quiz', { questions: [{ question: 'Q', type: 'single', options: 'a\nb', correct: '1', explain: '' }] })], { edge: '' });
  assert.doesNotMatch(without, /edge\.example|name="_hp"/);
  assert.match(without, /data-play="quiz"/);
});

test('without a server, a poll and a survey are left out for visitors but explained in the editor', () => {
  const sections = [section('poll', { question: 'Q', options: 'A\nB' }), section('survey', { questions: [{ label: 'Q', type: 'text', options: '', required: false, low: '', high: '', branch: '' }] })];
  const live = html(sections, { edge: '' });
  assert.doesNotMatch(live, /data-play=/);
  const editing = html(sections, { edge: '', ctx: { editing: true } });
  assert.match(editing, /Set up your Lightpost server in the Grow tab\. Until then, visitors will not see this poll/);
  assert.match(editing, /Until then, visitors will not see this survey/);
  const mail = html([section('survey', { emailTo: 'me@example.com', questions: [{ label: 'Q', type: 'text', options: '', required: false, low: '', high: '', branch: '' }] })], { edge: '' });
  assert.match(mail, /&quot;email&quot;:&quot;me@example.com&quot;/);
});

test('a built site ships the script and styles only when a piece is on a page', async () => {
  const input = (sections) => ({ pages: [{ sections }] });
  const plain = await buildSite(input([section('text', { heading: 'Hi' })]), { read: async () => null, siteUrl: 'https://example.net/' });
  const quiz = await buildSite(input([section('quiz', { questions: [{ question: 'Q', type: 'single', options: 'a\nb', correct: '1', explain: '' }] })]), { read: async () => null, siteUrl: 'https://example.net/' });
  const script = (r) => [...r.files].find(([name]) => /assets\/site\..*\.js$/.test(name))[1];
  const style = (r) => [...r.files].find(([name]) => /\.css$/.test(name))[1];
  assert.doesNotMatch(script(plain), /initPlay/);
  assert.match(script(quiz), /initPlay\(window\)/);
  assert.match(script(quiz), /function evaluateFormula/);
  assert.doesNotMatch(style(plain), /\.play__choice/);
  assert.match(style(quiz), /\.play__choice/);
  assert.match(style(quiz), /prefers-reduced-motion:reduce\)\{\.play__fill/);
  assert.match(runtimeScript({ play: true }), /initPlay/);
  // Every added language gets the script too.
  const languages = await buildSite({ languages: ['es'], pages: [{ sections: [section('checklist', { items: 'A' })] }] }, { read: async () => null, siteUrl: 'https://example.net/' });
  assert.ok([...languages.files].filter(([name]) => /assets\/site\..*\.js$/.test(name)).every(([, source]) => /initPlay/.test(source)));
});

test('the editor sums up answers: bars, averages, words, scores and results', () => {
  const survey = section('survey', { questions: [
    { label: 'Rate', type: 'rating', options: '', required: false, low: '', high: '', branch: '' },
    { label: 'Pick', type: 'choice', options: 'Red\nBlue', required: false, low: '', high: '', branch: '' },
    { label: 'Say', type: 'text', options: '', required: false, low: '', high: '', branch: '' },
    { label: 'Many', type: 'multiple', options: 'x\ny', required: false, low: '', high: '', branch: '' },
  ] });
  const items = [
    { id: 3, at: 3000, answers: { q1: '5', q2: 'Red', q3: 'Great', q4: ['x', 'y'] } },
    { id: 2, at: 2000, answers: { q1: '3', q2: 'Red', q3: '', q4: ['x'] } },
    { id: 1, at: 1000, answers: { q1: 'junk', q2: 'Blue' } },
  ];
  const sum = summarize(survey, items);
  assert.equal(sum.total, 3);
  assert.equal(sum.averageScore, null);
  assert.deepEqual(sum.outcomes, []);
  assert.deepEqual(sum.blocks[0].rows.map((r) => [r.label, r.count]), [['3', 1], ['5', 1]]);
  assert.equal(sum.blocks[0].average, 4);
  assert.equal(sum.blocks[0].answered, 2);
  assert.deepEqual(sum.blocks[1].rows.map((r) => [r.label, r.count, Math.round(r.share * 100)]), [['Red', 2, 67], ['Blue', 1, 33]]);
  assert.deepEqual(sum.blocks[2], { label: 'Say', kind: 'words', answered: 1, words: ['Great'] });
  assert.deepEqual(sum.blocks[3].rows.map((r) => [r.label, r.count]), [['x', 2], ['y', 1]]);
  assert.equal(summarize(survey, []).blocks[0].average, null);
  assert.equal(summarize(survey, []).blocks[1].rows.length, 0);

  const quiz = section('quiz', { questions: [{ question: 'Q1', type: 'single', options: 'a\nb', correct: '1', explain: '' }, { question: 'Q2', type: 'text', options: '', correct: 'x', explain: '' }] });
  const scored = summarize(quiz, [{ id: 1, at: 1, answers: { q1: '0', q2: 'typed' }, score: 1, max: 2, result: 'Ok' }, { id: 2, at: 2, answers: { q1: '1' }, score: 2, max: 2, result: 'Top' }, { id: 3, at: 3, answers: {}, score: 0, max: 0, result: '' }]);
  assert.equal(scored.averageScore, 0.75);
  assert.deepEqual(scored.days, [{ label: '1970-01-01', count: 3, share: 1 }]);
  const spread = summarize(quiz, [{ id: 1, at: Date.UTC(2026, 11, 1), answers: {} }, { id: 2, at: Date.UTC(2026, 11, 2), answers: {} }, { id: 3, at: Date.UTC(2026, 11, 2), answers: {} }]);
  assert.deepEqual(spread.days.map((d) => [d.label, d.count, d.share]), [['2026-12-01', 1, 0.5], ['2026-12-02', 2, 1]]);
  assert.equal(summarize(quiz, Array.from({ length: 20 }, (_, i) => ({ id: i, at: i * 86400000, answers: {} }))).days.length, 14);
  assert.deepEqual(scored.outcomes.map((o) => o.label).sort(), ['Ok', 'Top']);
  assert.deepEqual(scored.blocks[0].rows.map((r) => r.label).sort(), ['a', 'b']);
  assert.deepEqual(scored.blocks[0].rows.filter((r) => r.right).map((r) => r.label), ['a']);
  assert.equal(responsesCsv(quiz, [{ id: 1, at: 0, answers: { q1: '0', nick: 'Rosa' }, score: 1, max: 2, result: '' }, { id: 2, at: 0, answers: { q1: '1' }, score: 0, max: 2, result: '' }]).split('\r\n')[0], 'received,name,Q1,Q2,score,out of');

  const poll = section('poll', { question: 'Lunch?', options: 'Pizza\nTacos' });
  const votes = summarize(poll, [{ id: 1, at: 1, answers: { c: ['0', '1'] } }, { id: 2, at: 2, answers: { c: ['1'] } }, { id: 3, at: 3, answers: { c: ['7'] } }]);
  assert.deepEqual(votes.blocks[0].rows.map((r) => [r.label, r.count]), [['Tacos', 2], ['Pizza', 1], ['7', 1]]);
  assert.equal(summarize(section('memory', {}), [{ id: 1, at: 1, answers: {} }]).blocks.length, 0);
  assert.equal(summarize(section('picker', { questions: [{ question: 'Q', answers: 'a -> 1\nb -> 2' }], results: [{ title: 'R', text: '', image: '' }, { title: 'S', text: '', image: '' }] }), [{ id: 1, at: 1, answers: { q1: '1' }, result: 'S' }]).blocks[0].rows[0].label, 'b');
});

test('answers read back as words, and the spreadsheet has one column for each question', () => {
  const quiz = section('quiz', { questions: [{ question: 'Q1', type: 'multiple', options: 'a\nb\nc', correct: '1', explain: '' }, { question: 'Q2', type: 'text', options: '', correct: 'x', explain: '' }] });
  assert.deepEqual(questionLabels(quiz), ['Q1', 'Q2']);
  assert.equal(answerWords(quiz, { q1: ['0', '2'], q2: '7' }, 0), 'a; c');
  assert.equal(answerWords(quiz, { q1: ['0', '2'], q2: '7' }, 1), '7');
  assert.equal(answerWords(quiz, {}, 0), '');
  assert.equal(answerWords(quiz, { q1: ['9'] }, 0), '9');
  const csv = responsesCsv(quiz, [{ id: 1, at: 0, answers: { q1: ['1'], q2: '=SUM(A1)' }, score: 1, max: 2, result: 'Okay, good' }]);
  assert.equal(csv, 'received,Q1,Q2,score,out of,result\r\n1970-01-01T00:00:00.000Z,b,\'=SUM(A1),1,2,"Okay, good"\r\n');
  const poll = section('poll', { question: 'Lunch?', options: 'Pizza\nTacos' });
  assert.equal(responsesCsv(poll, [{ id: 1, at: 0, answers: { c: ['0', '1'] } }]), 'received,Lunch?\r\n1970-01-01T00:00:00.000Z,Pizza; Tacos\r\n');
  assert.deepEqual(questionLabels(section('poll', { question: '', heading: 'Head' })), ['Head']);
  assert.deepEqual(questionLabels(section('poll', { question: '', heading: '' })), ['Poll']);
  const survey = section('survey', { questions: [{ label: 'Pick', type: 'choice', options: 'a\nb', required: false, low: '', high: '', branch: '' }] });
  assert.equal(answerWords(survey, { q1: 'b' }, 0), 'b');
  const picker = section('picker', { questions: [{ question: 'P', answers: 'x -> 1\ny -> 2' }], results: [{ title: 'R', text: '', image: '' }] });
  assert.equal(answerWords(picker, { q1: '1' }, 0), 'y');
  assert.deepEqual(questionLabels(picker), ['P']);
  assert.deepEqual(questionLabels(section('memory', {})), []);
  assert.equal(responsesCsv(picker, [{ id: 1, at: 0, answers: { q1: '0' }, result: 'R' }]), 'received,P,result\r\n1970-01-01T00:00:00.000Z,x,R\r\n');
});

test('the check-up says what to fix before publishing each kind of piece', () => {
  const site = (edge) => ({ edge: { url: edge } });
  const problems = (s, edge = EDGE) => playProblems(site(edge), s).map(([, words]) => words);
  assert.deepEqual(problems(section('poll', { options: 'A\nB' })), []);
  assert.equal(problems(section('poll', { options: 'A' }), '').length, 2);
  assert.match(problems(section('survey', { questions: [] }), '').join(' '), /add at least one question.*Lightpost server/);
  assert.deepEqual(problems(section('survey', { emailTo: 'me@example.com', questions: [{ label: 'Q', type: 'text', options: '', required: false, low: '', high: '', branch: '' }] }), ''), []);
  assert.deepEqual(problems(section('quiz', { questions: [] })), ['add at least one question.']);
  assert.match(problems(section('quiz', { questions: [{ question: 'Q', type: 'single', options: 'a\nb', correct: '', explain: '' }] }))[0], /no right answer/);
  assert.deepEqual(problems(section('quiz', { questions: [{ question: 'Q', type: 'single', options: 'a\nb', correct: '1', explain: '' }] })), []);
  assert.match(problems(section('quiz', { pick: '5', questions: [{ question: 'Q', type: 'single', options: 'a\nb', correct: '1', explain: '' }] })).join(' '), /fewer questions than you wrote/);
  assert.match(problems(section('quiz', { board: true, questions: [{ question: 'Q', type: 'single', options: 'a\nb', correct: '1', explain: '' }] }), '').join(' '), /top scores board needs your own/);
  assert.equal(problems(section('picker', { questions: [], results: [] })).length, 2);
  assert.deepEqual(problems(section('picker', { questions: [{ question: 'Q', answers: 'a -> 1\nb -> 2' }], results: [{ title: 'A', text: '', image: '' }, { title: 'B', text: '', image: '' }] })), []);
  assert.deepEqual(problems(section('calculator', { outputs: [] })), ['add at least one answer with a formula.']);
  const calc = section('calculator', { inputs: [{ key: 'a', label: 'A', kind: 'choice', options: 'x = 2', value: '', min: '', max: '', step: '', unit: '' }, { key: 'b', label: 'B', kind: 'number', value: '4', min: '', max: '', step: '', unit: '', options: '' }], outputs: [{ key: 't', label: 'Total', formula: 'a * b', format: 'number', decimals: '' }, { key: '', label: 'Half', formula: 't / 2', format: 'number', decimals: '' }, { key: '', label: 'Bad', formula: 'a / 0', format: 'number', decimals: '' }] });
  assert.deepEqual(problems(calc), ['the formula for “Bad” does not work. Check the short names and the brackets.']);
  assert.deepEqual(problems(section('checklist', { items: '' })), ['add some items.']);
  assert.deepEqual(problems(section('flashcards', { cards: '' })), ['add some cards.']);
  assert.deepEqual(problems(section('memory', { pairs: 'one' })), ['add at least two pairs.']);
  assert.deepEqual(problems(section('wordgame', { words: '' })), ['add some words of three to twelve letters.']);
  assert.deepEqual(problems(section('text', {})), []);

  // And the whole check-up shows them in context.
  const report = checkSite(siteWith([section('poll', { options: 'A' })], ''));
  assert.ok(report.some((r) => /Poll: add at least two choices/.test(r.text ?? r.message ?? JSON.stringify(r))));
});

test('markup for a type that renders nothing yet is still safe', () => {
  const h = { t: (x) => x, ctx: {}, edge: { url: '', used: false }, image: () => '' };
  assert.equal(renderPlay(h, section('poll', { options: 'A\nB' }), '').html, '');
});
