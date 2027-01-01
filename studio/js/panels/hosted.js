// "Lightpost Hosted (optional)": sign in with a passkey, read what the plan costs and what the verification
// fee means, and only then go to pay. The editor and publishing to GitHub or your own server stay free.

import { button, check, field, h, input } from '../dom.js';
import { raw, tr, uiLanguage } from '../i18n.js';
import { PRICES, createHosted } from '../hosted.js';

const say = (text, bad = false) => h('p', { class: bad ? 'problem' : 'help', role: bad ? 'alert' : 'status' }, text);

/** What went wrong, in words an owner can act on. */
export function hostedProblem(error) {
  if (error.code === 'passkey_cancelled') return 'Sign-in was cancelled, or this device could not do it.';
  if (error.code === 'unreachable') return 'Lightpost Hosted cannot be reached right now. Try again in a moment.';
  if (error.code === 'invite_required') return 'Lightpost Hosted is an invite-only beta for now. Enter the invite code you were given to create an account.';
  if (error.code === 'email_required') return 'Enter an email address we can reach you at.';
  if (error.code === 'not_available') return 'We cannot create an account for that address.';
  if (error.code === 'already_requested') return 'A request for that address already exists. Sign in instead, or wait for the approval email.';
  if (error.code === 'slow_down' || error.code === 'busy') return 'Too many requests right now. Try again later.';
  if (error.code === 'approval_required') return 'This account is not approved yet.';
  if (error.code === 'invite_invalid') return 'That invite code did not work. It may have been used already, or it was typed wrongly.';
  if (error.code === 'already_subscribed') return 'You already have a plan.';
  if (error.code === 'invalid_email') return 'That email address does not look right.';
  if (error.code === 'mail_failed' || error.code === 'mail_not_configured') return 'The confirmation email could not be sent right now. Try again later.';
  return 'Something went wrong. Try again in a moment.';
}

