import test from 'node:test';
import assert from 'node:assert/strict';
import { SUPPORT_NOTE, SUPPORT_LOCALES, supportNote } from '../../engine/support-note.js';

test('the note exists in nine languages and says the key things', () => {
  assert.equal(SUPPORT_LOCALES.length, 9);
  for (const l of SUPPORT_LOCALES) {
    assert.ok(SUPPORT_NOTE[l].length > 120, l);
    assert.match(SUPPORT_NOTE[l], /24/, l);
    assert.match(SUPPORT_NOTE[l], /Lightpost/, l);
  }
  assert.equal(new Set(Object.values(SUPPORT_NOTE)).size, 9);
});

test('language tags pick the closest note, English when unknown', () => {
  assert.equal(supportNote('de'), SUPPORT_NOTE.de);
  assert.equal(supportNote('de-AT'), SUPPORT_NOTE.de);
  assert.equal(supportNote('pt-PT'), SUPPORT_NOTE['pt-BR']);
  assert.equal(supportNote('zh-Hans-CN'), SUPPORT_NOTE['zh-Hans']);
  assert.equal(supportNote('ja_JP'), SUPPORT_NOTE.ja);
  assert.equal(supportNote('xx'), SUPPORT_NOTE.en);
  assert.equal(supportNote(undefined), SUPPORT_NOTE.en);
  assert.equal(supportNote('pt-BR'), SUPPORT_NOTE['pt-BR']);
});
