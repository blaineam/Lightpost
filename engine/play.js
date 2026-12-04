// Polls, quizzes, surveys and small interactive pieces: what each one's text means (parsing the
// plain lines an owner types), the page markup, the spreadsheet and the summaries the editor
// shows. The behaviour in the visitor's browser is engine/play-client.js. Every piece renders as
// real, readable HTML first (and prints that way); the script only makes it work.

import { inline } from './markdown.js';
import { evaluateFormula } from './play-client.js';
import { PLAY_TYPES, RECORDING_TYPES } from './play-schema.js';
import { rowsToCsv } from './csv.js';
import { esc, plainText } from './safe.js';

export { PLAY_TYPES, RECORDING_TYPES };

/** The edge accepts ids of letters, digits, - and _ up to 40 characters. */
export const playKey = (id) => String(id).replace(/[^A-Za-z0-9_-]/g, '-').slice(0, 40) || 'play';

/** Wording the visitor's browser needs while a piece runs. Each is translated with the site's other wording. */
export const PLAY_STRINGS = {
  common: ['This needs JavaScript to run. You can still read everything on this page.', 'Share', 'Copied to your clipboard.', 'Saved to your downloads.', 'Sending…', 'Something went wrong. Please try again in a moment.', 'Please answer this question.', 'Start again'],
  poll: ['Vote', 'Thank you. Your vote is in.', 'You have already voted. Here are the results.', 'Results', '1 vote', '{0} votes', 'This poll is closed.', 'Choose at least one answer.', 'Set up your Lightpost server in the Grow tab. Until then, visitors will not see this poll.'],
  quiz: ['Check my answers', 'Next question', 'See my score', 'Previous question', 'Correct!', 'Not quite.', 'The right answer: {0}', 'You scored {0} of {1}', 'Your answers', 'I scored {0} of {1} on “{2}”.', 'Try again', 'Question {0} of {1}', 'Type your answer', 'Save a picture of my result', 'Time left: {0}', 'The clock starts when you answer the first question.', 'Time is up.', 'I need more time (turn the clock off)', 'Clock off.', 'Your name for the top scores (optional)', 'Top scores', '{0}: {1} of {2}'],
  survey: ['Your earlier answers were restored.', 'This survey is closed.', 'Send my answers', 'Next', 'Back', 'Question {0} of {1}', 'Yes', 'No', 'Choose…', 'Thank you. Your answers are in.', 'Your email app will open with your answers, ready to send.', 'Answers to “{0}”', 'Low', 'High', 'Set up your Lightpost server in the Grow tab, or add an email address. Until then, visitors will not see this survey.'],
  picker: ['Show me', 'You are: {0}', 'I got “{0}” on “{1}”.', 'Save a picture of my result'],
  checklist: ['{0} of {1} done', 'Clear all ticks', 'Print this list'],
  flashcards: ['Show the answer', 'Show the question', 'Previous card', 'Next card', 'I knew it', 'Not yet', 'Card {0} of {1}', 'You knew {0} of {1}.', 'Practise the ones I missed', 'Shuffle', 'Question', 'Answer'],
  memory: ['Card {0}, face down', 'Card {0}: {1}', 'Card {0}: {1}, matched', 'Match!', 'Not a match.', 'Moves: {0}', 'You found every pair in {0} moves.', 'Best: {0}', 'Play again'],
  wordgame: ['Your guess', 'Guess', 'Hint: {0}', 'Try {0} of {1}', 'Correct place', 'In the word, but in another place', 'Not in the word', 'You got it in {0} of {1} tries.', 'The word was “{0}”.', 'Enter a word of {0} letters.'],
};

/** All of it, for the site's wording list. */
export const PLAY_SITE_STRINGS = [...new Set(Object.values(PLAY_STRINGS).flat())];

const uiFor = (h, kind) => Object.fromEntries([...PLAY_STRINGS.common, ...(PLAY_STRINGS[kind] ?? [])].map((text) => [text, h.t(text)]));

// ---- reading what the owner typed ------------------------------------------------------

/** Non-empty trimmed lines. */
export const linesOf = (text) => String(text ?? '').split('\n').map((l) => l.trim()).filter(Boolean);

const clampInt = (value, min, max, fallback) => {
  const n = Math.floor(Number(value));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
};

