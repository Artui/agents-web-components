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
