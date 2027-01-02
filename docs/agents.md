# Agents and the inbox

## Several agents under one provider

A host that serves more than one agent (a server that publishes an agents directory) can put one
chat in front of all of them. `<ag-ui-agents>` is a headless provider: it draws nothing, reads the
directory of agents and keeps the inbox of every agent's threads fresh, and mounts its chat on one
agent at a time.

```html
<ag-ui-agents id="home" data-agents-url="/agents-home/agents/"
              data-inbox-url="/agents-home/inbox/" data-inbox-transport="stream"
              style="display: contents">
  <ag-ui-threads></ag-ui-threads>
  <ag-ui-chat></ag-ui-chat>
</ag-ui-agents>

<script type="module">
  import { defineAgents } from "@artooi/agents-web-components";
  import { defineChat } from "@artooi/agents-web-components/chat";
  import { defineThreads } from "@artooi/agents-web-components/threads";
  defineAgents();
  defineChat();
  defineThreads();
</script>
```

- **The directory.** `data-agents-url` answers `{ agents: [...] }`, each entry an `id`, `name`,
  `description`, `endpoint` and one URL per route its mount serves (`null` for one it does not),
  and, from a server that declares them, its `capabilities`. It is read on connect and by
  **`refresh()`**, which reads the inbox again too, with the last ETag, and listed in **`agents`**
  *(read-only)* and **`ag-ui-agents-change`** (`AGENTS_CHANGE_EVENT`, detail `{ agents }`).
- **Its chat** is the first `<ag-ui-chat>` inside it, or the element set as **`chat`**.
- **A chat moved between providers** is mounted on the agent of the provider it is moved into, back to
  the first one included, unless it is on that agent already. The move itself ends a run in flight. A
  provider that borrows another's chat through `chat` keeps it on its own agent until `chat` is
  set to something else; then the provider that is on the page and still has the chat
  mounts it again, which ends a run in flight too. Each of these mounts fires `ag-ui-agent-change` on the provider that made
  it. Before you take such a provider off the page, set its `chat` to `null`: removal alone gives the chat back
  only at a later event, such as the next listing. A chat that no provider has mounted yet, added after the directory was listed, is mounted by
  the next switch or listing. One provider inside another is not supported, since which agent the
  chat talks to then depends on how it got there.
