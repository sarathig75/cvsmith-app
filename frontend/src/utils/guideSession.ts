/** What the guided Canvas keeps for the browser session, per CV id: the options marked Done and the score the session began with. */
const PREFIXES = ['cvsmith-guide-done:', 'cvsmith-score-start:', 'cvsmith-guide-rewritten:', 'cvsmith-guide-kept'];

/**
 * Forgets all of it. Uploading a CV replaces the one stored CV but keeps its id, so a "Done" or a starting score kept for the
 * old file would hide the options of the new one (found by the user: a new CV showed every check as "still open" and no
 * questions). Called after every successful upload.
 */
export function clearGuideSession(): void {
  try {
    for (const key of Object.keys(sessionStorage)) {
      if (PREFIXES.some((p) => key.startsWith(p))) sessionStorage.removeItem(key);
    }
  } catch {
    /* no storage: nothing was kept */
  }
}
