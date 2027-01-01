import assert from 'node:assert/strict';
import test from 'node:test';
import { APPROVAL_LOCALES, approvalMail } from '../../engine/approval-mail.js';
import { supportNote } from '../../engine/support-note.js';
import { FUNNEL_LOCALES } from '../../engine/funnel.js';

test('both notes exist in all nine languages; the approval note opens with the editor link and carries the optional-support note; unknown languages use English', () => {
  assert.deepEqual([...APPROVAL_LOCALES].sort(), [...FUNNEL_LOCALES].sort());
  for (const lang of APPROVAL_LOCALES) {
    const got = approvalMail('received', lang);
    const ok = approvalMail('approved', lang, { editorUrl: 'https://editor.example/' });
    assert.ok(got.subject && got.text && ok.subject, lang);
    assert.doesNotMatch(got.text, /https?:/);
    assert.ok(ok.text.includes('https://editor.example/') && ok.text.includes(supportNote(lang)), lang);
    if (lang !== 'en') assert.notEqual(got.subject, approvalMail('received', 'en').subject, lang);
  }
  assert.equal(approvalMail('received', 'xx').subject, approvalMail('received', 'en').subject);
  for (const lang of APPROVAL_LOCALES) {
    const confirm = approvalMail('confirm', lang, { link: 'https://edge.example/confirm/x' });
    assert.ok(confirm.subject && confirm.text.includes('\n\nhttps://edge.example/confirm/x\n\n'), lang);
    assert.doesNotMatch(confirm.text, /undefined/);
  }
  assert.match(approvalMail('received', 'en').text, /cannot say how long/);
  assert.doesNotMatch(approvalMail('approved', 'en').text, /undefined/);
});
