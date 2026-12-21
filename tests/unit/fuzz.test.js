// Property-based fuzzing of the functions that sit between typed text and the page.
// Each property must hold for any input, not only the examples in the other tests.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as fc from 'fast-check';
import { esc, cleanUrl, slugify, safeJson } from '../../engine/safe.js';
import { markdown, inline } from '../../engine/markdown.js';

const RUNS = { numRuns: 500 };
const anyText = fc.oneof(fc.string({ unit: 'binary' }), fc.string({ unit: 'grapheme' }), fc.string());

test('esc never leaves a raw markup character', () => {
  fc.assert(
    fc.property(anyText, (s) => !/[<>"']/.test(esc(s)) && !/&(?!(amp|lt|gt|quot|#39);)/.test(esc(s))),
    RUNS,
  );
});

test('cleanUrl returns only addresses that are safe to link', () => {
  fc.assert(
    fc.property(anyText, (s) => {
      const out = cleanUrl(s);
      return out === '' || /^(https?:|mailto:|tel:|sms:|#|page:|download:)/i.test(out);
    }),
    RUNS,
  );
  for (const bad of ['javascript:alert(1)', 'JaVa\tScRiPt:alert(1)', 'data:text/html,<b>', 'vbscript:x']) {
    assert.equal(cleanUrl(bad), '');
  }
});

test('slugify yields letters, digits and hyphens only', () => {
  fc.assert(fc.property(anyText, (s) => /^[\p{L}\p{N}-]+$/u.test(slugify(s))), RUNS);
});

test('safeJson can sit inside a script element and still parses', () => {
  fc.assert(
    fc.property(fc.jsonValue(), (v) => {
      const out = safeJson(v);
      assert.ok(!out.includes('<'));
      JSON.parse(out);
      return true;
    }),
    RUNS,
  );
});

test('markdown never produces script elements or javascript links', () => {
  fc.assert(
    fc.property(anyText, (s) => {
      for (const html of [markdown(s), inline(s)]) {
        if (/<script|<iframe|<object|\son\w+\s*=/i.test(String(html))) return false;
        if (/href\s*=\s*["']?\s*javascript:/i.test(String(html))) return false;
      }
      return true;
    }),
    RUNS,
  );
});
