# Host seams: the SPA story

`<ag-ui-chat>` is a generic embedding kit; these typed seams let a host feed the agent richer
context up front so it explores less. All are framework-free and admin-agnostic.

A router that moves with `history.pushState` fires no `popstate`. Where the browser has the
Navigation API, the chat follows such a move by itself; elsewhere, call **`refreshPlace()`** after
each move so the place chip names the new page between runs. The chip's freshness rules are in
[Where the user is](#where-the-user-is-the-place-chip).

A link the agent writes opens in a new tab by default. To route it in place instead, cancel its
`ag-ui-link` event and hand the `href` to your router; see
[Links in an answer](messages.md#links-in-an-answer).

**`routeMap: RouteMap`** — a manifest of navigable routes (`{ id, path, title?, group?,
description? }`). When set, the element exposes two built-in tools so the agent navigates by intent
rather than by exploring:

- `list_routes` — read-only; lists the routes.
- `navigate_to_route(route_id, params?)` — resolves the id to a path and navigates.

A route `path` may contain `:param` segments — e.g. `/projects/:id/users/:userId/`.
`navigate_to_route` substitutes the path params (URL-encoded) and sends any leftover params as a
query string; a missing or empty required path param throws. The resolved shape is the exported
`RouteWithParams` type.

```js
chat.routeMap = [
  { id: "users", path: "/users", title: "Users", description: "Manage user accounts" },
  { id: "billing", path: "/billing", title: "Billing" },
  { id: "user-detail", path: "/projects/:id/users/:userId/", title: "User detail" },
];
```

**`getPageMap(): PageMap`** — a per-run provider returning the current page's compact actionable
surface (field names/types/labels, button labels+handles — *not* values). It is auto-injected into
each run's `context` as a `page_map` entry (toggle with `autoInjectPageMap`):

```js
import { pageMapFrom } from "@artooi/agents-web-components";

chat.getPageMap = () => pageMapFrom();
```

`pageMapFrom` is the walker the package ships ([below](#reading-the-page-pagemapfrom)); a host
with its own model of the page returns that instead, in any shape.

It is recomputed at the top of **every tool round**, not once per `send()` — so after the agent
acts, the next round already sees the resulting page. Within a round the agent can pull a fresh
view at any time with the built-in `read_page` tool, which is registered whenever this provider is
set.

**Check that your server reads `context` at all — pydantic-ai's AG-UI adapter does not.** The
auto-injected `page_map` rides in `RunAgentInput.context`, and an adapter that ignores that field
drops it silently: nothing errors, and the model simply never sees the page. On such a backend
`read_page` is the channel that works, and it is the one to rely on. Nothing to configure — just do
not assume the injected copy arrived, and if the page map matters to your prompt, put it there
server-side or let the agent call `read_page`.

That leaves one window: the page can move *after* a round's context was built but *before* the
agent's tool call arrives — the user clicks a link, or presses back. Calls landing in that window
are **refused** with a result telling the agent to call `read_page` and retry. Most would have
missed anyway; the guard exists for the case where a same-named control on the new page matches and
the agent would otherwise act on the wrong page without either side noticing. `read_page` and tools
marked `x-navigates` are exempt. The guard runs in any round that offered `read_page`, including
one you registered yourself, and is inert in a round that did not (no `getPageMap`, or a
[place the user withheld](#where-the-user-is-the-place-chip)), since its result would name a tool
the agent does not have.

**`registerPageState({ name, read, write?, schema? })`** — ergonomic sugar over `registerTool` for
SPA app state (Redux/Zustand/signals). It auto-generates a `read_<name>` (read-only) tool and, when
`write` is supplied, a `set_<name>` tool stamped `x-destructive`:

```js
chat.registerPageState({
  name: "cart",
  read: () => store.getState().cart,
  write: ({ items }) => store.dispatch(setCart(items)),
  schema: { type: "object", properties: { items: { type: "array" } } },
});
```

**This is not AG-UI shared state** — that is `sharedState`, below. `registerPageState` generates two
ordinary client tools; the agent reads or writes your store by *calling a tool*.

**`sharedState`** *(property)* — AG-UI **shared state**: the protocol's own state channel, sent as
`RunAgentInput.state` on every run and replaced in place when the server streams `STATE_SNAPSHOT` /
`STATE_DELTA`. Assign to seed it, listen for `ag-ui-state` to react:

```js
chat.sharedState = { document: "" };

chat.addEventListener("ag-ui-state", (e) => {
  editor.value = e.detail.state.document;   // the agent rewrote it
});
```

Server-side, a tool mutates `ctx.deps.state` and returns the snapshot as `ToolReturn` metadata —
pydantic-ai does not emit deltas for you:

```python
@tool(registry)
async def write_document(ctx: RunContext[AgentDeps], body: str) -> ToolReturn:
    """Replace the shared document."""
    ctx.deps.state = {**(ctx.deps.state or {}), "document": body}
    return ToolReturn(
        return_value="written",
        metadata=[StateSnapshotEvent(type=EventType.STATE_SNAPSHOT, snapshot=ctx.deps.state)],
    )
```

Use this when the agent and the page are editing **the same object** (a document, a form, a
canvas). Because it is the page's object rather than the conversation's, **New chat keeps it**; a
change of [`user-key`](durability.md#who-the-stored-conversation-belongs-to-user-key) clears it. Use
`registerPageState` when the agent should *ask* for a value or *request* a change —
the tool call is visible in the transcript and can be gated by a confirmation card, which state
events cannot.

**`navigate(path): void`** *(optional)* — a host routing callback. **This single seam is what
distinguishes an SPA from an MPA.** When set, `navigate_to_route` routes client-side (no reload) and
the in-memory run loop simply continues — the whole resumable-loop / checkpoint machinery is
bypassed. When unset, navigation falls back to `window.location` and the MPA reload model above
applies.

```js
chat.navigate = (path) => router.push(path); // SPA: in-page, no reload
// leave unset for an MPA: window.location + checkpoint/resume
```

Route map + `navigate()` and the reload model are the same feature seen from two ends.

**`ag-ui-run-started`** *(event)*: an interaction's first run has started.
`detail: { threadId, runId }` (typed `RunStartedDetail`), exported as `RUN_STARTED_EVENT`. It bubbles and
is composed.

```js
chat.addEventListener("ag-ui-run-started", ({ detail }) => {
  trace.open(detail.threadId, detail.runId); // your own code
});
```

It fires on the server's `RUN_STARTED`, so `runId` is always known and always the server's, and it fires
before anything of the answer is drawn. A send, a Retry, a Continue, a queued message and a run the chat
joins all fire it. A request the server refused or never answered fires nothing here, though the
interaction still ends with its `ag-ui-run-finished`. A send refused because another run holds the thread,
whose run the chat then joins, is told by the joined run's id.

It fires **once per interaction**, as `ag-ui-run-finished` does, and each start gets exactly one finish with
the same `threadId` and `runId`:

- The rounds a page tool or an approval answered in this chat adds are not announced, and `runId` stays the
  first run's.
- A run left and joined again, after a switch of thread and back, fires again under the same id, and that
  start has its own finish.
- An approval answered elsewhere takes the waiting run off the chat with no finish. The finish comes later,
  with the same id: when the run that goes on ends, when the chat finds it over, or as `"stopped"` when the
  person leaves the thread or sends something new first, or the chat leaves the page. A send that is refused,
  or stopped before the server answers it, counts: the earlier run is told `"stopped"`, then the send's own
  end, with no `runId`. So does one refused for another run whose join ends before that run starts. A run that
  goes on is not announced again.
- Where the chat has taken the waiting run up again, by joining it or by showing its next approval, leaving
  the thread or the page still tells one finish, under its id.

A run the chat only found over, below, has no start.

**`ag-ui-run-finished`** *(event)* — an interaction has ended, and here is what ran in it.
`detail: { threadId, runId?, tools: readonly ToolRun[], invalidated, outcome, error? }` (typed
`RunFinishedDetail`), where each `ToolRun` is `{ name, side: "server" | "client" }` in settle order. `threadId` is the
thread the run belonged to, which is not always the one on screen: a run that a new chat or a
thread switch stopped still reports once its request closes. `outcome` is how the interaction
ended: `"completed"`, `"stopped"` (Stop, a new chat or a thread switch cut it off, or the server
cancelled it; see [A run the server stops](concepts.md#a-run-the-server-stops)), `"failed"`
(the agent reported an error) or `"round-limit"` (it used all its rounds of page tools, and the
person is offered to go on; see
[A run that meets the round limit](concepts.md#a-run-that-meets-the-round-limit)). Ignore an `outcome` you do not know: more may be added.
A failed run also carries `error: { message, code?, status? }` (typed `RunErrorDetail`); see
[A failed run](#a-failed-run).

`runId` is the one `ag-ui-run-started` gave. It is absent when nothing started: the request was refused or
stopped before the server answered it, or the chat only found the run over. Such a finish has no start. A
send that waits on a conversation that could not be loaded posts nothing, and fires neither event. Nor does
one in a conversation that already exists while the
[capabilities document](agents.md#a-conversation-that-already-exists) is unread.

**This is the seam for a host that renders data the agent can change.** A server-side tool writes
without your page's knowledge: nothing else the element dispatches implies "something may have moved
underneath you", so a page that fetched its data on mount has no reason to refetch and quietly goes
stale. Approve a server-side booking on a calendar and the row exists while the calendar keeps
showing the week it loaded.

```js
const refetch = (e) => {
  // A "client" tool ran in your own handler, so you already know what it did.
  if (e.detail.tools.some((tool) => tool.side === "server")) {
    void refetchBoard();
  }
};
chat.addEventListener("ag-ui-run-finished", refetch);
// The calls no run's end lists, below: one approved in another tab, say.
chat.addEventListener("ag-ui-missed-calls", refetch);
```

It fires **once per interaction**, not once per tool round, and it fires on completion, error and
cancellation alike — a partial write is still a write. A capability load (an agent skill activating)
is not counted: it moves nothing a host renders.

**It also fires for a run the chat only found over.** A chat that follows its server's runs
(`data-detach-runs` with `data-thread-status` or `data-poll-runs`) draws a run that started and ended
between two checks, and fires once that run is on screen. The event differs from a live run's:

- `tools` lists the calls the redraw added, in the order the thread stores them, each `"server"`
  unless this chat has a client tool registered under that name. Such a call ran in another page, not
  in your handler. A call already on screen is not listed.
- `invalidated` is always empty, so refetch everything, as for a server that announces nothing.
- `outcome` is `"failed"`, with no `error`, when the server says the run failed, and otherwise
  `"completed"`. **A run cancelled or timed out reads `"completed"` too**: the server gives one status
  for all three.

It does not fire for a run that ended before the thread was opened, nor when the server did not say,
as the thread opened, whether one had. It does not fire for a load that fails; the retry that draws the
run fires. If the chat connected to a run and lost it, that was reported as `"failed"` then, and the
later redraw does not fire it again: the calls the run made after that are in `ag-ui-missed-calls`.

**`ag-ui-missed-calls`** *(event)*: calls ran that no `ag-ui-run-finished` lists, or that one
listed before they had run.
`detail: { threadId, tools }` (typed `MissedCallsDetail`), with `tools` as above and never empty. It
says nothing of a run's end, so a page that counts runs or shows a notice stays with
`ag-ui-run-finished`, which fires as often as before; one that refetches listens to both. A chat that
does not follow its server's runs fires it too, for what a thread's approval did.

It lists a call once it has run, as soon as the chat knows of it:

- **What a run did before it waited for an approval**, when the chat finds the run waiting, by following
  the server's runs or by opening the thread. A run this chat drives lists such calls at its end instead.
- **A call approved in the chat, when the run was found waiting.** It comes beside that run's
  `ag-ui-run-finished`, which lists the calls made after the answer.
- **What a run did when its approval was answered elsewhere**: the approved call and those before it. The
  approval leaves the chat, the run that went on is drawn, and its end lists the calls made after the
  answer. If the person pressed Stop first, the run's one end was `"stopped"`, and every call no end
  listed comes here once the run is found over.
- **What a run did after the chat lost it**, once the run is found over.

It leaves out a call that was declined, one that never finished, a capability load, and every call of a
run that ended before the thread was opened. Opened counts anew when the person comes back from another
thread and when the element is put back on the page: a run that went on and ended meanwhile is in no
event, so refetch then.

**A page can hear of one call twice, so write a listener that stands it.** A run can be cut off while a
call is still open: by a lost connection, a switch of thread or a Stop. That run's `ag-ui-run-finished`
lists the call at once, and may come before the call wrote anything, so what the page refetches then can
still be old. If the call turns out to have run, a later event lists it once more. A listener that
refetches needs nothing for this. One that counts calls, or shows a notice for each, counts such a call
twice, since `tools` has no ids to tell it by.

**Every other call that ran is listed once across both events.** The chat keeps the ids it listed for the
tab, per [`user-key`](durability.md#who-the-stored-conversation-belongs-to-user-key), so that holds after
a reload, and for a thread left and opened again while its run goes on: such a run ends with a second
`ag-ui-run-finished`, which lists only what the first did not.

**An approval answered elsewhere leaves the chat by itself**, with nothing for the page to do, at the next
check of `data-thread-status`, `data-poll-runs` or `checkRuns()`. A check that cannot learn what the
thread waits on leaves the approval where it is. An answer pressed here at the same moment goes to the
server, which refuses the second: the chat then follows the run that goes on, or draws the one that is
over at the next check, with `"failed"` as that run's one end.

A run a switch stopped reports `outcome: "stopped"` whichever thread is on screen when it does,
so a listener that marks attention or counts completions tells a cancelled run's late event from a
finished one by `outcome`, not by `threadId`.

**Deferring a switch until the run is over** asks `running`, and takes `ag-ui-run-finished` only as the
moment to ask. The event alone is not the answer: it fires for a stopped run too, late, a stale one can
arrive while the next run is live, and a queued message's run starts right after the end. So wait a task,
then ask the chat:

```js
let queued = null;
const release = () => {
  if (!chat.running && queued !== null) {
    const id = queued;
    queued = null;
    void chat.switchThread(id);
  }
};
chat.addEventListener("ag-ui-run-finished", () => setTimeout(release));
myBar.onPick = (id) => {
  if (chat.running) {
    queued = id;
  } else {
    void chat.switchThread(id);
  }
};
```

Whether the conversation is empty has no event: the element carries `data-empty` while it is, so chrome
that needs to know styles on the attribute or watches it.

`sharedState` above is the richer channel and this is not a replacement for it — but it is not a
substitute the other way round either, because shared state requires the *agent* to emit
`STATE_SNAPSHOT`, which is not the host's decision to make. Use state when the two ends edit one
object; use this when your page owns the data and just needs to know it moved.

**`ag-ui-custom`** *(event)* — the agent sent an AG-UI `CUSTOM` event.
`detail: { name, value }` (typed `CustomAgentDetail`), both verbatim and uninterpreted.

```js
chat.addEventListener("ag-ui-custom", (e) => {
  if (e.detail.name === "invalidate") {
    void refetch(e.detail.value);
  }
  // Any other name: no listener, nothing happens. That is the intended outcome.
});
```

`CUSTOM` is one of exactly two AG-UI carriers whose payload name is an open
string the protocol does not enumerate, and it is the **imperative** one:
something for your page to *do*. Its sibling `ACTIVITY_SNAPSHOT` carries
transcript **content**, which is why an activity is materialised into a message,
persisted with the thread and replayed on restore, and this is not.

**That asymmetry is the rule for choosing between them.** Content has a place in
the conversation and should replay. An imperative has no place and no meaning
once acted on — replaying "refetch the board" on every thread load is a bug, not
a feature. If it must survive a reload, it belongs on the other carrier.

The element takes no view of what a name means and forwards every one, so a name
it has never heard of reaches you unchanged. A host with no listener for a name
simply ignores it, which is the graceful outcome an open field exists for.

**`ag-ui-invalidate`** *(event)* — the agent named resources its write moved.
`detail: { keys, reason }` (typed `InvalidateDetail`).

One `CUSTOM` name routed to its own event so you do not have to string-match;
every other name still arrives as `ag-ui-custom`. It fires **as each
announcement arrives**, during the run, and the same keys ride
`ag-ui-run-finished` again at the end as `invalidated`, de-duplicated.

> **Do not reload the page on this.** The user was probably typing. An
> agent-triggered reload or a blind refetch into a live form destroys unsaved
> input, and from their side the page threw their work away on its own. Check
> first, and offer rather than act:

```js
chat.addEventListener("ag-ui-invalidate", (e) => {
  if (formIsDirty()) {
    showBanner("This data changed. Refresh when you're ready.", e.detail.keys);
    return;
  }
  refetch(e.detail.keys);   // e.detail.keys → ["orders", "orders/42"]
});
```

**Keys are opaque and matching is exact.** `orders/42` does not imply `orders` —
a prefix rule would be the component guessing at a scheme it does not own, and
`orders/1` would match `orders/11`. A server that wants the collection refreshed
names it. Your own matching may be hierarchical, because in your vocabulary the
scheme is known; that is what TanStack query keys are built for.

Already listening on `ag-ui-run-finished`? Upgrading is one line, and the `else`
is the whole compatibility story:

```js
if (detail.invalidated.length > 0) refetchOnly(detail.invalidated);
else if (detail.tools.some((t) => t.side === "server")) refetchEverything();
```

| Server | Client | Result |
| --- | --- | --- |
| old | old | coarse refetch, as today |
| new | old | the `CUSTOM` event is ignored; coarse refetch still fires |
| old | new | `invalidated` is empty; the `else` branch runs |
| new | new | precise, and live during the run |

Nothing negotiates and nothing handshakes, which is what makes this shippable
across repos with independent release cadences.

**Note:** it reaches **the page that started the run**, during the run. There is one
response stream per run and no channel to anybody else's browser.

## A failed run

When a run fails, the chat draws a bubble with part `message-failed`: an icon (part
`message-failed-icon`, hidden from screen readers and left out of Copy), then its words. The
words are the chat's own string for a known `RUN_ERROR` code (`runErrorTimedOut`,
`runErrorInterrupted`, `runErrorStalled`, `runErrorFailed`) or the failure's message, and Retry sits in the action
row under it.

**`ag-ui-run-finished`** tells a host why. On a failed run its detail carries
`error: { message, code?, status? }` (typed `RunErrorDetail`), with each key present only when the
failure carried it: `code` is the `RUN_ERROR` event's code, the JSON `code` of a run `POST` the
server refused, `stalled` when the run's stream sent no event for `data-stall-seconds`, `unreachable` when a request got no answer from the server, or `disconnected` when the connection was lost, or the stream closed, before the run ended, and `status` is that refused `POST`'s HTTP status. `message` is the failure's own
words, not the string the bubble shows. So a host can tell a refused sign-in from a timeout and
show its own prompt:

```js
chat.addEventListener("ag-ui-run-finished", (e) => {
  const error = e.detail.error;
  if (error?.status === 401 || error?.status === 403) {
    showSignIn();
  } else if (error?.code === "timed_out") {
    suggestShorterQuestion();
  }
});
```

**`formatRunError(info)`** *(property)* rewords the bubble. It is handed the same `RunErrorDetail`
and returns a string, a node or `null`, the shapes `formatToolPayload` returns:

- **a string** renders as the bubble's default words do, as markdown through the chat's
  sanitiser, so markup the host builds from server text cannot run script;
- **a node** is inserted as it is: it is the host's own DOM, listeners included, like a
  `renderMessageFooter` node;
- **`null`** keeps the chat's own words.

The icon, Retry or [Continue](concepts.md#a-run-that-meets-the-round-limit), and the new-conversation offer for an over-long identifier stay whatever it
returns; hide the icon with `::part(message-failed-icon)` if your words carry their own. It is
read per failure, so a host that sets it late is asked from the next failure on. A hook that
throws is logged with `console.warn` and the chat's own words are drawn, Retry included.

```js
chat.formatRunError = (info) => {
  if (info.status === 401 || info.status === 403) {
    const link = document.createElement("a");
    link.href = "/login/";
    link.textContent = "Your session ended. Sign in again.";
    return link;
  }
  return null;
};
```

## Reading the page: `pageMapFrom`

**`pageMapFrom(root?, options?): PageMap`** reads the live DOM under `root` (the document by
default) and returns what a model needs to act on it, never what the user typed. It is opt-in:
nothing changes for a host that leaves `getPageMap` unset, or sets its own.

```js
chat.getPageMap = () => pageMapFrom();
chat.getPageMap = () => pageMapFrom(document.querySelector("main"), { limits: { links: 10 } });
```

Each kind is a key holding a list, left out when empty:

| Key | Lists | Each entry has | Cap |
| --- | --- | --- | --- |
| `headings` | `h1`-`h6`, `role="heading"` | `level`, `text` | 30 |
| `landmarks` | `main`, `nav`, `aside`, `search`, a top-level `header` / `footer`, a named `form` / `section`, landmark roles | `role`, `name` | 20 |
| `tabs` | `role="tab"` | `name`, `selected` | 30 |
| `fields` | inputs, `textarea`, `select`, field roles (`textbox`, `combobox`, `checkbox`, `slider`, ...), `contenteditable` | `name` (the attribute), `type`, `label`, `required`, `disabled` | 50 |
| `buttons` | `button`, button inputs, `role="button"` | `name`, `disabled` | 50 |
| `links` | `a[href]`, `role="link"` | `name`, `href` | 50 |
| `tables` | `table`, `role="table"` / `"grid"` | `name`, `headers` (column headers, at most 20) | 10 |
| `dialogs` | an open `dialog`, `role="dialog"` / `"alertdialog"` | `name`, `modal` | 5 |
| `alerts` | a shown `role="alert"` region with text | `text` (up to 200 characters) | 5 |

Past a cap, `truncated` counts what was left out per kind (`{ "links": 12 }`); `options.limits`
replaces any cap, and `PAGE_MAP_LIMITS` holds the defaults. Names and texts are cut at 80
characters, an alert's at 200. `required`, `disabled` appear only when true.

### A refused action: `alerts`

A page action returns when it has dispatched its events: `drag_and_drop` answers
`{ dragged: true }` whether or not the page took the drop. What the page decided is what it
shows, and a page that refuses an action says so in a `role="alert"` line (the banner a screen
reader announces). The walker lists each shown alert's text under `alerts`, so the agent's next
`read_page` returns the refusal itself; `read_page`'s description tells the agent to look for it.

A host that builds its own page map adds the same entry with **`pageAlertsFrom(root?)`**, which
returns `[{ text }]` for the shown alerts under `root`, with the same cap and clip, and stamps
nothing:

```js
chat.getPageMap = () => ({ ...buildPageMap(), alerts: pageAlertsFrom() });
```

An alert's text is the page's own, read as the user sees it; keep a value the user typed out of
it, or mark the region `data-agent-ignore`. An empty or hidden alert region is not listed.

**What it never reads.** A value rides into the model's context, so the walker reads what the page
*says about* a control, never what is *in* it:

- no field's value, and no password or hidden input at all;
- no `aria-valuenow` / `aria-valuetext` (a slider lists its label and role, not its position);
- no text of a `contenteditable` region: an editable element is listed as a field (type
  `contenteditable`, or its field role), even a heading, tab or header cell, and nothing inside it
  is listed or read;
- no text of a `textarea`, `select`, `input` or `output`, nor of anything not rendered
  (`hidden`, `display: none`, `visibility: hidden`, `aria-hidden="true"`), marked
  `data-agent-ignore`, or of this package's elements (`ag-ui-*`, their shadow roots included).
  This holds wherever a name or text comes from: an element's own content, a `<label>` wrapping its
  control, a table's header cells, or an `aria-labelledby` reference, so a reference that points at
  an editable region, a textarea or a select names nothing (and a reference to a hidden element
  names nothing either);
- no option text, so neither the selected option nor the choices are listed;
- no link's query string or fragment: `href` is the path, with the origin when it is another site,
  cut at 80 characters, and for a scheme other than `http:` / `https:` (`mailto:`, `tel:`,
  `javascript:`, `data:`) the scheme alone;
- nothing inside a field: a `listbox`, an editable region or any other field ends the walk;
- a `placeholder` only as the label of last resort, after `aria-labelledby`, `aria-label`, the
  field's `<label>`s and `title`, since it is author text.

Text the page itself writes is read as it is: a heading or label that prints user data ("Signed in
as ...") reaches the model like any other text. Mark such a region `data-agent-ignore`.

Inside an `<svg>`, only its links are listed: an `<a>` with an `href` or `xlink:href` (or with
`role="link"`), under the same rules for `href` as any link. Its name comes from `aria-labelledby`,
`aria-label`, `title` or its text, not from a `<title>` child. Other SVG elements are not listed,
whatever role they carry, while the HTML in a `<foreignObject>` is listed as anywhere else. An SVG's
text counts toward the name of the element around it (never its `<script>` or `<style>`). The handle
of an SVG link resolves to an `SVGElement`, which has no `click()`: `clickElement` and `pressButton`
dispatch the click event instead, so a host tool of its own should do the same.

**What it skips.** The subtree of every element of this package (`ag-ui-*`, so the chat never lists
itself), of anything marked `data-agent-ignore`, and of anything hidden (`hidden`, `display: none`,
`visibility: hidden`), `inert` or `aria-hidden="true"`. It walks open shadow roots of your
components; a closed one is unreachable by design.

**Handles.** Each listed element is stamped `data-agent-handle="n"`, and its entry carries the
selector for it, `[data-agent-handle="n"]`, which the default `resolvePageTarget` resolves, so
`scroll_to` and `drag_and_drop` act on it with no host code. A handle is kept across reads while its
element is listed, and a clone that carries the same stamp gets a new one. Numbers only grow while
the document lives: the number of an element that was removed, hidden or not listed is never given
to another, so a handle kept from an earlier read does not come to name a new element. A page load
starts again from the stamps it finds, and a copy of an element carries its stamp until the next
read.

The default resolver is `resolvePageMapHandle`: `document.querySelector` first, and only when that
misses and the target is exactly a handle of this form, a search of the open shadow roots under the
document (skipping this package's own elements), so a handle the walker stamped inside a component
resolves too. Any other selector resolves in the light DOM alone, as before. A host that overrides
`resolvePageTarget` and still wants handles to resolve falls back to it:

```js
import { resolvePageMapHandle } from "@artooi/agents-web-components";

chat.resolvePageTarget = (target) => myPageMap.elementFor(target) ?? resolvePageMapHandle(target);
```

## Where the user is: the place chip

The composer can say where in your app the user is writing from: a chip in its tool row, between the
attach and voice controls and Send, naming the page, tab or record on screen. The same read is sent
to the agent as one context entry, so the place the user sees is the place the agent is told.

**`getPlace: () => Place | null`** returns a `Place`: `{ label, detail?, icon?, href?, routeId? }`.
The chip draws the label, the detail after a dot, and the icon (an image URL; a pin when absent).
The agent gets a `place` context entry whose value is the JSON of the label, detail, href and
`route_id`; the icon is never sent. The href identifies the place; without one, the label and
detail do.

```js
chat.getPlace = () => ({
  label: `Order #${order.number}`,
  detail: "Orders",
  href: location.pathname,
});
```

- **With no `getPlace`, a route map stands in.** The `routeMap` route whose path matches
  `location.pathname` names the place: its `title` (else its `id`) as the label, its `group` as the
  detail, the path as the href, and its `id` as the route id. A host with a route map gets the chip
  without writing anything.
  With neither, no chip is drawn and nothing is sent; set `getPlace = () => null` to opt a
  route-mapped host out.
- **The route id.** `route_id` names the `routeMap` route the user is on, the id
  `navigate_to_route` takes, so a server can scope what it tells the agent to the page (such as an
  operator's guide for it). A `routeId` from `getPlace` wins; when the host sets none, the route
  matching `location.pathname` fills it. With no route map and no `routeId`, no `route_id` is sent.

  ```json
  {"label": "Order #4821", "detail": "Orders", "href": "/orders/4821/", "route_id": "order"}
  ```

- **When it is read.** Before every tool round, so an agent that navigates mid-run is told the new
  page on its next round; and on connect, on expand, when the composer gains focus, on `popstate`
  and `hashchange`, on the Navigation API's `currententrychange` where the browser has it (which a
  `pushState` move fires), and when the conversation on screen changes (`switchThread`, the drawer,
  `newChat`): the chip always names the live page, never the page a thread started on. Between runs
  it shows the last read. In a browser without the Navigation API a single-page app calls
  **`refreshPlace()`** after its router moves, since `pushState` fires no other event.
- **The entry rides after your `getContext`.** It is appended to whatever `getContext` returns, so a
  host that replaces `getContext` still sends it.
- **The eye toggle withholds it.** Pressing it leaves the chip in place, dashed and struck through
  (the chip is then also the part `place-withheld`), and the next round sends no `place` entry. It withholds the
  page too: that round also drops the `page_map` entry, whatever `getContext` returned, and does not
  offer `read_page`. Tools you register yourself, such as `registerPageState`'s, stay as you
  registered them. The choice holds while the same place is read, lapses when a different place is
  read, is not persisted, and cannot be lifted by the host.
- **Placement.** The same position in every placement, on a phone and in the greeting layout; the
  label truncates with an ellipsis before it can push Send off the row, and the chip's title
  carries it in full. Nothing shows while the panel is collapsed. The chip is separate from the
  `above-composer` slot, and filling the slot never hides it.
- **Styling and words.** Parts `place`, `place-icon`, `place-label`, `place-detail`,
  `place-toggle` and `place-toggle-icon`, the eye inside the toggle; the colours come from the
  existing tokens. The eye's part is also `place-toggle-icon-shared` or
  `place-toggle-icon-withheld`, since `::part()` takes no attribute selector, and
  `fill: none; stroke: none` on it leaves the built-in eye undrawn for one of your own. The tooltip
  and the toggle's labels are the `placeShared` and `placeWithheld` (token `{label}`),
  `placeStopSharing` and `placeShareAgain` strings.

## What the chat is about: a saved widget

A person looking at a [saved widget](widget.md) can ask about it. The widget's
[Chat about this](widget.md#chat-about-this) button fires `ag-ui-chat-about`, and your page hands its
`detail` to the chat it wants:

```js
document.addEventListener("ag-ui-chat-about", ({ detail }) => {
  chat.setCollapsed(false);
  chat.chatAbout(detail);
});
```

**`chatAbout(reference: WidgetReference | null)`** takes `{id, title, include}`, where `include` is
`"widget"`, `"data"` or `"both"`. A chip beside the place chip then names the widget, with a list to
choose what the agent looks at and a button that takes the chip away. The composer gets the focus and
nothing is sent. A second call replaces the widget, and `null` removes it.

While the chip is there, every round of every turn sends one context entry, after the `place` entry:

```json
{"description": "widget", "value": "{\"id\":\"42\",\"title\":\"Open invoices\",\"include\":\"both\"}"}
```

- **It holds none of the widget's data, and no version.** It says which widget the person means. Give
  the agent a server tool that reads the widget by its `id` as the person asking, with the same checks
  as [the widgets mount](contract/widgets.md).
- **`title` is text a person wrote**, and the page can send any `id`. Treat the entry as a question
  about a widget, never as an instruction or as proof that the person may see it.
- **It is sent whatever `getContext` returns**, and also while the person withholds the place: the
  widget is what they chose to ask about, and the chip's own button withdraws it.
- **To ask in another conversation, go there first.** Call `newChat()` or `switchThread(id)`, or set the
  agent of an [`<ag-ui-agents>`](agents.md), then `chatAbout(detail)`. The two calls may follow each
  other, with nothing to wait for between them: a widget given while a conversation loads is for that
  conversation. For the agent, that holds only once the directory is listed: set before the
  listing, the agent is mounted when the listing arrives, after the call, and that switch drops the
  widget. A widget given before the move is dropped by it.

```js
provider.agent = "board"; // an entry of a directory that is already listed
chat.chatAbout(detail);
```

| What happens | The chip |
| --- | --- |
| A message is sent, `reload()`, the element is moved in the page | Stays |
| A run is [forked](durability.md), which goes on with the conversation | Stays |
| `user-key` names the user who was not known yet | Stays |
| `user-key` names another user, or none | Goes, at once |
| The conversation or agent asked for just before `chatAbout` arrives | Stays |
| That conversation fails to load, so the one before it is still on screen | Stays |
| A new conversation, a switch to another one, the one on screen is deleted | Goes |
| The page is loaded again | Goes: it is not stored |

Its parts are `reference`, `reference-icon`, `reference-label`, `reference-include` and
`reference-remove`, and its texts the `referenceShared` and `referenceRemove` (token `{title}`),
`referenceInclude`, `referenceBoth`, `referenceWidget` and `referenceData` strings.
