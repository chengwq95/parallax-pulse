/**
 * Recovery for a page that outlived a deploy. Each deploy replaces the
 * lazily loaded files, so a tab opened before it asks for files that no
 * longer exist when a panel is first opened. Reloading once picks up the
 * new version; a short guard stops a reload loop if the failure persists.
 */
const RELOAD_KEY = 'parallax-pulse:chunk-reload-at';
const RELOAD_GUARD_MS = 30_000;

/** Reloads the page unless it already did so moments ago. Returns whether it is reloading. */
export function reloadForNewVersion(): boolean {
  try {
    const last = Number(sessionStorage.getItem(RELOAD_KEY) ?? 0);
    if (Date.now() - last < RELOAD_GUARD_MS) return false;
    sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
  } catch {
    return false; // without storage there is no loop guard, so do not reload
  }
  window.location.reload();
  return true;
}

/** Wraps a dynamic import so a missing file reloads the page instead of breaking it. */
export function withChunkRecovery<T>(load: () => Promise<T>): () => Promise<T> {
  return () =>
    load().catch((error: unknown) => {
      if (reloadForNewVersion()) return new Promise<T>(() => {});
      throw error;
    });
}
