# Core concepts

## The run loop and the AG-UI client

`<ag-ui-chat>` is the view; [`AgUiClient`](https://github.com/Artui/agents-web-components/blob/main/src/core/agui_client.ts) is the orchestration layer over
an AG-UI `AbstractAgent`. On the first send the element builds a client (via the overridable
`agentFactory`, which defaults to [`createHttpAgent`](https://github.com/Artui/agents-web-components/blob/main/src/core/create_http_agent.ts)). Each turn:

1. The user message is appended and the agent runs once.
2. AG-UI subscriber events are translated into the element's handlers — streaming text deltas
   render into a bubble; each `TOOL_CALL_END` becomes a tool-call card.
3. Any **frontend** tool calls collected during the run are executed locally, their results are
   appended as `tool` messages, and the agent is re-run with the results.
4. This repeats until the agent stops calling frontend tools, bounded by `MAX_TOOL_ROUNDS`
   (10) — raise it with `data-max-tool-rounds`, or `AgUiClientConfig.maxToolRounds` when you
   drive the client yourself. The default suits a chat whose tools answer questions; a
   page-driving deployment reaches it legitimately, one round per field filled, and the run then
   [stops at the limit](#a-run-that-meets-the-round-limit) mid-task. A value below 1 is ignored
   rather than honoured — it would be a send that never runs the agent at all.

Tool calls the client doesn't own (server-side tools the server already executed) are left alone —
the loop doesn't re-run them, but their streamed `TOOL_CALL_RESULT` is rendered into the tool-call
card (honouring `data-tool-display`), so server-side output is visible too. The current tool catalog
and context are read **fresh on every run** (`getTools()` / `getContext()`), so they always reflect
the current page state.

### A tool call that failed

A `TOOL_CALL_RESULT` may say how the call ended, as an optional **`outcome`** key in the event's
`metadata` (`"metadata": { "outcome": "failed" }`). It takes pydantic-ai's own `ToolReturnPart`
vocabulary — read the values off `TOOL_OUTCOME`:

| `outcome` | Card | Means |
| --- | --- | --- |
| *(absent)* | done | A result, said the way every server has always said it. |
| `success` | done | The same thing, stated. |
| `failed` | error | The call ran and failed. |
| `denied` | declined | A person or a guard refused it, so it never ran. |
| `interrupted` | not finished | It produced no result because the run ended first, and nobody refused it. |

**Absent is a success, and anything unrecognised is too** — including a value from a later protocol
version. A card is a claim about what happened, and refusing to
recognise a word is not grounds for claiming failure. So no server has to change to keep the
rendering it has today, and a server that adds the field gets the truth on screen instead of a
green card with a refusal folded inside it.

It has to be in `metadata`. `@ag-ui/client` 1.0 strips every key its schemas do not declare from an
event before any subscriber sees it, with a `[ag-ui][enforce]` console warning, and `metadata` is
the one place on an event it declares open by key. An `outcome` at the top level of the event —
where a server wrote it for the 0.x client, and where an older server still does —
never arrives, so the card settles as done. The key arrives on `AgUiClientHandlers.onToolResult` as
an optional third argument, typed `unknown` because the protocol validates nothing inside
`metadata`; `toolStatusFromOutcome` does the narrowing.

A **frontend** tool never streams this event — the client posts its own result — so its outcome is
recorded on the `ToolExecution` the executor returns (`{ content, outcome: "denied" }`). That covers
the two refusals the component makes itself: a confirmation card the user declined, and a call
blocked because the page moved under the round.

Either way the outcome is **persisted on the tool message, in its `metadata`**, so a reload replays
the card as it settled rather than as a plain result. For a server's result `@ag-ui/client` puts it
there itself, folding the event's metadata onto the tool message it appends; for its own results the
client writes it in the same place. See
[MPA durability](durability.md#mpa-durability-surviving-full-page-reloads).

**Every request carries a result for every tool call in it.** Several model providers reject a
turn holding a tool call with no result, and a run can leave one open in more ways than one: Stop
while the stream is still arriving, a round that ends on `RUN_ERROR`, a call naming a tool nothing
here owns, a server that never streamed the result. So before each request the client answers
every call still open with the `callNotFinished` string (by default `Not finished: the run ended
or moved on before this tool call returned a result.`) and the outcome `interrupted`, placed at the
end of the round that made the call, and the card settles to **not finished** in the same words.
That result blames nobody, because nobody declined: `declinedAction` is kept for a call a person
was asked about and turned down — a confirmation card or an approval they declined, or one Stop
closed while it was open. The calls a resumed approval is answering are left alone, because the
resume is their answer.

The catalog a run advertises is also the set that run can execute. Override `getTools` to scope
what a page offers — say, exposing `delete_record` only where deleting makes sense — and a call
naming a tool you withheld is treated exactly as a call naming a tool you never registered: no
handler runs, the card settles as not finished, and the next request answers the call in those
words. Withholding is per run, so the
mount-wide registry can stay complete. Hosts that leave `getTools` alone advertise the built-ins
plus everything registered, which is precisely what dispatch could reach anyway.

## Stopping a run

While a run is in flight the **Send button becomes Stop** (same button, label/`aria-label` swap;
style it as `ag-ui-chat[data-running]::part(send)`); clicking it — or pressing **Escape** in the composer (when
the skills palette is closed; the palette owns Escape while open) — calls `AgUiClient.cancel()`.
AG-UI has no server-side cancel route: cancelling **aborts the streaming request**
(`abortRun()`), and the server observes the disconnect. On cancel:

- Partial assistant text already streamed **stays in the transcript** and is persisted via
  `onPersist`, so a reload shows the truncated exchange. A muted **"⏹ Stopped"** note is appended
  (`.stopped-note`) — a deliberate stop is not an error, so no bubble.
- A frontend tool's handler cannot be interrupted, so a run stopped while one is running ends when
  it returns. From the press until then the composer's button is **Stopping** (its accessible name
  and tooltip, `aria-busy` and `aria-disabled`, with the spinner in place of the glyph) and is
  announced once, and the call's card says *Finishing its last step* (part `tool-card-stopping`), as
  does its folded row. A run with no handler running stops at once and shows none of this.
- The run loop stops: tool calls collected before the abort are **not executed**, and no further
  round starts. A frontend tool handler already running completes and its result is kept, but it
  doesn't trigger a re-run, and the calls after it in the same round do not start. Each call that
  did not run settles as **not finished**, and the next request answers
  it in those words rather than sending it without a result.
- An **open confirmation card is declined** and removed — cancelling the run answers the pending
  question, and the call's tool card keeps the answer (`data-decision="declined"`). Likewise an open
  **approval card** is denied, and the next request carries that decline as the call's result; a
  call already approved when Stop lands was declined by nobody, so it is answered as not finished
  instead. An interrupt that names no tool call has no result to carry either answer, so the next
  request's `resume` answers it as `cancelled`, approved or not; a reload, a Retry or a change
  of conversation before then drops that answer. An open **question card** (`ask_user`)
  is closed, and its call is answered as not finished too. Reloading the page while a card is open does not decline it,
  because nobody answered: the call comes back not finished; see
  [MPA durability](durability.md#mpa-durability-surviving-full-page-reloads).
- The new `onCancelled()` handler fires instead of `onError()`; `onSettled()` still follows
  (the terminal-rest guarantee), returning the button to **Send**.

`cancel()` with no run in flight is a safe no-op. `newChat()` cancels any in-flight run before
discarding the client, and so do switching conversations, `reload()` and removing the element. A
[checkpoint continuation](durability.md#resuming-a-run) is the run in flight while it lasts, so Stop and all of
these end it too. So does a turn that has not made its request yet: called from host code a send
or a resume runs on the way — the conversation store's save, `getContext`, `getTools` —
`cancel()` stops it before anything is sent, and `onCancelled()` and `onSettled()` fire as for any
other Stop.

A cancelled run ends a moment later, once its request has closed or a running tool handler has
returned. What it does then stays with the conversation it belonged to: its truncated exchange is
saved to that thread, `ag-ui-run-finished` still reports the tools it ran, and nothing reaches the
transcript or the Stop button of the conversation that replaced it.

With [`data-detach-runs`](#runs-that-outlive-their-connection), Stop, Escape and deleting the
thread on screen also post the thread's `cancel/`; switching, New chat, `reload()`, a `user-key`
change and removing the element still only abort the request, and the run carries on. The server
ends the run a moment later, and a message sent before it has
[waits for that](#a-message-sent-right-after-stop).

## Runs that outlive their connection

By default a run lives inside its request: switching thread, New chat or removing the element
aborts it, and the server cancels it. With a mount that has a run store,
a run can ask to carry on instead. Opt in on the element:

```html
<ag-ui-chat endpoint="/agent/" data-threads-url="/agent/threads/" data-detach-runs></ag-ui-chat>
```

or `chat.detachRuns = true`. Both are read at each request, and both need `data-threads-url`:
the element reaches the run's log and cancel route beside it, at `<url><id>/events/` and
`<url><id>/cancel/`, and does nothing extra without it. The server honours the request only on a
mount with `run_store=` and `RUN_TIMEOUT_SECONDS` set, served over **ASGI**, to an
**authenticated** user; anywhere else the run is cancelled on disconnect as before. Then:

- **Every request asks to detach.** `RunAgentInput.forwardedProps.detach` is `true` on every round
  of a turn, a frontend tool's rounds included, so leaving during one leaves it running too.
- **Leaving lets go.** A thread switch, New chat, `reload()`, a `user-key` change and the element
  leaving the page abort the request locally; the server sees a disconnect, the run finishes,
  and no cancel is recorded.
- **Coming back joins the run.** Restoring a thread (picking it, the first load, a reload, the
  element being inserted again) asks the server once whether it has a run going: a JSON
  `GET <url><id>/events/?after=0&limit=1`, reattaching when its `status` is `"running"`. A `404`
  or any other status restores the thread from its store as before. It is asked rather than
  remembered so it holds across an element a tab host unmounted. Joining replays the run from its start (`events/?after=0` as an AG-UI stream), so the
  transcript is redrawn from the replay's opening `MESSAGES_SNAPSHOT` and the answer streams in
  as a live one does. `running` (and `data-running`) is true from the moment the run is joined
  until it ends, so a host that defers a switch until a run is over can key on its removal. A
  host's `sendMessage()` made while that restore is in flight waits for the joined run to end and
  then goes out, ahead of any turn the composer parked; a Stop during the joined run drops it
  (`false`).
- **The history starts over with the screen.** At the replay's opening snapshot the messages the
  chat holds are replaced by the snapshot's, so the next request and the next save carry the
  conversation the server sent, in its order. What the snapshot lacks of earlier turns leaves the
  history then, as it leaves the screen: a [chart](server-pushed-ui.md), a surface or an app view
  the server pushed and does not store, or the reasoning of a failed run. The joined run is
  replayed whole. Until
  the snapshot arrives both stay as they were: a replay that is refused, stopped or cut off first
  loses nothing, and one with no opening snapshot adds its run to the conversation. A replay that
  fails after the snapshot leaves what it had sent, on screen and in the history alike.
- **A run the server starts on the thread on screen is joined too, when the host asks.** A
  server can start a run on a thread by itself: a child session's report wakes its parent
  thread, for example. Two opt-ins let a chat already showing that thread follow it, each needing
  `data-detach-runs` and `data-threads-url`:
    - with [`data-thread-status`](threads.md#thread-status), a list that names the thread on
      screen `running` or `waiting` makes the chat ask the run log which run that is (the same
      `limit=1` probe) and join it; a list that arrives while the chat is busy is asked again
      once it is idle, since the watch hands on a list only when it changes;
    - with `data-poll-runs`, the chat asks that probe itself every five seconds while idle, with
      no thread watch, and joins a run it finds `running` or `waiting`.

  How often, and how a page asks for a check itself, is
  [below](#how-often-a-chat-checks-and-asking-for-a-check).

  A run that started and ended between two checks is drawn too: the thread is restored once for
  it, and what the composer holds, the reader's place and the focus stay.

  Either way the join is the one a restore makes. A run still going is replayed: the replay's
  snapshot redraws the transcript and the answer streams in, and a turn typed meanwhile waits
  in the composer's queue. A run the server parked (`waiting`) has no stream left, so the
  thread is restored instead, which draws what the run stored and offers the approvals it
  waits on, as opening the thread would. A chat never joins a run it drove or already joined:
  the probe names the run, and the chat compares it with the run its own stream last declared
  in `RUN_STARTED`, since a list read a moment after a run's end can still say `running`. A
  parked run a restore found is the chat's own too, so the thread is not restored again for it,
  whether the restore offered its approvals or had nothing it could offer, unless the request for
  them failed, which the next check repeats.
- **Stop asks the server.** Stop, Escape and deleting the thread on screen post
  `<url><id>/cancel/` with the element's headers and credentials, then abort as before. The run
  acts on it at its next lease renewal, about ten seconds on; a `404` means it had already ended
  and is not reported. Until then the server refuses a new message with a `409` that names the run,
  and the chat [waits](#a-message-sent-right-after-stop) rather than joining what was stopped.
- **A start on a busy thread joins the busy run.** A send the server refuses with `409` because
  another run holds the thread (a second tab's, say) joins that run
  instead, and the turn waits at the front of the composer's queue, ahead of any typed since,
  attachments included, sent once that run has ended (a turn that is only files is shown by their
  names); a refused `run()` action is not sent again.
- **A run this chat has seen finish is waited for, not joined.** The server logs a run's end a
  moment before it lets go of the thread, so a request made at once, such as the round that carries a
  page tool's result, can be refused with a `409` that names the run just finished. Joining it would
  replay it and run the tool a second time. The same request is made once more instead, a quarter
  second later. A second refusal is shown as the error, with its Retry, and nothing more is sent by
  itself; Retry asks the question from its start, page tools included. A run
  [Continue started](#a-run-that-meets-the-round-limit) has Continue there instead, which runs none again.
- **A question the server may already have waits for the snapshot.** That is one asked again with
  Retry, or one whose first round the server took and whose next, after a page tool, was refused. It
  goes to the front of the queue once the joined run's snapshot has arrived, and only when that lacks
  it. One the server holds is in the thread, answered or not, and is not sent a second time; when the
  join fails before a snapshot, the question stays on screen with its Retry. When the joined run's
  replay ends without one, the question stays in the thread with any tool result it has, is not sent
  again by itself, and can be asked again.
- **A question is kept when drawing the snapshot stops the run**, as an activity renderer that removes
  the chat does. Nothing more is sent, and the question stays at the end of the thread, one that
  already waited in the queue included.
- **A page tool's result outlives the refusal.** The server never got it, so the snapshot has its call
  open, or answered as not finished by another tab. The result this page has takes that place, on
  screen and in the history, and goes with the next question; the refused round itself is not sent
  again. When the joined run then streams a finished result for that call, the history takes that one,
  and the card shows it from the next load.
- **A queued mount's start is followed.** A mount with a `firing_queue=`
  answers a detached start with `200 {"thread_id", "run_id"}` and leaves the run to a worker; the
  element then reads that run through `events/?after=0` and streams it as it would have streamed
  the start, each frontend-tool round alike. The replay's opening snapshot is not applied: the
  chat holds the turn just sent, which a server may leave out of it.
- **The run routes follow `data-threads-url`.** A replay and a cancel read the attribute when they
  are made, so a host that sets or changes it after the element connected sends the next of each
  to the new URL; the thread list and its store still read it while connecting.

Reattaching needs an agent that can connect: the default `agentFactory` builds one. A factory
returning an agent that does not override `connect` gets the store-only restore. A factory that
wraps `createHttpAgent` passes `getEventsUrl` on with the rest of the options, which is how the
late attribute reaches the default agent; `getEventsUrl` wins over `eventsUrl`, so a factory that
points the run log elsewhere overrides `getEventsUrl`.

### A message sent right after Stop

The run a Stop ended may hold its thread on the server for some seconds more. A message sent in that
time is refused with a `409` that names it, and the chat does not join that run again: the message
stays in the transcript as sent, the *Stopped* note stays above it, and the same request is made
again until the server takes it. The answer then streams as usual. A Retry, *Continue* and a `run()`
action refused that way wait too.

- **The wait has a limit.** The first ask comes after a quarter of a second, the pauses double up to two
  seconds, and it ends after 30 seconds, when even a run whose worker died has lost its lease. The chat
  then does what it does for any busy thread: it joins the run and queues the message.
- **The chat is running meanwhile**, with its dots and a Stop button, so a second message waits in the
  queue. Stop and Escape end the wait at once and send nothing more: the message stays in the thread
  unanswered, as after a Stop before an answer's first word, and goes with the next one until you
  leave the thread, when it is read from the server.
- **A refusal that names another run**, at once or during the wait, joins that run as above. Any other
  failure is the error it always was, with its Retry.
- **Leaving keeps the words.** After a thread switch, New chat, `reload()` or a move in the page, a
  message still waiting is in the thread when a store in the browser, or your own, holds it. A thread
  read from `data-threads-url` has no copy, since the server never took the message, so its text goes
  back into the composer, ahead of a draft there. Its files do not. A page load drops it there, as it
  drops the queue and a draft.

A host that drives `AgUiClient` itself opts in with `stopping`, a function of a run's id that says
whether the host asked the server to stop it. Without it a `409` is treated as before, since `cancel()`
alone stops nothing on the server. `client.waiting` is the turn that waits, or `null`: read it before
you drop the client.

## How often a chat checks, and asking for a check

A chat with nothing to listen to asks the server again on a timer. There are three, each off until
something turns it on, and five seconds apart unless `data-poll-interval` says otherwise:

| Timer | Runs while |
| --- | --- |
| The open thread's run log | `data-poll-runs` is set, and the chat is idle |
| The thread list | `data-thread-status` is `poll`, or is `stream` and the server answers with JSON |
| A routine still running | the routines view is open in the panel, and the tab shows |

```html
<ag-ui-chat endpoint="/agent/" data-threads-url="/agent/threads/" data-detach-runs
  data-poll-runs data-poll-interval="30"></ag-ui-chat>
```

- **The value is in seconds**, from 1 to 3600, a fraction included. Anything else (`0`, a word, or
  `5000` meant as milliseconds) keeps five seconds and logs a console error.
- **It is live.** A wait already running ends at the new interval, counted from when it began, so
  going from `60` to `10` after 30 seconds checks at once.
- **It starts no timer**, and does not cover a stream: under `data-thread-status="stream"` a dropped
  stream is opened again after five seconds as before, since no list comes while it is down.
- **It is the chat's.** The inbox of `<ag-ui-agents>`, an `<ag-ui-routines>` of its own and a
  store you made yourself keep their own waits, the last unless the element has a
  `data-threads-url`: it then wraps your store in one of its own, which this attribute sets.

**`checkRuns()`** makes the check of `data-poll-runs` now, for a page that hears of a run through a
channel of its own:

```js
channel.addEventListener("message", () => chat.checkRuns());
```

It needs `data-detach-runs` and `data-threads-url`, and not `data-poll-runs`: with it the timer goes on
as it was, without it the page's calls are the only checks. What it finds is joined, offered or drawn
as a poll's is, an approval whose request failed included, and an approval answered elsewhere leaves the
chat. It returns a `Promise<boolean>`, which resolves once the server has answered or failed to, before
what it found is drawn:

- `true` when the server was asked. A call during a check of the same thread sends nothing and waits
  for that one, whose answer may be from just before the change you heard of. Where that matters, call
  again once it resolves.
- `false` when nothing was sent: the chat is busy (a run, a send or a restore of its own, but not a
  run that only waits for an approval it offers), is not on the page, or shows a thread nothing was
  sent in. A call made while the chat is busy is not kept for later; `ag-ui-run-finished` says when to
  call again.
- `false`, with one console warning, without `data-detach-runs` or `data-threads-url`: there is no run
  log to ask.

Under `data-thread-status` it asks about the open thread only. The list is not read again, and
`ag-ui-threads-change` does not fire for it.

## A run that meets the round limit

When the page's tools have run in the last round one send may take, the chat stops there and says
so: *The agent stopped at its limit of 10 steps*, with a **Continue** button. The number is this
chat's own limit, `data-max-tool-rounds`, and a round can hold more than one call. The notice has
the part `run-notice-round-limit`, its button `run-notice-continue`, and the strings are
`roundLimitReached` and `continueRun`. A screen reader hears the notice's words, not that the
assistant answered.

**Continue** starts the next run from the results already there. They are in the conversation and
its store, so no call runs again and no message is added. That run may take as many rounds again.
The notice goes when any run starts: from Continue, a message, or a checkpoint.

While **Continue** is offered, no answer has Retry: it would send the message alone, so every page
tool would run a second time. The next answer has it again.

If that run fails, **Continue** is offered again, under the failure. The button has the
part `run-error-continue`, and it stands there however the run failed: refused by the server, broken
off part-way, silent for `data-stall-seconds`, or not started at all because your `getContext`
threw. Pressing it takes the failure and any half-written answer away and goes on from every result
there is by then, those of the failed run included. A call the failure kept from running is told to
the agent as not finished. The next run to start takes the button away. A Stop is not a failure, and
offers nothing.

- `ag-ui-run-finished` fires at the limit with `outcome: "round-limit"`, and again for the run
  Continue starts.
- After a reload, or a switch of thread and back, the notice or the failure is there again with its
  **Continue**. With a server that keeps the conversation it is there in another tab or on another
  device too: see [Continue after a reload](#continue-after-a-reload).
- An answer to an approval is sent even if the limit is reached, so an approved call is not lost.
  A host that answers approvals in code, without a person, is therefore not held by the limit, whether
  it does so with an [`approvalRenderer`](#server-side-tool-approval-interrupts) on the element
  (`async () => true`, for one) or with `resolveInterrupts` on `AgUiClient`: its run goes on for as
  long as each round ends in an answered approval. Count the answers there.
- A run joined again under `data-detach-runs` and a run continued from a checkpoint count their
  own rounds and end the same way. A sub-agent runs on the server, inside a round, and has no limit
  here.

### Continue after a reload

**A server can keep the stop.** At the limit the run ends before the request that would have sent the
results of its last round. So with `data-threads-url` the chat sends the server those results and says
that it stopped at its limit, in
[a request of their own](contract/threads.md#a-run-that-met-the-round-limit). You set nothing for it;
the server has to take it, as django-ag-ui does from 0.145.0. **Continue** is then offered wherever the
conversation is opened: after a reload, in another tab, on another device, and with
`data-threads-cache="false"`. The cards say how each call ended, and no page tool runs again. The offer
ends when the next run starts, from any page. What the tools did to the page itself, such as a form
they filled, is there only if your page keeps it.

The next run waits for the server's answer, for ten seconds at most, and so does this page when it
opens the conversation again in that time. A Stop ends the wait of a run. An agent from your own
`agentFactory` that has no `fetch` is not held: its next run goes at once.

**Otherwise this tab keeps it.** The chat then has a small record in `sessionStorage`, beside the
conversation: how the run ended (the limit, or the failure's message, code and status), which turn it
was, and the results of its last round. After a reload of the same tab, **Continue** is there again and
goes on from those results. That is how it works:

- without a server's history;
- with a server that does not take the stop, such as django-ag-ui before 0.145.0, or that did not answer;
- for a continued run that failed after it started, whatever the server. The server has no such reason to
  keep, so another tab or device does not offer **Continue** for it.

If a continued run fails before it starts, the server still has the stop. A page opened then says that
the limit was met, and not the failure, with the same **Continue**.

The record is dropped once the server has the stop, when a run starts there, on Stop, and when the
thread is deleted. A request that fails before its run starts keeps it, and so does a page loaded again
before the server answered. A change of
[`user-key`](durability.md#who-the-stored-conversation-belongs-to-user-key) and
`SessionStorageStore.purge` remove it with the conversation. It is used only if the history still ends
at that turn. If another tab or device has moved the conversation on, or this browser's history holds a
message the server refused, it is removed and nothing is offered.

**Continue** is not offered:

- from this tab's record in another tab or on another device, though a duplicated tab gets a copy of this
  tab's storage and offers it too, and not with `data-threads-cache="false"` (`cacheMessages: false`),
  where nothing of the conversation is kept in the browser. A call whose result the server was not sent
  comes back there as not finished, and the agent may make it again;
- while the thread's run is still going or waits on an approval, and from this tab's record while the
  server cannot say so;
- over a store of your own without the optional `loadContinue(threadId)` and
  `saveContinue(threadId, record)`. To have it, keep the `ContinueRecord` you are given for the thread,
  forget it when `record` is `null` and in `clear(threadId)`, and return it from `loadContinue`. It holds
  tool results, so keep it only where you may keep the messages. A store that extends
  `SessionStorageStore` or `MemoryStore` inherits `saveContinue`, so it keeps the last round's tool
  results in the browser with nothing added. If yours changes what `saveMessages` keeps, to redact or
  encrypt it, override `saveContinue` too; an empty method turns it off. A store that wraps one of
  the two has it where it passes the calls on.

A host that drives `AgUiClient` itself is told through the optional `onRoundLimit(limit)` handler,
before `onSettled()`, and goes on with `resume()`. When that run fails, it calls
`truncateToLastResult()` first, which drops the half-written answer and keeps every result. Interrupts it answers by itself, with nobody
asked, are not bounded by the limit.

## A run the server stops

A `RUN_FINISHED` whose outcome is `cancelled` is a run the server stopped, and it ends exactly as
Stop does: the partial answer stays and is saved, the muted **Stopped** note is appended,
`onCancelled()` fires instead of a finish (then `onSettled()`), tool calls the run streamed are
not executed and settle as not finished, no usage line is drawn, and `ag-ui-run-finished` reports
`outcome: "stopped"`. It is not a failure, so there is no bubble and no Retry. The event does
not say why the server stopped, so the note does not either.

Where it comes from: a server that streams through pydantic-ai's AG-UI adapter, which sends this
outcome when the run ends in pydantic-ai's own cancellation (`RunCancelled`): the agent's code
calling `RunContext.cancel()`, or a run deadline passing, which pydantic-ai raises as
`RunTimedOut`, itself a cancellation. A server that sets no run deadline and cancels no run
itself never sends the outcome on its own (the [django-ag-ui profile](contract/django-ag-ui-profile.md) says what django-ag-ui does); an agent or a deadline the host adds
does. The adapter sends it only to a client that declares AG-UI 1.0 on
`RunAgentInput.protocolVersion`, which `@ag-ui/client` 1.0 does on every request; an older
client gets a bare `RUN_FINISHED` and reads a finish. When you press Stop the server sees the
request close and sends nothing, so the two never meet.

## While a run goes on

As long as a run is going, something at the foot of the answer moves: text that streams, the
reasoning, a tool call's card, or else the three dots (part `pending`). So the dots show before the
first token, while a skill is loaded and after it, and between a tool's result and what follows. A
tool call's card is there [from the call's start](tool-calls.md#while-a-call-is-being-written). They stay last, below a card, a notice or an activity drawn while they
show, and an answer with nothing moving at its foot is finished, and has its
[action row](messages.md#message-actions-copy-retry-feedback). While the chat waits for you, on a confirmation, an
approval or a question, there are none.

A run that sends no event for 30 seconds adds *Still working* beside the dots (`stillWorking`, part
`pending-quiet`) until the next event. Under a tool call's card, or reasoning, that is still moving
by then, the dots come with the line, since a call that hangs spins as one that works; a page tool
that runs that long gets them too. A card that says *Finishing its last step* after Stop gets
neither. The line says only that the chat still waits: to give up on a
connection that has gone silent, set `data-stall-seconds`. A host's own loader in the `pending`
slot replaces the dots and the line.

## When a run fails, and what it cost

A run that ends in `RUN_ERROR` draws a failed bubble with Retry, or with Continue when
[Continue started it](#a-run-that-meets-the-round-limit). Its words come from the event's
`code` (the server's, or `abort`, which `@ag-ui/client` sets when something other than Stop cuts
the connection), each a key of the strings table:

| `code` | The bubble says |
| --- | --- |
| `timed_out` | `runErrorTimedOut` |
| `interrupted` | `runErrorInterrupted` |
| `stalled` | `runErrorStalled`: set by the chat, not the server, when the stream sent no event for `data-stall-seconds` |
| `identifier_too_long` | The server's own message, which names the field and the limit, and an offer (`runErrorNewChat`, part `run-error-offer`) that starts a new conversation, as New chat does |
| `error`, or any other code | `runErrorFailed` |
| `unreachable` | `runErrorUnreachable`: set by the chat, not the server, when a request got no answer, offline or refused |
| `disconnected` | `runErrorDisconnected`: set by the chat, not the server, when the connection was lost while the answer was arriving. `connectionLost` where the server closed the stream without ending the run |
| none, from a run `POST` answered 500 that names no failure | `runErrorServer` |
| none | The server's message, as before codes existed |

Where a code is known, the server's message is not shown: a server may redact it, and a code is the part a client can put words to. A server that sends no code never promised
that, so its message is kept.

A run POST the server refuses before any event arrives reads the same table when its body is
JSON with a string `code`: a server may answer an over-long thread or run id with a 400 whose
body is `{"error": <message>, "code": "identifier_too_long"}`, which draws the server's `error`
message and the new-conversation offer, exactly as the `RUN_ERROR` would. `onError` receives the
code in `RunErrorInfo` either way. A refusal with no `code`, or a body not sent as `application/json`,
shows the client's own error text, for example `HTTP 400: {"detail": ...}`, with no offer.

Three failures with nothing of their own to show are worded instead. A 500 whose body is not a JSON
object with an `error`, `detail` or `message` string (an error page, `Internal Server Error`, nothing)
draws `runErrorServer`; one that has such a string keeps the client's text. A request the browser got
no answer to draws `runErrorUnreachable`, whatever that browser calls it (`Failed to fetch`,
`Load failed`), and takes the code `unreachable`. A connection lost while the answer is arriving
draws `runErrorDisconnected` (`network error`, `Error in input stream`, `Load failed`) and takes the
code `disconnected`; what was drawn of the answer stays. The browser's words are still the `message`
that `formatRunError` and `ag-ui-run-finished` are given. Only the chat's own `HttpAgent` can tell
these two: an agent from your own `agentFactory` keeps its error's text unless it is built by
`createHttpAgent`. A Stop is neither.

A stream the server closes properly without ending the run takes the code `disconnected` too, with
any agent, and reads `connectionLost`: that is also its `message`. The two differ so that words a host
set for `connectionLost` stay, and the browser reported no failed connection here. A connection that
is lost or stalls after `RUN_FINISHED` or `RUN_ERROR` changes nothing: the run ended as that event
says.

With `show-usage` set, a finished turn ends with a muted line such as `1,234 in · 567 out
tokens` (part `usage-line`), the sums of `inputTokens` and `outputTokens` over every usage entry
of every round in the turn. A side no entry carried is left out (`usageInput`, `usageOutput`);
a turn with no usage, a failed turn and a stopped one (by you or by the server) draw nothing, and one that
meets the round limit draws its own. The line is not stored, so a conversation restored from history has none. The digits
are grouped with commas whatever the locale; the three templates take `{input}` and
`{output}`.

## Registering tools

A tool is a `ClientTool`: `{ name, description, parameters, handler }`, where `parameters` is a
**JSON Schema** and `handler` receives the parsed args and returns a value that is JSON-serialised
into the tool-result message. Register them on the element:

```js
chat.registerTool({
  name: "search_products",
  description: "Search the catalog.",
  parameters: {
    type: "object",
    properties: { query: { type: "string" } },
    required: ["query"],
  },
  handler: async ({ query }) => await api.search(query),
});
```

Registering a name twice replaces the earlier handler rather than throwing, so a re-fired
host ref or React StrictMode's double-invoke is harmless -- but two different tools sharing
a name means the second silently wins. Each `<ag-ui-chat>` element owns its own
registry, AG-UI client, and Shadow DOM, so **multiple instances on one page never interfere**.
The one record they share is which storage namespace each has claimed, and it exists to keep two
of them out of each other's conversation.

**A handler's thrown message leaves the browser.** If a handler rejects, its `Error.message` is
posted back as that call's tool result: into the conversation, on to the AG-UI endpoint, persisted
there, and replayed to the model provider on every later round. That is deliberate — a real reason
is what lets the agent recover — but it means an internal hostname, a signed URL or a
stack-derived path in a rethrown error is disclosed to parties you never chose. Throw the message
you would be content for the model to read, and log the detail instead.

## Inline confirmation (`x-destructive` / `x-confirm` / `confirmPredicate`)

When a tool call needs confirmation, the element appends an **inline confirmation card** (a
`<div class="confirm">`) to the transcript via
[`requestConfirmation`](https://github.com/Artui/agents-web-components/blob/main/src/ui/interrupts/confirmation_card.ts) — it is not a modal overlay. The card reads
naturally after the assistant's explanation, leaves focus with
[whatever on the page holds it](tool-calls.md#where-focus-goes-when-a-card-asks), and goes once it
is answered. The tool card it gated keeps the record of the decision:

- **Confirm** → the handler runs and the result is posted back.
- **Cancel** → a `"User declined the action."` result is posted; the agent acknowledges on its
  next turn.
- **Always allow** → the handler runs *and* this tool stops prompting for the rest of the
  session. See below for when this button appears.

Whether a call is gated is decided in this order:

1. If `chat.autoConfirm === true`, the call **never** prompts (an "autopilot" toggle).
2. Else if `chat.confirmPredicate` is set, its boolean return is authoritative — given the tool
   name + parsed args it decides per-call (so one tool can be instant for some args and confirmed
   for others, which a static flag can't express). **A predicate that throws or rejects refuses
   the call**: no card, the handler does not run, the tool card settles as declined, and the agent
   gets the `confirmCheckFailed` string as the result and carries on, as after a decline. The
   error goes to the console, never to the endpoint. A predicate still pending when the run is
   stopped decides nothing: the call does not run, and its card settles as not finished.
3. Else if the user has waived this tool name for the session, the call runs.
4. Else the element falls back to [`isDestructive(parameters)`](https://github.com/Artui/agents-web-components/blob/main/src/tools/is_destructive.ts),
   which reads the `x-destructive` JSON-Schema flag.

### "Always allow", and why only sometimes

A prompt that is approved nearly every time is not a decision, it is a speed bump — and the
reflex it trains is what makes the rare refusal easy to miss. Anthropic published that users
approve **~93%** of Claude Code permission prompts manually and called interactive confirmation
*"behaviorally unreliable as a sole safety mechanism"* on that basis. The waiver exists so the
prompts that remain still mean something.

**The button is offered only on cards raised by step 4** — the `x-destructive` default. Where
`confirmPredicate` is what gated the call, there is no button, because that predicate is
documented as authoritative and letting one click retire it would silently defeat a host policy.
The offer and the allowlist sit on the same path, so there is no dead button either.

The waiver is **per tool name and per element**, held in memory and never persisted. A session
decision that outlived the tab would be a permanent grant made by one click — which is what
`autoConfirm` already exists to say deliberately. It is cleared when the element goes away, and
when [`user-key`](durability.md#who-the-stored-conversation-belongs-to-user-key) changes hands: one person's
*Always allow* is not the next person's, and a sign-out in the same tab does not remount anything.
The first key to arrive keeps it, for the same reason it keeps the conversation.

### Your own confirmation: `confirmationRenderer`

Set `chat.confirmationRenderer` to ask in your own UI, such as the modal the rest of your page uses,
in place of the card. It is the client-tool counterpart of
[`approvalRenderer`](#server-side-tool-approval-interrupts):

```js
chat.confirmationRenderer = async (request, { signal, onAlwaysAllow }) => {
  const answer = await myConfirmDialog({
    text: request.message ?? `Run ${request.toolName}?`,
    details: request.args,
    offerAlways: onAlwaysAllow !== undefined,
    signal, // fires on Stop: close the dialog
  });
  if (answer === "always") {
    onAlwaysAllow();
  }
  return answer === "yes" || answer === "always";
};
```

- **It is asked where the card would be**, by the same rules above, and called on the element with a
  `ConfirmationRequest`: `toolName`, `args`, and `message` where the schema has an `x-confirm`. `args`
  is a copy, so changing it changes nothing that runs.
- **Only `true` runs the call.** Any other value declines it, as Cancel does. `approvalRenderer`
  takes any truthy value as an approval, so return a real boolean from both.
- **`onAlwaysAllow` is there only where the card would offer *Always allow***, so not for a call
  `confirmPredicate` gated. Call it before you resolve `true`; with any other answer, or after a
  Stop, it does nothing.
- **A Stop declines the call at once** and fires `signal`, and so do New chat, a switch of
  conversation and a change of `user-key`. An answer that arrives later runs nothing, so close your
  UI on the signal.
- **A renderer that throws or rejects falls back to the built-in card**, with a `console.warn` naming
  the tool. After the signal fired, a rejection is only the call declined, with no card and no warning.

While it asks, the call's row reads "waiting for you" and a screen reader hears
`announceAwaitingDecision`, as with the card. Where focus goes is yours: a button that takes it as your
UI opens is pressed by a key meant for the composer, so focus the question instead. The questions an
MCP App, a connector's view or a saved widget asks keep their own card.

AG-UI has no built-in risk flag, so destructiveness is carried as a JSON-Schema extension at the
**schema root**: `parameters["x-destructive"] = true` (use the exported `X_DESTRUCTIVE_KEY`
constant). There is no parallel metadata channel and no name heuristic — destructiveness is exactly
the `x-destructive` flag (or `confirmPredicate`). The registry forwards the flag verbatim to
`RunAgentInput.tools`.

If the schema carries an `x-confirm` string (use `X_CONFIRM_KEY`), the card shows it as the prompt;
otherwise it falls back to a generic `Run "<tool>"?`.

Under the question the card lists the call's arguments as
[the tool card does](tool-calls.md#what-the-server-says-about-each-argument): labelled by the titles,
date formats and choices of the tool's own schema, in the chat's locale, with nested values opened. It
does so in every `data-tool-display` mode, those that hide the tool card's own arguments included.
**View raw** shows the exact call, `x-hidden` arguments among it, and a line beside it says
[how many the list leaves out](tool-calls.md#arguments-a-card-leaves-out). A call whose every argument is hidden
shows that text at once, and a call with none shows neither. The question an MCP App or a connector's
view asks before it runs a tool lists its arguments the same way, under their own names.

**This gate covers frontend tools only.** A server-side tool's schema never reaches the browser —
tool definitions travel client-to-server on `RunAgentInput.tools`, and the only channel coming back
is the label catalog (`data-tools-url`), which carries `{ name, summary, description? }` and no
flags. So marking a server tool destructive does not produce a card here; gate it server-side
instead (see [Server-side tool approval](#server-side-tool-approval-interrupts)), which surfaces as
an approval card in the same transcript.

```js
// Per-call: confirm a delete only when it would remove more than one row.
chat.confirmPredicate = (name, args) =>
  name === "delete_rows" && Array.isArray(args.ids) && args.ids.length > 1;

// Prompt text via x-confirm:
chat.registerTool({
  name: "activate_project",
  description: "Activate the current project.",
  parameters: { type: "object", properties: {}, [X_DESTRUCTIVE_KEY]: true, [X_CONFIRM_KEY]: "Activate this project?" },
  handler: async () => await api.activate(),
});
```

The confirmation card gates **client-registered** tools *before* they run. A **server-side**
tool runs on the server, so the browser can't intercept it the same way — that is what the
approval card below is for.

## Server-side tool approval (interrupts)

When the server gates a destructive tool (e.g. a tool guard), the tool **defers**
instead of executing and the run finishes on an AG-UI *interrupt*. The element then renders an
**inline approval card** (a `<div class="approval">`) via
[`requestApproval`](https://github.com/Artui/agents-web-components/blob/main/src/ui/interrupts/approval_card.ts) **inside the tool card of the call it gates**:

- **Approve** → the run resumes and the server runs the tool; its result streams back into the
  same card.
- **Deny** → the run resumes carrying a `cancelled` answer, so the model learns the tool was
  declined; the card settles as declined.

This uses the AG-UI protocol's own interrupt/resume mechanism (`RunAgentInput.resume[]`) — the
wire stays vanilla AG-UI. A **Stop** while an approval card is open denies every open card and
cancels the run, and the next message carries the declines, so the agent learns of them then. No configuration is needed on the client; the gate is enabled server-side.

**A run can defer several calls, and each is answered on its own.** Importing three rows defers
three `create_event` calls, and the wire takes a different answer for each. So every question is
asked **at once**, each in its own tool card, above that call's own arguments — which is what says
*which* call it is about. The prompt cannot: it comes from the tool, so all three read "Add this
event to the board?". While the run waits, those cards read **`waiting for you`**
(`data-status="deferred"`), not "running..." — nothing is running, the stream is over and the server
is idle. One request carries every answer, so a card you approved reads **`waiting for the others`**
(`data-held`) until the last is answered. A denied one is declined at once. A card asking a question shows its arguments in every `data-tool-display` mode, since
hiding them would hide the answer to "which one is this".

A **frontend** call that asks, an `ask_user` question or a confirmation, reads "waiting for you" in the
same way, with its `data-status` at `pending` and `data-asking` beside it.

**An answered card keeps the decision, not the controls.** In the buttons' place the part
`approval-decision` says "approved by you" or "declined by you". An *Always allow* box stays if it was
ticked and the call approved. Answered from the keyboard, the card keeps the focus, so Tab goes on to the
next one.

**What the card asks.** An AG-UI interrupt carries the question as `message`, and the default is the
call spelled out — `Approve create_event({"title": "Design sync", …})?` — which is accurate and not
something to put in front of a person. A server can supply its own wording as **`x-confirm` in the
interrupt's `metadata`**, the same key a client-side confirmation reads off the tool's schema, and
the card prefers it:

```json
{ "id": "int-1", "reason": "tool_call", "toolCallId": "call-1",
  "message": "Approve create_event({\"title\": \"Design sync\"})?",
  "metadata": { "x-confirm": "Book Design sync on Friday at 14:00?" } }
```

Anything non-string or blank under that key is ignored in favour of `message`, and with neither the
card falls back to `strings.approvalPrompt`.

**The card approves or denies, and nothing else.** The interrupt's `responseSchema` also advertises
`editedArgs` and `reason` — the protocol allows a client to rewrite a gated call's arguments before
letting it run. The built-in card does not offer that; a host that wants it can implement
`approvalRenderer` and resolve the interrupt itself.

**A gated write is still a write the page cannot see.** Approving one runs a *server-side* tool, so
if your page renders the data it touched, listen for
[`ag-ui-run-finished`](host-seams.md#host-seams-the-spa-story) and refetch.

Like the question card, the approval card is customizable at three levels: **text** (`strings`:
`approveAction` / `approvalPrompt` / `approve` / `deny` / `toolDeferred` / `toolHeld` /
`decisionApproved` / `decisionDeclined`), **CSS** (`::part()`:
`approval`, `approval-body`, `approval-actions`, `approval-button`, `approval-approve`,
`approval-deny`, `approval-decision`, and `tool-card-approval` for the region inside the card), and **full replacement**
via `chat.approvalRenderer` — given the request (`message` + `toolName`) and a Stop `AbortSignal`,
render your own UI and resolve `true`/`false`. A renderer is called **once per interrupt,
concurrently**, so a host that can only ask one thing at a time should queue inside it:

```js
chat.approvalRenderer = (request, { signal }) =>
  myConfirmDialog(request.message ?? `Run ${request.toolName}?`, { signal });
```

A renderer that answers without asking a person is not held by the round limit: see
[A run that meets the round limit](#a-run-that-meets-the-round-limit).

**A renderer that throws or rejects falls back to the built-in card** for that interrupt, with a
`console.warn` naming it. The renderer decides how the question looks, not whether it is asked, so
nothing runs without a click and the run carries on as if no renderer were set. The one exception
is a rejection after the signal fired, which is how a renderer is expected to honour Stop: that
wait resolves as denied, as the built-in card does on the same signal, with no card and no warning.

## Asking the user a question (`ask_user`)

Set `chat.askUser = true` to offer the agent a built-in `ask_user` frontend tool. When the agent
calls it, the element renders an **inline question card** (a `<div class="question">`) via
[`requestQuestion`](https://github.com/Artui/agents-web-components/blob/main/src/ui/interrupts/question_card.ts) and returns the user's answer as the tool result:

```js
chat.askUser = true; // opt in; off by default so the tool catalog is unchanged otherwise
```

`ask_user(question, options?, allow_custom?)` renders `options` as radio buttons, adds a free-text
field when `allow_custom` is set (or when no options are given), and feeds the chosen or typed
answer back through the normal frontend-tool path — no new protocol. A **Stop** closes an open
question, and its call is not finished: no answer is sent for it.

The question card is **fully customizable** at three levels:

- **Text** — every label is a `strings` key: `askUserAction` (the card's `aria-label`),
  `otherOption`, `answerPlaceholder`, `submit`, and `announceAwaitingAnswer`, which a screen
  reader hears.
- **CSS** — every element exposes a `::part()`: `question`, `question-body`, `question-options`,
  `question-choice`, `question-radio`, `question-input`, `question-actions`, `question-button`
  (plus the `--ag-ui-*` theme variables). No shadow piercing.
- **Full replacement** — set `chat.askUserRenderer` to own the entire UI. Given the parsed request
  and an `AbortSignal` (fired on Stop), render anything — a native modal, a framework component —
  and resolve with the answer (empty string = no answer). The built-in card is bypassed entirely.

```js
// Level 1+2: restyle the built-in card.
chat.strings = { submit: "Answer", answerPlaceholder: "Type here…" };
// ag-ui-chat::part(question) { border-radius: 0; }

// Level 3: replace the card with your own UI.
chat.askUserRenderer = (request, { signal }) =>
  myModal.ask(request.question, request.options, { allowCustom: request.allowCustom, signal });
```

**A renderer that throws or rejects falls back to the built-in card** for that call, with a
`console.warn` naming the tool call. As with `approvalRenderer`, the renderer decides how the
question looks, not whether it is asked, so the run carries on as if no renderer were set. The one
exception is a rejection after the signal fired, which is how a renderer is expected to honour Stop:
that call is not finished, as with the built-in card on the same signal, with no card
and no warning.

## DOM-driver and animation primitives

So the agent can visibly drive the host page, the package ships generic, framework-free
primitives. The **animation** primitives (one file each in [`src/dom/`](https://github.com/Artui/agents-web-components/tree/main/src/dom)) operate at
human-readable speed (configurable; pass small/zero durations in tests):

- `typeInto(el, value, { charDelayMs })` — clears and types a value character by character,
  firing `input`/`change` events as a real user would.
- `highlightThenClick(el, { highlightMs })` / `pressThenClick(el, options)` — outline/press an
  element, pause, then click.
- `selectOption(el, value)` / `toggleControl(el, checked)` — animate a `<select>` / checkbox.
- `scrollIntoCenterView(el, { settleMs })` — scrolls the element to the vertical centre and
  resolves once the scroll has **settled**, so the ring that follows is drawn where the user is
  looking rather than mid-glide. Awaiting is optional; the scroll is requested synchronously
  either way. Settlement is `scrollend` where the browser has it, a short probe when nothing
  actually moved (the element was already in view), and a 600 ms cap otherwise.
- `flash(el, { flashMs, color })` / `focusWithFlash(el, { flashMs, color, focus })` — ring the
  element so the user can find it. The ring is an `outline`, not a `box-shadow`, because a shadow
  paints outside the border box and any `overflow: hidden` ancestor sharing the element's box (a
  card, a table cell) clips it away entirely. It holds for **1200 ms** by default and fades out
  over the last third — a 200 ms blink is not long enough to be *found* by someone who does not
  yet know where to look. The colour is `color` when passed, else — see
  [Ring colour](#ring-colour) — the widget's own accent.
  `flash` leaves focus alone; `focusWithFlash` moves it — see "Flash versus focus" below.
- `prefersReducedMotion()` — honoured by every primitive that *moves* something: the hold delays
  in `pressThenClick` / `selectOption` / `toggleControl` collapse to instant, `scrollIntoCenterView`
  jumps instead of gliding and settles immediately, and the flash drops its fade while still
  holding the ring for its full duration. Reduced motion asks for no animation, not for no
  feedback. `typeInto` and `highlightThenClick` are the exceptions: they keep their
  explicit-duration contract, so pass `charDelayMs: 0` / `highlightMs: 0` yourself if you want
  them instant.

The **DOM-driver** primitives (beside them in [`src/dom/`](https://github.com/Artui/agents-web-components/tree/main/src/dom)) compose those into the
operations a tool handler typically wants:

- `fillField(el, value, options)` — scroll to, focus-flash, and type into a text field. The
  flash defaults to `flashMs: 0` here: the field is about to be typed into, which is its own
  highlight. Pass `flashMs` (and optionally `color`) to ring it first.
- `clickElement(el, options)` / `pressButton(el, options)` — scroll to, highlight/press, and click.
- `showHighlightOverlay(el, options)` — ring an element from an **overlay drawn outside it**, and
  optionally dim everything else (`scrim`) or flow a gradient round it (`gradient`). Returns a
  function that removes it. `flash` and `focusWithFlash` take `scrim` and `gradient` too and route
  through this when either is asked for.

  **Why a second mechanism.** The plain ring is an `outline` on the element, which is deliberate:
  a `box-shadow` paints outside the border box, so an `overflow: hidden` ancestor sharing the
  target's box clips the whole ring away while the helper still reports success. But an outline
  takes a *colour* — there is no `outline-image` — so a gradient cannot be one, and anything else
  that can be is a property of the target and lands back inside whatever is clipping it. Dimming
  everything else needs a surface larger than the target, which is the same problem from the other
  side. So they are one overlay rather than two features.

  **It is inert.** The overlay never takes a pointer event, at the cut-out or anywhere else — a dim
  that swallows clicks is a modal the user did not open, and `highlightThenClick` has to reach the
  control it just finished pointing at. It follows the target on scroll and resize, and under
  reduced motion the gradient is drawn but does not travel.

  **Themed from the element you point at, not from the widget.** The overlay is appended to the
  document body so it can escape the clipping it exists to avoid, which means a `var()` in its own
  style would resolve against the body — so every token is read from the *target's* computed style
  instead. Set them wherever they inherit to the elements the agent touches, usually `:root`. The
  ring colour is the one exception, read from the widget as well; see
  [Ring colour](#ring-colour).

  ```css
  :root {
    --ag-ui-highlight-ring-color: #0f766e; /* also read from ag-ui-chat; see Ring colour */
    --ag-ui-highlight-scrim: rgba(15, 15, 25, 0.45);
    --ag-ui-highlight-gradient: linear-gradient(115deg, transparent 20%, #4f46e5 50%, transparent 80%);
    --ag-ui-highlight-ring-width: 3;    /* unitless; px */
    --ag-ui-highlight-flow-ms: 2400;    /* one pass of the gradient */
    --ag-ui-highlight-z-index: 2147483001;
  }
  ```

  `ringWidth` and `flowMs` options override the tokens per call; `color`, `padding` and `radius`
  have no token because they are per-target rather than per-theme. The overlay's own styles are
  inline and it lives in the light DOM, so neither a stylesheet rule nor `::part` can reach it —
  these tokens and options are the whole surface, which is why they cover every value it draws.
- `selectControl(el, value)` / `toggleCheckbox(el, checked)` — animate a `<select>` / checkbox.
- `setControlValue(el, value)` — set a `<select>` or checkbox without animation, dispatching
  `input`/`change`.

Every driver primitive **awaits the scroll** before it animates. A smooth scroll is not awaitable
on its own, so a highlight fired straight after `scrollIntoView` could be applied and removed
while the element was still travelling — visible to nobody. Budget up to ~600 ms of settle time
per action in a browser without `scrollend`; an element already in view costs ~100 ms.

**Flash versus focus.** `focusWithFlash` does what its name says: it moves keyboard focus. That is
rarely what you want just to *point at* something — it takes focus off the composer, can fire blur
validation on whatever the user was mid-edit in, and can close an open menu. Reach for `flash(el)`
to highlight, and keep `focusWithFlash(el)` for the case where the agent is about to type. Either
way you can be explicit with `focus`:

```js
await flash(el);                            // highlight, focus untouched
await focusWithFlash(el);                   // highlight and take focus
await focusWithFlash(el, { focus: false }); // same as flash(el)
```

`focusWithFlash` focuses with `preventScroll: true`, so it cannot fight a smooth scroll that is
still in flight.

The native-setter helpers (also in [`src/dom/`](https://github.com/Artui/agents-web-components/tree/main/src/dom)) — `setNativeValue` /
`setNativeChecked` — set a control through its native prototype setter so React-controlled inputs
register the change.

Each takes an element the caller has already located; host packages wrap them with
environment-aware lookups (e.g. "find `#id_<name>`, then `fillField`").

### Ring colour

Every ring the driver draws — the flash outline, the overlay ring, the press and toggle halo — is
drawn in the host's page, outside the widget, so a token set on `ag-ui-chat` never reaches it
through the cascade. The driver reads the widget directly instead, so on a page that themes
nothing the rings follow the widget's theme: Quiet's near-black, Soft's violet, the dark half in a
dark scheme. When a call passes no `color`, the first of these that is set wins:

1. `--ag-ui-highlight-ring-color` on the target (so `:root` reaches every ring);
2. `--ag-ui-highlight-ring-color` on the chat — on `ag-ui-chat` or anything above it;
3. the target's `--ag-ui-accent`, so a page that themes its accent keeps the rings it has;
4. the chat's resolved accent, its theme's default included, held to 3:1 against the page (below);
5. the package indigo, when no chat is on the page at all.

The chat's own accent follows the widget's scheme, not the page's, so a dark widget's near-white
accent would all but vanish on a light page. When the ring falls to step 4 it is measured against
**the surface behind the target**: the background of the target's parent, and of each element
above it until one is opaque, composited over the page canvas (which follows the root's
`color-scheme`). The target's own fill is not that surface, because the ring is drawn outside its
box: a white field on a dark page is ringed on the dark page. Background images are not read. The
ring takes the first of these that holds 3:1 there (WCAG 2.4.13): the accent as the chat resolves
it, the other half of the chat's `light-dark()` pair, or the accent stepped toward black or white.
Steps 1 to 3 are a host's own choice and are drawn as given, contrast or not.

```css
/* Rings in the brand colour, whatever the widget's accent. */
ag-ui-chat { --ag-ui-highlight-ring-color: #0f766e; }
```

The halo of `pressThenClick` and `toggleControl` is the chosen colour at 40%. "The chat" is the
most recently connected `<ag-ui-chat>`; on a page with two, pass the one acting as the `chat`
option (`RingOwnerOptions`, which every ring-drawing primitive and `showHighlightOverlay` take).

## Page-action tools

Two built-in client tools let the agent perform common page interactions without every host
re-implementing them. They are **opt-in** via `data-page-actions` — a comma list of the tokens you
want — so you control the agent's interaction surface:

```html
<ag-ui-chat endpoint="/agent/" data-page-actions="scroll,drag"></ag-ui-chat>
```

- **`scroll_to`** — scroll a target into view. `target` is `"top"`, `"bottom"`, or a CSS selector
  / page-map element id. Read-only (no confirmation). It centres the target **vertically** and
  brings it into view **horizontally** (`inline: "nearest"`), so on a two-axis surface a
  horizontal target lands at the near edge rather than in the middle. In view is the contract;
  "centred" is not, in that axis.
- **`drag_and_drop`** — drag the `from` element onto the `to` element (selectors / page-map ids),
  firing the standard HTML5 drag sequence (`dragstart` → `dragenter`/`dragover`/`drop` → `dragend`)
  so the page's own drop handler reacts. Useful for reordering sortable lists.
- **`chat`** — four tools that let the agent move the panel it is speaking from:
  `read_chat_surface`, `move_chat`, `minimise_chat`, `restore_chat`.

  This is the one nobody else can offer. Every other assistant's chat is a surface of its own, so
  there is nothing for it to be in the way *of*; ours is mounted in the page the user is working
  in, which makes "let me move this aside so you can see the table" something the agent can act on
  rather than apologise for.

  **They report what happened, not what was asked.** A panel that fills the screen has nowhere to
  move to, and a placement that places itself owns its position — so `move_chat` answers
  `moved: false` with the reason and what would work instead, rather than reporting success on a
  panel that did not budge. `read_chat_surface` is there so the agent can ask before it acts
  instead of learning through a failure; it is read-only.

  None of them is stamped `x-destructive`. Moving a window destroys nothing, and a confirmation
  card in front of it would be worse than the move.

**Your drag surface must listen to drag events, and many "modern" ones do not.** `drag_and_drop`
dispatches the native HTML5 sequence with one shared `DataTransfer`. A surface built on a
pointer-event drag library — dnd-kit, most React DnD packages, the Angular CDK — listens to
`pointerdown`/`pointermove` and **never sees any of it**: the agent's drag is a silent no-op that
still reports success. Either use the native API or pick a library that listens to drag events.
React's synthetic `onDrop` does receive the dispatched sequence, `DataTransfer` included.

**A page action reports that it fired, not that it worked.** `drag_and_drop` returns as soon as the
sequence is dispatched; whether your drop handler's save succeeded is invisible to it, so a refused
change still looks like a successful tool call. Two things follow. Have the page report its own
refusals somewhere the agent can read them, and have the agent re-read the page before claiming
anything. Where the outcome matters more than the gesture, call the operation as a **server tool**
instead — it can return the real error.

**A page that saves asynchronously should say so.** A verification read straight after a drag can
outrun the page's own save and conclude that nothing happened. Report a busy flag in your
`getPageMap` (`{ saving: true }` while a write is in flight) and the agent can wait for a page that
says it is busy. It cannot wait for one that does not.

Targets resolve through the overridable `resolvePageTarget` property — `(target) => HTMLElement |
null`, defaulting to `document.querySelector` (which reaches into open shadow roots only for a
[`pageMapFrom` handle](host-seams.md#reading-the-page-pagemapfrom)). A host with a page map overrides it to map its own
element ids (the same way the DOM-driver primitives are wrapped with environment-aware lookups):

```js
chat.resolvePageTarget = (id) => myPageMap.elementFor(id);
```

**Destructiveness.** Page actions are *not* stamped `x-destructive` — a drag rearranges transient
state, and the durable change happens at the page's explicit commit (a Save), which stays in the
user's hands. If your page persists *on drop* (a kanban board firing a PATCH from the drop
handler), gate `drag_and_drop` with [`confirmPredicate`](#inline-confirmation-x-destructive--x-confirm--confirmpredicate)
— or don't enable it. A target that resolves to nothing returns a clean, model-readable tool error.
