# Durability and resuming

## MPA durability: surviving full page reloads

In a multi-page app, a tool that navigates reloads the whole page and destroys the in-memory run
loop. The package keeps the conversation continuous across that boundary with three generic
mechanisms.

**1. Thread identity.** AG-UI's `thread_id` is the conversation key. It is generated once and
persisted (so the element reattaches after a reload) by the
[`ClientConversationStore`](https://github.com/Artui/agents-web-components/blob/main/src/core/conversation_store.ts).

**2. Durable conversation.** A pluggable `ClientConversationStore` holds the message list. The
default [`SessionStorageStore`](https://github.com/Artui/agents-web-components/blob/main/src/core/conversation_store.ts) keeps everything per-tab in
`sessionStorage`, so the chat survives full page reloads and clears on tab close. `loadMessages`
is async-friendly, so a host can inject a server-backed store (e.g. one that rehydrates from a
history endpoint) for cross-tab/device durability:

```js
chat.conversationStore = new MyServerBackedStore();
```

On mount the element rehydrates the transcript from the store, so the chat looks continuous —
including tool-call cards and their results (reconstructed from the persisted `toolCalls` and `tool`
messages), not just the text turns.

A tool message is saved with an **`outcome`** in its `metadata` when the call did not simply
succeed, in the same vocabulary the wire uses (see [A tool call that failed](concepts.md#a-tool-call-that-failed)),
so a failed or declined card replays as failed or declined instead of turning green on reload. A user
message keeps the refs of its uploads the same way, under `attachments` in its `metadata`. Both
round-trip through `JSON.stringify` in the default store. **A store that drops `metadata` loses only
the distinction** — the card falls back to *done*, which is what it did before, and the bubble loses
its chips.

What is saved is exactly what the next request sends, so both go back to the server on every run.
That is the protocol's own behaviour for a declared field rather than a client-side addition: a server
validates `metadata` as an open object, and one that does not read a key ignores it — a conforming server
reads `attachments` and ignores `outcome`.

A conversation stored by an earlier release has both keys at the top level of the message instead.
The history replay reads them from there when the metadata has none, and a client seeded from such a
conversation moves them into `metadata` before its first request, because `@ag-ui/client` 1.0 would
strip them from the request as it stands. The next save writes them in the new shape.

**3. Resumable loop (`x-navigates` + `navigationResult`).** A tool whose schema carries
`x-navigates: true` (use `X_NAVIGATES_KEY`; read back by [`isNavigates`](https://github.com/Artui/agents-web-components/blob/main/src/tools/is_navigates.ts))
triggers a full reload. Before the handler navigates, the element writes a checkpoint
(`{ toolCallId }`) to the store. On the next page mount it:

1. restores the transcript,
2. completes the dangling navigating tool call by supplying a result built from the landed page
   via the overridable **`navigationResult(checkpoint)`** callback (defaults to
   `{ navigated: true, url }`; a host can return a page snapshot or post-reload validation errors
   instead),
3. and resumes the run loop from there.

The MPA round-trip becomes a clean observation point instead of a dropped conversation.

**A reload the run did not expect settles every open call as not finished.** A round's history is
saved when its stream ends, before the element asks about a gated call, runs a frontend tool or
collects a server-side approval, so a reload in that window finds the round's calls with no result
and no run left to produce one. On restore, every call without a result (other than a checkpointed
navigating call) is answered the way the client answers an open call before a request: its card
settles as `interrupted` ("not finished"), and the restored conversation gains the `callNotFinished`
result with the outcome `interrupted`, so the next request carries a result for every call and a
later reload shows the same.

It is not declined, although Stop declines an open card. Pressing Stop is a person answering the
question; a reload answers nothing. The saved history is the same whether the round was waiting on a
person or on a frontend tool the reload killed, so a decline would be unproven for one and false for
the other, and "not finished" is true of both. The same goes for a server-side approval left open,
unless the server lists the run as waiting for it, or could not be asked: see
[Thread status](threads.md#thread-status).

### While a conversation loads

A conversation that takes more than 300 ms to load says "Loading conversation..." at the top of the
transcript, whether it was picked, came back with the page or is loaded by `chat.reload()`. The line
goes as the first message is drawn, or when the conversation turns out to be empty or could not be
loaded. Pick another one meanwhile and that one is shown. The greeting, the starter prompts and the
`empty` slot are hidden until then. With an older copy on screen, or while Try again loads, there is
no line. The words are the string `conversationLoading`, and the part `conversation-loading`, with a
[`spinner`](theming.md#the-spinner) in it. The row picked in
[`<ag-ui-threads>`](threads.md) has a spinner too.

### A conversation that could not be loaded

With `data-threads-url`, a conversation is read from the server. When that fails (no connection, a
`401`, a `503` or any other refusal but a `404`, or a page in place of JSON) the chat says that the
conversation could not be loaded, with a **Try again** button, and draws the older copy the tab holds
above it, if there is one.

**Nothing is sent into it until it has loaded.** A run posts the whole conversation and the server
stores what it is posted, so a message sent from an empty or older copy would cost the conversation
the turns that did not load. What the person typed stays in the composer, with a hint that says why.
A message that was waiting for the load keeps waiting. `sendMessage`, `run` and `retryLastTurn`
resolve `false`; a run is neither continued from the checkpoints nor joined on the server. A new
conversation is not affected, nor is one the server answers `404` for: it holds no turn of it to lose.

**The same goes for a capabilities document that could not be read.** With `data-capabilities-url` the document
says whether the server keeps the conversations, so while it is unread the copy in the tab may be an older one. A
conversation that already exists then waits for the document, and one whose document could not be read, or gave no answer
within ten seconds, is a conversation that could not be loaded. Try again reads the document first. See
[A conversation that already exists](agents.md#a-conversation-that-already-exists).

Try again loads the conversation again. So does a check for runs that finds
one on the thread, under `data-poll-runs`, `data-thread-status` or `checkRuns()`. Once it has loaded,
all of it is drawn and the next message goes out with all of it. `chat.reload()` loads it again too, but clears the
messages that wait.

The words are the strings `conversationUnavailable`, `conversationOutdated` (with an older copy) and
`conversationTryAgain`, and the hint is `conversationNotLoaded`. The parts are `load-failure`,
`load-failure-text` and `load-failure-retry`.

**A store of your own** says that a load failed through an optional method, which the chat asks as
each `loadMessages` resolves:

```js
class MyServerBackedStore {
  #failed = new Set();

  async loadMessages(threadId) {
    this.#failed.delete(threadId);
    try {
      const response = await fetch(`/history/${threadId}/`);
      if (response.ok) return (await response.json()).messages;
      if (response.status === 404) return null; // The server has no such conversation.
    } catch {
      // No connection, or a body that is not JSON.
    }
    this.#failed.add(threadId);
    return null; // Or an older copy, which is drawn above the line.
  }

  loadFailed(threadId) {
    return this.#failed.has(threadId);
  }
  // ...
}
```

A store without `loadFailed` is taken at its word, as before: `null` is an empty conversation. So is
one whose `loadMessages` rejects: the chat does not block what is sent after it.

### A list that could not be read

The history drawer, *Continue a run* and [`<ag-ui-threads>`](threads.md) tell a list that is still to come and one that
could not be read from one that is empty. While a first list is on its way they say so, once that takes a moment. When
it could not be read, a line with **Try again** says that, over the rows that are still known: a failed refresh takes no
row away.

A rename or a delete shows at once. When the server refuses it, or does not answer, the row is put back as it was in
both lists of conversations. A line under it gives the reason in the JSON body's `error`, if there is one: in the drawer
for every change, and in `<ag-ui-threads>` for one made there. It is read out only in the list the change was made in. A delete answered `404` is not a
refusal: the conversation is gone.

`RemoteConversationStore`, which `data-threads-url` builds, does all of this. **A store of your own** takes part through
two optional methods:

```js
class MyServerBackedStore {
  #rows = [];
  #listFailed = false;
  #changes = new Map();

  async listThreads() {
    const response = await fetch("/history/").catch(() => null);
    this.#listFailed = !response?.ok;
    if (!this.#listFailed) this.#rows = await response.json();
    return this.#rows; // After a failure, the rows still known.
  }

  // Asked as each listThreads resolves.
  listFailed() {
    return this.#listFailed;
  }

  clear(threadId) {
    this.#changes.set(threadId, this.#delete(threadId));
  }

  // Asked right after each clear and renameThread, and by <ag-ui-threads> of a row that
  // left its list or got another title. It must not reject.
  changeRefused(threadId) {
    return this.#changes.get(threadId) ?? Promise.resolve(null);
  }

  async #delete(threadId) {
    const response = await fetch(`/history/${threadId}/`, { method: "DELETE" }).catch(() => null);
    return response?.ok ? null : { reason: null }; // Or what the server said.
  }
  // ...
}
```

A store without them is taken at its word: the list it returns is the list, and a change it was asked for is made. Any
store whose `listThreads` rejects has failed too, and the rows on screen stay.

A change of [`user-key`](#who-the-stored-conversation-belongs-to-user-key) clears all three lists at once. A store of
your own that keeps rows for a failure, as this one does, has to forget them then, or the next person is given them: make
a new one for each person. A `RemoteConversationStore` you assign forgets them by itself.

`RunIndex` has `listFailed()` too: its `list()` still resolves `[]` when the runs could not be read.

### Who the stored conversation belongs to (`user-key`)

`sessionStorage` is scoped to a tab, not to a session. It survives every same-tab navigation,
and a logout is a navigation — so on a shared workstation, one user's transcript is still sitting
there when the next user signs in and the chat mounts again. Transcripts routinely quote record
data, so treat that as the default and turn it off:

```html
<ag-ui-chat endpoint="/agent/" user-key="user-42"></ag-ui-chat>
```

The value is any string that identifies the principal — a user id, an account id, a hash of one.
It joins the storage namespace, so two principals in the same tab cannot reach each other's
conversation, and **changing it purges everything the previous principal stored**: transcript,
history drawer index, navigation checkpoints and the results a **Continue** goes on from, for this
element's namespace only. The tools they waived with *Always allow* are forgotten with it, so the next principal is asked again, and so is
[`sharedState`](host-seams.md#host-seams-the-spa-story): whatever the agent last wrote into it for them is cleared rather than
sent on the next principal's first run, so a host that seeds shared state assigns it again for the
principal who arrived.

Their conversations and runs leave the history drawer, *Continue a run* and `<ag-ui-threads>` at once, with any line about a
refused change, and each list says that it loads until the next principal's has come.

A handover also ends what the previous principal had in flight. Their run is stopped, and nothing
it does afterwards is written into the next principal's storage or shared state: not the save a
stopped run makes once its request closes, not a tool result that comes back after the Stop, not
state already on its way. A tool call still waiting on `confirmPredicate` or its confirmation card
does not run, one whose handler is still running draws nothing when it returns, and a navigating
tool's checkpoint is never written into the next principal's thread. What they had typed into the
composer and not sent is cleared with the transcript, quotations and skill templates included. A
voice recording in progress is stopped before it is transcribed, and a clip already sent for
transcription is dropped when its transcript comes back.

Set it live, from script, as part of signing out or in:

```js
chat.userKey = String(session.userId); // or "" on sign-out
```

That is why it is a live attribute rather than a connect-time one. A single-page app signs a user
out through its own router without remounting anything, so the host naming the new principal — or
dropping the attribute — is the only signal the element will ever get. Removing the attribute
purges too, so a sign-out that simply clears it is safe.

It holds for an element that is out of the document too, such as a view a router keeps alive.
Nothing is purged while it is detached: the handover runs when it is inserted again, against the
key it has by then, so a key that changes and changes back while detached hands nothing over. An
element that is never inserted again leaves the previous principal's conversation in
`sessionStorage` under their key, where only an element naming that principal again can reach it.

The **first** value to arrive is treated as a host naming the user who was already there, not as a
handover: the conversation in progress moves into the principal's namespace instead of being
destroyed. So an element configured by an async auth handshake — the shape described in
[Framework hosts](authentication.md#framework-hosts-configure-before-you-insert) — keeps what is on screen,
including a run still streaming and whatever is in the composer.

Two things it deliberately does not do. It does not scope the panel's own collapsed / dragged-size
/ theme preferences, which are this element's UI state and carry no conversation content. And it
does not encrypt or hide anything from the page: any script on the origin can still read
`sessionStorage`. It scopes and it purges.

**Without it, nothing changes** — including the carry-over above. A conversation is scoped to the
element and to nobody in particular, and on a shared workstation it will be there for whoever signs
in next in the same tab.

For a deployment that keeps history server-side, `data-threads-cache="false"` stops the local
mirror of the message bodies as well, so choosing `data-threads-url` actually keeps transcripts off
the client:

```html
<ag-ui-chat endpoint="/agent/" data-threads-url="/agent/threads/" data-threads-cache="false">
</ag-ui-chat>
```

The client-only concerns (the active thread id, the navigation checkpoint) keep their local store
either way, so reloads and navigating tools still work. A
[Continue](concepts.md#continue-after-a-reload) offered at the round limit is there after a reload if
the server keeps the stop, as django-ag-ui does from 0.145.0. With another server, and for a continued
run that failed, it is not, since it would need tool results kept here. What is also lost is the offline fallback: when
the thread endpoint is unreachable the chat shows
[the line that says so](#a-conversation-that-could-not-be-loaded) with no older copy above it, and the
drawer's offline list loses its previews — a preview being an excerpt of a message, which is the
thing being kept off the client.

**With `data-capabilities-url`, the capabilities document decides**, since it says whether the server keeps the
conversations at all. What the tab's storage gets of a new conversation with `data-threads-cache="false"`:

| The document | In `sessionStorage` | The text |
| --- | --- | --- |
| is not read yet | the thread's id and an untitled row | in the page's memory |
| could not be read (a `503`, no answer in ten seconds, no JSON) | the same | in the page's memory, until a later read answers |
| lists `threads` | the same | on the server |
| answered `404`, or lists no `threads` | the whole conversation | in the tab, which has the only copy |

Text in the page's memory is not lost when the document is read. If it lists `threads`, the chat shows the server's
conversation, with any turn after it that the server never stored, and the next message sends all of it. If it answered
`404`, or lists no `threads`, the tab stores what was held until then too, and a reload brings it back. **So a server
without the document, or without the `threads` surface, leaves the text in the browser whatever `data-threads-cache`
says**, and one that leaves `threads` out by mistake does too. Where that will not do, assign a [`MemoryStore`](#sensitive-data-keeping-the-conversation-off-the-clients-disk).

That memory goes with the element. A reload before the document is read empties it, and so does removing the chat and
creating a new one, as a single-page app does on a change of route. Moving the same element keeps it. The server's copy
then comes back once a document lists `threads`, and without one the conversation opens empty. A conversation that the
tab stored earlier is not touched while the document is unread: it stays, as it was.

Two things are not held back in any of these cases: a title the person gives a conversation in the history drawer, and the
titles of [open thread tabs](#sensitive-data-keeping-the-conversation-off-the-clients-disk), if your page uses them.

Constructing the store yourself takes the same option:

```js
chat.conversationStore = new RemoteConversationStore(
  "/agent/threads/",
  () => ({ "X-CSRFToken": token }), // header name per the server
  new SessionStorageStore(),
  () => "same-origin",
  false, // cacheMessages
);
```

The last argument, `wait`, is how a store you build sets the time between two polls of the thread
list. Such a store does not read `data-poll-interval`, which reaches only the stores the element
makes, and without a `wait` it polls every five seconds:

```ts
import {
  type PollWait,
  RemoteConversationStore,
  SessionStorageStore,
} from "@artooi/agents-web-components";

const everyThirtySeconds: PollWait = (run) => {
  const timer = setTimeout(run, 30_000);
  return () => clearTimeout(timer);
};

chat.conversationStore = new RemoteConversationStore(
  "/agent/threads/",
  () => ({ "X-CSRFToken": token }),
  new SessionStorageStore(),
  () => "same-origin",
  true, // cacheMessages
  () => false, // retryUnauthorized
  everyThirtySeconds,
);
chat.setAttribute("data-thread-status", "poll");
```

A `PollWait` is given `run`, which makes the next poll, and no duration. It calls `run` once, when
its wait is over, and returns a function that cancels the wait. The watch calls that function when
it stops, which can be after `run` was called. It polls at once when it starts and calls `wait`
after each poll, a failed one too, so the time a request takes comes on top of yours. The watch
does not pause for a hidden tab. Under `data-thread-status="stream"`, `wait` counts only where the
server answers with JSON: a dropped stream is opened again after five seconds.

The two lines can come in either order, before the element connects or after. While it is
connected, the watch `data-thread-status` asks for is on the store it has: assigning another stops
the old store's watch and starts one on the new store. The conversation on screen stays as it is.
Leave `data-threads-url` off this element. Where it is set, connecting wraps your store in one the
element makes, which polls as `data-poll-interval` says.

`RemoteConversationStore.local` *(read-only)* is the store it keeps the client-only state in (the
thread pointer and the navigation checkpoint): the third constructor argument, a
`SessionStorageStore` by default. A host wrapping the chat's store reads it to reach what the
remote delegates.

A conversation store you assign yourself is never replaced by a change of `user-key`, whether you
assign it before the element connects or after. The one exception is a plain `SessionStorageStore`
assigned before the element connects: that is the same kind as the element's own default, which is
all connecting can see, so the element namespaces it as its own and moves it on every key change.
Assign it after connecting, or wrap it, to keep it yours. A store that keeps its data somewhere
the element cannot see has to scope itself; the element purges only its own `sessionStorage`
namespace and clears what is on screen. If your store wraps a `SessionStorageStore`, build a new
one per principal.

`SessionStorageStore.purge(namespace)` is the same primitive the element uses, for a host driving
its own store from its own sign-out path.

### Mounting more than one chat on a page

Give each `<ag-ui-chat>` its own `id`. The storage namespace is the element's `id`, falling back to
its `endpoint` — so two elements with no `id` against the same agent mount (a docked support panel
and an inline page assistant, say) would resolve to the same namespace and share a thread pointer,
a history drawer and every message key.

They no longer do: the first element to mount keeps the namespace, and a second is given a
throwaway one of its own plus a console warning. That keeps the two conversations apart, but the
throwaway namespace is minted per mount, so the second element will not restore its conversation
across a reload until it has an `id`.

### Sensitive data: keeping the conversation off the client's disk

`sessionStorage` is per tab and gone when the tab closes, but it outlives a sign-out in that tab
and any script on the origin can read it. A host that cannot accept that assigns a `MemoryStore`,
which keeps the conversation in the page's memory and writes nothing to `sessionStorage` or
`localStorage`:

```js
import { MemoryStore } from "@artooi/agents-web-components";

chat.conversationStore = new MemoryStore();
```

**What a reload loses.** Everything the store holds: the transcript, the history drawer, the thread
pointer and any navigation checkpoint. After a reload the chat opens on a new, empty thread, and an
`x-navigates` tool cannot resume, because the checkpoint it needs was in the memory the navigation
destroyed. A tool that navigates in a multi-page app therefore ends the conversation; keep the
default store, or a server-backed one, if you rely on that.

**A sign-out with no `user-key`.** The element purges a conversation when `user-key` changes,
but a `MemoryStore` is yours: it is never replaced or purged for you, and a host that does not set
`user-key` has no change to react to. On sign-out, empty it and drop what is on screen:

```js
store.clear(); // every thread, checkpoint and the active pointer
chat.reload();
```

Then discard the store, or the element, with the page. `clear(threadId)` forgets one thread, as it
does on any store.

**What else the element writes to Web Storage.** A `MemoryStore` covers the conversation only. The
element keeps these too, found by searching `src/` for `sessionStorage` and `localStorage`, and
none of them holds a message:

| Key | Storage | Holds | When written |
| --- | --- | --- | --- |
| `agents-web-components:collapsed` | `sessionStorage` | whether the panel is open in this tab | on each expand and collapse |
| `agents-web-components:theme` | both | the colour scheme the theme toggle chose | on that toggle |
| `agents-web-components:size`, `:launcher`, `:dock` | both | where the panel and launcher sit and how big the panel is | after a drag or resize |
| `agents-web-components.open-threads` | `sessionStorage` | the ids and titles of the open thread tabs (`ThreadTabs`), per principal | once a host opens a tab or a stored set is found |
| `agents-web-components.told-calls` | `sessionStorage` | the thread and call ids of the last 200 calls the page heard of in [an event](host-seams.md#host-seams-the-spa-story), per principal | when an event lists a call that ran |

Each key carries the element's namespace after its name (`:<id>` or `@<namespace>`). The layout and
theme keys hold no conversation and nothing a person typed. The open-threads key does hold thread
titles, which derive from the first message, so a host that opens tabs and treats titles as
sensitive removes it on sign-out:

```js
sessionStorage.removeItem("agents-web-components.open-threads");
```

(Include the `@<namespace>` suffix if the element has an `id`, `user-key` or agent scope.) A
`RemoteConversationStore` keeps its thread pointer and checkpoint in its `local` store, a
`SessionStorageStore` by default, and so is the run a [fork](#what-a-fork-opens) not read yet came
from; pass a `MemoryStore` as its third argument to keep those off the client as well.

## Resuming a run

When the server persists run checkpoints (a step store), a run
that stopped part-way can be **continued** rather than restarted. Point the
component at the run index and a checkpoints button (an arrow turning back) appears in the header:

```html
<ag-ui-chat endpoint="/agent/" data-runs-url="/agent/runs/"></ag-ui-chat>
```

The panel lists runs the server marked **continuable** — those with a saved
snapshot to seed from. A run that never reached a provider-valid boundary has
none, so it isn't offered: resuming it would start from nothing.

A row leads with the run's **first user message**, from the index's `preview`
field, and shows when it started beside it. That is what makes the list a list of
conversations: a time is not an identity, since two runs a minute apart both read
"just now", and a run id is not something a person recognises. Where the server
sends no preview — an older index, or a run that opened on an image with no
caption — the row falls back to the time plus the first eight characters of the
id (full id on hover, for correlating with server logs), and so does a row whose
preview another row repeats: words shared with a second row identify neither, and
one board tends to be asked about more than once. Either way a run that branched
from another is marked, so a fork doesn't read as a duplicate of its parent.

Type the next turn in the composer, then pick a row:

- **Resume** — add the turn to the conversation on screen, from where that run ended.
- **Fork** — open a **new conversation** that starts with that run's turns and goes on
  with yours. The one the run came from stays as it was.

Either way the turn you typed is drawn ahead of its answer and announced with
`ag-ui-submit`, exactly as a send is, so a host that keeps its own record of what the
user said sees continued turns too.

**Resume is on one row at most**: the newest run of the conversation on screen. The
server writes the conversation as the run left it and adds the new exchange, so
resuming an earlier run would drop every turn after it. Every other row offers Fork
alone, and so does every row when the newest run has no snapshot, or when the index
doesn't say which thread its runs belong to ([`thread_id`](contract/runs.md#what-a-server-may-add)).
The index is asked again when Resume is pressed, because a panel can have been open
while the conversation moved on in another tab: then nothing is sent, the composer
keeps your turn and says why. The wording is the `resumeUnavailable` string, or
`conversationNotLoaded` when the index could not be read.

### What a fork opens

A fork leaves the conversation on screen as New chat does and fires
[`ag-ui-thread`](header-and-panel.md#driving-the-conversation-from-your-own-chrome) with the reason `fork`. What waits in the
composer's attachment tray stays there. From then on it is an ordinary conversation:
it is listed, Stop and Retry work as after any send, and Retry after a fork the server
refused asks for the fork again.

The run's own turns are on the server, so the element reads the new thread back from
the [conversation store](contract/threads.md) once the first answer ends, and draws
them above your turn. If that first run fails or is stopped, its notice stays on screen
and the turns are read before the next request instead. When they aren't there to read,
because the server can't be reached or never stored that run, the request goes to the
fork's endpoint again with every turn you sent since. The answers you saw meanwhile are left
out, a page tool's call with its result, because the server never stored them. It puts the
earlier turns ahead of yours, or refuses with a `409` if it does hold the conversation, and
then nothing is written over: the transcript says why, and Retry or the next send reads it again.

With the default store, this survives a reload, a switch to another conversation and back, and
duplicating the tab.
Until the earlier turns are read, the tab's `sessionStorage` keeps the id of the run you forked
beside the conversation, and the element reads the server again before each send. A turn you
type meanwhile waits above the composer, as during a restore, and goes once they are read. The address is
taken from the page's own `data-runs-url` each time and is never stored. On a page without that
attribute, a send the server can't be read for isn't made, and the transcript says the
conversation couldn't be loaded.

Only the default `SessionStorageStore`, or a `RemoteConversationStore` over one, remembers the
fork this way, and it needs `data-threads-url`. A `conversationStore` of your own does not
remember it over a reload: if the server never stored the run, or can't be read, the conversation
then shows only what was said since the fork, and the next send stores it that way. The
conversation it was forked from isn't affected.

That reading needs `data-threads-url`, or a `conversationStore` of your own that holds
what the server stored. Without one, a fork works for its first answer, but the
conversation shows only what was said since the fork, and later turns are sent without
the turns it was forked from.

Picking a row with an empty composer says so above the input and puts the caret
there, rather than closing the panel over nothing: a continuation sends **only**
the new turn, so with nothing typed there is nothing to send.

Picking a row while an answer is still streaming — the conversation's own, or
another continuation's — is refused the same way: the hint asks you to wait or
stop it, and what you typed stays in the composer for the pick after. The run in
flight is not cancelled for you, since a continuation starting over it would
leave two answers streaming into one transcript with Stop reaching only one.

Picking a row while a stored conversation is still loading is refused the same
way, with a hint asking you to wait for the load: a continuation sends only the
new turn, so it must not start before the history it continues is on screen. The
wording is the `continueWhileLoading` string.

### One URL, three endpoints

`data-runs-url` is the only thing to configure. `resume/<id>/` and `fork/<id>/`
are siblings of the index — a server may mount all three under one prefix
whenever a step store is set — so they're derived, and there's no way to end up
with a half-configured set.

### The client contract, handled for you

Those endpoints expect a request carrying a **fresh run id** and **only the new
turn**: the server supplies the prior turns from the snapshot, so re-sending
them would duplicate the conversation.

The component satisfies that structurally rather than by remembering a rule. A
continuation runs on its own short-lived agent, built pointing at the resume
endpoint and seeded with **no** history — so "only the new turn" is the only
thing it *can* send, and the fresh run id comes free because a new agent mints
one. Nothing of the conversation's history goes out on its request.

Those endpoints answer that one request. When the answer calls a page tool or asks for
an approval, what goes back is posted to `endpoint` with the whole conversation, as on
any other run: the snapshot holds no such call, and a server refuses a result for a
call it doesn't know.

A resumed run is a normal run in every other respect: frontend tools execute,
approval interrupts render their card, `headers` are re-read per request so
a rotated CSRF token or JWT still reaches the endpoint, it carries and updates
[shared state](host-seams.md#host-seams-the-spa-story) like any other run, it is bounded by
`data-max-tool-rounds`, and Stop ends it. Its client is built by the same
construction as the conversation's own, differing only in the endpoint and the
empty seed.

A resumed run's exchange joins the conversation. Its agent holds only the new turn
and the answer, and a store keeps one message list per thread, so each save
writes the conversation as it stood when you picked the row with the exchange
after it — through the same `saveMessages` as any other run, and as far as it
got if it was stopped. A reload then replays the exchange, and the next message
you send, now to `endpoint` again, carries it together with the shared state the
continuation left. What is saved is what the transcript shows.

If the index can't be reached, the panel shows its empty state rather than an
error — a history affordance that fails is empty, not broken.
