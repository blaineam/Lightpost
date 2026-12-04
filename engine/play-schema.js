// The section types that ask visitors things or let them play: polls, quizzes, surveys, a
// "which one are you" picker, calculators, checklists, flashcards and two small games. They are
// described here like every other section (see schema.js, which adds them to SECTIONS) so the
// editor form, the file clean-up and the AI reference all come from one place.

/** @param {object} k the field builders schema.js already has */
export function playSections({ text, area, toggle, select, list, image, heading, intro }) {
  const thanks = area('thanks', 'Thank-you message', { placeholder: 'Thank you! Your answers are in.' });
  const sections = {
    poll: {
      label: 'Poll', icon: 'message', description: 'One question, live results, one vote each. Needs your own Lightpost server (Grow tab).',
      fields: [
        heading, intro,
        text('question', 'The question', { placeholder: 'Which should we do next?' }),
        area('options', 'Choices', { rows: 6, help: 'One choice on each line. Up to 12.', placeholder: 'Pizza\nTacos\nSalad' }),
        toggle('multiple', 'Let people pick more than one', false),
        select('results', 'Results', [['after', 'Show the results after someone votes'], ['always', 'Always show the results'], ['hidden', 'Keep the results to myself']]),
        text('closes', 'Last day to vote (optional)', { placeholder: '2031-01-31', help: 'Year-month-day. After it, the poll shows its results and takes no more votes.' }),
        text('buttonLabel', 'Button text', { placeholder: 'Vote' }),
        thanks,
      ],
      sample: { heading: 'Have your *say*', question: 'Which should we do next?', options: 'Choice one\nChoice two\nChoice three', results: 'after' },
    },
    quiz: {
      label: 'Quiz', icon: 'puzzle', description: 'Scored questions with right and wrong answers, result tiers and a score to share. Works without a server.',
      fields: [
        heading, intro,
        select('mode', 'How it runs', [['all', 'All the questions on the page, one score at the end'], ['each', 'One question at a time, with the answer shown straight away']]),
        list('questions', 'Questions', 'question', [
          text('question', 'Question'),
          select('type', 'Answered by', [['single', 'Picking one choice'], ['multiple', 'Picking every right choice'], ['text', 'Typing a short answer']]),
          area('options', 'Choices', { rows: 4, help: 'One on each line. Not needed for typed answers.' }),
          text('correct', 'The right answer', { placeholder: '2', help: 'For choices, the number of the right one (or numbers, like 1,3). For typed answers, the answers you accept, separated by |.' }),
          text('explain', 'A line shown after answering (optional)'),
        ], { max: 40 }),
        toggle('review', 'At the end, show which answers were right', true),
        list('tiers', 'Results by score', 'result', [
          text('from', 'From this many percent', { placeholder: '80' }),
          text('title', 'Title'),
          area('text', 'Words'),
        ], { max: 8, help: 'The highest one the visitor reaches is shown. Start one at 0 so everyone gets a result.' }),
        area('reward', 'Reward message (optional)', { rows: 3, help: 'A code, a link or a kind word shown only to people who reach the pass mark. It is part of the page, so it is a treat, not a secret.' }),
        select('pass', 'Who sees the reward', [['0', 'Everyone who finishes'], ['50', 'At least 50 percent'], ['60', 'At least 60 percent'], ['70', 'At least 70 percent'], ['80', 'At least 80 percent'], ['90', 'At least 90 percent'], ['100', 'Only a perfect score']]),
        toggle('share', 'Offer a button to share the score', true),
        select('time', 'Time limit', [['0', 'No time limit'], ['30', '30 seconds'], ['60', '1 minute'], ['120', '2 minutes'], ['300', '5 minutes'], ['600', '10 minutes']], { help: 'The clock starts when the visitor answers the first question. A tick box lets anyone who needs more time turn it off.' }),
        toggle('shuffle', 'Mix up the order of the questions and their choices each time'),
        select('pick', 'How many questions to ask', [['0', 'All of them'], ['5', '5 of them'], ['10', '10 of them'], ['15', '15 of them'], ['20', '20 of them']], { help: 'Fill the list with more questions than you ask, and each visitor gets a different set. Choose a smaller number than you wrote.' }),
        toggle('board', 'Show a top scores board (needs your server; visitors choose a name)'),
        text('buttonLabel', 'Button text', { placeholder: 'Check my answers' }),
      ],
      sample: {
        heading: 'Test *yourself*',
        questions: [{ question: 'A question with three choices', type: 'single', options: 'First\nSecond\nThird', correct: '2', explain: '' }],
        tiers: [{ from: '0', title: 'Good try', text: 'Have another go.' }, { from: '80', title: 'Well done', text: 'You know this well.' }],
      },
    },
    survey: {
      label: 'Survey', icon: 'message', description: 'Questions of many kinds, required answers, jumps to other questions and a thank-you step. Needs your own Lightpost server (Grow tab), or opens the visitor’s email app.',
      fields: [
        heading, intro,
        list('questions', 'Questions', 'question', [
          text('label', 'Question'),
          select('type', 'Answered by', [['text', 'A short line of text'], ['longtext', 'A longer text'], ['choice', 'Picking one choice'], ['dropdown', 'Picking one from a list'], ['multiple', 'Picking any number of choices'], ['yesno', 'Yes or no'], ['rating', 'A rating from 1 to 5'], ['scale', 'A scale from 0 to 10'], ['number', 'A number'], ['date', 'A date']]),
          area('options', 'Choices', { rows: 4, help: 'One on each line, for the kinds that pick from choices.' }),
          toggle('required', 'Must be answered', false),
          text('low', 'Words at the low end (rating or scale)', { placeholder: 'Not at all' }),
          text('high', 'Words at the high end (rating or scale)', { placeholder: 'Very much' }),
          area('branch', 'Jump to another question (optional)', { rows: 3, placeholder: 'No -> 5\n<=2 -> end', help: 'One rule on each line: an answer, then ->, then a question number or “end”. For ratings and numbers you can write >=4, <=2, >3 or <3.' }),
        ], { max: 40 }),
        text('buttonLabel', 'Send button text', { placeholder: 'Send my answers' }),
        thanks,
        text('emailTo', 'Email address (used when there is no Lightpost server)', { help: 'Without your own server, the answers open in the visitor’s email app, ready to send to you.' }),
        text('closes', 'Last day to answer (optional)', { placeholder: '2031-01-31', help: 'Year-month-day. After it, the survey shows "This survey is closed." instead of its questions.' }),
      ],
      sample: {
        heading: 'Tell us what you *think*',
        questions: [{ label: 'How was your visit?', type: 'rating', options: '', required: true, low: 'Poor', high: 'Great', branch: '' }, { label: 'Anything we could do better?', type: 'longtext', options: '', required: false, low: '', high: '', branch: '' }],
        thanks: 'Thank you! Your answers are in.',
      },
    },
    picker: {
      label: 'Which one are you?', icon: 'sparkle', description: 'A short personality-style quiz that ends on one of your own results. Works without a server.',
      fields: [
        heading, intro,
        list('questions', 'Questions', 'question', [
          text('question', 'Question'),
          area('answers', 'Answers', { rows: 5, placeholder: 'A quiet night in -> 1\nA big party -> 2', help: 'One answer on each line, then ->, then the number of the result it points to (more than one: 1,3).' }),
        ], { max: 20 }),
        list('results', 'Results', 'result', [
          text('title', 'Title'),
          area('text', 'Words'),
          image('image', 'Picture (optional)'),
        ], { max: 8, help: 'The first one is number 1, the second number 2, and so on.' }),
        toggle('share', 'Offer a button to share the result', true),
        text('buttonLabel', 'Button text', { placeholder: 'Show me' }),
      ],
      sample: {
        heading: 'Which one are *you?*',
        questions: [{ question: 'Pick a weekend', answers: 'A quiet night in -> 1\nA big party -> 2' }],
        results: [{ title: 'The homebody', text: 'You like things calm.', image: '' }, { title: 'The socialite', text: 'You like things lively.', image: '' }],
      },
    },
    calculator: {
      label: 'Calculator', icon: 'gauge', description: 'Visitors type numbers and see answers from your own formulas. No code, and no server needed.',
      fields: [
        heading, intro,
        list('inputs', 'What visitors enter', 'input', [
          text('key', 'Short name', { placeholder: 'hours', help: 'Letters and numbers only. Use it in the formulas.' }),
          text('label', 'Label'),
          select('kind', 'Looks like', [['number', 'A number box'], ['choice', 'A list of choices']]),
          text('value', 'Starting value', { placeholder: '1' }),
          text('min', 'Smallest allowed'),
          text('max', 'Largest allowed'),
          text('step', 'Steps of', { placeholder: '1' }),
          text('unit', 'Unit shown after it (optional)'),
          area('options', 'Choices', { rows: 4, placeholder: 'Small = 10\nLarge = 25', help: 'For a list of choices: a name, then =, then its value.' }),
        ], { max: 12 }),
        list('outputs', 'What visitors see', 'answer', [
          text('key', 'Short name (optional)', { help: 'Later answers can use it in their formulas.' }),
          text('label', 'Label'),
          text('formula', 'Formula', { placeholder: 'hours * 25', help: 'Use the short names, numbers, + - * / ^ and ( ). Also min, max, round, floor, ceil, abs, sqrt, pow and if(test, then, else).' }),
          select('format', 'Shown as', [['number', 'A number'], ['money', 'Money'], ['percent', 'A percentage (0.25 shows as 25%)']]),
          select('decimals', 'Decimal places', [['', 'Automatic'], ['0', '0'], ['1', '1'], ['2', '2'], ['3', '3']]),
        ], { max: 8 }),
        text('currency', 'Money currency code', { placeholder: 'USD', help: 'Three letters, like USD, EUR or GBP.' }),
        text('note', 'Small print (optional)'),
      ],
      sample: {
        heading: 'Work out your *price*',
        inputs: [{ key: 'hours', label: 'Hours', kind: 'number', value: '2', min: '1', max: '40', step: '1', unit: 'hours', options: '' }],
        outputs: [{ key: 'total', label: 'Estimated cost', formula: 'hours * 25', format: 'money', decimals: '2' }],
        currency: 'USD',
      },
    },
    checklist: {
      label: 'Checklist', icon: 'grid', description: 'A list visitors tick off, remembered on their device and good to print. Works without a server.',
      fields: [
        heading, intro,
        area('items', 'Items', { rows: 10, placeholder: '# Before you go\nPack a bag\nLock the door', help: 'One item on each line. A line starting with # is a group heading.' }),
        toggle('remember', 'Remember what each visitor ticked on their device', true),
      ],
      sample: { heading: 'Your *checklist*', items: '# Getting ready\nFirst thing\nSecond thing\nThird thing' },
    },
    flashcards: {
      label: 'Flashcards', icon: 'book', description: 'Cards that flip, with a way to practise the ones missed. Works without a server.',
      fields: [
        heading, intro,
        area('cards', 'Cards', { rows: 10, placeholder: 'Bonjour | Hello\nMerci | Thank you', help: 'One card on each line: the front, then |, then the back.' }),
        toggle('shuffle', 'Shuffle the cards each time', false),
      ],
      sample: { heading: 'Learn it by *heart*', cards: 'Front of the first card | Back of the first card\nFront of the second card | Back of the second card' },
    },
    memory: {
      label: 'Memory match game', icon: 'puzzle', description: 'Flip cards to find the pairs. Works without a server.',
      fields: [
        heading, intro,
        area('pairs', 'Pairs', { rows: 8, placeholder: 'Cat | Meow\nDog | Woof', help: 'One pair on each line, with | between the two faces. A line with one word makes two matching cards. Up to 12 pairs.' }),
        select('columns', 'Cards across', [['4', 'Four'], ['3', 'Three'], ['5', 'Five'], ['6', 'Six']]),
      ],
      sample: { heading: 'Find the *pairs*', pairs: 'One | 1\nTwo | 2\nThree | 3\nFour | 4' },
    },
    wordgame: {
      label: 'Word guess game', icon: 'search', description: 'Guess the hidden word in a few tries, with clues after each guess. Works without a server.',
      fields: [
        heading, intro,
        area('words', 'Words', { rows: 8, placeholder: 'garden | Where plants grow\nbridge', help: 'One word on each line, with an optional hint after |. Letters only.' }),
        select('tries', 'Number of tries', [['6', '6'], ['5', '5'], ['7', '7'], ['8', '8'], ['10', '10']]),
        toggle('daily', 'A new word each day (otherwise a random one)', true),
      ],
      sample: { heading: 'Guess the *word*', words: 'garden | Where plants grow\nbridge | Crosses a river\nwindow | You look through it' },
    },
  };
  // One name on several pages: the answers, the totals and "already voted" are then shared.
  for (const type of ['poll', 'quiz', 'survey', 'picker']) {
    sections[type].fields.push(text('shared', 'Same name on several pages (optional)', { placeholder: 'lunch', help: 'Put a poll, quiz or survey on more than one page, give each copy the same name here, and they share their answers, totals and the one vote.' }));
  }
  return sections;
}

export const PLAY_TYPES = ['poll', 'quiz', 'survey', 'picker', 'calculator', 'checklist', 'flashcards', 'memory', 'wordgame'];
/** The ones whose visitors' answers can be kept on the owner's server and read in the editor. */
export const RECORDING_TYPES = ['poll', 'quiz', 'survey', 'picker', 'memory', 'wordgame'];
