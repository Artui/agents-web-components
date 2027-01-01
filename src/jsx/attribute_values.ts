/**
 * What React 19 writes for a boolean on a custom element decides these: `true` is the bare
 * attribute, and `false` removes a plain name but writes `"false"` on a `data-` one. A server
 * render leaves out both.
 */

/** A `data-` attribute read by its presence: `false` would be written out and turn it on. */
export type Present = true | "";

/** A flag `false` turns off, whichever way it is written. */
export type Flag = boolean | "" | "true" | "false";

/** An attribute without a `data-` name read by its presence: React removes it for `false`. */
export type Bare = boolean | "";

/** On unless the attribute says `"false"`, as a string: a server render drops the boolean. */
export type OnByDefault = "true" | "false";

/** A number, or one as markup spells it. */
export type Numeric = number | `${number}`;
