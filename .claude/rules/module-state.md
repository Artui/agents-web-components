---
paths:
  - "src/core/chat_registry.ts"
  - "src/core/storage_scope.ts"
  - "src/dom/ring_color.ts"
  - "src/ui/transcript/render_markdown.ts"
  - "scripts/check-structure.mjs"
---

# Module state

State lives on the element's instance: two chats on one page must not affect each other. A cache, a
memo or a warned-once flag at module scope breaks that, and so does a mutable `static` field.
`scripts/check-structure.mjs` refuses module state outside the three names it lists.

Two are registries of live elements:

- `CLAIMED_NAMESPACES` in `src/core/storage_scope.ts`: the storage namespaces connected elements
  hold. Without it two chats with no `id` on one endpoint share their threads and messages.
- `CONNECTED_CHATS` in `src/core/chat_registry.ts`: the connected chats, oldest first. The highlight
  ring is drawn in the host's page and takes the latest chat's colour, through
  `ChatRegistration.latest()` in `src/dom/ring_color.ts`, its only outside reader.

A new one has to meet all three conditions, and is not justified by these two:

1. Its subject is the relation between live instances, which no instance can answer alone.
2. It holds only what live instances hold: each element adds itself on connect and removes itself on
   disconnect.
3. One path writes it and one path releases it.

A property on `document` is open to the host page, and a query for other chats misses one inside
another shadow root, so neither replaces a registry.

The third is `memo` in `src/ui/transcript/render_markdown.ts`, the configured DOMPurify. It holds
nothing about an element and nothing writes it after it is built. It is built on first render
because an instance made without a DOM has no `addHook`, which would make a server-side import throw.

The registries need one module instance per page. The library build has `splitting: true` for that,
and `tests/browser/library_entries.browser.test.ts` fails without it.