export function hostedBox(app) {
  const { env } = app;
  const hosted = env.hosted ?? (env.hosted = createHosted({ fetch: env.fetch, db: env.db, window: env.window, language: uiLanguage }));
  const box = h('div', { class: 'hosted' });
  const go = (url) => env.window.location.assign(url);
  let notice = null;
  let plan = 'yearly';
  let read = false;
  let recovery = null;
  let typed = '';

  const run = async (work) => {
    notice = null;
    try { await work(); } catch (error) { notice = say(hostedProblem(error), true); }
    await draw();
  };

  async function offer() {
    const terms = await hosted.terms(plan);
    return [
      h('h4', {}, 'Choose a plan'),
      h('div', { class: 'row', role: 'radiogroup', 'aria-label': tr('Plan') }, ['yearly', 'monthly'].map((id) => h('label', {}, h('input', { type: 'radio', name: 'hosted-plan', value: id, checked: id === plan, onchange: () => { plan = id; read = false; draw(); } }), ' ', tr(id === 'yearly' ? 'Yearly: {0} a year' : 'Monthly: {0} a month', PRICES[id])))),
      // The words the owner must read before paying, as the service gives them in this language.
      terms.fee ? h('p', { class: 'note' }, terms.note) : null,
      h('p', { class: 'note' }, terms.domain),
      h('p', { class: 'note' }, terms.support),
      terms.terms_url ? h('p', { class: 'note' }, h('a', { href: terms.terms_url, target: '_blank', rel: 'noopener' }, 'Terms of service and acceptable use')) : null,
      check('I have read the notes above and agree to the terms of service', read, (value) => { read = value; draw(); }),
      button('Continue to payment', () => run(async () => go(await hosted.checkout(plan, read))), { class: 'primary wide', disabled: !read }),
    ];
  }

  /** An optional address for takedown and domain notices, confirmed before anything is sent to it. */
  async function notices() {
    const saved = await hosted.notice();
    const parts = [h('h4', {}, 'Email for notices (optional)'), h('p', { class: 'help' }, 'Only used to tell you about takedown notices and problems with your domain. Never for anything else.')];
    if (saved.email) {
      parts.push(h('p', {}, tr(saved.verified ? 'Notices go to {0}.' : 'Check your inbox at {0} and open the link to confirm.', saved.email)), button('Remove', () => run(() => hosted.removeNotice()), { class: 'quiet' }));
    } else {
      parts.push(field('Your email address', input(typed, (v) => { typed = v; }, { type: 'email', autocomplete: 'email' })), button('Send confirmation', () => run(async () => { await hosted.setNotice(typed); typed = ''; })));
    }
    return parts;
  }

  /** The account's passkeys, each by the day and time it was made, and the way to end every session. */
  async function passkeys() {
    const { passkeys: list = [] } = await hosted.me();
    return [
      h('h4', {}, 'Sign in'),
      h('ul', {}, list.map((one) => {
        const made = new Date(one.created).toLocaleString(uiLanguage());
        return h('li', {}, raw(`${made} `), button(tr('Remove {0}', made), () => run(() => hosted.removePasskey(one.cred_id)), { class: 'quiet', disabled: list.length < 2 }));
      })),
      button('Add', () => run(() => hosted.addPasskey())),
      button('Sign out everywhere', () => run(() => hosted.signOutEverywhere()), { class: 'quiet' }),
    ];
  }

  async function account() {
    const status = await hosted.billing();
    const parts = [];
    if (status.access === 'revoked') parts.push(h('p', { class: 'help' }, tr('New plans and sites are not available for this account. What you already have keeps running.')));
    if (status.access === 'pending') {
      parts.push(h('p', { class: 'help' }, status.confirm_email ? tr('Check your inbox at {0} and open the link to confirm.', status.confirm_email) : tr('Your request is waiting for approval. We will email you when it is approved; until then nothing here is available.')));
    } else if (status.access === 'rejected' || status.access === 'none') {
      parts.push(h('p', { class: 'help' }, tr(status.access === 'rejected' ? 'This account was not approved.' : 'Access for this account is not available.')));
    } else if (status.active && status.trial) {
      parts.push(h('p', {}, tr('Your plan starts when you verify your identity. The trial ends {0}.', new Date(status.trial.ends * 1000).toLocaleDateString(uiLanguage()))));
      parts.push(button('Verify my identity', () => run(async () => go(await hosted.identity())), { class: 'primary wide' }));
    } else if (status.active) {
      parts.push(h('p', {}, 'Your plan is active.'));
      parts.push(button('Manage billing', () => run(async () => go(await hosted.portal()))));
    } else {
      parts.push(...(await offer()));
    }
    parts.push(...(await notices()));
    parts.push(...(await passkeys()));
    parts.push(button('Sign out', () => run(() => hosted.signOut()), { class: 'quiet' }));
    return parts;
  }

  let inviteCode = '';
  let requestEmail = '';
  let recoveryCode = '';
  async function draw() {
    const parts = [h('h3', {}, 'Lightpost Hosted (optional)'), h('p', { class: 'help' }, 'We host your website on your own domain. Everything else in Lightpost stays free, and so does publishing to GitHub or your own server.')];
    try {
      if (recovery) {
        parts.push(
          h('h4', {}, 'Your recovery code'),
          h('p', { class: 'help' }, 'Save this code somewhere safe. If you lose your passkey it is the only way back in. It is shown once.'),
          h('p', {}, h('code', {}, recovery)),
          button('I saved it', () => { recovery = null; draw(); }, { class: 'primary' }),
        );
      } else if (await hosted.signedIn()) {
        parts.push(...(await account()));
      } else {
        parts.push(
          h('p', { class: 'pill' }, h('i', { 'aria-hidden': 'true' }), tr('Approval-only beta')),
          field(tr('Your email address'), input(requestEmail, (v) => { requestEmail = v; }, { type: 'email', autocomplete: 'email', inputmode: 'email' })),
          field(tr('Invite code (only if you were given one)'), input(inviteCode, (v) => { inviteCode = v; }, { autocomplete: 'off' })),
          h('div', { class: 'actions' }, button('Request an account', () => run(async () => { recovery = await hosted.signUp(inviteCode.trim(), requestEmail.trim()); inviteCode = ''; requestEmail = ''; }), { class: 'primary' }), button('Sign in', () => run(async () => { if (recoveryCode.trim()) recovery = await hosted.recover(recoveryCode.trim()); else await hosted.signIn(); recoveryCode = ''; }), { class: 'secondary' })),
          field('Your recovery code', input(recoveryCode, (v) => { recoveryCode = v; }, { autocomplete: 'off' })),
          h('p', { class: 'fine' }, tr('Each request is approved by hand, and we email you when yours is.')),
        );
      }
    } catch (error) {
      if (!notice) parts.push(say(hostedProblem(error), true));
    }
    if (notice) parts.push(notice);
    box.replaceChildren(...parts);
  }

  draw();
  return box;
}
