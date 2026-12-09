// The size plugins in esbuild form: what the vendored bundles are built with,
// exported as `@artooi/agents-web-components/build-plugins/esbuild` for a host
// that bundles the npm package itself. `build-plugins/vite.mjs` is the same
// pair for Vite.
import { readFile } from "node:fs/promises";
import { dirname } from "node:path";
import { AG_UI_DIST, PROTO_SPECIFIER, PROTO_STUB, rewriteZodImport } from "./shared.mjs";

/**
 * Resolve zod's namespace at build time in the protocol packages, so a bundle
 * carries only the parts of zod they call, with English messages installed
 * (`rewriteZodImport` in `shared.mjs` says how and why).
 *
 * @type {import("esbuild").Plugin}
 */
export const zodNamespaceImport = {
  name: "zod-namespace-import",
  setup(pluginBuild) {
    pluginBuild.onLoad({ filter: AG_UI_DIST }, async (args) => {
      const contents = rewriteZodImport(await readFile(args.path, "utf8"));
      if (contents === undefined) {
        return undefined;
      }
      return { contents, loader: "js", resolveDir: dirname(args.path) };
    });
  },
};

/**
 * Resolve `@ag-ui/proto` to a stub that throws a named error, so a bundle
 * leaves out protobuf and its runtime. `@ag-ui/client` reaches it only for a
 * response typed `application/vnd.ag-ui.event+proto`, which the chat never
 * asks for: it reads AG-UI over SSE.
 *
 * @type {import("esbuild").Plugin}
 */
export const protoStub = {
  name: "proto-stub",
  setup(pluginBuild) {
    pluginBuild.onResolve({ filter: PROTO_SPECIFIER }, () => ({ path: PROTO_STUB }));
  },
};
