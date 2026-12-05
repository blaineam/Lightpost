// What the draft submission holds already, folded into what Lightpost sends. The Store API refuses an
// update that silently drops a package or a picture the draft copied from the last published
// submission: every old entry must come back, kept or marked "PendingDelete".

const gone = (entry) => ({ ...entry, FileStatus: 'PendingDelete' });

/** An entry the draft holds only because an earlier try of ours put it there: not uploaded yet, or never given an Id by the Store. */
const isOurs = (entry, needsId) => entry?.FileStatus === 'PendingUpload' || (needsId && !entry?.Id);

/**
 * The packages to send: every package that really exists in the draft (the ones it copied from the last published
 * submission, each with an Id) marked for deletion, and the new one, to upload. What an earlier try of ours left in the
 * draft (a package waiting to upload, or one without an Id) is not an existing package, so it is dropped rather than
 * carried: the Store answers 400 "should contain Id" for it. Sending a name that already exists with an Id is
 * refused, since that version is in the Store already.
 */
export function mergePackages(existing, fileName) {
  const real = (Array.isArray(existing) ? existing : []).filter((p) => p && !isOurs(p, true));
  if (real.some((p) => p.FileName === fileName && p.FileStatus !== 'PendingDelete')) {
    throw new Error(`${fileName} is already in this submission or the Store. Give the package a new version, then run this again.`);
  }
  return [
    ...real.map((p) => (p.FileStatus === 'PendingDelete' ? p : gone(p))),
    { FileName: fileName, FileStatus: 'PendingUpload', MinimumDirectXVersion: 'None', MinimumSystemRam: 'None' },
  ];
}

/**
 * The listings to send. For each language of ours: our text with its other fields from the draft's listing kept, our pictures to
 * upload, and the draft's own pictures marked for deletion (unless one has the same name as a new one, which replaces it, or is
 * only an earlier try of ours waiting to upload, which is dropped).
 * A language only the draft has is passed on untouched.
 */
export function mergeListings(existing, ours) {
  const have = existing && typeof existing === 'object' ? existing : {};
  const merged = { ...have };
  for (const [language, listing] of Object.entries(ours)) {
    const before = have[language]?.BaseListing ?? {};
    const fresh = listing.BaseListing.Images ?? [];
    const names = new Set(fresh.map((image) => image.FileName));
    const old = (Array.isArray(before.Images) ? before.Images : []).filter((image) => image && !names.has(image.FileName) && !isOurs(image, false));
    merged[language] = {
      ...have[language],
      BaseListing: { ...before, ...listing.BaseListing, Images: [...old.map((image) => (image.FileStatus === 'PendingDelete' ? image : gone(image))), ...fresh] },
    };
  }
  return merged;
}
