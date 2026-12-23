import { beforeEach } from "vitest";

/**
 * Clear both stores before every happy-dom test.
 *
 * The widget persists layout preferences to `localStorage` on purpose, so a
 * test that collapses a panel or drags a size leaves it there for the next one.
 * Teardowns that clear `sessionStorage` alone do not reach it.
 *
 * Guarded, because a test may leave a store that refuses to be read or cleared.
 */
beforeEach(() => {
  // The property *read* is inside the try as well as the call. A test that
  // installs a throwing `localStorage` getter -- which is how the durable path
  // is exercised -- throws on the access itself, and a guard sitting outside
  // the try is a guard the one failure it exists for jumps straight over.
  for (const name of ["sessionStorage", "localStorage"] as const) {
    try {
      globalThis[name]?.clear?.();
    } catch {
      // A store that refuses to be read or cleared is one nothing reached.
    }
  }
});
