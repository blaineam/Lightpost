# Polls, quizzes, surveys and small games

Lightpost has sections that let visitors answer, work things out and play. You build each one in the editor with plain words, with no code. Everything is readable and printable without JavaScript. The script only makes them work.

Press **Add a section** and choose one:

| Section | What it does | Needs your own server? |
|---|---|---|
| **Poll** | One question, one vote each, live results | Yes |
| **Quiz** | Scored questions, right and wrong answers, result tiers, a score to share | No |
| **Survey** | Many kinds of question, required answers, jumps, a thank-you step | Yes, or it opens the visitor's email app |
| **Which one are you?** | A short personality-style quiz that ends on one of your results | No |
| **Calculator** | Visitors type numbers, you write the formulas | No |
| **Checklist** | A list to tick off, remembered on the visitor's device, good to print | No |
| **Flashcards** | Cards that flip, with a way to practise the ones missed | No |
| **Memory match game** | Flip cards to find the pairs | No |
| **Word guess game** | Guess a hidden word, with clues after each try | No |

"Your own server" is the Lightpost server in your own Cloudflare account (see *Contact forms, maps and social*). It is what keeps votes and answers. Set its address once in the **Grow** tab. The quiz, picker, memory game and word game also send their results there when it is set, so you can see how people did, but they work fine without it.

## Poll

Type the question and the choices, one on each line (up to 12). Choose whether people may pick more than one, and when results show: after someone votes, always, or only to you. Add a last day to vote if you like (year-month-day).

One vote for each browser: the page remembers on the visitor's device that they voted, and your server keeps one vote for each of those notes (kept as a one-way hash, never the note itself). Someone determined can vote again from another browser, so use polls for fun and feedback, not for elections. Poll totals can be read by anyone who knows your server's address, whatever the "results" setting says; that setting only decides what the page shows.

## Quiz

Add questions. Each is answered by **picking one choice**, **picking every right choice** or **typing a short answer**. For choices, write one on each line and put the number of the right one in **The right answer** (for several: `1,3`). For typed answers, write the answers you accept separated by `|`; capitals, accents' spacing and punctuation do not matter. A line under **A line shown after answering** explains the answer.

Under **Results by score** add tiers ("From 80 percent: Well done"). The highest tier the visitor reaches is shown, with their score and, if you want, a review of which answers were right. The share button uses the phone's share sheet, or copies the score and the page address.

The right answers are part of the page, so someone who views the page source can find them. A quiz is for fun and learning, not for exams.

## Survey

Questions can be a line of text, a longer text, one choice, a list, any number of choices, yes or no, a rating from 1 to 5, a scale from 0 to 10, a number or a date. Tick **Must be answered** for required ones. Visitors see one question at a time with a progress line and a Back button, and a thank-you message at the end.

**Jump to another question** takes one rule on each line: an answer, then `->`, then a question number or `end`. For example `No -> 5` skips to question 5, and `<=2 -> 4` (also `>=`, `<`, `>`) works on ratings, scales and numbers. If no rule matches, the next question follows.

Without your own server, give an **email address**: the visitor's email app opens with their answers, ready to send.

## Which one are you?

Each answer line ends in `->` and the number of the result it points to (`1`, or `1,3` for two). The result with the most points wins; a tie goes to the first. Results have a title, words and an optional picture.

## Calculator

Add what visitors enter. Each has a **short name** (letters and numbers), a label and either a number box or a list of choices written as `Name = value`. Then add what they see: a label and a **formula** that uses the short names, numbers, `+ - * / ^`, brackets, comparisons (`> < >= <= == !=`) and these functions: `min`, `max`, `round`, `floor`, `ceil`, `abs`, `sqrt`, `pow` and `if(test, then, else)`. Give an answer a short name and later answers can use it. Show it as a number, money (set the currency code, like `EUR`) or a percentage (`0.25` shows as 25%).

Nothing is ever run as code: formulas are read by a small safe calculator, and one that cannot be worked out shows a dash. The check-up warns you about formulas that do not work.

## Checklist, flashcards and games

- **Checklist**: one item on each line; a line starting with `#` is a group heading. Ticks are remembered on the visitor's device and the page prints with empty boxes.
- **Flashcards**: one card on each line, `front | back`. Visitors flip, move, mark what they knew and practise the ones they missed.
- **Memory match**: one pair on each line, `one | other` (or one word for two identical cards), up to 12 pairs.
- **Word guess**: one word on each line, with an optional hint after `|`. Visitors get clues after each try (a filled box for the right place, a dashed box for the right letter in another place) and every clue is also written out for screen readers. **A new word each day** picks the word by the date.

## Seeing and exporting results

Select a poll, quiz, survey, picker or game and open **Results and answers** at the bottom of its panel. Type your admin key (the one the Helper showed you; tick the box to remember it on that computer). You get totals, a bar for every choice, averages, the latest typed answers, one response at a time (with a button to delete it), and spreadsheets: **Download spreadsheet** has a column for each question in words, and **Download every response** reads the whole database with questions by number. Text that would run as a formula in a spreadsheet is made plain.

Use **Try it** at the top of the editor to use the section like a visitor. Answers you send while trying it are kept like any others, so delete them before you publish.

## For everyone

- Keyboard: everything works with Tab, arrow keys, Space and Enter. Questions are real groups of buttons and fields with their question as the label, progress and results are announced to screen readers, and wrong or missing answers are said in words, not only shown in colour.
- Visitors who prefer less motion get no animation.
- Printing a page prints the questions, cards, checklist and results as plain paper, without buttons.
- Nothing here sets a cookie. A poll remembers its vote in the browser's own storage, and everything else only keeps what the visitor ticked or their best score, on their device.
