// What the draft submission holds already, folded into what Lightpost sends. The Store API refuses an
// update that silently drops a package or a picture the draft copied from the last published
// submission: every old entry must come back, kept or marked "PendingDelete".

const gone = (entry) => ({ ...entry, FileStatus: 'PendingDelete' });

/**
 * The packages to send: every package the draft already has, marked for deletion, and the new one, to upload.
 * A package of the same name (a rerun after a half-finished update) is replaced, so there is never a duplicate.
 */
export function mergePackages(existing, fileName) {
  const old = (Array.isArray(existing) ? existing : []).filter((p) => p?.FileName !== fileName);
  return [
    ...old.map((p) => (p.FileStatus === 'PendingDelete' ? p : gone(p))),
    { FileName: fileName, FileStatus: 'PendingUpload', MinimumDirectXVersion: 'None', MinimumSystemRam: 'None' },
  ];
}

/**
 * The listings to send. For each language of ours: our text with its other fields from the draft's listing kept, our pictures to
 * upload, and the draft's own pictures marked for deletion (unless one has the same name as a new one, which replaces it).
 * A language only the draft has is passed on untouched.
 */
export function mergeListings(existing, ours) {
  const have = existing && typeof existing === 'object' ? existing : {};
  const merged = { ...have };
  for (const [language, listing] of Object.entries(ours)) {
    const before = have[language]?.BaseListing ?? {};
    const fresh = listing.BaseListing.Images ?? [];
    const names = new Set(fresh.map((image) => image.FileName));
    const old = (Array.isArray(before.Images) ? before.Images : []).filter((image) => !names.has(image?.FileName));
    merged[language] = {
      ...have[language],
      BaseListing: { ...before, ...listing.BaseListing, Images: [...old.map((image) => (image.FileStatus === 'PendingDelete' ? image : gone(image))), ...fresh] },
    };
  }
  return merged;
}
