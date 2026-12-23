# @artooi/agents-web-components

`<ag-ui-chat>` and the elements beside it: framework-free Web Components over the
[AG-UI](https://docs.ag-ui.com) protocol, on `@ag-ui/client`. A host registers its own client-side
tools; nothing about Django, an admin or any one server belongs here.

## Commands

- What CI checks, except Node 24, the scan of the history for secrets and the hosted demo:
  `make lint format-check check-contract build test docs && SKIP=gitleaks pre-commit run --all-files`
- One test file: `pnpm exec vitest run --project happy-dom tests/focus_when_free.test.ts`, or
  `--project chromium` for one in `tests/browser/`. Without `--coverage` the 100% gate is off.
- `make demo` serves the demo on port 5173 from a clean checkout. `make demo-pages-check` builds it as
  it is hosted and runs every scenario.

Style, imports, file layout and annotations are checks: `biome.json`, `scripts/check-structure.mjs`,
`scripts/check-annotations.mjs` and `.pre-commit-config.yaml`. Their messages say what to do.

## Where code goes

- `src/` is grouped by concern: `core/` (the element, the client, the stores), `ui/` (what the chat
  draws), `dom/` (driving the host's page), `tools/`, `skills/`, and one directory per element or
  entry beside them.
- **Name a directory for what the code does, not for what its exports are.** `ui/interrupts/` holds
  the approval, confirmation and question cards because each pauses a run to ask the person
  something. The tool call card reports work, so it is in `ui/progress/`.
- A group's root holds only what the whole group uses, as `ui/ui_strings.ts` does. It is not a place
  for what has no home yet.
- Constants a host or several modules read are in `src/constants.ts`.
- A test is named for the symbol it tests, so that moving a module does not move its test.
- Data that crosses a module boundary is a `readonly` interface or an `as const` object.
- `import()` is only for a part that is off by default, so that a chat without it never fetches it.

## Decisions that look like mistakes

- **`scripts/check-structure.mjs` lists 17 files with several exports.** They wait to be split. Do
  not add to the list or raise a count.
- **Whether a tool needs confirmation is in its JSON Schema** (`x-destructive`, `x-confirm`), sent to
  the server as it is, or in the host's `confirmPredicate`. Do not add a second channel.
- **An attachment and a tool call's outcome travel in `metadata`**, because `@ag-ui/client` strips
  every key its schemas do not declare. Readers fall back to the top level for history stored before
  that.
- **A preference that outlives the tab goes through `StorageScope`** in `core/storage_scope.ts`. A
  browser can refuse `localStorage` while it allows `sessionStorage`, so each write goes to both and a
  refusal is caught.
- **`light-dark()` has no fallback.** It sets the browser floor: Chrome 123, Firefox 120, Safari 17.5.
  `docs/building.md` states it for hosts.
- **A model's or a tool's output is hostile input.** Markdown goes through
  `ui/transcript/render_markdown.ts`, and a model's file through `ui/model_files/model_file.ts`, which
  draws only image types that cannot run a script. Do not write a second path.

## With each feature

- **A place in the demo**: a row in `demo/app/scenarios.js`, its controls in `demo/app/index.html` and,
  if it needs one, a branch in `demo/mock-server.mjs`. If it cannot be shown, the PR says why.
  The hosted demo runs the mock server in a service worker, so a new `node:` import there needs a shim
  in `demo/pages/node-shims.mjs`, and a path it sends the page starts with its `DEMO_BASE`.
- **A section in `docs/`**, on the page for its topic. The README gets one line for a new element or
  topic, never a section.
- **A CHANGELOG entry under `[Unreleased]`** that says whether a host has to opt in. Consumers adopt
  a release by reading that line.
- After a change to a contract schema in `docs/contract/`, `make check-contract` says whether it needs
  a higher `contractVersion`.

## Releasing

- A merge to `main` publishes only when the version in `src/version.ts` has no tag yet. A release is a
  PR from `release/X.Y.Z` whose last commit is `make release-bump VERSION=X.Y.Z`, which needs a clean
  tree.
- If a step of the release fails, re-run the job. Never push the tag by hand: it stands for a finished
  publish, so the re-run would publish nothing.
- npm trusts the workflow file `release.yml` and the environment `npm` by name. Renaming either breaks
  the next release, and no check here fails first.
