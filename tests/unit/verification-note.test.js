import assert from 'node:assert/strict';
import { test } from 'node:test';

import { VERIFICATION_NOTE, verificationNote } from '../../engine/verification-note.js';
import { SUPPORT_LOCALES } from '../../engine/support-note.js';

test('the fee note exists in the same nine languages and every one says the same things', () => {
  assert.deepEqual(Object.keys(VERIFICATION_NOTE), SUPPORT_LOCALES);
  for (const [lang, text] of Object.entries(VERIFICATION_NOTE)) {
    assert.match(text, /\{fee\}/, lang);
    assert.match(text, /\{days\}/, lang);
    // Both outcomes are stated: taken off the first payment, and not refunded.
    assert.ok((text.match(/\{fee\}/g) ?? []).length >= 3, lang);
  }
  assert.equal(new Set(Object.values(VERIFICATION_NOTE)).size, 9);
});

test('the amount and days come from configuration, written the way each language writes money', () => {
  const en = verificationNote('en', { cents: 200, days: 7 });
  assert.match(en, /one-time \$2\.00 verification fee/);
  assert.match(en, /within 7 days/);
  assert.match(en, /not refunded/);
  assert.doesNotMatch(en, /[{}]/);
  assert.match(verificationNote('en', { cents: 350, currency: 'EUR', days: 3 }), /€3\.50/);
  assert.match(verificationNote('de-AT', { cents: 200, currency: 'EUR', days: 7 }), /2,00/);
  assert.match(verificationNote('ja', { cents: 200, currency: 'JPY', days: 7 }), /¥|￥/);
  assert.match(verificationNote('pt-PT', { cents: 200, days: 7 }), /US\$\s?2,00/);
  assert.match(verificationNote('zh-Hans-CN', { cents: 200, days: 7 }), /US\$|\$/);
  assert.match(verificationNote('xx', { cents: 200, days: 7 }), /Today you pay/);
  assert.match(verificationNote(undefined, { cents: 200, days: 7 }), /Today you pay/);
  for (const lang of SUPPORT_LOCALES) assert.doesNotMatch(verificationNote(lang, { cents: 200, days: 7 }), /[{}]/, lang);
});
