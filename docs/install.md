# Install

```bash
npm install @artooi/agents-web-components
```

The package ships two builds (see [`package.json` exports](https://github.com/Artui/agents-web-components/blob/main/package.json)):

| Entry | What it is | When to use |
| --- | --- | --- |
| `@artooi/agents-web-components` | ESM library build; `@ag-ui/*` stay **external** | You bundle the app yourself (Vite, webpack, esbuild) and want to dedupe `@ag-ui/*`. |
| `@artooi/agents-web-components/chat` | The same library build's `<ag-ui-chat>` entry: `AgUiChat` and `defineChat` | Beside the root entry; the two share one module instance, so import from both freely. |
| `@artooi/agents-web-components/threads` | `<ag-ui-threads>`, the conversation list for your own bar or rail: `AgUiThreads` and `defineThreads` | Beside `./chat`, when you draw the list of conversations yourself. |
| `@artooi/agents-web-components/threads/bundle` | The same entry as a vendored file, minified, inlining none of the element | Beside `/bundle` with no build step; the main bundle does not carry the list. |
| `@artooi/agents-web-components/inbox` | `<ag-ui-inbox>`, what waits on the user across agents, as a navbar badge or a list: `AgUiInbox` and `defineInbox` | Beside `./chat` and an `<ag-ui-agents>` provider. |
| `@artooi/agents-web-components/inbox/bundle` | The same entry as a vendored file, minified, inlining none of the element or the provider | Beside `/bundle` with no build step; the main bundle does not carry the inbox. |
| `@artooi/agents-web-components/routines` | `<ag-ui-routines>`, the routines editor as an element of its own: `AgUiRoutines` and `defineRoutines` | When the routines live on a page or in a rail of their own, away from the chat. |
| `@artooi/agents-web-components/routines/bundle` | The same entry as a vendored file, minified, inlining none of the chat or the provider | Beside `/bundle`, or alone, with no build step. |
| `@artooi/agents-web-components/skills` | `<ag-ui-skills>`, the stored-skill editor as an element of its own: `AgUiSkills` and `defineSkills` | When the skills live on a page of their own, away from the chat. |
| `@artooi/agents-web-components/skills/bundle` | The same entry as a vendored file, minified, inlining none of the chat or the provider | Beside `/bundle`, or alone, with no build step. |
| `@artooi/agents-web-components/answer` | `<ag-ui-answer>`, a one-click answer about one subject from a django-ag-ui answers mount: `AgUiAnswer` and `defineAnswer` | Beside anything, or alone; it needs no chat. |
| `@artooi/agents-web-components/answer/bundle` | The same entry as a vendored file, minified, carrying no protocol package, no zod and none of the chat: it reads its run's stream itself | Beside `/bundle`, or alone, with no build step; the main bundle does not carry the answer. |
| `@artooi/agents-web-components/bundle` | ESM bundle with `@ag-ui/client` and `@ag-ui/core` **inlined**, minified; it reads AG-UI over SSE only | Drop in via a single `<script type="module">` with no build step. |
| `@artooi/agents-web-components/build-plugins/esbuild` | The two size plugins the vendored bundle is built with, for esbuild: `zodNamespaceImport` and `protoStub` | In your esbuild build, so `./chat` bundles to the vendored bundle's size ([below](#bundling-the-npm-package)). |
| `@artooi/agents-web-components/build-plugins/vite` | The same two, for Vite (and Rolldown): `zodNamespaceImport()` and `protoStub()` | In your `vite.config`, the same way. |

## Bundling the npm package

A host that bundles `./chat` itself gets every byte of the protocol packages' dependencies,
because its bundler cannot see what the chat leaves unused. The vendored bundle is built with
two plugins that drop that code, and the package exports both for your own build:

- **`zodNamespaceImport`** rewrites `@ag-ui/core`'s and `@ag-ui/client`'s
  `import { z } from "zod/v4"` into `import * as z from "zod/v4"`. The named import binds zod's
  namespace as a value, so a bundler keeps all of it: every locale zod ships and its JSON Schema
  generator. The namespace import lets it keep only the members the packages read. It also
  installs zod's English locale explicitly, so a rejected event still reports why in English
  rather than "Invalid input". A file it does not recognise (a future `@ag-ui` release that
  spells the import differently) is left alone, which costs size and never correctness.
- **`protoStub`** resolves `@ag-ui/proto` to a stand-in that throws, leaving out the protobuf
  codec and its runtime. `@ag-ui/client` reaches it only for a response typed
  `application/vnd.ag-ui.event+proto`, which the chat never asks for: it reads AG-UI over SSE.
  With it, such a response fails the run with "this bundle reads AG-UI over SSE only". Leave it
  out if your server answers in protobuf.

With esbuild:

```js
import { build } from "esbuild";
import { protoStub, zodNamespaceImport } from "@artooi/agents-web-components/build-plugins/esbuild";

await build({
  entryPoints: ["src/main.js"],
  bundle: true,
  minify: true,
  format: "esm",
  outdir: "dist",
  plugins: [zodNamespaceImport, protoStub],
});
```

With Vite (the plugins act on the production build; the dev server is unaffected):

```js
// vite.config.js
import { defineConfig } from "vite";
import { protoStub, zodNamespaceImport } from "@artooi/agents-web-components/build-plugins/vite";

export default defineConfig({
  plugins: [zodNamespaceImport(), protoStub()],
});
```

The package declares `sideEffects: false`, so an entry has to call what it imports
(`defineChat()`); a bare `import "@artooi/agents-web-components/chat"` bundles to nothing.

What it buys, measured on `./chat` with `defineChat()` called, minified, gzip level 9, against
the vendored bundle's 748,904 bytes (206,599 gzipped), which carries the root entry too:

| Build | zod | Without the plugins | With the plugins |
| --- | --- | --- | --- |
| esbuild 0.28 | 4.6 | 1,227,877 B (291,758 gz) | 768,840 B (210,990 gz) |
| Vite 8.4 | 4.6 | 854,294 B (219,226 gz) | 754,552 B (203,529 gz) |
| esbuild 0.28 | 3.25 | 1,016,212 B (245,993 gz) | 726,948 B (198,641 gz) |
| Vite 8.4 | 3.25 | 811,473 B (206,646 gz) | 714,309 B (191,741 gz) |

zod reaches your install as a peer of `@ag-ui/core` and `@ag-ui/client`, which admit zod 3.25 or
4. A fresh npm or pnpm install resolves the newest zod 4. From zod 4.2, every schema
constructor calls into part of zod's JSON Schema code, so about 18 KB of it stays whatever the
bundler does. The vendored bundle is built from zod 3.25, where none of it is reachable. If your
app has no other use for zod 4, holding it at 3 closes the rest of the gap: an `overrides` entry
`"zod": "^3.25.18"` in `package.json` (npm), or the same under `pnpm.overrides` or
`pnpm-workspace.yaml`'s `overrides` (pnpm).

## The vendored-bundle story

The `/bundle` entry inlines every dependency into one self-contained ESM file
(`dist/agents-web-components.bundle.js`). This is the artefact intended for **vendoring**: a host
that can't (or won't) run a JS build — for example a Django app — copies the built bundle into its
`static/` directory and serves it directly. `django-admin-agent` re-vendors a pinned built bundle
on every release. For SPA hosts that already have a bundler, import the bare package name instead
so `@ag-ui/client` / `@ag-ui/core` are deduped against the rest of your app.

### Types for a vendoring TypeScript host

Beside the bundle the package ships `dist/agents-web-components.bundle.d.ts`, one
self-contained declaration file for everything the bundle exports. The `@ag-ui/core`,
`@ag-ui/client`, `dompurify` and `rxjs` types it needs are inlined into it, as their code is
inlined into the bundle, so a TypeScript host that vendors needs nothing else: copy both
files into the same directory and import the `.js` path.

```ts
// static/vendor/ holds agents-web-components.bundle.js and agents-web-components.bundle.d.ts
import { type AgUiChat, defineChat } from "./static/vendor/agents-web-components.bundle.js";

defineChat();
const chat = document.querySelector("ag-ui-chat") as AgUiChat;
chat.routeMap = [{ id: "home", path: "/", title: "Home" }];
chat.navigate = (path) => history.pushState(null, "", path);
```

No `node_modules` and no `@types` package are involved; `pnpm build` type-checks exactly
this kind of host (`scripts/bundle-types.mjs`) and fails if the file ever reaches for a package.
A host that copies only the `.bundle.js` (as `django-admin-agent` does, for templates with no
TypeScript) is unaffected.
