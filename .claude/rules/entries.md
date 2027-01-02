---
paths:
  - "src/*.ts"
  - "esbuild.config.mjs"
  - "package.json"
  - "tests/entries.test.ts"
---

# Entries

Each file at the root of `src/` except `constants.ts` and `version.ts` is an entry: a thin file over
the tree, for hosts. Modules never import one.

- **A new entry** is a line in `LIBRARY` in `esbuild.config.mjs`, a key in `exports` in
  `package.json` and a row in `tests/entries.test.ts`. A vendored one also has its own `*_BUNDLE`
  and a row in `BUNDLE_BUDGET`.
- **A types-only entry** (`./jsx`) has an `exports` key with `types` alone and no line in `LIBRARY`.
- **An element outside the chat is an entry of its own, and the main bundle carries none of it.** It
  reaches the chat only through the `chat` it is given or bound to. `<ag-ui-threads>` and
  `<ag-ui-inbox>` find `<ag-ui-agents>` by tag and property and never import it.
- `src/bundle.ts` vendors `./chat` alone; `src/bundle_root.ts` vendors the root. `VENDORED_BUNDLE`
  builds both in one split build, so what they share stays one module instance.
- `src/ui/skill_editor/`, `src/ui/routines/`, `src/connectors/` and `src/named_agents/` hold views that
  both the chat and an element of their own draw. They take narrowed strings, so that the editor bundles stay free of
  `src/ui/ui_strings.ts`.
- `src/conformance.ts` is a Node module, built by `CONFORMANCE` outside `LIBRARY` and typed by
  `tsconfig.conformance.json`; `tsconfig.build.json` leaves it out.
- `src/core/proto_stub.ts` and `src/core/zod_json_schema_stub.ts` are alias targets: each exports the
  names of the module it replaces.
- The tsconfig files hold no comments: the `check-json` hook reads them as strict JSON.
