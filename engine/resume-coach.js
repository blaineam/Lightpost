// A friendly résumé coach. It runs on this device, nothing is sent anywhere,
// and every suggestion can be ignored. The rules follow widely taught practice:
// lead with action, show results, stay brief and skimmable.

import { plainMarkdown } from './seo.js';

const ACTION_VERBS = new Set('achieved accelerated administered advised analyzed analysed architected automated built championed coached collaborated completed composed conducted consolidated coordinated created cut delivered deployed designed developed devised directed doubled drove earned eliminated engineered established evaluated executed expanded facilitated founded generated grew guided halved headed identified implemented improved increased initiated installed integrated introduced invented launched led maintained managed mentored migrated modernized modernised negotiated operated optimized optimised orchestrated organized organised oversaw owned partnered performed pioneered planned prepared presented prioritized prioritised produced programmed published raised rebuilt reduced redesigned refactored reorganized reorganised repaired replaced researched resolved restored revamped saved scaled secured served shipped simplified sold solved spearheaded standardized standardised started streamlined strengthened supervised supported taught tested trained transformed tripled unified upgraded won wrote'.split(' '));

const WEAK_OPENINGS = [
  [/^responsible for\b/i, 'Say what you did, not what you were responsible for: “Managed…”, “Ran…”, “Delivered…”.'],
  [/^(duties|tasks) includ/i, 'Replace “duties included” with the result you delivered.'],
  [/^(helped|assisted)\b/i, '“Helped” hides your part. Name your own contribution: “Built…”, “Tested…”.'],
  [/^(worked on|worked with|involved in|participated in)\b/i, 'Be specific about your role: what did you change, make or decide?'],
];

const CLICHES = ['hard-working', 'hardworking', 'team player', 'go-getter', 'synergy', 'think outside the box', 'detail-oriented', 'detail oriented', 'results-driven', 'results-oriented', 'self-starter', 'passionate', 'dynamic', 'guru', 'ninja', 'rockstar', 'best of breed', 'proven track record'];

export const bulletsOf = (text) => String(text ?? '').split('\n').map((l) => l.replace(/^\s*[-•*]\s*/, '').trim()).filter(Boolean);
const wordsOf = (text) => plainMarkdown(text).split(' ').filter(Boolean);
const hasNumber = (text) => /\d|\b(one|two|three|four|five|six|seven|eight|nine|ten|dozen|hundred|thousand|million|half|double|triple)\b/i.test(text);

/** The latest year mentioned in "2021 – 2023", "2024 – Present" and the like. */
export function endYear(job) {
  if (/present|current|now|today/i.test(job.end)) return 9999;
  const found = `${job.end || job.start}`.match(/(19|20)\d{2}/g);
  return found ? Number(found.at(-1)) : 0;
}

/**
 * @returns {{score: number, words: number, pages: number,
 *   tips: {id: string, area: string, text: string, item?: string}[], strengths: string[]}}
 */
