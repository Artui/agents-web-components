// What the esbuild and Vite forms of the build plugins share: which files they
// rewrite, the rewrite itself, and where the protobuf stand-in lives. Plain
// JavaScript, so `esbuild.config.mjs` can import it before anything is built.
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/** A module the protocol packages publish: `@ag-ui/<name>/dist/<file>.mjs`. */
export const AG_UI_DIST = /[\\/]@ag-ui[\\/][^\\/]+[\\/]dist[\\/][^\\/]+\.mjs$/;

/** The specifier `@ag-ui/client` imports the protobuf codec under. */
export const PROTO_SPECIFIER = /^@ag-ui\/proto$/;

/**
 * The protobuf stand-in, beside this directory in the published package
 * (`files` ships `src/`). It is TypeScript, which esbuild and Vite both load.
 */
export const PROTO_STUB = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "../src/core/proto_stub.ts",
);

/**
 * The one spelling both `@ag-ui/core` and `@ag-ui/client` 1.0 use to reach
 * zod: `import { z } from "zod/v4"`, minified or not, aliased or not.
 */
const ZOD_NAMED_IMPORT = /import\s*\{\s*z(?:\s+as\s+([\w$]+))?\s*\}\s*from\s*"zod\/v4";?/;

/**
 * Rewrite a protocol module's `import { z } from "zod/v4"` into a namespace
 * import, so a bundler resolves zod's members statically and keeps only the
 * ones read.
 *
 * `import { z }` binds a namespace object zod re-exports as a *value*, and no
 * bundler can see which members of a value are read, so it keeps all of them:
 * every locale zod ships and the JSON Schema generator. Spelled
 * `import * as z`, the same property reads resolve statically and the rest
 * drops. Neither package reads `z` other than through a property, so the two
 * spellings bind the same functions.
 *
 * They differ in one respect, which is why the English locale is installed
 * explicitly. zod sets its messages with a top-level `config(en())` in a
 * module none of whose exports is read once the namespace resolves, and zod's
 * `sideEffects: false` lets the bundler drop that module whole. Without the
 * call every issue reads "Invalid input", and a rejected event's issues are
 * the error text the chat shows when a run fails on one.
 *
 * The named import is blanked to spaces of the same length and the
 * replacement appended, rather than spliced in place: `@ag-ui/client` is one
 * minified line, and a longer import at its head would shift every column its
 * source map points at. An ES import is hoisted wherever it is written.
 *
 * Returns `undefined` for a source it does not recognise, which the plugins
 * load untouched: that costs size and never correctness.
 *
 * @param {string} source
 * @returns {string | undefined}
 */
export function rewriteZodImport(source) {
  const match = ZOD_NAMED_IMPORT.exec(source);
  if (match === null) {
    return undefined;
  }
  const binding = match[1] ?? "z";
  const blanked =
    source.slice(0, match.index) +
    " ".repeat(match[0].length) +
    source.slice(match.index + match[0].length);
  const appended = [
    `import * as ${binding} from "zod/v4";`,
    `import __agUiZodEnglish from "zod/v4/locales/en.js";`,
    `${binding}.config(__agUiZodEnglish());`,
  ].join("\n");
  return `${blanked}\n${appended}\n`;
}
