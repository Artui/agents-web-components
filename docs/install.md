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
| `@artooi/agents-web-components/named-agents` | `<ag-ui-named-agents>`, the [named agents](named-agents.md) as an element of their own: `AgUiNamedAgents` and `defineNamedAgents` | When the agents live on a page of their own, away from the chat. |
| `@artooi/agents-web-components/named-agents/bundle` | The same entry as a vendored file, minified, inlining none of the chat or the provider | Beside `/bundle`, or alone, with no build step. |
| `@artooi/agents-web-components/answer` | `<ag-ui-answer>`, a one-click answer about one subject from an answers mount on a conforming server: `AgUiAnswer` and `defineAnswer` | Beside anything, or alone; it needs no chat. |
| `@artooi/agents-web-components/answer/bundle` | The same entry as a vendored file, minified, carrying no protocol package, no zod and none of the chat: it reads its run's stream itself | Beside `/bundle`, or alone, with no build step; the main bundle does not carry the answer. |
| `@artooi/agents-web-components/widget` | `<ag-ui-widget>`, one [saved widget](widget.md) from a widgets mount on a conforming server, and `<ag-ui-widgets>`, the list of them: `AgUiWidget`, `AgUiWidgets`, `defineWidget` and `defineWidgets` | Beside anything, or alone; it needs no chat. |
| `@artooi/agents-web-components/widget/bundle` | The same entry as a vendored file, minified, carrying the A2UI renderers and none of the chat | Beside `/bundle`, or alone, with no build step; the main bundle does not carry the widget. |
| `@artooi/agents-web-components/jsx` | Types only: the eleven elements as JSX tags, for React 19 | In a TypeScript host that writes the elements in JSX ([below](#the-elements-in-jsx)). |
| `@artooi/agents-web-components/bundle` | The chat (`AgUiChat`, `defineChat`) as a vendored ESM file with `@ag-ui/client` and `@ag-ui/core` **inlined**, minified, importing its chunks from `agents-web-components.chunks/` beside it; it reads AG-UI over SSE only | With no build step: copy the file set ([below](#the-vendored-file-set)) and load it with one `<script type="module">`. |
| `@artooi/agents-web-components/root/bundle` | The package root as a vendored file: `<ag-ui-agents>` and `defineAgents`, the DOM driver, the tool keys, `createChatSurfaceTools`, `BAR_HEIGHT_EVENT` and every other root export. It shares the chunk folder with `/bundle`, so the two are one module instance | Beside `/bundle`, when the page uses a root export. |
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
  splitting: true,
  outdir: "dist",
  plugins: [zodNamespaceImport, protoStub],
});
```

`splitting: true` keeps the features the chat loads on first use in chunks of their own; without
it esbuild inlines every `import()` into the one file, about 92 KB more on every page.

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

What it buys, measured on `./chat` with `defineChat()` called, as the two snippets above
build it: what a page loads, the entry and the chunks it imports statically, minified, each file
gzipped at level 9 on its own. The off-by-default features are left to load on first use. For
comparison, the vendored chat in 0.39.0 is 690,987 bytes (193,619 gzipped) by the same measure:

| Build | zod | Without the plugins | With the plugins |
| --- | --- | --- | --- |
| esbuild 0.28 | 4.6 | 1,182,482 B (282,481 gz) | 723,617 B (202,005 gz) |
| Vite 8.4 | 4.6 | 811,734 B (211,202 gz) | 712,068 B (195,483 gz) |
| esbuild 0.28 | 3.25 | 970,912 B (236,528 gz) | 681,754 B (189,471 gz) |
| Vite 8.4 | 3.25 | 768,924 B (198,616 gz) | 671,850 B (183,765 gz) |

zod reaches your install as a peer of `@ag-ui/core` and `@ag-ui/client`, which admit zod 3.25 or 4. A
fresh npm or pnpm install resolves the newest zod 4. From 0.46.0 this package needs both `@ag-ui`
packages at 1.0.4 or later, because `@ag-ui/client` 1.0.0 to 1.0.3 depends on zod 3 itself. From zod 4.2, every schema constructor calls into part of zod's JSON
Schema code, so about 18 KB of it stays whatever the bundler does. The vendored bundle replaces that
part with a stub. The package does not export the stub, because a schema of your own in the same
bundle would lose its `toJSONSchema()`.

Do not hold zod at 3 to save those bytes, as this page suggested until 0.44.0: no zod 3 has the
fix for [GHSA-mrhx-c7xc-m3w5](https://github.com/advisories/GHSA-mrhx-c7xc-m3w5), and neither has
a zod 4 below 4.6.6. If your lock still has one, remove any override that holds zod at 3 and
raise this package to 0.46.0 or later. npm then moves a zod 3 to zod 4 by itself. pnpm keeps the zod
its lock holds, and npm keeps an older zod 4, so in an app that does not depend on zod itself, move
the locked copy after the raise:

```sh
pnpm add zod@^4.6.6 && pnpm remove zod   # pnpm: the lock keeps 4.6.x
npm update zod                           # npm
```

With 0.45.0 or older the lock can hold an `@ag-ui/client` that brings zod 3 back, so move those
packages first: `pnpm update "@ag-ui/*"`, or `npm update @ag-ui/client @ag-ui/core zod`. Do not rely
on an override of `zod: ^4.6.6` in `pnpm-workspace.yaml`: pnpm does not apply it to a zod 3 that is
already locked as a peer.

Check with `pnpm why zod` or `npm ls zod`, now and after each raise of this package: every line
should read 4.6.6 or later. An app that does depend on zod shares that one copy, so move its own
dependency to `^4.6.6` instead; zod 4 still ships the zod 3 API at `zod/v3`
(`import { z } from "zod/v3"`).

## The vendored file set

The `/bundle` entry inlines every dependency, so a host that can't (or won't) run a JS build,
for example a server-rendered app, copies the built files into its `static/` directory and
serves them directly, pinned to a release. For SPA hosts that already have a bundler, import the
bare package name instead so `@ag-ui/client` / `@ag-ui/core` are deduped against the rest of
your app.

The vendored build is a set of files, not one file. Copy these from the package's `dist/` into
one directory, keeping their names:

- `agents-web-components.bundle.js`, the chat;
- `agents-web-components.root.bundle.js`, if the page imports a root export (the provider, the
  DOM driver, the tool keys, `createChatSurfaceTools`, `BAR_HEIGHT_EVENT`, `VERSION`...);
- the whole `agents-web-components.chunks/` folder. The entries import their chunks by relative
  path, and the chunk names carry a content hash that changes with each release, so a re-vendor
  replaces the folder rather than adding to it.

Not every chunk loads with the page. The skill editor, the routines, the connectors and the
named agents panel are each a chunk the chat imports with `import()` the first time it opens that panel (or, for
the connectors, when an approval card's Always allow is pressed), so a chat that never opens
one never fetches it. The upload tray and the mic load when a connect finds uploads or
transcription configured, the skills menu when it finds prompt chips or slash commands on, the
chart renderer when `enableCharts()` is called, and the sub-agent progress on a run's first
delegation. The folder therefore has to stay reachable
after the page has loaded: a missing chunk leaves the chat working without that feature and
logs a warning (`<ag-ui-chat>: loading a panel failed`, or the tray, mic, skills menu, chart
renderer or sub-agent progress), and the next use tries again. A panel also says so in its place, with
**Try again**. A Content-Security-Policy that admits the entry's directory
admits its chunks, which sit under it.

The other vendored files (`agents-web-components.threads.bundle.js` and the rest in the table
above) are each one file, as before.

```html
<script type="module">
  import { defineChat } from "/static/vendor/agents-web-components.bundle.js";
  import { fillField } from "/static/vendor/agents-web-components.root.bundle.js";
  defineChat();
</script>
```

Load both entries from the same directory: the two share their chunks, and through them the
module-level registries, such as the chats connected on the page. A copy of either entry loaded
from somewhere else is a second module instance.

**Django's `ManifestStaticFilesStorage`.** Both modes work once the files carry no
`sourceMappingURL` comment. The package does not ship the source maps of the vendored files,
and each file still names its map, so `collectstatic` fails on the first one it cannot find.
Strip the comment from every file in the set (`sed -e '/sourceMappingURL/d'`) when you vendor
it. With the default storage the hashed entries keep importing the chunks by their own names,
which `collectstatic` copies as well, and esbuild's chunk names already carry a content hash.
With `support_js_module_import_aggregation = True` the hashed entries import the hashed chunks
while the unhashed copies still import the unhashed ones, so load both entries through
`{% static %}`: a page that names one entry's hashed path and the other's plain path loads the
shared chunk twice, as two module instances. Loaded the same way, the chat and root entries
reach the same chunk in either mode. The panels' `import("./agents-web-components.chunks/…")`
calls behave the same way, checked on real output with Django 6.1: the default storage leaves
them naming the unhashed chunks, which `collectstatic` copies too, and the aggregation setting
rewrites them to the hashed ones.

### Types for a vendoring TypeScript host

Beside each entry the package ships a self-contained declaration file:
`dist/agents-web-components.bundle.d.ts` for the chat, `dist/agents-web-components.root.bundle.d.ts`
for the root. The `@ag-ui/core`, `@ag-ui/client`, `dompurify` and `rxjs` types they need are
inlined into them, as their code is inlined into the bundle, so a TypeScript host that vendors
needs nothing else: copy each `.d.ts` beside its `.js` and import the `.js` path.

```ts
// static/vendor/ holds the file set and the two .d.ts files
import { defineChat } from "./static/vendor/agents-web-components.bundle.js";
import { createChatSurfaceTools } from "./static/vendor/agents-web-components.root.bundle.js";

defineChat();
const chat = document.querySelector("ag-ui-chat"); // AgUiChat | null
if (chat !== null) {
  chat.routeMap = [{ id: "home", path: "/", title: "Home" }];
  chat.navigate = (path) => history.pushState(null, "", path);
  const tools = createChatSurfaceTools(chat);
}
```

No `node_modules` and no `@types` package are involved; `pnpm build` type-checks exactly
this kind of host (`scripts/bundle-types.mjs`) and fails if either file ever reaches for a
package. A host with no TypeScript (templates only) copies no `.d.ts`.

Take the types from one source. A project that compiles both these files and the npm package's
types gets TS2717 on `HTMLElementTagNameMap`, since each declares the tags with classes of its
own, unless `skipLibCheck` is set.

The chat's file types the `ag-ui-chat` tag and the root's types `ag-ui-agents`. The other
vendored entries have no self-contained declaration file, and neither has the JSX typing below.

## TypeScript

### The elements by their tag

Importing an entry tells TypeScript the class behind its tag, so `querySelector`,
`createElement` and `closest` need no cast:

```ts
import { defineChat } from "@artooi/agents-web-components/chat";

defineChat();
const chat = document.querySelector("ag-ui-chat"); // AgUiChat | null
```

Each entry types the tags of the classes its own types mention. `./answer` types
`ag-ui-answer` alone. Every other entry also types `ag-ui-chat` and `ag-ui-agents`, since its
element binds to a chat. A typed tag is not a defined element: call the entry's `define...()`
for that.

If your project declared a tag itself, in `interface HTMLElementTagNameMap`, there are two cases:

- It names the class from this package: nothing changes, and you can delete it.
- It names any other type: the compiler reports TS2717, "Subsequent property declarations must
  have the same type". Delete that one line.

With or without such a declaration, a type of your own for a looked-up element has to agree with
the class. An annotation that disagrees is a TS2322 error and a cast can be a TS2352 error, as
with a hand-written interface whose `routeMap` is mutable. Use the package's class, or go through
`unknown`.

### The elements in JSX

`./jsx` types all eleven elements as JSX tags, with their attributes and events. It has no
JavaScript, and it needs `@types/react`, which no other entry does. Import it once, anywhere in
the project:

```tsx
import type {} from "@artooi/agents-web-components/jsx";

export const Assistant = () => (
  <ag-ui-chat
    endpoint="/agent/"
    placement="side"
    data-poll-runs
    onag-ui-run-finished={(event) => console.log(event.detail)}
  />
);
```

In `tsconfig.json`, `"types": ["@artooi/agents-web-components/jsx"]` does the same.

**It describes React 19.** React 17 and 18 write every prop as a string attribute and never
call an `onag-ui-...` handler, so the types would promise what does not happen. There, use the
hook in [React 17 and 18](authentication.md#react-17-and-18-events-activity-renderers-and-styles).
The `@types/react` peer is optional and accepts any version, so the package installs beside an
older React.

**If you declared the tags yourself**, in `React.JSX.IntrinsicElements`, your declaration keeps
working until you import `./jsx`. Then each tag declared twice is a TS2717 error: delete yours.

**Events** are `on` followed by the event's exact name: `ag-ui-submit` is `onag-ui-submit`. The
handler gets the browser's `CustomEvent`, with `detail` typed.

**Booleans** are typed by what React 19 writes, which is the bare attribute for `true`. For
`false` it writes `"false"` on a `data-` name in the browser and leaves it out of a server render:

| Kind | Example | Takes |
| --- | --- | --- |
| On when present | `data-poll-runs` | `true`. To turn it off, pass `undefined`: `data-poll-runs={polls ? true : undefined}` |
| Off when `"false"` | `data-prompt-chips` | `true` or `false` |
| On by default | `data-launcher-drag` | The strings `"true"` and `"false"`, because a server render drops the boolean |
| Also a property | `collapsed` | `true` or `false` |

**What is not typed**

- **Properties**, such as `routeMap`, `getHeaders` and `strings`. React sets a property only when
  the element is already defined as React creates it. Before that, an object becomes the
  attribute `"[object Object]"` and a function is dropped, and hydration after a server render
  never sets them. Set them through a `ref`, which is typed as the element's class, or build the
  element by hand, as [the hook for React 17 and 18](authentication.md#react-17-and-18-events-activity-renderers-and-styles)
  does.
- **`anchor`** on `<ag-ui-chat>`. The attribute is a selector and the property an element, and
  React would give the selector to the property. Call `setAttribute("anchor", ...)` from a `ref`.
- **Attributes the element writes itself**, such as `data-running`.

One limit to know: TypeScript accepts any JSX attribute with a hyphen in its name, so a misspelt
`data-poll-run` is not an error. A wrong value on a name spelt right is.
