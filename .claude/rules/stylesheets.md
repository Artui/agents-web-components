---
paths:
  - "src/**/*_styles.ts"
  - "src/ui/styles.ts"
---

# Stylesheets

The shadow styles are template literals, one `*_styles.ts` per concern, joined by
`src/ui/styles.ts`.

- **A backtick or `${` in a CSS comment ends the string.** `tsc` then reports errors far from the
  edit, and unrelated tests fail. `node scripts/check-structure.mjs` names the file. Write CSS
  comments in plain prose.
- **The list in `src/ui/styles.ts` is in cascade order.** Rules of equal specificity resolve by
  which comes later, and several modules restate a state another set at rest. Reordering the list,
  or moving a rule between modules, needs a Chromium test that pins the computed value.
- A few small rules sit in a neighbouring concern's module, because the split into modules moved
  no rule. That is why they are there; it is not a place for new ones.
- Public `--ag-ui-*` tokens are read into private `--_*` aliases in `src/ui/shell/token_styles.ts`.
  Its block comment holds the two invariants.
- A state rule has to outweigh the `:host(...)` rule that set the resting value, and a class with a
  `display` of its own needs its own `[hidden]` rule. Assert the computed value in Chromium.