/** "1,3" or "2" as zero-based positions that exist among `count` choices. */
export function parsePicks(text, count) {
  const found = String(text ?? '').split(/[,\s;]+/).map((x) => Number(x) - 1).filter((n) => Number.isInteger(n) && n >= 0 && n < count);
  return [...new Set(found)].sort((a, b) => a - b);
}

/** A typed answer, made comparable: case, accents' spacing and punctuation do not matter. */
export const normalizeAnswer = (text) => String(text ?? '').toLowerCase().normalize('NFC').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/** "Yes -> 5", "<=2 -> end": the rule's test and where it jumps (a zero-based question, or 'end'). */
export function parseBranches(text, count) {
  const rules = [];
  for (const line of linesOf(text)) {
    const at = line.lastIndexOf('->');
    if (at < 1) continue;
    const when = line.slice(0, at).trim();
    const goto = line.slice(at + 2).trim().toLowerCase();
    const target = goto === 'end' ? 'end' : Number(goto) - 1;
    if (target !== 'end' && !(Number.isInteger(target) && target >= 0 && target < count)) continue;
    const compare = /^(<=|>=|<|>)\s*(-?\d+(?:\.\d+)?)$/.exec(when);
    rules.push(compare ? { op: compare[1], value: Number(compare[2]), to: target } : { is: normalizeAnswer(when), to: target });
  }
  return rules;
}

/** Quiz questions as the page and the script both need them. */
export function quizQuestions(s) {
  return s.questions.map((q) => {
    const options = linesOf(q.options).slice(0, 12);
    const type = q.type === 'text' ? 'text' : options.length < 2 ? 'single' : q.type;
    if (type === 'text') return { question: q.question, type, options: [], ok: q.correct.split('|').map(normalizeAnswer).filter(Boolean), answer: q.correct.split('|')[0].trim(), explain: q.explain };
    const picks = parsePicks(q.correct, options.length);
    const ok = type === 'single' ? picks.slice(0, 1) : picks;
    return { question: q.question, type, options, ok, answer: ok.map((i) => options[i]).join(', '), explain: q.explain };
  }).filter((q) => q.question && q.ok.length && (q.type === 'text' || q.options.length >= 2));
}

/** Result tiers, best first. */
export const quizTiers = (s) => s.tiers
  .map((t) => ({ from: clampInt(t.from, 0, 100, 0), title: t.title, text: t.text }))
  .filter((t) => t.title || t.text)
  .sort((a, b) => b.from - a.from);

/** Survey questions with their choices and jump rules. */
export function surveyQuestions(s) {
  const questions = s.questions.filter((q) => q.label);
  return questions.map((q) => {
    const choosing = ['choice', 'dropdown', 'multiple'].includes(q.type);
    const listed = choosing ? linesOf(q.options).slice(0, 20) : [];
    const options = listed.length < 2 ? [] : listed;
    return { label: q.label, type: choosing && !options.length ? 'text' : q.type, options, required: q.required === true, low: q.low, high: q.high, branch: parseBranches(q.branch, questions.length) };
  });
}

/** "Answer -> 1,3": the answer's words and the results (zero-based) it points to. */
export function pickerQuestions(s) {
  const count = Math.max(1, s.results.filter((r) => r.title).length);
  return s.questions.map((q) => ({
    question: q.question,
    answers: linesOf(q.answers).map((line) => {
      const at = line.lastIndexOf('->');
      const text = (at < 0 ? line : line.slice(0, at)).trim();
      const to = at < 0 ? [0] : parsePicks(line.slice(at + 2), count);
      return { text, to: to.length ? to : [0] };
    }).filter((a) => a.text).slice(0, 12),
  })).filter((q) => q.question && q.answers.length >= 2);
}

/** "front | back" lines. A line with only one part gets the same on both faces. */
export function parsePairs(text, max = 500) {
  return linesOf(text).slice(0, max).map((line) => {
    const at = line.indexOf('|');
    const front = (at < 0 ? line : line.slice(0, at)).trim();
    const back = at < 0 ? front : line.slice(at + 1).trim();
    return { front, back: back || front };
  }).filter((c) => c.front);
}

