import test from 'node:test';
import assert from 'node:assert/strict';
import { DOMAIN_NOTE, DOMAIN_LOCALES, domainNote, paywallNotes } from '../../engine/domain-note.js';
import { SUPPORT_LOCALES, supportNote } from '../../engine/support-note.js';

test('the domain sentence exists in the same nine languages as the support note, all different', () => {
  assert.deepEqual([...DOMAIN_LOCALES].sort(), [...SUPPORT_LOCALES].sort());
  assert.equal(new Set(Object.values(DOMAIN_NOTE)).size, 9);
  for (const l of DOMAIN_LOCALES) assert.ok(DOMAIN_NOTE[l].length > 40, l);
  assert.match(DOMAIN_NOTE.en, /does not include a domain/);
});

test('language tags pick the closest sentence, English when unknown, and the paywall carries both notes', () => {
  assert.equal(domainNote('de-AT'), DOMAIN_NOTE.de);
  assert.equal(domainNote('pt-PT'), DOMAIN_NOTE['pt-BR']);
  assert.equal(domainNote('zh-Hans-CN'), DOMAIN_NOTE['zh-Hans']);
  assert.equal(domainNote('ja_JP'), DOMAIN_NOTE.ja);
  assert.equal(domainNote('xx'), DOMAIN_NOTE.en);
  assert.equal(domainNote(undefined), DOMAIN_NOTE.en);
  assert.deepEqual(paywallNotes('fr'), { domain: DOMAIN_NOTE.fr, support: supportNote('fr') });
});