export function coachResume(resume) {
  const tips = [];
  const strengths = [];
  let points = 0;
  let possible = 0;
  const tip = (id, area, text, item) => tips.push({ id, area, text, ...(item && { item }) });
  const credit = (ok, weight, praise) => {
    possible += weight;
    if (ok) {
      points += weight;
      if (praise) strengths.push(praise);
    }
  };

  /* basics */
  credit(Boolean(resume.name.trim()), 5);
  if (!resume.name.trim()) tip('name', 'Basics', 'Start with your name.');
  if (!resume.headline.trim()) tip('headline', 'Basics', 'Add a headline naming the role you want, for example “Registered Nurse” or “Senior Product Designer”.');
  credit(Boolean(resume.headline.trim()), 5);
  credit(/@/.test(resume.email), 8, 'Employers can reach you by email.');
  if (!/@/.test(resume.email)) tip('email', 'Basics', 'Add an email address.');
  if (/@/.test(resume.email) && /(sexy|babe|cutie|420|69|princess|killer)/i.test(resume.email.split('@')[0])) tip('email-pro', 'Basics', 'Use a plain email address, ideally based on your name.');
  if (!resume.links.some((l) => /linkedin|github|portfolio|\./i.test(l.url))) tip('links', 'Basics', 'Add a link that shows your work: LinkedIn, a portfolio or similar.');
  if (/\d+\s+\w+\s+(street|st|road|rd|avenue|ave|lane|drive|dr|boulevard|blvd)\b/i.test(resume.location)) tip('address', 'Privacy', 'City and region are enough. Leave out your street address.');
  if (resume.phone.trim() && !resume.privateContact) tip('phone-public', 'Privacy', 'This page is public. Switch on “Keep phone out of the web page” to show your number only in the PDF.');
  if (resume.photo) tip('photo', 'Fairness', 'In the US, UK and Canada, résumés usually leave out a photo to avoid bias. Keep it only if it is normal where you are applying.');

  /* summary */
  const summary = wordsOf(resume.summary);
  credit(summary.length >= 25 && summary.length <= 90, 12, 'Your summary is a skimmable length.');
  if (!summary.length) tip('summary-missing', 'Summary', 'Add two or three sentences: who you are, your strongest evidence, and what you want next.');
  else if (summary.length < 25) tip('summary-short', 'Summary', 'Your summary is brief. Add your strongest piece of evidence.');
  else if (summary.length > 90) tip('summary-long', 'Summary', `Your summary is ${summary.length} words. Aim for under 90 so it is read.`);
  if (/\b(I|my|me)\b/.test(plainMarkdown(resume.summary))) tip('summary-person', 'Summary', 'Résumés usually skip “I” and “my”: write “Led a team of five…” rather than “I led…”.');

  /* experience */
  const jobs = resume.experience.filter((j) => j.role || j.company);
  credit(jobs.length > 0, 10);
  if (!jobs.length) tip('experience', 'Experience', 'Add your roles, newest first. Volunteering, placements and projects count.');
  const years = jobs.map(endYear);
  if (years.some((y, i) => i && y > years[i - 1])) tip('order', 'Experience', 'List roles newest first.');
  const formats = new Set(jobs.flatMap((j) => [j.start, j.end]).filter((d) => d && !/present|current|now/i.test(d)).map((d) => (/^[A-Za-z]{3,}\.? \d{4}$/.test(d) ? 'month-year' : /^\d{4}$/.test(d) ? 'year' : /^\d{1,2}\/\d{4}$/.test(d) ? 'numbers' : 'other')));
  if (formats.size > 1) tip('dates', 'Experience', 'Write all dates the same way, for example “Mar 2023”.');

  let total = 0;
  let measured = 0;
  let strong = 0;
  const openers = new Map();
  jobs.forEach((job, index) => {
    const bullets = bulletsOf(job.bullets);
    const name = job.role || job.company;
    if (!job.start) tip(`start-${index}`, 'Experience', `Add dates for “${name}”.`, name);
    if (!bullets.length) tip(`bullets-${index}`, 'Experience', `Add two to five bullet points for “${name}” showing what changed because of you.`, name);
    else if (index === 0 && bullets.length < 3) tip('recent-few', 'Experience', `Your most recent role deserves three to six bullet points.`, name);
    else if (bullets.length > 7) tip(`many-${index}`, 'Experience', `“${name}” has ${bullets.length} bullets. Keep the strongest five or six.`, name);
    bullets.forEach((bullet, n) => {
      total += 1;
      if (hasNumber(bullet)) measured += 1;
      const first = bullet.split(/\s+/)[0].toLowerCase().replace(/[^a-z-]/g, '');
      if (ACTION_VERBS.has(first)) strong += 1;
      openers.set(first, (openers.get(first) ?? 0) + 1);
      const weak = WEAK_OPENINGS.find(([re]) => re.test(bullet));
      if (weak) tip(`weak-${index}-${n}`, 'Wording', `“${bullet.slice(0, 48)}…” — ${weak[1]}`, name);
      if (wordsOf(bullet).length > 34) tip(`long-${index}-${n}`, 'Wording', `“${bullet.slice(0, 48)}…” is long. One idea per bullet, about two lines.`, name);
    });
  });
  possible += 40;
  if (total) {
    points += 20 * Math.min(1, measured / total / 0.5) + 20 * Math.min(1, strong / total / 0.7);
    if (measured / total >= 0.5) strengths.push('Many of your bullets show measurable results.');
    else tip('numbers', 'Impact', `${measured} of ${total} bullets include a number. Where honest, add scale or results: how many, how much, how often, how much faster.`);
    if (strong / total >= 0.7) strengths.push('Your bullets lead with action.');
    else tip('verbs', 'Impact', 'Start more bullets with an action verb such as “Built”, “Led”, “Reduced” or “Launched”.');
  }
  const repeated = [...openers].find(([word, count]) => word && count >= 3);
  if (repeated) tip('repeat', 'Wording', `${repeated[1]} bullets start with “${repeated[0]}”. Vary your verbs.`);

  /* skills and education */
  const skills = resume.skills.flatMap((g) => g.items.split(',').map((x) => x.trim()).filter(Boolean));
  credit(skills.length >= 4 && skills.length <= 35, 10, 'Your skills list is focused.');
  if (skills.length < 4) tip('skills-few', 'Skills', 'List the skills named in the job adverts you want, using their wording where it is true of you.');
  else if (skills.length > 35) tip('skills-many', 'Skills', `${skills.length} skills is a lot. Keep the ones this job asks for.`);
  credit(resume.education.some((e) => e.school || e.degree) || jobs.length >= 3, 5);
  if (!resume.education.some((e) => e.school || e.degree)) tip('education', 'Education', 'Add education or training. With long experience, one line is plenty.');

  /* overall */
  const everything = [resume.summary, ...jobs.map((j) => j.bullets), ...resume.projects.map((p) => `${p.description} ${p.bullets}`)].join(' ').toLowerCase();
  const found = CLICHES.filter((c) => everything.includes(c));
  credit(!found.length, 5, 'No tired buzzwords.');
  if (found.length) tip('cliches', 'Wording', `Swap “${found.slice(0, 3).join('”, “')}” for an example that shows it.`);
  const words = wordsOf([everything, ...resume.education.map((e) => `${e.school} ${e.degree} ${e.details}`), skills.join(' ')].join(' ')).length;
  const pages = Math.max(1, Math.ceil(words / 520));
  if (pages > 2) tip('length', 'Length', `This is likely ${pages} pages. One page suits early careers and two is usually the limit.`);
  if (jobs.length) tip('tailor', 'Next step', 'Before each application, move the most relevant bullets to the top and echo the advert’s key terms where they are true.');

  return { score: Math.round((points / possible) * 100), words, pages, tips, strengths };
}
