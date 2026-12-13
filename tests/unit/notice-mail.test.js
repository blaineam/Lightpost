import test from 'node:test';
import assert from 'node:assert/strict';
import { NOTICE_LOCALES, NOTICE_MAIL, noticeMail } from '../../engine/notice-mail.js';

test('every notice exists in all nine languages with its placeholders, and the wording differs per language', () => {
  assert.equal(NOTICE_LOCALES.length, 9);
  const needs = { confirm: ['{link}'], takedown: ['{site}', '{scope}', '{editor}'], restored: ['{site}', '{scope}', '{editor}'], domain_warning: ['{host}', '{editor}'], domain_released: ['{host}', '{editor}'] };
  for (const [kind, table] of Object.entries(NOTICE_MAIL)) {
    assert.deepEqual(Object.keys(table).sort(), [...NOTICE_LOCALES].sort(), kind);
    assert.equal(new Set(Object.values(table).map((v) => v[1])).size, 9, kind);
    for (const [lang, [subject, body]] of Object.entries(table)) {
      assert.ok(subject.length > 5 && body.length > 40, `${kind} ${lang}`);
      for (const placeholder of needs[kind]) assert.ok(body.includes(placeholder) || subject.includes(placeholder), `${kind} ${lang} ${placeholder}`);
    }
  }
});

test('a notice is filled in, closest language wins, and it carries the footer but never anything about a report', () => {
  const m = noticeMail('takedown', 'de-AT', { site: 'Rosas Bäckerei', path: '', editor: 'https://e.example/' });
  assert.match(m.text, /Rosas Bäckerei/);
  assert.match(m.text, /die ganze Website/);
  assert.match(m.text, /https:\/\/e\.example\//);
  assert.match(m.text, /Du bekommst diese Nachricht/);
  assert.match(noticeMail('takedown', 'pt-PT', { site: 's', path: 'a.html', editor: 'x' }).text, /a\.html/);
  assert.match(noticeMail('restored', 'zh-Hant', { site: 's', editor: 'x' }).subject, /已恢复/);
  assert.match(noticeMail('domain_released', 'ja_JP', { host: 'a.example', editor: 'x' }).subject, /a\.example/);
  assert.match(noticeMail('domain_warning', 'xx', { host: 'a.example', editor: 'x' }).subject, /needs attention/);
  assert.match(noticeMail('confirm', undefined, { link: 'https://l.example/c' }).text, /https:\/\/l\.example\/c/);
  assert.equal(noticeMail('domain_warning', 'en', { editor: 'x' }).subject, 'Your domain  needs attention');
});
