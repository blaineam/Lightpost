// Old websites keep working. Every saved site says which format it is in (`version`), and when
// the format changes a step here upgrades the old one, in memory, the next time it is opened.
// Nothing on disk changes until the owner saves. A site saved by a NEWER Lightpost is left alone
// (normalizeSite refuses it with a clear message instead of guessing and losing something).
//
// To change the format: raise SCHEMA_VERSION in model.js, add a step { from, to, run } below that
// returns the upgraded site, and add an old example to tests/fixtures/old-sites/.

export const MIGRATIONS = [
  // Websites saved before the format had a number. Nothing in them needs to move.
  { from: 0, to: 1, run: (site) => site },
];

/**
 * Upgrade a site to `target`. The input is never changed.
 * @param {*} input
 * @param {{steps?: {from: number, to: number, run: (site: object) => object}[], target: number}} options
 */
export function migrateSite(input, { steps = MIGRATIONS, target }) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return input;
  let version = Number(input.version);
  if (!Number.isFinite(version) || version < 0) version = 0;
  if (version >= target) return input;
  let site = structuredClone(input);
  while (version < target) {
    const step = steps.find((s) => s.from === version);
    // No step for this version means nothing changed in this one: move on.
    const next = step ? step.to : version + 1;
    if (step) site = step.run(site) ?? site;
    version = Math.min(next, target);
  }
  return { ...site, version: target };
}