/** Words for the guessing game: letters only, one hint each. */
export function parseWords(text) {
  const seen = new Set();
  const out = [];
  for (const { front, back } of parsePairs(text, 400)) {
    const word = front.toLowerCase().normalize('NFC').replace(/[^\p{L}]/gu, '');
    if (word.length < 3 || word.length > 12 || seen.has(word)) continue;
    seen.add(word);
    out.push({ word, hint: back === front ? '' : back });
  }
  return out;
}

/** The checklist as groups of items (the first group has no heading when the list starts without one). */
export function parseChecklist(text) {
  const groups = [];
  for (const line of linesOf(text).slice(0, 300)) {
    if (line.startsWith('#')) groups.push({ title: line.replace(/^#+\s*/, ''), items: [] });
    else {
      if (!groups.length) groups.push({ title: '', items: [] });
      groups.at(-1).items.push(line);
    }
  }
  return groups.filter((g) => g.items.length);
}

/** The calculator's inputs and answers, cleaned so the script can trust them. */
export function calculatorConfig(s) {
  const name = (key) => String(key ?? '').trim().replace(/[^A-Za-z0-9_]/g, '').replace(/^\d+/, '');
  const num = (value, fallback) => (String(value).trim() !== '' && Number.isFinite(Number(value)) ? Number(value) : fallback);
  const inputs = s.inputs.map((x) => {
    const options = x.kind === 'choice'
      ? linesOf(x.options).slice(0, 20).map((line) => {
        const at = line.lastIndexOf('=');
        const value = at < 0 ? NaN : Number(line.slice(at + 1));
        return { label: (at < 0 ? line : line.slice(0, at)).trim(), value: Number.isFinite(value) ? value : 0 };
      })
      : [];
    return { key: name(x.key), label: x.label, kind: x.kind === 'choice' && options.length ? 'choice' : 'number', value: num(x.value, 0), min: num(x.min, null), max: num(x.max, null), step: num(x.step, null), unit: x.unit, options };
  }).filter((x) => x.key && x.label);
  const outputs = s.outputs.map((x) => ({ key: name(x.key), label: x.label, formula: x.formula.trim(), format: x.format, decimals: x.decimals === '' ? null : Number(x.decimals) })).filter((x) => x.label && x.formula);
  const currency = /^[A-Za-z]{3}$/.test(s.currency.trim()) ? s.currency.trim().toUpperCase() : 'USD';
  return { inputs, outputs, currency };
}

// ---- the page --------------------------------------------------------------------------

const attr = (value) => esc(JSON.stringify(value));
const text = (value) => esc(plainText(value));

/** Where answers go, or '' when this site has no edge. */
function edgeUrl(h, s) {
  return h.edge?.url ? `${h.edge.url}/p/${playKey(s.shared || s.id)}` : '';
}

function frame(h, s, head, kind, cfg, body, { edge = false, extra = '' } = {}) {
  const live = edge ? edgeUrl(h, s) : '';
  if (live && h.edge) h.edge.used = true;
  const config = { kind, key: playKey(s.shared || s.id), ...(live && { edge: live }), ui: uiFor(h, kind), ...cfg };
  const honey = live ? `<div class="hp" aria-hidden="true"><label>${esc(h.t('Leave empty'))}<input name="_hp" tabindex="-1" autocomplete="off"></label></div>` : '';
  return { cls: `play play--${kind}`, html: `<div class="wrap wrap--narrow">${head}<div class="play__app" data-play="${kind}" data-cfg="${attr(config)}">${body}${honey}<p class="play__nojs fineprint">${esc(h.t('This needs JavaScript to run. You can still read everything on this page.'))}</p><div class="play__live sr-only" role="status" aria-live="polite"></div>${extra}</div></div>` };
}

const choice = (type, name, value, label) => `<label class="play__choice"><input type="${type}" name="${name}" value="${value}"><span>${inline(label)}</span></label>`;
const button = (label, attrs = '', cls = 'btn') => `<button type="button" class="${cls}" ${attrs}>${esc(label)}</button>`;
const stepBar = (h, submitLabel) => `<div class="play__nav"><button type="button" class="btn btn--ghost" data-back hidden>${esc(h.t('Back'))}</button><button type="submit" class="btn" data-next>${esc(submitLabel)}</button></div><p class="play__progress fineprint" aria-hidden="true"></p>`;

const RENDER = {
  poll(h, s, head) {
    const options = linesOf(s.options).slice(0, 12);
    const live = edgeUrl(h, s);
    if (!live && !h.ctx.editing) return { cls: 'play play--poll', html: '' };
    const notice = live ? '' : `<p class="empty">${esc(h.t('Set up your Lightpost server in the Grow tab. Until then, visitors will not see this poll.'))}</p>`;
    const type = s.multiple ? 'checkbox' : 'radio';
    const name = `${s.id}-c`;
    const body = `<form class="play__form" novalidate><fieldset><legend>${esc(text(s.question || s.heading))}</legend>${options.map((o, i) => choice(type, name, i, o)).join('')}</fieldset><button type="submit" class="btn">${esc(s.buttonLabel || h.t('Vote'))}</button></form><div class="play__results" hidden tabindex="-1"></div><p class="play__thanks fineprint" hidden>${esc(s.thanks || h.t('Thank you. Your vote is in.'))}</p>`;
    return frame(h, s, head, 'poll', { options: options.map(plainText), multiple: s.multiple, results: s.results, closes: /^\d{4}-\d{2}-\d{2}$/.test(s.closes) ? s.closes : '', thanks: s.thanks || h.t('Thank you. Your vote is in.') }, notice + body, { edge: true });
  },

  quiz(h, s, head) {
    const questions = quizQuestions(s);
    const tiers = quizTiers(s);
    const list = questions.map((q, i) => {
      const name = `${s.id}-q${i}`;
      const field = q.type === 'text'
        ? `<label class="sr-only" for="${name}">${esc(h.t('Type your answer'))}</label><input class="play__input" id="${name}" name="${name}" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="${esc(h.t('Type your answer'))}">`
        : q.options.map((o, j) => choice(q.type === 'single' ? 'radio' : 'checkbox', name, j, o)).join('');
      return `<li class="play__q" data-q="${i}"><fieldset><legend>${esc(text(q.question))}</legend>${field}</fieldset><p class="play__why" hidden></p></li>`;
    }).join('');
    const prize = plainText(s.reward) ? `<div class="play__reward" data-reward hidden>${inline(s.reward)}</div>` : '';
    const blocks = tiers.map((t, i) => `<div class="play__tier" data-tier="${i}" hidden>${t.title ? `<h3>${esc(plainText(t.title))}</h3>` : ''}${t.text ? `<p>${inline(t.text)}</p>` : ''}</div>`).join('');
    const live = Boolean(edgeUrl(h, s));
    const time = Number(s.time) || 0;
    const timer = time ? `<div class="play__timer" hidden><p class="play__clock" role="timer"><span data-clock></span></p><label class="play__choice"><input type="checkbox" data-moretime><span>${esc(h.t('I need more time (turn the clock off)'))}</span></label></div>` : '';
    const name = s.board && live ? `<p class="play__name"><label>${esc(h.t('Your name for the top scores (optional)'))}<input class="play__input" name="nick" type="text" maxlength="20" autocomplete="nickname"></label></p>` : '';
    const board = s.board && live ? `<div class="play__board" data-board hidden><h3>${esc(h.t('Top scores'))}</h3><ol></ol></div>` : '';
    const body = `${timer}<form class="play__form" novalidate>${name}<ol class="play__list">${list}</ol>${stepBar(h, s.buttonLabel || h.t('Check my answers'))}</form><div class="play__result" hidden tabindex="-1"><p class="play__score" data-score></p>${blocks}<ol class="play__review" data-review></ol>${prize}${board}<div class="play__actions">${s.share ? button(h.t('Share'), 'data-share') + button(h.t('Save a picture of my result'), 'data-card', 'btn btn--ghost') : ''}${button(h.t('Try again'), 'data-again', 'btn btn--ghost')}</div></div>`;
    const cfg = { title: plainText(s.heading), pass: Number(s.pass) || 0, mode: s.mode, shuffle: Boolean(s.shuffle), pick: Number(s.pick) || 0, review: s.review, share: s.share, time, board: Boolean(board), questions: questions.map(({ type, ok, answer, explain, options }) => ({ type, ok, answer, explain, options })), tiers: tiers.map((t) => ({ from: t.from, title: plainText(t.title) })) };
    return frame(h, s, head, 'quiz', cfg, body, { edge: true });
  },

  survey(h, s, head) {
    const questions = surveyQuestions(s);
    const live = edgeUrl(h, s);
    const email = /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(s.emailTo.trim()) ? s.emailTo.trim() : '';
    if (!live && !email && !h.ctx.editing) return { cls: 'play play--survey', html: '' };
    const notice = live || email ? '' : `<p class="empty">${esc(h.t('Set up your Lightpost server in the Grow tab, or add an email address. Until then, visitors will not see this survey.'))}</p>`;
    const list = questions.map((q, i) => {
      const name = `${s.id}-q${i}`;
      const star = q.required ? `<span class="play__req" aria-hidden="true"> *</span>` : '';
      let field;
      if (q.type === 'longtext') field = `<textarea class="play__input" name="${name}" rows="4" aria-label="${esc(text(q.label))}"></textarea>`;
      else if (q.type === 'choice' || q.type === 'multiple') field = q.options.map((o, j) => choice(q.type === 'choice' ? 'radio' : 'checkbox', name, j, o)).join('');
      else if (q.type === 'dropdown') field = `<select class="play__input" name="${name}" aria-label="${esc(text(q.label))}"><option value="">${esc(h.t('Choose…'))}</option>${q.options.map((o, j) => `<option value="${j}">${esc(plainText(o))}</option>`).join('')}</select>`;
      else if (q.type === 'yesno') field = choice('radio', name, 'yes', h.t('Yes')) + choice('radio', name, 'no', h.t('No'));
      else if (q.type === 'rating' || q.type === 'scale') {
        const from = q.type === 'rating' ? 1 : 0;
        const to = q.type === 'rating' ? 5 : 10;
        const dots = Array.from({ length: to - from + 1 }, (_, k) => `<label class="play__dot"><input type="radio" name="${name}" value="${from + k}"><span>${from + k}</span></label>`).join('');
        field = `<div class="play__scale">${dots}</div><p class="play__ends fineprint"><span>${esc(q.low || h.t('Low'))}</span><span>${esc(q.high || h.t('High'))}</span></p>`;
      } else {
        const kind = q.type === 'number' ? 'number' : q.type === 'date' ? 'date' : 'text';
        field = `<input class="play__input" name="${name}" type="${kind}"${kind === 'number' ? ' inputmode="decimal" step="any"' : ''}${kind === 'text' ? ' maxlength="500"' : ''} aria-label="${esc(text(q.label))}">`;
      }
      return `<li class="play__q" data-q="${i}"><fieldset><legend>${esc(text(q.label))}${star}</legend>${field}</fieldset><p class="play__problem" role="alert" hidden>${esc(h.t('Please answer this question.'))}</p></li>`;
    }).join('');
    const body = `<form class="play__form" novalidate><ol class="play__list">${list}</ol>${stepBar(h, s.buttonLabel || h.t('Send my answers'))}</form><div class="play__result" hidden tabindex="-1"><p>${esc(s.thanks || h.t('Thank you. Your answers are in.'))}</p></div>`;
    const cfg = { title: plainText(s.heading), email, closes: /^\d{4}-\d{2}-\d{2}$/.test(s.closes) ? s.closes : '', questions: questions.map(({ label, type, options, required, branch }) => ({ label: plainText(label), type, options: options.map(plainText), required, branch })) };
    return frame(h, s, head, 'survey', cfg, notice + body, { edge: true });
  },

  picker(h, s, head) {
    const questions = pickerQuestions(s);
    const results = s.results.filter((r) => r.title);
    const list = questions.map((q, i) => `<li class="play__q" data-q="${i}"><fieldset><legend>${esc(text(q.question))}</legend>${q.answers.map((a, j) => choice('radio', `${s.id}-q${i}`, j, a.text)).join('')}</fieldset><p class="play__problem" role="alert" hidden>${esc(h.t('Please answer this question.'))}</p></li>`).join('');
    const outcomes = results.map((r, i) => `<div class="play__tier" data-tier="${i}" hidden>${h.image(r.image, { cls: 'play__pic', sizes: '(min-width: 700px) 480px, 100vw' })}<h3>${esc(plainText(r.title))}</h3>${r.text ? `<p>${inline(r.text)}</p>` : ''}</div>`).join('');
    const body = `<form class="play__form" novalidate><ol class="play__list">${list}</ol>${stepBar(h, s.buttonLabel || h.t('Show me'))}</form><div class="play__result" hidden tabindex="-1"><p class="play__score" data-score></p>${outcomes}<div class="play__actions">${s.share ? button(h.t('Share'), 'data-share') + button(h.t('Save a picture of my result'), 'data-card', 'btn btn--ghost') : ''}${button(h.t('Start again'), 'data-again', 'btn btn--ghost')}</div></div>`;
    const cfg = { title: plainText(s.heading), share: s.share, questions: questions.map((q) => ({ answers: q.answers.map((a) => a.to) })), results: results.map((r) => plainText(r.title)) };
    return frame(h, s, head, 'picker', cfg, body, { edge: true });
  },

  calculator(h, s, head) {
    const config = calculatorConfig(s);
    const id = (name) => `${s.id}-${name}`;
    const fields = config.inputs.map((x) => {
      const unit = x.unit ? `<span class="play__unit">${esc(x.unit)}</span>` : '';
      if (x.kind === 'choice') {
        return `<div class="play__field"><label for="${id(x.key)}">${esc(plainText(x.label))}</label><select id="${id(x.key)}" name="${x.key}">${x.options.map((o, i) => `<option value="${o.value}"${i === 0 ? ' selected' : ''}>${esc(plainText(o.label))}</option>`).join('')}</select></div>`;
      }
      const limits = `${x.min === null ? '' : ` min="${x.min}"`}${x.max === null ? '' : ` max="${x.max}"`} step="${x.step ?? 'any'}"`;
      return `<div class="play__field"><label for="${id(x.key)}">${esc(plainText(x.label))}</label><span class="play__number"><input id="${id(x.key)}" name="${x.key}" type="number" inputmode="decimal" value="${x.value}"${limits}>${unit}</span></div>`;
    }).join('');
    const answers = config.outputs.map((o, i) => `<div class="play__answer"><dt>${esc(plainText(o.label))}</dt><dd><output name="out${i}" for="${s.id}">—</output></dd></div>`).join('');
    const body = `<form class="play__form" novalidate>${fields}<dl class="play__answers" aria-live="polite">${answers}</dl></form>${s.note ? `<p class="smallprint">${esc(plainText(s.note))}</p>` : ''}`;
    return frame(h, s, head, 'calculator', config, body);
  },

  checklist(h, s, head) {
    const groups = parseChecklist(s.items);
    const total = groups.reduce((sum, g) => sum + g.items.length, 0);
    let n = 0;
    const block = (g) => `<div class="play__group">${g.title ? `<h3>${esc(plainText(g.title))}</h3>` : ''}<ul class="play__checks">${g.items.map((item) => `<li>${choice('checkbox', `${s.id}-i`, n++, item)}</li>`).join('')}</ul></div>`;
    const body = `<div class="play__bar"><progress class="play__meter" max="${total}" value="0" aria-label="${esc(h.t('{0} of {1} done', 0, total))}"></progress><p class="play__progress" data-count>${esc(h.t('{0} of {1} done', 0, total))}</p></div>${groups.map(block).join('')}<div class="play__actions">${button(h.t('Clear all ticks'), 'data-clear', 'btn btn--ghost')}${button(h.t('Print this list'), 'data-print-list', 'btn btn--ghost')}</div>`;
    return frame(h, s, head, 'checklist', { total, remember: s.remember }, body);
  },

  flashcards(h, s, head) {
    const cards = parsePairs(s.cards, 200);
    const list = `<ol class="play__cardlist">${cards.map((c, i) => `<li class="play__fc" data-card="${i}"><strong>${esc(plainText(c.front))}</strong><span>${esc(plainText(c.back))}</span></li>`).join('')}</ol>`;
    return frame(h, s, head, 'flashcards', { shuffle: s.shuffle, count: cards.length }, list);
  },

  memory(h, s, head) {
    const pairs = parsePairs(s.pairs, 12);
    return frame(h, s, head, 'memory', { pairs: pairs.map((p) => [plainText(p.front), plainText(p.back)]), columns: Number(s.columns) || 4 }, `<ul class="play__pairlist">${pairs.map((p) => `<li>${esc(plainText(p.front))}${p.back === p.front ? '' : ` — ${esc(plainText(p.back))}`}</li>`).join('')}</ul>`, { edge: true });
  },

  wordgame(h, s, head) {
    const words = parseWords(s.words);
    return frame(h, s, head, 'wordgame', { words, tries: clampInt(s.tries, 3, 10, 6), daily: s.daily }, '', { edge: true });
  },
};

/** The markup for one of the interactive section types. `head` is the section's heading block. */
export function renderPlay(h, s, head) {
  return RENDER[s.type](h, s, head);
}

// ---- results in the editor -------------------------------------------------------------

/** What each question of a recording section is called in results and spreadsheets. */
export function questionLabels(s) {
  if (s.type === 'poll') return [plainText(s.question || s.heading) || 'Poll'];
  if (s.type === 'quiz') return quizQuestions(s).map((q) => plainText(q.question));
  if (s.type === 'survey') return surveyQuestions(s).map((q) => plainText(q.label));
  if (s.type === 'picker') return pickerQuestions(s).map((q) => plainText(q.question));
  return [];
}

const asList = (value) => (Array.isArray(value) ? value : value === undefined || value === '' ? [] : [value]);

/** Words for one stored answer, e.g. a chosen option's text. */
function spoken(s, index, value) {
  // A survey keeps the words of the choice; the others keep the choice's number.
  if (s.type === 'survey') return asList(value).map(String);
  const options = s.type === 'poll' ? linesOf(s.options)
    : s.type === 'quiz' ? quizQuestions(s)[index]?.options ?? []
      : pickerQuestions(s)[index]?.answers.map((a) => a.text) ?? [];
  const kind = s.type === 'quiz' ? quizQuestions(s)[index]?.type : 'choice';
  const pick = (v) => (kind === 'text' || !/^\d+$/.test(String(v)) ? String(v) : plainText(options[Number(v)] ?? String(v)));
  return asList(value).map(pick);
}

/** One answer shown as words (what a person reads in the per-response view and the spreadsheet). */
export function answerWords(s, answers, index) {
  const key = s.type === 'poll' ? 'c' : `q${index + 1}`;
  const value = answers?.[key];
  return spoken(s, index, value).join('; ');
}

/**
 * Totals for the editor: one block per question, each with counted choices (a bar each), an
 * average, or the latest words typed. `items` are stored responses, newest first.
 */
export function summarize(s, items) {
  const labels = questionLabels(s);
  const blocks = labels.map((label, index) => {
    const key = s.type === 'poll' ? 'c' : `q${index + 1}`;
    const answered = items.map((item) => item.answers?.[key]).filter((v) => v !== undefined && v !== '' && !(Array.isArray(v) && !v.length));
    const type = s.type === 'survey' ? surveyQuestions(s)[index]?.type : s.type === 'quiz' ? quizQuestions(s)[index]?.type : 'choice';
    const numeric = type === 'rating' || type === 'scale' || type === 'number';
    if (numeric) {
      const values = answered.map(Number).filter(Number.isFinite);
      const counts = new Map();
      for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
      const rows = [...counts].sort((a, b) => a[0] - b[0]).map(([value, count]) => ({ label: String(value), count, share: count / values.length }));
      return { label, kind: 'bars', answered: values.length, average: values.length ? values.reduce((a, b) => a + b, 0) / values.length : null, rows };
    }
    if (type === 'text' || type === 'longtext' || type === 'date') {
      return { label, kind: 'words', answered: answered.length, words: answered.slice(0, 20).map(String) };
    }
    const counts = new Map();
    for (const value of answered) for (const word of spoken(s, index, value)) counts.set(word, (counts.get(word) ?? 0) + 1);
    const total = answered.length;
    const good = s.type === 'quiz' ? new Set((quizQuestions(s)[index]?.ok ?? []).map((n) => plainText(quizQuestions(s)[index].options[n] ?? ''))) : new Set();
    const rows = [...counts].sort((a, b) => b[1] - a[1]).map(([word, count]) => ({ label: word, count, share: total ? count / total : 0, ...(good.has(word) && { right: true }) }));
    return { label, kind: 'bars', answered: total, average: null, rows };
  });
  const scores = items.filter((i) => Number.isFinite(i.max) && i.max > 0);
  const average = scores.length ? scores.reduce((sum, i) => sum + i.score / i.max, 0) / scores.length : null;
  const outcomes = new Map();
  for (const item of items) if (item.result) outcomes.set(item.result, (outcomes.get(item.result) ?? 0) + 1);
  // How many answers came in on each of the latest 14 days that had any.
  const perDay = new Map();
  for (const item of items) {
    const day = new Date(item.at).toISOString().slice(0, 10);
    perDay.set(day, (perDay.get(day) ?? 0) + 1);
  }
  const latest = [...perDay].sort((a, b) => (a[0] < b[0] ? -1 : 1)).slice(-14);
  const busiest = Math.max(1, ...latest.map(([, n]) => n));
  const days = latest.map(([label, count]) => ({ label, count, share: count / busiest }));
  return { total: items.length, days, averageScore: average, outcomes: [...outcomes].sort((a, b) => b[1] - a[1]).map(([label, count]) => ({ label, count, share: items.length ? count / items.length : 0 })), blocks };
}

/** A spreadsheet of the stored responses, one column per question, in words. */
export function responsesCsv(s, items) {
  const labels = questionLabels(s);
  const scored = items.some((i) => Number.isFinite(i.max) && i.max > 0);
  const named = items.some((i) => i.answers?.nick);
  const head = ['received', ...(named ? ['name'] : []), ...labels, ...(scored ? ['score', 'out of'] : []), ...(items.some((i) => i.result) ? ['result'] : [])];
  const rows = items.map((item) => [
    new Date(item.at).toISOString(),
    ...(named ? [item.answers?.nick ?? ''] : []),
    ...labels.map((_, i) => answerWords(s, item.answers, i)),
    ...(scored ? [item.score ?? '', item.max ?? ''] : []),
    ...(items.some((i) => i.result) ? [item.result ?? ''] : []),
  ]);
  return rowsToCsv([head, ...rows]);
}

// ---- the pre-publish check-up ----------------------------------------------------------

/** Things an owner should fix before publishing a section of these kinds: [level, words]. */
export function playProblems(site, s) {
  const out = [];
  const warn = (words) => out.push(['warning', words]);
  const edge = Boolean(site.edge?.url);
  if (s.type === 'poll') {
    if (linesOf(s.options).length < 2) warn('add at least two choices.');
    if (!edge) warn('a poll needs your own Lightpost server (Grow tab). Until you set it up, visitors will not see it.');
  } else if (s.type === 'survey') {
    const asked = s.questions.filter((q) => q.label).length;
    if (!asked) warn('add at least one question.');
    if (!edge && !/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(s.emailTo.trim())) warn('a survey needs your own Lightpost server (Grow tab) or an email address. Until then, visitors will not see it.');
  } else if (s.type === 'quiz') {
    const asked = s.questions.filter((q) => q.question).length;
    if (!asked) warn('add at least one question.');
    else if (quizQuestions(s).length < asked) warn('a question has no right answer, or fewer than two choices, so it is left out.');
    if (Number(s.pick) && Number(s.pick) >= quizQuestions(s).length) warn('you ask for fewer questions than you wrote, but the list is not longer than that. Add more questions, or ask for all of them.');
    if (s.board && !edge) warn('the top scores board needs your own Lightpost server (Grow tab). Until you set it up, visitors will not see it.');
  } else if (s.type === 'picker') {
    if (!pickerQuestions(s).length) warn('add questions with at least two answers each.');
    if (s.results.filter((r) => r.title).length < 2) warn('add at least two results.');
  } else if (s.type === 'calculator') {
    const { inputs, outputs } = calculatorConfig(s);
    const values = Object.fromEntries(inputs.map((x) => [x.key, x.kind === 'choice' ? x.options[0].value : x.value]));
    if (!outputs.length) warn('add at least one answer with a formula.');
    for (const o of outputs) {
      const value = evaluateFormula(o.formula, values);
      if (o.key) values[o.key] = value;
      if (!Number.isFinite(value)) warn(`the formula for “${plainText(o.label)}” does not work. Check the short names and the brackets.`);
    }
  } else if (s.type === 'checklist' && !parseChecklist(s.items).length) warn('add some items.');
  else if (s.type === 'flashcards' && !parsePairs(s.cards).length) warn('add some cards.');
  else if (s.type === 'memory' && parsePairs(s.pairs, 12).length < 2) warn('add at least two pairs.');
  else if (s.type === 'wordgame' && !parseWords(s.words).length) warn('add some words of three to twelve letters.');
  return out;
}
