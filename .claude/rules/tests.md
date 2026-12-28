---
paths:
  - "tests/**"
  - "vitest.config.ts"
  - ".github/workflows/**"
---

# Tests

Two Vitest projects share one coverage report: `happy-dom` runs most of the suite, `chromium`
(Playwright) runs `tests/browser/`.

- **Sanitisation is asserted in Chromium only.** Under happy-dom DOMPurify returns an `<img>` with
  its `onerror`, and a `<script>`, unchanged, so a green run there proves nothing. The cause is
  happy-dom's `nodeName` ([happy-dom#2182](https://github.com/capricorn86/happy-dom/issues/2182)),
  and DOMPurify supports jsdom only. Do not move `tests/browser/` to happy-dom for speed. A
  version pin of DOMPurify is no substitute.
- Layout and computed style are asserted in Chromium too: happy-dom lays nothing out.
- **Every workflow that runs `pnpm test` installs Chromium first** (`playwright install`),
  `release.yml` included. Without it the release's own test run fails.
- **The fake agent cannot see the wire.** `tests/helpers/fake_agent.ts` calls the subscriber
  directly, past the step where `@ag-ui/client` strips every key its schemas do not declare. What
  the client sends, or which keys arrive, is tested over the real `HttpAgent` with `fetch` stubbed,
  as in `over the real HttpAgent` in `tests/agui_client.test.ts`.
- **The component writes to `localStorage` on purpose.** Both projects clear both stores before each
  test in a setup file. A test that seeds a store does it in the test.
- Restructure the code instead of excluding a line from coverage.
- **CI runs the tests in three shards** and judges them on the merged report: `vitest --merge-reports
  <dir> --coverage` over each shard's `--reporter=blob` file. `scripts/merge-line-ends.mjs` is what
  makes that verdict the full run's. A blob holds absolute paths, so it merges only in a checkout at
  the same path.
