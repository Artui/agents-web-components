// The size plugins in Vite form (Rollup's plugin hooks, which Vite and Rolldown
// both run), exported as `@artooi/agents-web-components/build-plugins/vite`.
// The same rewrite and the same stub as `build-plugins/esbuild.mjs`.
import { AG_UI_DIST, PROTO_SPECIFIER, PROTO_STUB, rewriteZodImport } from "./shared.mjs";

/**
 * Resolve zod's namespace at build time in the protocol packages, so a bundle
 * carries only the parts of zod they call, with English messages installed.
 * The rewrite keeps every column in place, so it returns no source map.
 *
 * @returns {import("./vite.d.mts").BuildPlugin}
 */
export function zodNamespaceImport() {
  return {
    name: "zod-namespace-import",
    enforce: "pre",
    transform(code, id) {
      if (!AG_UI_DIST.test(id.replace(/\?.*$/, ""))) {
        return null;
      }
      const rewritten = rewriteZodImport(code);
      return rewritten === undefined ? null : { code: rewritten, map: null };
    },
  };
}

/**
 * Resolve `@ag-ui/proto` to a stub that throws a named error, so a bundle
 * leaves out protobuf and its runtime. The chat reads AG-UI over SSE only.
 *
 * @returns {import("./vite.d.mts").BuildPlugin}
 */
export function protoStub() {
  return {
    name: "proto-stub",
    enforce: "pre",
    resolveId(source) {
      return PROTO_SPECIFIER.test(source) ? PROTO_STUB : null;
    },
  };
}
