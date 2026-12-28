# Building and compatibility

## Building the bundle

The build is driven by [esbuild](https://github.com/Artui/agents-web-components/blob/main/esbuild.config.mjs) plus `tsc` for type declarations:

```bash
make build      # node esbuild.config.mjs && tsc -p tsconfig.build.json
```

This produces, into `dist/`:

- `index.js` — the ESM library build; `@ag-ui/*` are left **external** so npm consumers dedupe
  them.
- `agents-web-components.bundle.js` — the **vendored** chat, minified and suitable for
  direct `<script type="module">` embedding, with the runtime dependencies it needs inlined, and
  `agents-web-components.root.bundle.js`, the package root, beside it. One split build writes
  both, with the chunks they import under `agents-web-components.chunks/`; a host vendors the
  set ([The vendored file set](install.md#the-vendored-file-set)). The size budget
  (`BUNDLE_BUDGET`) weighs each entry with every chunk it imports statically; a chunk only
  `import()` reaches (the panels, the upload tray, the mic, the sub-agent progress, the chart
  renderer and the skills menu, which the chat loads on first use) is held to its own ceiling, one chunk at a time. It
  reads AG-UI over SSE only: a response typed `application/vnd.ag-ui.event+proto` fails the run
  with "this bundle reads AG-UI over SSE only". The npm library build is unaffected. The two
  plugins that keep it small (`build-plugins/esbuild.mjs`) are exported for a host's own
  bundler: see [Bundling the npm package](install.md#bundling-the-npm-package).
- `index.d.ts` (+ source maps) — type declarations; emitted `.js` import specifiers are preserved
  so consumers resolve types without extra flags.
- `conformance.js` and `agui-conformance.js` — the [conformance kit](contract/conformance.md),
  built for Node 22 from one shared chunk with its validator inlined: the
  `@artooi/agents-web-components/conformance` entry (`validateBody`, `probe`) and the
  `agui-conformance` command (the package's `bin`).

There is **no CSS file to load**. The styles are string constants adopted into
the shadow root at construction, so they ship inside the JS and cannot leak into
the host page. Restyle through the [CSS custom properties](theming.md#theming-density-and-placement) and the
`part` attributes, not a stylesheet override.

Other workflow targets (all identical in name to the sibling Python packages):

| Target | What it does |
| --- | --- |
| `make test` | Vitest with a 100% line + branch + function + statement coverage gate. |
| `make lint` | Biome, the file layout (`scripts/check-structure.mjs`), `tsc --noEmit`, the exported types (`scripts/check-annotations.mjs`) and the contract schemas. |
| `make format` | `biome format --write .`. |
| `make demo` | Install, build, then serve the demo (`demo/app/`, one page per feature) on port 5173 via `demo/mock-server.mjs`. |
| `make demo-pages` | Build the demo as static files in `build/pages-demo`, as it is hosted. |
| `make demo-pages-check` | Build it, then run its checks and every scenario in headless Chromium. `SHARD=1/3` runs the first of three parts of the scenarios. |

### The hosted demo

Each release publishes the demo at [`demo/`](https://artui.github.io/agents-web-components/demo/) of this
site. GitHub Pages runs no server, so `scripts/build-pages-demo.mjs` bundles `demo/mock-server.mjs` into
a service worker and points the pages' root paths at the demo's own. The pages and the server are
the ones `make demo` runs. It differs in three ways:

- The server's state is the worker's memory: it is each visitor's own, and is lost when a new
  release replaces the worker or the browser stops an idle one, as it does some time after the
  last demo page closes.
- There is no second origin, so the Connectors scenario leaves out the views that need the
  sandbox proxy, as it does from any address but `localhost` and `127.0.0.1`.
- A browser that blocks service workers, as some private windows do, shows a notice instead.

## Compatibility

| Component | Floor | Tested |
| --- | --- | --- |
| Node (tooling, tests and the conformance kit) | 22 | 22, 24 |
| Browsers (runtime target) | Chrome 123, Firefox 120, Safari 17.5 | Chromium |
| `@ag-ui/client`, `@ag-ui/core` | 1.0 | 1.0 |
| A conforming server's profile (django-ag-ui) | see the [django-ag-ui profile](contract/django-ag-ui-profile.md) | — |

The shipped artefact targets evergreen browsers (Shadow DOM, Custom Elements v1, ES2022). The
browser floor is set by `light-dark()`, which every theme declares its colours with: below Chrome
123, Firefox 120 or Safari 17.5 those colours do not resolve. The element never runs in Node: Node runs
the build, the tests and the conformance kit, which needs Node 22 or later (`engines`).

The server floor is a wire contract rather than a dependency. A tool call's outcome and a user
message's attachment refs travel in `metadata`, since `@ag-ui/client` 1.0 strips every key its
schemas do not declare. Against an older server the chat still runs, but the agent is never
told about an attached file and a failed or declined server-side tool call settles as done. A
server that serves a [capabilities document](agents.md#a-lone-chats-capabilities-document) says
which it reads: `contractVersion` promises `metadata.outcome`, and naming `attachments` promises
`metadata.attachments`. With `data-capabilities-url` set, a document that leaves `attachments` out,
or is missing, hides the attach control rather than letting a file go unread.