- **Switching agents is a remount.** The chat is mounted on the entry **`agent`** names (the
  first entry without it): taken out of the document, given the entry's `endpoint`,
  `data-tools-url`, `data-threads-url`, `data-runs-url`, `data-skills-url`,
  `data-skill-editor-url`, `data-routines-url`, `data-attachments-url`,
  `data-transcribe-url` and `data-capabilities-url` (removed where the entry has `null` or no such
  key), `data-connectors-url`, `data-named-agents-url`, `data-widgets-url` and `data-mentions-url` (removed at `null`,
  [left as they are](#urls-an-older-server-does-not-send) without the key), and put back where it
  was. That is how a chat applies its
  [connect-time attributes](quickstart.md#when-each-attribute-is-read), so no warning is raised, and like any
  remount it cancels a run in flight. Setting `agent` (attribute or property) switches;
  **`ag-ui-agent-change`** (`AGENT_CHANGE_EVENT`, detail `{ agent }`) fires each time. The
  getter answers the id of the entry the chat is on.
  A page may set `agent` and call the chat's
  [`chatAbout()`](host-seams.md#what-the-chat-is-about-a-saved-widget) in the same task, once the
  directory is listed (`ag-ui-agents-change` has fired, or `agents` is not empty): the widget is for the
  conversation the switch opens. Before the listing the switch waits for it, and the widget, given to the
  conversation on screen, goes when the switch arrives.
- **What the agent declares.** **`getCapabilities()`** resolves the mounted entry's
  `capabilities`, AG-UI's `AgentCapabilities` as `AbstractAgent.getCapabilities()` answers it,
  or `undefined` before a listing and for an entry from a server that predates them. A host can
  hide a control the agent lacks, reading it on `ag-ui-agent-change` and again on
  `ag-ui-agents-change` (a re-listing can change it without a switch). An undeclared key is
  absent, never `false`: hide on a declaration (`humanInTheLoop` missing from a declared set,
  `reasoning.supported === false`), never on `undefined`. Declarations are informative; the
  chat draws whatever the stream sends.
- **Each agent keeps its own conversations.** The chat's built-in store is replaced by one under
  the entry's id (`agent:<id>`, plus `#<user-key>` when one is set), so each agent has its own
  thread pointer, history and messages, and coming back to an agent restores where it was. A
  store of your own kind, a `RemoteConversationStore` you made included, is left alone and keeps
  its own keying, across every switch, even one to an entry whose `threads_url` wraps it in the
  chat's remote; the layout preferences stay on the chat's own `id`. Two chats on one entry on
  the same page (two providers listing it) are kept apart as two chats on one namespace are: the
  second gets a throwaway namespace and a console warning.
- **The inbox.** `data-inbox-url` answers `{ threads: [...] }` in the `threads/` shape, every
  row with its `agent_id`. It is watched while connected, by ETag polling every five seconds or,
  when `data-inbox-transport` is `stream`, by the server's event stream (polled when the server
  answers with JSON). Each change is in **`inbox`** *(read-only)* and
  **`ag-ui-inbox-change`** (`INBOX_CHANGE_EVENT`, detail `{ threads }`), each row a `ThreadMeta`
  with `agentId`. The event also fires, with the same rows, when an inbox that could not be read can
  be again. Another `data-inbox-url` is another inbox: the rows of the last one go at once.
  **`openThread(agentId, threadId)`** mounts the chat on that agent and opens the
  thread; for an agent the directory does not list (yet), it opens nothing.
- **When something cannot be read.** **`ag-ui-agents-error`** (`AGENTS_ERROR_EVENT`, bubbling and
  composed, detail `{ during, status }`) says that the directory (`during: "directory"`) or the
  inbox (`"inbox"`) could not be. `status` is the HTTP status, a `200` whose body is not JSON
  included, or `0` when no answer came. The directory is read only when asked, so it fires for each
  read that fails: call `refresh()` to try again. The inbox goes on being asked for, so there it
  fires once for an outage and again when the status changes. **`inboxState`** *(read-only)* is
  `off` with no `data-inbox-url`, `loading` until the inbox is first read, `read`, or `failed` while
  the last read did, `inbox` keeping the rows it had. A stream (`data-inbox-transport="stream"`) that
  is refused, cannot be reached, sends what cannot be read or is cut before its first list counts as
  a read that failed, and is tried again every five seconds. After a
  failure it asks for the whole list, so the first frame brings the state back to `read`. A
  `refresh()` that cannot read the inbox while its stream is open reopens the stream at once for the
  same reason. A stream the server ends, or a proxy cuts after a list came, is reopened after five
  seconds, and is a failure only if it cannot be.
- **A child session on another agent opens through the provider.** The provider listens to its
  chat's cancelable [`ag-ui-open-thread`](tool-calls.md#child-sessions). When `detail.agentId` names a listed
  entry other than the one mounted, it calls `preventDefault()` and `openThread(agentId,
  threadId)`, so a child link or the parent breadcrumb switches agent and shows the thread. The
  same agent, an agent the directory does not list and a `null` `agentId` are left alone, and the
  chat opens the thread in place; so is a request a listener on the chat prevented first. The
  `agentId` is the directory entry's `id`: a child-session receipt's `agent_id`, or a parent's
  `scope`.
- **Requests** carry **`headers`**, **`getHeaders()`** (winning per key) and the
  **`credentials`** attribute, as on the chat. They are the provider's own; the chat keeps its
  own for its requests. **`request(url, init?)`** is the public `fetch` that sends them, the one
  an `<ag-ui-routines>` or `<ag-ui-skills>` under the provider calls; `init.headers` win per key
  and `init.credentials` wins over the attribute. **`data-retry-unauthorized`**
  (`retryUnauthorized`) sends a directory or inbox read, or a `GET` through `request()`, once
  more after a `401`, as on the chat; see
  [Retrying a 401 once](authentication.md#retrying-a-401-once).

The provider is exported from the root entry (and so from `/bundle`) with `defineAgents`, which
throws naming the tag when another class holds it. A lone `<ag-ui-chat>` needs none of this and
works as it always has. Runs and reattach stay in the chat. The element is an ordinary inline
element, so give it `display: contents` when it should not affect layout.

### URLs an older server does not send

A server may be older than four keys of a directory entry: `connectors_url`, which fills the chat's
`data-connectors-url`, `widgets_url`, which fills `data-widgets-url`, `mentions_url`, which
fills `data-mentions-url`, and `named_agents_url`, which fills `data-named-agents-url`. An entry without one of them does not say the agent lacks the route, so
the chat's attribute stays:

| The entry has | The chat's attribute |
| --- | --- |
| a URL | is set to it, over one the page wrote |
| `null`, or a blank address, which reads as `null` does | no longer names an address: this agent serves no such route |
| no such key | is left as it is |

- **Save follows the agent.** With [`registerA2ui`](server-pushed-ui.md#saving-a-surface-as-a-widget)
  on the chat, an agent whose entry has a `widgets_url` offers to save each surface it draws, and
  one at `null` offers nothing. An entry with a `capabilities_url` too offers it only where that
  document names `widgets` in its `surfaces`.
- **The Agents panel follows the agent.** An entry with a `named_agents_url` turns the
  [Agents panel](named-agents.md) on, with nothing set on the page, and it lists the named agents that run on that
  entry. To leave its row out, set `data-hidden-controls="named-agents"` on the chat.
- **On an older server, set the attribute yourself.** No entry has the key, so a
  `data-widgets-url`, `data-connectors-url`, `data-mentions-url` or `data-named-agents-url` the page writes on the chat
  stays through every switch.
- **A directory that mixes the two carries a URL over.** After a switch from an entry with the key
  to one without it, the chat keeps the first agent's URL, so Save there asks the first agent's
  server, and the page's own value does not come back. A server normally sends the key in every
  entry or in none; if you compose a directory from several, write `null` in the entries that lack
  it.

## A lone chat's capabilities document

A chat with no provider learns what its server serves from a capabilities document, the same
object a directory entry carries as `capabilities` plus three keys of the server contract:

```html
<ag-ui-chat endpoint="/agent/" data-capabilities-url="/agent/capabilities/"
            data-threads-url="/agent/threads/" data-attachments-url="/agent/attachments/"
            data-routines-url="/agent/routines/"></ag-ui-chat>
```

```json
{"contractVersion": 1, "surfaces": ["threads", "thread-runs", "attachments"],
 "identity": {"name": "helper"}, "transport": {"streaming": true}}
```

- **`surfaces`** names the optional surfaces the server serves: `threads`, `thread-runs`, `runs`,
  `tools`, `skills`, `skill-editor`, `routines`, `attachments`, `transcribe`, `connectors`,
  `mcp-apps`, `widgets`, `mentions` and `named-agents`. Unknown names are ignored. A surface is used only when the document names it **and** its
  attribute is set: one left out sends no request and draws no control, whatever its attribute
  says. Above, routines are not named, so the chat shows no Routines button. Names only: each
  route still comes from its attribute.
- **`maxContextChars`** is optional: the most characters of client context the server shows the
  agent in one run. Only `registerA2ui` reads it, to warn once when its catalog is longer (see
  [the server's context cap](server-pushed-ui.md#the-servers-context-cap)); the chat itself does
  nothing with it.
- **`contractVersion`** is the server contract version the server conforms to, an integer from 1.
  Naming `attachments` promises the run reads `metadata.attachments`; any version promises it reads
  a tool call's `metadata.outcome`. These are the two quiet degradations of an older server (see
  [Compatibility](building.md#compatibility)). A document declaring a lower version than the chat's,
  or none, still applies its surfaces, and the chat warns once in the console.
- **Level 0.** A document that is missing, fails, is not a JSON object or has no `surfaces` list
  hides every optional surface's control and sends none of their requests: the chat runs on the
  AG-UI run POST alone, and says why once in the console. With `data-threads-url` a read that failed with anything but a `404` does more:
  [a conversation that already exists cannot be continued](#a-conversation-that-already-exists) until the
  document has been read. Otherwise nothing in the chat says that a read
  failed: the page can, and [can try again](#when-the-document-could-not-be-read). `"surfaces": []` is the same declared on
  purpose, with no warning. The attach control is hidden at level 0 even with a custom
  `uploadHandler`, because the run would not be told about the file; a custom
  `transcribeHandler` keeps the mic, since its endpoint is the host's own.
- **No attribute, no change.** Without `data-capabilities-url` every surface follows its attribute,
  as before. The document is opt-in.
- **When it is read.** One microtask after connect, through `request()`, so it carries the
  element's headers and credentials. It has ten seconds to answer, its body included, and counts as failed after
  that: a later answer is not used. Surface requests wait for it. A run waits for it only in
  [a conversation that already exists](#a-conversation-that-already-exists). Its
  answer is applied as connect-time attributes are, by taking the chat out and putting it back,
  and only when it changes what the chat uses. A run in flight is never cut short: the document
  is applied once it settles. It is read once per URL and kept across remounts. A URL set or changed after connect is
  read by the next load of a conversation that needs it, or by `getCapabilities()`;
  `retryCapabilities()`, `reload()` and `getCapabilities({ retry: true })` read it again only after a
  failed read.
- **`getCapabilities()`** resolves the document (a `CapabilitiesDocument`, every key as served),
  or `undefined` without the attribute or after a failed read, as the provider's
  `getCapabilities()` answers for a directory entry. Hide on a declaration, never on `undefined`.
  **`getCapabilities({ retry: true })`** first makes a failed read again, as
  [`retryCapabilities()`](#when-the-document-could-not-be-read) does, and where nothing was read yet
  it starts the first read.
- **Under a provider** the entry's `capabilities_url` fills `data-capabilities-url`, so a mounted
  chat reads its agent's document the same way; an entry without one leaves the chat as it was.
  The entry's `connectors_url`, `widgets_url`, `mentions_url` and `named_agents_url` fill `data-connectors-url`,
  `data-widgets-url`, `data-mentions-url` and `data-named-agents-url` likewise; see [URLs an older server does not send](#urls-an-older-server-does-not-send).
  `registerMcpApps({ url })` is a host call, not an attribute, so `mcp-apps` gates nothing here.

### When the document could not be read

A document that could not be read hides history, attachments, routines and every other optional
surface. Unless the server answered `404`, it also holds
[a conversation that already exists](#a-conversation-that-already-exists), which is all the chat itself says about it. The page hears of it as **`ag-ui-capabilities-error`**
(`CAPABILITIES_ERROR_EVENT`) and tries again with **`retryCapabilities()`**:

```js
const chat = document.querySelector("ag-ui-chat");
const banner = document.querySelector("#limited");

chat.addEventListener("ag-ui-capabilities-error", () => {
  banner.hidden = false;
});
banner.querySelector("button").addEventListener("click", async () => {
  if (await chat.retryCapabilities()) {
    banner.hidden = true;
  }
});
```

- **The event** fires on the chat once for each read that failed, a `404` and one a retry made included. It
  bubbles, is composed and cannot be cancelled. Its `detail` is `{ url, status }`: the document's
  URL, and the HTTP status, a `200` whose body is not a JSON object included, or `0` when no answer
  came within ten seconds. A document that was read but has no `surfaces` list is an answer, so it does not fire, and
  neither does a read that another URL has replaced.
- **A listener added too late** has missed it. Read the state instead: while
  `data-capabilities-url` is set, `await chat.getCapabilities()` answers `undefined` only when the
  read failed. It waits for a read in flight and does not repeat a failed one.
- **`retryCapabilities()`** reads the document again after a read that failed. Its promise never
  rejects. It resolves what `getCapabilities()` does once the read is over: the document, or
  `undefined` when it failed again, which fires the event again. Do not call it from the event
  without a pause or a press of a button: against a server that stays down that asks without end.
- **What it leaves alone.** After a read that answered it asks nothing and changes nothing. A call
  while a read is out, the first one included, shares that read. Before the chat's first read, off
  the page and without `data-capabilities-url` it asks nothing. A chat that comes back to the page
  keeps its failed read, so call it again then. If the attribute names another URL by now, that one
  is read.
- **What is kept.** The surfaces come back by a remount, as after a first read. The chat stays on
  the same conversation, drawn again from its history as after a reload of the page: under a run that
  failed, the line that the answer did not finish takes the place of the error and its Retry.
  The draft, the reader's place in the conversation and the focus are kept, that of a button you
  placed in one of the chat's slots included. The chat fires `ag-ui-thread` with the reason
  `restore` again. [Save](server-pushed-ui.md#saving-a-surface-as-a-widget) is offered under a surface the next time
  that surface is drawn.
- **A run in flight** goes on as it started: its turn is kept in the browser's own store, and the
  controls the failed read hid stay hidden until it ends. Then they come back. The promise does not
  wait for that.
- **An editor element beside the chat** shares the document. When its own
  [Try again](editors.md) fails, the chat fires the event; when that works, the chat takes up its
  surfaces too. When the page calls `retryCapabilities()`, the editor opens as the chat takes up its
  surfaces. If the chat has none to take up, because only the editor has the URL, or while a run
  holds them back, the editor keeps its line until its own button is pressed, which then sends no
  further request for the document.

### A conversation that already exists

With `data-capabilities-url` and `data-threads-url`, the document says whether the server keeps the
conversations. Until it is read, the chat has only this tab's copy, which may lack turns the server holds, and a
run posts the whole conversation for the server to store. So in a conversation that already exists nothing is
sent until the document has been read:

- **While the first read is out**, for ten seconds at most, the tab's copy is on screen and a message goes to the
  row of waiting messages. It goes out by itself, once, when the document has answered and the
  conversation has loaded. `sendMessage` and `run` wait the same way, and `retryLastTurn` resolves `false`.
- **After a failed read** the chat says that [the conversation could not be
  loaded](durability.md#a-conversation-that-could-not-be-loaded), with **Try again**, which reads the document
  first and then the conversation. What the person typed is kept, a message in the row of waiting messages
  included, which goes out once the conversation has loaded. `retryCapabilities()` and
  `getCapabilities({ retry: true })` do the same. `reload()` reads both again too, but it starts the chat over and
  clears that row, so **a page that tries again calls `retryCapabilities()`**.

A new conversation sends at once, and goes on doing so on that page. So does every conversation when the document
answers `404`, which says that the server has none, when it is read and does not name `threads`, and without
`data-threads-url`. **A server without a document has to answer `404` for it**: any other refusal, or a page
in place of JSON, is a failed read.

A store of your own tells the two apart by `isUnsent`. Under one without it, every conversation the chat opens or
comes back to counts as existing.

## An agents home

A home page for a host with several agents is three elements you already have under one
`<ag-ui-agents>` provider: what waits on the user (`<ag-ui-inbox variant="list">`), the
conversations of the agent in front (`<ag-ui-threads>`), and the chat as the page
(`<ag-ui-chat placement="page">`). There is no home element and no new attribute: copy the whole
page, or only the pieces you need, each imported from its own entry.

```html
<ag-ui-agents id="home" data-agents-url="/agents-home/agents/"
              data-inbox-url="/agents-home/inbox/" style="display: contents">
  <header><ag-ui-inbox></ag-ui-inbox></header>
  <aside>
    <ag-ui-inbox variant="list"></ag-ui-inbox>
    <ag-ui-threads></ag-ui-threads>
  </aside>
  <ag-ui-chat placement="page" data-greeting="off"></ag-ui-chat>
</ag-ui-agents>

<style>
  /* header 52px, rail 292px wide; the rail is a 220px strip under the header at 640px and below */
  header {
    position: fixed; inset: 0 0 auto 0; height: 52px;
    display: flex; justify-content: flex-end; align-items: center;
    z-index: calc(var(--ag-ui-z-index, 2147483000) + 2);
  }
  aside {
    position: fixed; inset: 52px auto 0 0; width: 292px; overflow-y: auto;
    z-index: calc(var(--ag-ui-z-index, 2147483000) + 1);
    background: #fff; box-shadow: 4px 0 20px rgb(0 0 0 / 12%);
  }
  ag-ui-chat {
    --ag-ui-inset: 52px 0 0 292px;
    --ag-ui-width: calc(100vw - 292px);
    --ag-ui-height: calc(100dvh - 52px);
    --ag-ui-shadow: none;
  }
  @media (max-width: 640px) {
    aside { inset: 52px 0 auto 0; width: auto; height: 220px; }
    ag-ui-chat {
      --ag-ui-inset: 272px 0 0 0;
      --ag-ui-width: 100vw;
      --ag-ui-height: calc(100dvh - 272px);
    }
  }
</style>

<script type="module">
  import { defineAgents } from "@artooi/agents-web-components";
  import { defineChat } from "@artooi/agents-web-components/chat";
  import { defineThreads } from "@artooi/agents-web-components/threads";
  import { defineInbox } from "@artooi/agents-web-components/inbox";
  defineAgents();
  defineChat();
  defineThreads();
  defineInbox();
</script>
```

- **Each piece stays its own entry.** Drop the inbox and leave out `./inbox`; drop the list and
  leave out `./threads`; a lone chat needs no provider. The inbox list and the threads need the
  provider only for the agents and the inbox they read.
- **The header sits above the chat, its badge at the far end.** A fixed header is its own stacking context, so it takes two more than the chat's `--ag-ui-z-index`, or the page chat or the rail paints over the inbox popover, which opens toward the start from the badge, so the header pushes the badge to the end.
- **The rail sits between them.** It takes one more than the chat's `--ag-ui-z-index`, so its
  shadow falls on the chat, and `--ag-ui-shadow: none` drops the chat's own, which would fall on
  the rail.
- **The chat is the page, fixed to the viewport.** `placement="page"` sizes itself to the
  viewport whatever `--ag-ui-inset` says, so state the box you leave with the inset, width and
  height tokens together, as above, and set `data-greeting="off"` where the page has its own
  heading. At 640px and below the rail becomes a scrolling strip under the header and the chat
  sits beneath it, so the inbox list and the threads stay reachable; the demo does the same.
  Switching the agent remounts the chat, as [described above](#several-agents-under-one-provider).
- **Try it.** `make demo`, then `/agents/` for the whole page and `/agents/alone.html?piece=inbox`
  (or `threads`, `chat`) for one piece imported alone, both against the mock server. `/agents/?inbox=slow` and
  `/agents/?inbox=failing` start with an inbox that is slow or answers 500, and *The inbox answers*
  under *Demo tools* changes that.

## What needs the user, across agents

`<ag-ui-inbox>` shows the conversations that wait on the user, across every agent of an
[`<ag-ui-agents>` provider](#several-agents-under-one-provider): a run parked on an approval, a
question, or a client tool a detached run could not call. As a badge it is a count for your
navbar that opens the list; as a list it is the "needs you" section of a home page. It keeps
nothing of its own: it reads the provider's `inbox`, which the provider keeps fresh by ETag
polling or by SSE as `data-inbox-transport` says, and redraws on each `ag-ui-inbox-change`.

```html
<nav><ag-ui-inbox agents="home"></ag-ui-inbox></nav>

<ag-ui-agents id="home" data-agents-url="/agents-home/agents/"
              data-inbox-url="/agents-home/inbox/" style="display: contents">
  <section><ag-ui-inbox variant="list"></ag-ui-inbox></section>
  <ag-ui-chat></ag-ui-chat>
</ag-ui-agents>

<script type="module">
  import { defineAgents } from "@artooi/agents-web-components";
  import { defineChat } from "@artooi/agents-web-components/chat";
  import { defineInbox } from "@artooi/agents-web-components/inbox";
  defineAgents();
  defineChat();
  defineInbox();
</script>
```

- **What it counts.** One row per conversation whose `status` is `waiting` with at least one
  interrupt. The badge's number is the number of rows, not of interrupts; a row parked on several
  calls says how many more after its first, or words each when it is answered in place. **`items`** *(read-only)* is the rows, in the
  provider's order (newest first). The host carries `data-count`, and `data-empty` when the inbox
  was read and nothing waits.
- **Not read yet, and not readable.** Until the provider first reads its inbox the list says
  `loading`, and when it could not be read `failed`, with a **Try again** button that calls the
  provider's `refresh()`; `loading` stands there while it is out. Rows already on screen stay, under
  `stale`: they may be out of date. Neither state sets `data-empty`, so
  `ag-ui-inbox[data-count="0"]:not([data-empty])` matches them. The closed badge has the same words as
  its accessible name, and shows `!` in place of the count when the read failed with no rows. An inbox
  bound to no provider, or to one with no `data-inbox-url`, has nothing that reads it and says none of
  these, `empty` included. A `provider` object of your own is taken as read unless it has an `inboxState`, and
  offers Try again only if it has a `refresh()`.
- **Binding.** `agents` names the provider's `id`, looked up in the inbox's own root, so a badge
  in a navbar outside the provider still reads it; a provider added later is picked up when it
  first lists its inbox or directory. Without `agents`, the nearest `<ag-ui-agents>` around it.
  Or set the **`provider`** property, which wins until it is set back to `null`.
- **`variant`.** `badge` (the default) is a button with the count that opens the list in a
  popover below it, aligned to its inline end; a press outside it or Escape closes it (Escape
  hands focus back to the badge), and the arrow keys move between rows. **`open`** reads and sets
  whether the popover is open. `list` draws the list alone, with its empty text and no badge.
- **Each row** names the conversation (`untitled` when it has none) and its agent, then what it
  waits on: `approval` (marked `destructive` unless the server says `destructive: false`),
  `question`, or `external` for any other kind, followed by the interrupt's message on one line,
  cut where the row ends. A row [answered in place](#answering-in-the-inbox) shows its text whole.
- **Row detail.** Under **`data-row-detail`** (`rowDetail`) each row also shows the time it last
  changed (part `row-time`) beside its title, in the popover and in the list alike, in the
  inbox's own `justNow` ... `weeksAgo` strings (`{n}` is the count), cut as `<ag-ui-threads>`
  cuts its times. It is written again once a minute, and when a hidden page is shown. Without the
  attribute nothing changes.
- **`formatRelativeTime`**, a property, words those times yourself, with the chat's
  `RelativeTimeFormatter` type (epoch milliseconds in, the text out): for plural forms or an
  absolute date, which a `{n}` string cannot hold. The inbox does not read the chat's, so give both
  the same function to word a time alike. Setting it redraws nothing: rows already drawn pick it up
  by the next minute's update, and `null` (the default) returns to the strings, as `undefined` does.
  A row whose time the function throws for says it in the strings, as every row does under any other
  value that is not a function, and the console warns once, not again while that value stays set. A row the server
  sent with no `updated_at` passes `NaN`, which `Intl` refuses with a `RangeError`, so check for it to
  say something of your own there:

  ```js
  const date = new Intl.DateTimeFormat("pl", { dateStyle: "medium" });
  inbox.formatRelativeTime = (ts) => (Number.isFinite(ts) ? date.format(ts) : "");
  ```
- **`renderRow(row)`**, a property, draws a row's content yourself: it is handed the
  `InboxItem` (its `threadId`, `agentId`, `title`, `updatedAt`, `interrupts`) and the node it
  returns goes inside the row's button in place of the mark, title, agent, time and summary, so
  the row still opens its conversation on a click and keeps its Approve and Deny. Return `null` to
  draw the built-in row; set the property to `null` to stop. A row of yours that has Approve and
  Deny shows only what you draw, so word every interrupt in it. Since the node sits inside a button,
  give it no controls of its own, and a time in it is yours to keep current.
- **Slots.** A child with **`slot="icon"`** replaces the badge's tray (an `<svg>` or `<img>` there
  is drawn at the tray's 20px; the tray is the fallback, so your navbar's own icon set can supply
  the mark). **`slot="empty"`**, **`slot="loading"`** and **`slot="failed"`** each replace that text, which stays
  the slot's fallback; Try again stays under a `failed` of yours. A child in
  **`slot="footer"`** sits under the list, in the badge's popover and in the list variant: a "See
  all" link to your own page, say. It gets a rule above it and the rows' inset, and a link takes
  the popover's text colour with no underline until hovered, all of which your own styles override, and keyboard focus can reach it without closing the popover. Nothing is in
  the footer by default.

  ```html
  <ag-ui-inbox agents="home" data-row-detail>
    <svg slot="icon" viewBox="0 0 24 24"><use href="/icons.svg#bell"></use></svg>
    <a slot="footer" href="/needs-you/">See all</a>
  </ag-ui-inbox>
  ```
- **Picking a row** fires **`ag-ui-inbox-select`** (`INBOX_SELECT_EVENT`, detail
  `{ agentId, threadId }`, bubbling, composed and cancelable) and closes the popover, then calls
  the provider's `openThread(agentId, threadId)`, which mounts the chat on that agent and opens
  the conversation, where the approval or question is answered. Call `preventDefault()` to route
  to it yourself, on another page for instance.
- **Answering in place.** A row whose every interrupt is an approval marked
  `destructive: false`, whose agent the provider's directory lists, on a server that names the
  parked run (`run_id` on a waiting row), also shows
  **Approve** and **Deny**. Either answers every call of the row at once: it POSTs the agent's
  `resume/<run_id>/` (under its `endpoint`, with or without a trailing slash) with a detached
  run, the provider's `headers`, `getHeaders()` and `credentials` (so a session mount's CSRF
  header goes there), and fires **`ag-ui-inbox-answer`** (`INBOX_ANSWER_EVENT`, detail
  `{ agentId, threadId, runId, approved, outcome, status }`, bubbling and composed). `outcome` is
  `answered`, `elsewhere` (a `409` or `404`: another answer, or the run's end, got there first)
  or `failed`, which draws `answerFailed` under the row and lets it be sent again. A destructive
  approval, a question, a client tool, a row whose agent is not listed, and every row on an older
  server are answered in their conversation only. From the press the row says what was decided,
  `approved` or `denied` (part `decision`), or `answeredElsewhere` once the outcome is `elsewhere`,
  until the provider's inbox next lists it as answered and it leaves. Keyboard focus stays on the control it was on (or the row's button, once
  Approve is busy) as the list redraws.
- **`strings`** translates every piece of text (`label`, `badge` with `{count}`, `empty`,
  `loading`, `failed`, `stale`, `retry`, `untitled`, `approval`, `question`, `external`, `destructive`, `more` with `{count}`,
  `approve`, `deny`, `approved`, `denied`, `answeredElsewhere`, `answerFailed`, and the times' `justNow`, `minutesAgo`, `hoursAgo`,
  `daysAgo`, `weeksAgo` with `{n}`), merged over the English.
- **Styling.** Parts `badge`, `icon` (the built-in tray only), `count`, `panel`, `heading`,
  `list`, `row`, `row-button`, `mark`, `agent`, `row-time`, `summary`, `destructive`, `wording`, `actions`,
  `approve-button`, `deny-button`, `decision`, `answer-error`, `empty`, `loading`, `failed`, `stale`,
  `retry-button`, `footer`; slots `icon`, `empty`, `loading`, `failed`, `footer`. The chat's colour tokens apply, plus
  `--ag-ui-waiting` (the count and the marks), `--ag-ui-danger` (a destructive approval) and the
  [control sizes](theming.md#control-sizes) (*Approve* and *Deny* are `--ag-ui-control-size-lg`, as on
  a card in the chat), in the page's own `color-scheme`, since it sits in your chrome. The badge's
  popover stacks one above `--ag-ui-z-index` (the chat's layer, `2147483000` by default), so it opens
  over a floating `<ag-ui-chat>`. A navbar that creates its own stacking context (`position: fixed` or `sticky`,
  `transform`, `backdrop-filter`, an `opacity` below 1) caps it there: give that navbar a
  `z-index` above the chat's, or place the badge outside it.

The main `/bundle` does not carry the element. Without a build step, load `/inbox/bundle` beside
it; it inlines neither the chat nor the provider, which come from `/bundle`.

### Answering in the inbox

What is answered is shown whole. A row with Approve and Deny has the full text of every call they
answer above them (part `wording`): its `x-confirm`, else its message, with its line breaks, and
numbered when there are several. One longer than nine lines scrolls in a box of its own, so the
other rows stay in reach. Tab stops on that box and the arrow keys scroll it, and a redraw keeps the
place. The text is beside the row's button, so it can be selected, and a click on it does not open
the conversation.
