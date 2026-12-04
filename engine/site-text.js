// The wording Lightpost itself puts on published sites. Everything else on a
// page is the owner's own. Translations are generated into locales-site.js.

import { createTranslator, matchLanguage } from './i18n.js';
import { SITE_LOCALES } from './locales-site.js';
import { PLAY_SITE_STRINGS } from './play.js';
import { RECIPE_SITE_STRINGS } from './recipe.js';

const OWN_STRINGS = [
  'Skip to content', 'Menu', 'Main', 'Main menu', 'Footer', 'More links', 'Announcement', 'Quick action',
  'Buy now', 'Sold out', 'Choices for {0}', 'Payments are completed on the payment provider’s secure page.',
  'Search products', 'All', 'Category', 'Showing {0} of {1}', 'Nothing matches. Try another word.', 'Back to {0}', 'Open photo {0} of {1}',
  'Play on this page (loads from {0})', '{0} player', 'Video', 'Audio', 'Embedded content', 'Tags',
  'Open photo {0}', 'Scrollable photos', 'Photo viewer', 'Close', 'Previous photo', 'Next photo',
  'Your name', 'Your email', 'Message', 'Leave empty', 'Send message', 'Get directions', 'Language', 'This page is also available in {0}', 'Stay here', 'Google Maps', 'Apple Maps', 'OpenStreetMap', 'Message from your website', 'This opens your email app, ready to send.', 'Map', 'Show the map', 'Loads from {0}',
  'First name', 'Email address', 'Sign me up',
  'Made with Lightpost', 'Photos from Pexels', 'Sort photos', 'My order', 'Captions A to Z', 'Reverse order', 'Shuffle', 'Pause background video', 'Play background video', 'We can’t find that page', 'It may have moved. The home page is a good place to start.', 'Go to the home page', 'Page not found',
  'This page is private', 'Enter the password to see it.', 'Password', 'Open page', 'This page needs JavaScript to unlock.', 'Opening…',
  'Already bought it? Unlock here', 'Open the unlock link you were sent, or enter your personal code.', 'Email you bought it with', 'Your code', 'Unlock', 'Unlocking…', 'Save your file', 'Save {0}', 'Unlocking needs JavaScript.',
  'The file could not be downloaded. Try again.', 'Unlocked. Save your file somewhere safe.', 'Now enter the email address you bought it with.', 'This only works over a secure (https) address.',
  'That password is not right.', 'A file on this page could not be opened.', 'That key does not open this download.', 'This is not a locked download.', 'That code is not complete. Copy the whole code, starting with PL1.', 'That code and email do not open this download. Use the email address you bought it with.',
  'Slideshow', 'Slides', '{0} of {1}', 'Previous slide', 'Next slide', 'Pause slideshow', 'Play slideshow', 'Show slide {0}',
  'Before', 'After', 'Slide to compare the two photos', 'Yes', 'No', 'Not stated', 'Comparison', 'Table', 'Search this table', 'No rows match.', '{n} rows shown',
  'Time remaining', 'days', 'hours', 'minutes', 'seconds', 'It’s here!',
  'Happy New Year!', 'Happy Lunar New Year!', 'Happy Valentine’s Day!', 'Happy St Patrick’s Day!', 'Happy Easter!', 'Ramadan Mubarak!', 'Eid Mubarak!', 'Hello, spring!', 'Happy Fourth of July!', 'Happy summer!', 'Happy Halloween!', 'Happy Thanksgiving!', 'Hello, autumn!', 'Happy Hanukkah!', 'Happy Diwali!', 'Happy holidays!', 'Stay warm!', 'Turn off decorations',
  'Search', 'Search this site', '1 result', '{0} results', 'Switch to dark theme', 'Switch to light theme',
  'Show earlier', 'Show all photographs', 'Copy', 'Copied',
  'Thank you. Your message was sent.', 'Thank you. You are on the list.', 'Something went wrong. Please try again in a moment.', 'Sending…', 'Yes, email me news. I can unsubscribe at any time.',
  'Subject', 'Send request', 'Keep this link. It is how you will see our answer:', 'From us', 'You', 'Your reply', 'Send reply', 'We could not find that request.', 'This request is closed. Send a reply to open it again.',
  'Add to calendar', 'More information', 'Loading…', 'Choose a day', 'Choose a time', 'Room', 'Your phone (optional)', 'Anything we should know?', 'Book this time', 'Thank you. Your booking is confirmed.', 'To cancel, open this link:', 'Cancel this booking', 'Your booking was cancelled.', 'We could not find that booking.', 'There are no free times in the coming weeks.', 'Sorry, that time was just taken. Please pick another.',
  'Will you come?', 'Yes, I will be there', 'No, I cannot come', 'Maybe', 'How many people are coming, including you?', 'Name of guest {0}', 'Meal for guest {0}', 'Your meal', 'Choose a meal', 'Send my answer', 'Thank you. We have your answer.', 'Sorry, there is no more room.', 'Sorry, the answers are closed.',
  'Tickets', 'Get tickets', 'How many?', 'Free', '{0} left', 'Your ticket code is {0}. Show it at the door.', 'Pay now', 'Keep this link to see your ticket again:', 'We could not find that ticket.', 'Sorry, there are not enough tickets left.',
  'Available', 'Reserved', 'Bought', '{0} of {1} chosen', 'Reserve this gift', 'I bought this gift', 'Confirm', 'Mark as bought', 'Give it back', 'Where to buy', 'Thank you. We have noted it.', 'Sorry, someone just chose that gift.',
  'To see, change or cancel it, open this link:', 'Change the time', 'Your booking was moved.', 'Move my booking here', 'Full', 'Join the waiting list', 'Tell me if a place opens', 'Thank you. We will email you if a place opens up.', 'Answered before? Send this again with the same email to change your answer.', 'Too many tries. Please wait a little and try again.', 'Try again',
  'We could not find that answer.', 'Your seat or table: {0}', 'Cancel this ticket', 'Give this ticket to someone else', 'Their name', 'Their email', 'Send the ticket', 'Your ticket was given to {0}. This link no longer works.', 'This ticket was already used at the door.', 'Press again to cancel this ticket.', 'Your ticket was cancelled.', 'This ticket is already paid for. Please ask the organiser to cancel it.', 'Keep this link to see or change your answer:', '{0} chipping in', 'I will chip in', 'What you will give (optional)',
  'Members only', 'Sign in to see this.', 'Sign in', 'Email me a sign-in link', 'Sign-in code', 'Sign in with a password instead', 'Your details', 'Save details', 'Your orders', 'Your subscriptions', 'Password and email', 'New password (10 characters or more)', 'Current password', 'Save password', 'New email address', 'Send confirmation link', 'Sign out everywhere', 'Delete my account', 'This deletes your account and everything we hold about you. Delete it?', 'Your access', 'Sign out', 'Done.', 'Saved.', 'This page needs JavaScript to sign in.', 'This is for {0} members.', 'Get access', 'Too many tries. Please wait a while.',
  'Check your email. We sent a link and a code. Open the link on this device, or type the code below.', 'That link or code did not work. It may have expired or been used already. Enter your email above to get a new one.', 'That email or password is not right.', 'Check the new address for a confirmation link.', 'Your account was deleted.', 'Signed in as {0}', 'No memberships yet.', 'Ends on {0}', 'No orders yet.', 'Download {0}', 'Paid', 'Refunded', 'No subscriptions.', 'Cancelled', 'Payment overdue', 'Renews on {0}', 'Resume subscription', 'Cancel subscription', 'Update payment details', 'The rest of this is for subscribers.', 'Subscribe', 'This opens on {0}.', 'Your private feed', 'Copy this link into your feed reader. It is yours alone: making a new one stops the old one.', 'Make my private feed link', 'Stop my private feed', 'Your private feed is switched off.', 'Redeem a gift code', 'Your comments', 'Not showing', 'Downloading or deleting covers what this site’s own server holds about you. It cannot reach your payment provider, your email service or backups, which keep their own records.', 'Comments', 'Sign in to read and write comments.', 'Write a comment', 'Post comment', 'A member', 'Delete', 'Delete my comment', 'No comments yet.', 'Thank you. Your comment will show once it has been approved.', 'Your progress', 'Mark as done', 'Done. Mark as not done', 'Download my data', 'Your data was downloaded.', 'Gift code', 'Redeem', 'Your gift was added.', 'That gift code did not work. It may be mistyped, used or expired.', 'Your subscription is still running. Cancel it first, then delete your account.',
  'All posts', 'Posts', 'By {0}', 'Older post', 'Newer post',
  'Summary', 'Experience', 'Projects', 'Education', 'Skills', 'Certificates and awards', 'Save as PDF',


];

/** Everything, with the polls, quizzes and games wording (engine/play.js), each once. */
export const SITE_STRINGS = [...new Set([...OWN_STRINGS, ...PLAY_SITE_STRINGS, ...RECIPE_SITE_STRINGS])];

/** The built-in wording for a language: one of the editor's languages, or a site-only one like Arabic. */
const wordingFor = (language) => SITE_LOCALES[matchLanguage(language)] ?? SITE_LOCALES[String(language ?? '').toLowerCase().split('-')[0]] ?? null;

/** The translator for a site's own language (English when unsupported). */
export function siteText(language) {
  return createTranslator(wordingFor(language) ?? {});
}

/** What the visitor script needs, or null for English. */
export const siteDictionary = (language) => wordingFor(language);
