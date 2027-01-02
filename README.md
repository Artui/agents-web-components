# @artooi/agents-web-components

[![CI](https://github.com/Artui/agents-web-components/actions/workflows/tests.yml/badge.svg)](https://github.com/Artui/agents-web-components/actions/workflows/tests.yml)
[![npm](https://img.shields.io/npm/v/%40artooi%2Fagents-web-components)](https://www.npmjs.com/package/@artooi/agents-web-components)
[![Docs](https://img.shields.io/badge/docs-artui.github.io-blue)](https://artui.github.io/agents-web-components/)
[![License](https://img.shields.io/npm/l/%40artooi%2Fagents-web-components)](https://github.com/Artui/agents-web-components/blob/main/LICENSE)

A chat panel for your AI agent, as one HTML tag.

```html
<ag-ui-chat endpoint="/agent/"></ag-ui-chat>
```

It works in React, Vue, Svelte, Angular or a page with no framework, and talks to any server
that speaks the open [AG-UI](https://docs.ag-ui.com) protocol. The agent can call functions you
register in the page, and the panel asks the user before a destructive one runs.

![The agent fills in an article form on the page, then asks for confirmation before saving it](https://raw.githubusercontent.com/Artui/agents-web-components/main/docs/images/fill-and-save.gif)

**[Try the live demo](https://artui.github.io/agents-web-components/demo/)** (a scripted agent, running in your browser) ·
**[Documentation](https://artui.github.io/agents-web-components/)**

## Install

```bash
npm install @artooi/agents-web-components
```

Bundle it yourself from the bare entries, or vendor the self-contained
`@artooi/agents-web-components/bundle` file set with no build step (the chat, and the root
exports from `/root/bundle` beside it). The entries and the vendored file set are in [Install](https://artui.github.io/agents-web-components/install/).

## Quick start

```html
<script type="module">
  import { X_DESTRUCTIVE_KEY, clickElement } from "@artooi/agents-web-components";
  import { defineChat } from "@artooi/agents-web-components/chat";

  // Register <ag-ui-chat>. An explicit call: importing the package defines nothing.
  defineChat();

  const chat = document.querySelector("ag-ui-chat");
  chat.registerTool({
    name: "save_article",
    description: "Save the article. Destructive, asks for confirmation.",
    parameters: { type: "object", properties: {}, [X_DESTRUCTIVE_KEY]: true },
    handler: async () => {
      await clickElement(document.getElementById("save"));
      return "saved";
    },
  });
</script>

<ag-ui-chat endpoint="/agent/" title-text="Assistant"></ag-ui-chat>
```

> [!IMPORTANT]
> **If nothing appears, check that `defineChat()` ran.** Forgetting it looks
> like nothing at all. `<ag-ui-chat>` is then an *unknown element*, which every
> browser renders as an inline 0x0 box, in flow, with no console warning and no
> error, so the page looks finished and the chat is simply absent.
>
> `customElements.get("ag-ui-chat")` in a console answers it in one line.
> `undefined` means the call did not run.

The full walkthrough, with headers, attributes and sending from your own UI, is the
[Quickstart](https://artui.github.io/agents-web-components/quickstart/). A cross-origin API needs
[Authenticating requests](https://artui.github.io/agents-web-components/authentication/).

## The elements

- **`<ag-ui-chat>`** (`./chat`): the chat panel, its transcript, composer, tools and
  inline confirmation. [Core concepts](https://artui.github.io/agents-web-components/concepts/).
- **`<ag-ui-threads>`** (`./threads`): a chat's conversation list, as rows or pills in
  your own chrome. [The conversation list](https://artui.github.io/agents-web-components/threads/).
- **`<ag-ui-agents>`** (root entry): a headless provider that puts one chat in front of
  several agents. [Agents](https://artui.github.io/agents-web-components/agents/#several-agents-under-one-provider).
- **`<ag-ui-inbox>`** (`./inbox`): what waits on the user across agents, as a navbar
  badge or a list. [The inbox](https://artui.github.io/agents-web-components/agents/#what-needs-the-user-across-agents).
- **`<ag-ui-routines>`** (`./routines`): the routines editor on a page, rail or dialog of its
  own, with pluggable time and timezone fields. [The editors](https://artui.github.io/agents-web-components/editors/#the-routines-element).
- **`<ag-ui-skills>`** (`./skills`): the stored-skill editor as an element of its own.
  [The editors](https://artui.github.io/agents-web-components/editors/#the-skills-element). `data-editors="external"` on the chat
  hands its editor buttons to these two elements.
- **`<ag-ui-connectors>`** (`./connectors`): the user's MCP connectors, with sign-in and each
  tool's Ask or Always allow, and the team's connectors read only with Connect or Sign out; the
  chat opens the same panel. [Connectors](https://artui.github.io/agents-web-components/connectors/).
- **`<ag-ui-named-agents>`** (`./named-agents`): the agents people made and ask by name; the chat opens the same panel.
  [Named agents](https://artui.github.io/agents-web-components/named-agents/).
- **`<ag-ui-answer>`** (`./answer`): a one-click answer about one subject, from an answers mount
  on a conforming server. [One-click answers](https://artui.github.io/agents-web-components/answer/).
- **`<ag-ui-widget>`** (`./widget`): one saved widget, drawn by its id with no chat on the page and
  kept current. [Saved widgets](https://artui.github.io/agents-web-components/widget/).
- **`<ag-ui-widgets>`** (`./widget`): the widgets a viewer pinned, or all they may see.
  [A list of widgets](https://artui.github.io/agents-web-components/widget/#a-list-of-widgets).

## Topics

- [TypeScript and JSX](https://artui.github.io/agents-web-components/install/#typescript): each tag typed for `querySelector`, and for React 19 through `./jsx`.
- [Authenticating requests](https://artui.github.io/agents-web-components/authentication/): headers (a sync or async `getHeaders`), cookies, trusted origins.
- [Core concepts](https://artui.github.io/agents-web-components/concepts/): the run loop, stopping, tools, confirmation, DOM drivers.
- [Header, collapse and resizing](https://artui.github.io/agents-web-components/header-and-panel/): the header, launcher, bottom bar, resizing.
- [Welcoming a new person](https://artui.github.io/agents-web-components/welcome/): what the agent does, in the empty chat.
- [Messages](https://artui.github.io/agents-web-components/messages/): markdown, follow-ups, timestamps, message actions, quoting.
- [Tool calls and sub-agents](https://artui.github.io/agents-web-components/tool-calls/): display modes, delegation, editing a gated call.
- [What the server draws](https://artui.github.io/agents-web-components/server-pushed-ui/): charts, custom renderers, A2UI, MCP Apps.
- [Skills and run notices](https://artui.github.io/agents-web-components/skills/): prompt chips, the slash palette, the skill editor, skills a person may use and not change, routines and their time fields.
- [Mentions](https://artui.github.io/agents-web-components/mentions/): `@` and `#` in the composer, choosing from what your server finds.
- [The editors on a page of their own](https://artui.github.io/agents-web-components/editors/): `<ag-ui-routines>`, `<ag-ui-skills>`, binding, requests, `ag-ui-open-editor`.
- [File uploads](https://artui.github.io/agents-web-components/uploads/): attachments and pasting.
- [Host seams](https://artui.github.io/agents-web-components/host-seams/): the SPA route map, page state, the page-map walker, the place chip, the saved widget a chat is about.
- [Durability and resuming](https://artui.github.io/agents-web-components/durability/): surviving full page reloads, resuming a run.
- [Theming, density and placement](https://artui.github.io/agents-web-components/theming/): themes, tokens, parts, slots, placement.
- [Internationalization](https://artui.github.io/agents-web-components/i18n/): the UI strings table.
- [Public API surface](https://artui.github.io/agents-web-components/api/): every export, by area.
- [The conformance kit](https://artui.github.io/agents-web-components/contract/conformance/): `npx -p @artooi/agents-web-components agui-conformance` checks a server's answers against the contract.
- [Building and compatibility](https://artui.github.io/agents-web-components/building/): the build outputs and the supported versions.
- [Moving from `@artooi/ag-ui-web-component`](https://artui.github.io/agents-web-components/migration/).

## Development

`make init`, `make test` (100% coverage gate), `make lint`, `make build`, `make demo`
(every feature in a scenario on port 5173) and `make docs` (the site, strict).
[CHANGELOG](CHANGELOG.md).

## License

[MIT](LICENSE) © Artur Veres
