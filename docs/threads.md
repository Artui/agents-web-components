# The conversation list in your own chrome

`<ag-ui-threads>` lists a chat's conversations where you put it: as rows in a rail, or as pills
in a bar. It keeps nothing of its own. It reads the chat's `conversationStore`, marks the thread
on screen as current, and drives the chat through the [thread API](header-and-panel.md#driving-the-conversation-from-your-own-chrome).

```html
<header>
  <ag-ui-threads for="chat" variant="pills"></ag-ui-threads>
</header>
<aside><ag-ui-threads for="chat"></ag-ui-threads></aside>
<ag-ui-chat id="chat" endpoint="/agent/"></ag-ui-chat>

<script type="module">
  import { defineChat } from "@artooi/agents-web-components/chat";
  import { defineThreads } from "@artooi/agents-web-components/threads";
  defineChat();
  defineThreads();
</script>
```

- **Binding.** `for` names the chat's `id`, looked up in the list's own root, the document or the
  shadow root it sits in; a chat added later is picked up when it first reports its thread. Or set
  the `chat` property, which wins over `for` until it is set back to `null`. With neither, the
  list binds to the chat of an [`<ag-ui-agents>` provider](agents.md#several-agents-under-one-provider):
  the one its `agents` attribute names by id, else the nearest one around it, and lists again each
  time the provider moves its chat to another agent. `for` wins when both are present.
- **`variant`.** `list` (the default) draws rows and an empty text. `pills` draws a strip that
  stays on one line and scrolls sideways, and no empty text. Both give each conversation a delete
  behind an inline confirm, which calls `chat.deleteThread`; in a pill the confirm opens on the
  pill's own line.
- **Picking a row** fires **`ag-ui-threads-select`** (`THREADS_SELECT_EVENT`, detail
  `{ threadId }`, bubbling, composed and cancelable), then calls `chat.switchThread`, which
  **cancels a run in flight**, as the built-in list does. Call `preventDefault()` to route to the
  conversation yourself; otherwise it is the moment to close a popover the list sits in.
  While the conversation loads, the row has a [spinner](theming.md#the-spinner) at its end: after
  300 ms, so a fast load flashes nothing, and on the row picked last. It is the part `row-opening`,
  drawn beside a `renderRow`'s content too, and its word for a screen reader is the string `opening`.
- **Arrow keys** on a row's button move focus to the next row as drawn, a child's included: up
  and down in a list, left and right along the pills. At either end, with a modifier held, or on
  a row's other buttons they do what the browser does. Tab still visits every button.
- **Run marks.** A row whose store reports [thread status](#thread-status) carries one mark:
  `waiting`, `failed`, `running` or `unread`, in that order of precedence, as `data-status` on
  the row and a dot with its word for a screen reader inside the row's button.
- **Row detail.** Under **`data-row-detail`** (`rowDetail`) a list row adds a line under its
  title: the time it last changed, through the chat's `formatRelativeTime` when it sets one (else
  the list's own `justNow` ... `weeksAgo` strings), and its preview as plain text, cut to 100
  characters as the chat's drawer cuts it. An unread row also carries its own dot, part
  `row-unread`, beside the status mark rather than in its place. Pills draw no detail. The time is
  written again once a minute, and when a hidden page is shown. Setting `formatRelativeTime` on the
  chat fires nothing: call `refresh()` after it, or the next minute picks it up.
- **`renderRow(row)`**, a property, draws a row's content yourself: the node it returns goes
  inside the row's button in place of the title, mark and detail, so the row still selects on a
  click and keeps its rename and delete. Return `null` to draw the built-in row; set the property
  to `null` to stop. Since the node sits inside a button, give it no controls of its own, and a
  time in it is yours to keep current. The built-in mark is not drawn beside your node: to show the
  row's state, read `row.status` and style your own node by it.
- **Rename.** Under **`data-rename`** (`rename`) each row carries a rename button beside its
  delete. It swaps the row for a field holding the title; Enter or leaving the field renames
  through `chat.renameThread`, which retitles the chat's header and tab and the store, and Escape,
  an empty title or an unchanged one leaves it. A redraw while you type keeps the text. A chat
  object without `renameThread` (it is optional on `ThreadsChat`) gets no rename button.
- **The empty slot.** A child with `slot="empty"` replaces the list mode's empty text, such as
  a first-run prompt; the text is the slot's fallback. Pills draw neither. It shows, and the host carries
  `data-empty`, only once the store has answered that there is nothing.
- **Loading and failed.** With no rows yet, the list says that it loads once that takes 300 ms. When the store could not
  be read it says so beside a **Try again**, and the rows it had stay. In pills both stand before the strip, on its one
  line, with the words cut short where there is no room. A store says that it failed by rejecting `listThreads`, or as in
  [A list that could not be read](durability.md#a-list-that-could-not-be-read).
- **A refused rename or delete** puts the row back as it was and says why after it, until the next pick, rename or
  delete. One made in the chat's drawer or through its API puts the row back here too, and the drawer says why.
- **Another person.** When the chat's [`user-key`](durability.md#who-the-stored-conversation-belongs-to-user-key)
  changes from one person to another, the rows go at once, before the next person's are read. A first key keeps them.
- **`refresh()`** reads the store again. The list does so after every thread, title and
  run-finished event, and takes the rows of every `ag-ui-threads-change`; call it when something else
  changed the store, such as another tab. **`threads`** *(read-only)* is the rows on screen, as the
  store last listed them. A redraw keeps keyboard focus on the row, delete or confirm it was on.
- **`strings`** translates every piece of text (`label`, `untitled`, `empty`, `delete`,
  `deleteConfirm`, `deleteYes`, `deleteNo`, the marks' `running`, `waiting`, `failed`,
  `unread`, the picked row's `opening`, the rename's `rename` and `renameInput`, the list's `loading`,
  `unavailable`, `outdated` and `tryAgain`, a refusal's `renameFailed`, `renameRefused`, `deleteFailed` and
  `deleteRefused`, where `{reason}` is the server's, and the times' `justNow`, `minutesAgo`,
  `hoursAgo`, `daysAgo`, `weeksAgo`, where `{n}` is the count), merged over the English, so `{ deleteNo: "Abbrechen" }`
  changes that one string.
- **Styling.** Parts `list`, `row` (plus `row-active` on the thread on screen and
  `row-child` on a row under its parent), `children` (the group under a parent's row), `row-button`,
  `mark` (plus `mark-running`, `mark-waiting`, `mark-failed` or `mark-unread`), `row-time`,
  `row-preview`, `row-unread`, `row-opening` (and `spinner` in it), `list-notice` (and `load-failure`,
  `load-failure-text` and `load-failure-retry` in it), `row-refused`, `rename`, `rename-input`, `delete`, `confirm`, `empty`; slot
  `empty`. The chat's colour tokens apply, plus `--ag-ui-danger` (the delete
  confirmation, filled with it, and the failed mark), `--ag-ui-on-danger` (the text on it),
  `--ag-ui-waiting` (the waiting mark) and the [control sizes](theming.md#control-sizes): a row's
  icons and the confirmation are `--ag-ui-control-size-md`, and `--ag-ui-control-size-sm` in pills.
  The list takes the light or dark half of each colour from the page's own `color-scheme`, since it
  sits in your chrome rather than in the chat's. The host carries `data-empty` when the chat has no conversations.

The main `/bundle` does not carry the element. Without a build step, load
`/threads/bundle` beside it:

```html
<script type="module">
  import { defineChat } from "./agents-web-components.bundle.js";
  import { defineThreads } from "./agents-web-components.threads.bundle.js";
  defineChat();
  defineThreads();
</script>
```

## Child sessions

A thread that another one started, such as a [child session](tool-calls.md#child-sessions), is
drawn under it when its row names a `parent` the list also holds. Nothing turns this on.

- **A rail** steps the group of children in from its parent's row, and a child's own children one
  step further. **A bar** stays on its one line: a child's pill follows its parent's and has a
  dashed edge.
- **Order.** A child goes where its parent is, whatever its own date; siblings keep the store's
  order. `threads` still holds the rows as the store listed them.
- **A child stands at the top level** when the list does not hold its parent, and rows that name
  each other in a circle are each drawn once.
- **A new list groups again**, so a parent that is listed later takes its children in. Keyboard
  focus and an open rename stay on their row as it moves.
- **`renderRow`** is called for nested rows too; `row.parent` names the parent.
- **Styling.** The group is the part `children`, a list named after its parent for a screen
  reader, and each row in it also has the part `row-child`. To take the step out of a rail:

```css
ag-ui-threads::part(children) {
  padding-inline-start: 0;
}
```

## Thread status

A server with a run store lists each thread with its run's `status`
(`idle`, `running`, `waiting`, `failed`), its `last_read_at`, a `reason` when it failed and, when
it waits, AG-UI `interrupts`. `RemoteConversationStore` (what `data-threads-url` builds) reads
them onto `ThreadMeta` as `status`, `reason` and `interrupts`, and works out `unread`. An older
server, or a mount without a run store, lists none of them and nothing below happens.

- **Unread** is a thread that changed after it was last read, by the server's clock on both
  sides, or was never read (`last_read_at` is `null`), and is not running now. The server keeps
  no mark until a thread is read once, so a thread a routine started shows as unread until it
  is opened, and so does every thread stored before the server kept read marks.
- **Read.** When the element reads a thread (`markRead`), the store posts
  `POST <threads-url><id>/read/`, and only once a list carried `status`, since the route is
  mounted only beside a run store. The thread then reads as read here until it changes again.
  A read made before such a list is held and sent with the first one; a page reloaded before
  any list loses it, and the thread shows unread until opened again.
- **Keeping it fresh is the host's choice, and opt-in.** `data-thread-status="poll"` asks the
  list again every five seconds, or as often as
  [`data-poll-interval`](concepts.md#how-often-a-chat-checks-and-asking-for-a-check) says, with its ETag (a `304` costs nothing); `"stream"` follows the
  same URL as Server-Sent Events, read with `fetch` so the headers and cookie policy apply,
  reconnecting when the server ends it. A server that answers the stream request with JSON (a
  WSGI deployment) is polled instead. Without the attribute the list is read when it always was:
  when the drawer opens, a thread switches, or `<ag-ui-threads>` re-lists. Each list the watch
  receives is counted into the [unread badge](header-and-panel.md#the-unread-badge) and fired as
  **`ag-ui-threads-change`** (`THREADS_CHANGE_EVENT`, detail `{ threads }`), which
  `<ag-ui-threads>` draws. A store of your own takes part by implementing
  `watchThreads(listener, transport)`.
- **With `data-detach-runs` too, the open thread follows the runs its server starts**, and
  `data-poll-runs` does the same with no thread watch (see
  [Runs that outlive their connection](concepts.md#runs-that-outlive-their-connection)). A run
  still going streams in, and one parked on a person is offered. A run that started and ended
  between two checks is drawn as well: the thread is restored where it stands, once per run,
  with what the composer holds, the reader's place and the focus kept. The conversation stays on
  screen until the new one has loaded, and a load that fails changes nothing and is tried at the
  next check. A parked run is offered the same way, and its load fails too when the request for
  what it waits on does. The run log's page names
  the thread's last run once it is over, and the chat compares it with those it has drawn, so
  its own finished run restores nothing and neither does a rename. While the chat is busy the
  check waits. Under the watch, the page is asked for once each time the open thread's row
  moves; under `data-poll-runs`, every five seconds, or as often as
  `data-poll-interval` says. A chat with neither attribute
  asks for nothing and shows such a run when the thread is next opened.
- **A waiting approval is answered where it waits.** Opening a thread whose run is parked on an
  approval (`metadata.kind == "approval"`) shows the approval card on its tool call, as a live
  run's interrupt does, and the answer starts the run again with `resume` built by
  `@ag-ui/client`'s `buildResumeArray`. Asked of the store when the thread is restored
  (`waitingInterrupts(threadId)`, which `data-threads-url` answers from the list with its ETag),
  so it needs no `data-thread-status`. Stop, or leaving the thread, while the person decides
  sends and writes nothing: the run stays parked and is offered again next time. A `question` or
  `external` interrupt, or a mix, is marked waiting and not offered: the server maps every resume
  entry to an approval, so answering one that way would approve it. A host driving its own `AgUiClient`
  answers a parked run the same way with `client.answerParked(interrupts)`, which asks its
  `resolveInterrupts` once and sends the resume.
- **When the server cannot say what a run waits on, the approval is unknown, not gone.** A thread
  opened while the list request fails shows the call as still open (`running...`), with no buttons
  and no word of how the run ended. The next check asks again: it draws the approval, or says the
  call did not finish when the run is over. A check is a poll of `data-poll-runs`, or a list the
  `data-thread-status` watch hands on, or a call of `checkRuns()`, which needs `data-detach-runs`. A polled list is handed on once more after such a failure
  even if it did not change; a stream sends one when the list changes, or when it reconnects.
  With none of these, opening the thread again asks. Where the run log (`data-detach-runs`)
  already says the run is over, nothing is unknown.
  A message sent meanwhile goes out at once and moves the conversation on: the call is answered
  as not finished in that request, the card then says so, and the approval is not looked for again
  until the thread is opened again. One typed while the thread loads waits in the row instead when
  there are no run routes and the watch has already handed on a list: the approval is asked for
  first. A store of your own says "could not ask" by rejecting
  `waitingInterrupts`; an empty list still means that nothing waits. With no
  run routes, one already on offer stays all the same while your list says the thread is `waiting`.
  A row's own `interrupts` count too: a list that names the approval on offer keeps it with no further
  request.
- **An approval given too late approves nothing else.** An approval can be answered on another page while
  this one still shows it. The approval sent from here names only its own interrupt, so the server refuses
  it (404, or 409 while a run goes on) and a newer approval of the thread keeps waiting. With no run
  routes, the chat then loads the thread again: the old card goes, a newer approval is offered where the
  store names it, and what the server said stays below, with no Retry, which would send the turn again.
  A 404 from something else on the way, such as a proxy, looks the same. With a store that cannot say what
  a thread waits on, the approval is then not offered again, not for a later list nor when the thread is
  opened again, until it is opened where the server can say.
  Whether a late decline is refused depends on the server. django-ag-ui up to 0.127.0 takes it and starts
  a run that records the call as denied, so what becomes of a newer approval is up to that run. 0.128.0
  refuses one for a call its record shows is not open, and the chat treats that as it does a refused
  approval.
