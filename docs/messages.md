# Messages

## Markdown rendering

Assistant bubbles render sanitized markdown/HTML via [`marked`](https://www.npmjs.com/package/marked)
(GitHub-flavoured, single-newline line breaks) piped through
[DOMPurify](https://www.npmjs.com/package/dompurify). User messages stay literal text. The
allowlist permits emphasis, code, lists, quotes, headings, links, tables, and — when `allowImages`
is set — images; links are hardened with `target="_blank" rel="noopener noreferrer"`;
`iframe`/`style`/scripting are excluded, as are every `data-*` and `aria-*` attribute and every
`class` but a code fence's `language-*` hint, so model output cannot dress itself up as the
component's own approval or tool-call chrome. The exported helper `renderMarkdown(text)` does this
standalone. `marked` and `dompurify`
are runtime dependencies.

**A message whose HTML nests too deep, or leaves too many formatting tags open, is drawn as typed**,
because a browser takes time quadratic in either and can hang or crash the tab. The whole message is
then one paragraph of characters with its line breaks, none of its markdown formatted, its code fences
included. So is a text nested past what the markdown parser can read, or one that takes it too much
work, as below. The two limits on the HTML:

- **1,000 elements open at once.** An element whose end tag is left out or comes out of order counts as
  still open (an `<li>`, `<p>`, `<dt>` or `<dd>` is closed by the next of its kind), and every
  `<template>` counts, closed or not. Write the end tags of a long table or list.
- **Formatting tags left open** (`<a>`, `<b>`, `<big>`, `<code>`, `<em>`, `<font>`, `<i>`, `<nobr>`,
  `<s>`, `<small>`, `<strike>`, `<strong>`, `<tt>`, `<u>`). At each tag of the message the number open
  is squared and added up, to 2,000,000 at most: 3 open over 220,000 tags, 20 over 5,000, or 100 over 160. More than three alike count as three, and each 1,000 characters of a tag count as one more.

What a code fence or a code span holds is text and counts for nothing, so a long HTML listing in a fence
draws as a listing. The count errs towards more: where it cannot be sure a tag ended, as with a `>` in a
quoted attribute that follows an HTML comment or a `<style>`, it takes the tag as never closed.

**A message that takes too much work to read or draw is drawn as typed too**, and stays as typed in a thread's preview.
The markdown parser reads a nested block again at every level, and the lines under a bullet again at every line. For
each mark that may open emphasis it goes over the marks after it, until one closes it, and it fills each row of a
table out to the width of its header. It looks for an e-mail address again at each `_` of a word, and goes to the
word's end each time. It takes the marks off the end of a web address one at a time, and reads the address again for
each. So a short message could hold the page for seconds. The limit counts work and not time, so a message is drawn
the same on every machine. Of 9,000 markdown files, the one that took the most took under a quarter of it.
What reaches it, about:

- a list 420 levels deep, one item on each line;
- 1,800 lines of 70 characters under one bullet, indented or not, with no blank line and not in a code fence;
- 17 lines quoted one level less each, from `>` 17 times down to one;
- a quote of 2,700 lines where every other line is a bullet and the next has no `>`;
- tables of 150,000 cells in all, with those a short row leaves out: 380 columns over as many rows of one `|`;
- 8 KB of unclosed emphasis with more inside, as `**a *b* ` or `__a _b_ ` repeated, or 15 KB of `~~a ~b~ `;
- 750 lines of `**Name:**value and more text here` with no blank line between them: with no space after it, the second
  `**` closes nothing;
- 14,000 `*` or `_` in a row, with one after them that closes emphasis;
- one word of 17,000 letters with `!@` after them, 24 KB of `_ab_` repeated, 45 KB of a path like `some_long_name/`
  repeated, or 200 KB of URL-safe base64. 64 KB of base64 or of an ordinary URL reads fast, and the message around it is
  formatted;
- 24,000 marks in a row at the end of a web address, as `_`, `*`, `)` or `.`, or 45 KB of entities such as `&lt;`. An
  address of 64 KB with a few marks after it is still a link;
- 900 KB of spaces in a row within a line;
- 3 MB of ordinary markdown.

The limit covers nested blocks, lines under a bullet, tables, emphasis, runs of spaces, the look for an e-mail address
and the marks at the end of a web address, and not every text the parser is slow on.

A long run of spaces within a line's text is formatted too, up to about 900 KB. With line breaks kept, the parser looks
for a line's end from each space of a run, and reads the rest of the run every time. The component has it read a run of
1,000 or more in pieces, so a line with 256 KB of spaces is drawn in about a tenth of a second, whether the run is in a
sentence, in emphasis, in a link, in a table's cell or at the line's end. Tabs were never slow.

An animated 3-dot "thinking" indicator (`role="status"`, with an aria-label) appears before the
first token and between tool rounds, honouring `prefers-reduced-motion`. It has no public API.

### Links in an answer

A plain click on a link in an assistant bubble fires **`ag-ui-link`** on the element before the
browser follows it. The event bubbles, is composed and is cancelable; its `detail` is a
`LinkDetail`: `href`, the link's target resolved against the page (what the browser would open),
and `messageId`, the answer's AG-UI id, or `null` while the answer is still streaming and for one
that carries no id. Calling `preventDefault()` keeps the browser from following the link, so a
single-page app can route its own pages in place with the panel still open:

```js
chat.addEventListener("ag-ui-link", (event) => {
  const url = new URL(event.detail.href);
  if (url.origin === location.origin) {
    event.preventDefault();
    router.push(url.pathname + url.search + url.hash);
  }
});
```

Nothing changes without a listener: a link opens in a new tab, as it always has. The component
routes nothing by itself, through `routeMap` or otherwise. A click with Ctrl, Cmd, Shift or Alt
held, or with any button but the main one, fires no event and stays the browser's (a new tab, a
new window, a download). So does a link with a `download` attribute, and a click that something under
the element had already cancelled. The event covers:

- the links an answer's markdown draws, and the source links under an answer that cites them;
- the links in an [A2UI surface](server-pushed-ui.md#a2ui-surfaces) in the chat, and its `openUrl`;
- the same two in a [saved widget](widget.md#links), `<ag-ui-widget>` or a card of `<ag-ui-widgets>`;
- a link in the body of an `<ag-ui-answer>` ([Links in the answer](answer.md#links-in-the-answer)).

A link anywhere else in the transcript (a footer, a tool card, what your own activity renderer drew)
fires nothing and behaves as before. The name is exported as `LINK_EVENT`.

**In a surface or a widget** `messageId` is always `null`. A link there covers one that a
[component of your own](server-pushed-ui.md#a-hosts-own-components) draws, unless its own click handler
cancels the click; a link inside that component's own shadow root fires nothing. For `openUrl`, `href` is the URL after its checks, so a refused one never reaches
you, and `preventDefault()` keeps the new tab from opening. It is a button's action and not a link, so
the event fires whatever key is held.

The event bubbles through every element around it and is fired once for a click, so one listener on
`document` hears the chat, the widgets and the answers of a page.

### Incoming-text animations

The `data-text-animation` attribute controls how a fully-received assistant message reveals:
`none` (default) / `fade` (a CSS fade) / `word` (JS word-by-word via the internal `wrapWords`
reveal). It honours `prefers-reduced-motion` (collapsing to instant).

```html
<ag-ui-chat endpoint="/agent/" data-text-animation="word"></ag-ui-chat>
```

## Follow-up suggestions

The agent can offer the *next* question, not just answer this one. Registered
skill chips are static and host-configured, so they can say "summarize this" but
never "want me to update the shipping address too?" after a tool has run.

The server pushes an `ACTIVITY_SNAPSHOT` under the `suggestions` type — with
a server helper such as `suggestions_activity([...])`. The component draws each prompt as
a chip; clicking one sends it as the user's message, exactly as if they had
typed it.

```json
{ "activityType": "suggestions",
  "content": { "prompts": ["Update the shipping address too"] } }
```

**Chips are content.** They ride the same activity envelope as charts, so they
persist and a reload puts them back, and a set pushed under an id already on
screen replaces that row rather than adding a second one.

At most **4** prompts of **120** characters each — `MAX_SUGGESTIONS` and
`MAX_SUGGESTION_CHARS`, both exported. The server-side helper *raises* past
those bounds while this side silently drops: that asymmetry is deliberate, since
the producer can report the problem and the client cannot.

Nothing to enable. A `suggestions` activity from a server that pushes one is
drawn; an `activity_type` this component does not know is ignored, which is what
the open field is for.

## Localizing the timestamps

The relative timestamps in the thread drawer and checkpoint panel (`"5m ago"`,
`"2d ago"`) come from the component's strings, **without `Intl`**. They are
deliberately locale-neutral: a component that guessed a locale would disagree
with the page it is embedded in, and being wrong in a second language is worse
than being neutral in one.

That is a good default and a bad requirement, so it is replaceable:

```js
const rtf = new Intl.RelativeTimeFormat("de", { numeric: "auto" });
chat.formatRelativeTime = (ts) =>
  rtf.format(Math.round((ts - Date.now()) / 60000), "minute");
```

It is called for each row when the list is drawn, and again **every minute while the list is open** and
the page is visible, so keep it cheap. The property is read at each call: one set while a list is open
is used from the next minute.

`relativeTime` is exported too, for a host that wants to build on the built-in
rather than replace it.

## Message actions: copy, retry, feedback

Every finished assistant message carries a small row of actions beneath it —
a **sibling** of the bubble, never a child, so the buttons never join the
message's own text.

The rows of a run's answers come together, once the run is over, however it ended: finished,
stopped, failed or at its round limit. A sentence the agent says before a tool call has none while
the run goes on, and neither does one above an approval that waits for you. The rows of earlier
turns stay as they are meanwhile, but for Retry, which is hidden until the run ends; a keyboard that
was on one is moved to the composer as the run starts.

- **Retry** re-asks the question. History is truncated to the most recent user
  message inclusive and the run repeats, so the agent answers what it was asked
  rather than being told its last answer was wrong. After `chat.run`, Retry
  answers for the action instead: it asks for a refused one again, unchanged, and
  is not offered once the action's run started (see *Starting a run with
  forwarded props*).
- **Copy** puts the message's text on the clipboard, and says so on the button.
  A refused clipboard permission is reported there too, rather than thrown.
- **Thumbs up / down** fire `ag-ui-feedback` (wired below) and **store nothing**.
  **Off unless you ask for them** — `data-message-actions="copy,retry,feedback"`.
  Without a listener the buttons still latch, so a reader is told a rating was
  taken while nothing recorded it.

Retry sits on the **last** answer only. Re-running an older turn is branching,
and for a page-driving agent editing a past turn is not neutral — those turns
clicked buttons, and re-running turn 3 does not un-save what turn 5 saved.

!!! note

    A retried turn **re-runs its tools.** The previous attempt already did what it
    did, and this does not undo it. Confirmation still applies, so a destructive
    tool asks again — unless the user waived it for this session with
    *Always allow*.

A failed run gets the same row, with Retry and Copy and no rating: error text is
what people paste into a bug report, but "the connection dropped" is not a
statement about answer quality and mixing it into feedback makes that signal say
less. This is why a dropped connection is still rendered as an **error** rather
than demoted to a run notice — a notice "never settles, takes no action, and
carries no controls", and a failure with a way back needs one.

The row can be trimmed, or removed, with `data-message-actions` — a comma list of
the actions to keep, or `="false"` for none at all:

```html
<!-- copy only: nothing here listens for a rating, and the surface forbids re-runs -->
<ag-ui-chat endpoint="/agent/" data-message-actions="copy"></ag-ui-chat>
```

The default is `copy,retry`. Those two work with nothing wired; the rating pair
needs a listener, so it is asked for rather than assumed.

### What Copy puts on the clipboard

Both flavours of the message: `text/plain` for anywhere, and `text/html` for a
target that understands it. A table therefore pastes into a spreadsheet as
columns and into a document as a table.

The plain flavour is serialised structurally rather than read off `textContent`,
which is the obvious source and loses everything: it concatenates descendants
with no separator, so a table arrives as one unbroken run of cells with the
headers welded to the first row. Rows are tab separated because that is what a
spreadsheet splits on; list items keep their bullets and numbers; a code block
keeps its own whitespace.

Both flavours are taken from a copy of the message with the component's own
buttons removed. The code blocks' copy buttons live *inside* their `pre`, so
they are descendants of the message: before this, copying an answer containing a
code block copied the word Copy along with it.

A host that drives its own bar gets the same by passing `html` alongside `text`
to `attachMessageActions`; with `text` alone the clipboard gets plain text only,
exactly as before.

### Sizing and theming the row

The controls are icon-only, so the whole box is the target. It is sized from
`--ag-ui-action-size`, with a floor rather than a fixed height so the compact
density cannot shrink it below the 24px that keeps it reliably tappable.

Each control draws its own label on hover **and on keyboard focus**. That is not
the `title` attribute repeated: a `title` never appears on focus, so an
icon-only button is unnamed for anyone tabbing to it. On a touch device, where
there is no hover to reveal it and it would sit over the answer, it is not
drawn at all.

```css
ag-ui-chat {
  --ag-ui-action-size: 28px;        /* the control box; floors at 24px */
  --ag-ui-action-icon-size: 15px;   /* the mark inside it */
  --ag-ui-tooltip-bg: #1f2430;
  --ag-ui-tooltip-fg: #f5f6fa;
}
```

To swap a mark for your own, style its part — `message-action-icon-copy` and its
siblings. A slot would be the better channel and cannot be used: these repeat
once per message, and a named slot can only be filled once.

It is per-action rather than one switch because the three disappear for
different reasons. Thumbs are only useful to a host listening for
`ag-ui-feedback`, and two buttons that lead nowhere are worse than none. Retry
re-runs the agent, which a constrained surface may not permit. Copy is the one
nobody objects to — and with a single switch, dropping either of the others would
have cost it too. Nothing survives, and no row is built at all: an empty row
still takes its margin and still announces itself as a group of actions.

`retryLastTurn()` is public, for a host driving its own message UI.

```js
await chat.retryLastTurn(); // false when there is nothing to ask again, a run is in flight, or a restore is loading
```

### Storing a rating

`ag-ui-feedback` names the message that was rated, so a host can file the
rating against it rather than against its text — two answers can read the same,
and nothing about the text survives a reload:

| Field | Type | What it is |
| --- | --- | --- |
| `messageId` | `string` | The AG-UI id of the rated assistant message: the id it streamed under (`TEXT_MESSAGE_START` / `TEXT_MESSAGE_END`), or the stored message's `id` when it was restored from history. A restored answer whose store returned no id offers no rating pair, since a rating has to name a message. |
| `threadId` | `string` | The conversation it belongs to: the element's thread when the message was drawn. |
| `runId` | `string`, optional | The run that streamed it, as that run's `RUN_STARTED` named it. Text a sub-agent streams through the parent run carries the parent's `runId`. **Absent on a restored message** — an AG-UI message carries no run id, so there is none to give and the key is left out rather than guessed. |
| `content` | `string` | The message's text, as rendered. |
| `rating` | `"up"` \| `"down"` | Which button. |
| `withdrawn` | `boolean` | `true` when the press took that rating back, so the message has none now; `false` when it gave one. |

An answer is rated good or poor, never both. Each press fires one event: pressing the other
button releases the first and reports only the new rating, which replaces what you stored.
A listener that ignores `withdrawn` files a rating the reader took back as a new one.

```js
chat.setAttribute("data-message-actions", "copy,retry,feedback");
chat.addEventListener("ag-ui-feedback", (e) => {
  const { messageId, threadId, runId, rating, withdrawn } = e.detail;
  // Keyed by message: rating the same answer again replaces the earlier rating.
  const url = `/api/threads/${threadId}/ratings/${messageId}/`;
  if (withdrawn) {
    fetch(url, { method: "DELETE" });
    return;
  }
  fetch(url, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ rating, ...(runId === undefined ? {} : { runId }) }),
  });
});
```

!!! note

    **A restored message is named by whatever `id` the conversation store returns
    for it.** The built-in browser store saves the conversation as it streamed, so
    there a message keeps its id across a reload. With `data-threads-url` or a
    `conversationStore` of your own, the conversation comes back from your server,
    and a message keeps its id only if the server persists the ids it streamed:
    one that stores the conversation under fresh ids makes a rating made live and a
    rating made after a reload name the same answer by two different ids. Live,
    the id is always the one on the wire.

### Your own buttons in the row

`messageActions` adds the host's own buttons to a finished answer's row — *Create a
ticket from this answer*, *Insert into the editor* — after copy, retry and the rating
pair, with the same focus, hover and keyboard behaviour. It is a function of the answer,
asked once per finished assistant message, live and restored:

```js
chat.messageActions = (message) => [
  { id: "ticket", label: "Create a ticket", icon: TICKET_SVG },
  { id: "insert", label: "Insert into the editor" },
];
chat.addEventListener("ag-ui-message-action", (e) => {
  const { id, messageId, threadId, content } = e.detail;
  if (id === "ticket") openTicketForm({ threadId, messageId, body: content });
});
```

The hook is handed `{ id, content }`: the answer's message id and its text as rendered,
the same text Copy puts on the clipboard. It gets no metadata and no `restored` flag;
`renderMessageFooter` has both, for a footer that needs them. Like that hook it should be
pure, since a restored answer asks again on every thread load; a throw adds no buttons
and is logged, and the rest of the row still draws.

| `MessageAction` field | Type | What it is |
| --- | --- | --- |
| `id` | `string` | Names the action in the event and in its part, `message-action-<id>`. Letters, digits, `-` and `_`; not `copy`, `retry`, `up` or `down`, and not starting with `icon` or `label` (as a whole word), which would take the icon or label holder's part. An action with a bad or repeated id, or an empty label, is dropped with a console warning. |
| `label` | `string` | The accessible name and tooltip; drawn as the button's text when there is no icon. |
| `icon` | `string`, optional | An SVG string. It is sanitised with DOMPurify's SVG profile before it is drawn, so scripts, event handlers and foreign content are removed; markup that leaves no `<svg>` behind draws the label instead. |

A press fires `ag-ui-message-action`, bubbling and composed, with `{ id, messageId,
threadId, content }`; `content` is read at the moment of the click. The component does
nothing else with it.

Only finished assistant answers with a message id are asked: user messages get no action
row, a failed run is not an answer, and a restored answer whose store returned no id has
nothing for the event to name. The hook is independent of `data-message-actions`, which
selects among the built-in actions; with `="false"` the row holds the host's buttons alone.
It is called once for each answer when the run that wrote it is over, so a hook set during a run
applies to that run's answers.

## Sources an answer cites

When the model says which sources back its answer (pydantic-ai's
`TextPart.citations`, carried by a server that sends them), the answer gets a
collapsed **Sources (n)** list under its text, above the action row. Nothing to
opt in to: an answer with no citations looks as before.

The list reads the assistant message's `metadata.citations`: live from the
`TEXT_MESSAGE_END` that closes it (which `@ag-ui/client` 1.0 also folds onto the
message it saves), and after a reload from the stored message the thread
endpoint returns. Each entry is pydantic-ai's `Citation` in its JSON form:

| Key | Drawn as |
| --- | --- |
| `sources` | One line per source. A `web` source is a link to its `url` (only `http` and `https` become links; anything else is shown as text), named by its `title` or else the URL. A `document` source is its `title`, else its `document_id`, else the string `citationDocument`. Each of `excerpts` is quoted under it. |
| `anchor` | `{kind: "content", start, end}`: the cited range of the answer, quoted. `{kind: "marker", ...}`: the model's own marker such as `[1]`, shown as code. `null`: sources only. |

`start` and `end` count UTF-16 code units into the message's own `content`, so
`content.slice(start, end)` is the range. The range is quoted rather than
highlighted in the bubble, because the offsets index the markdown source and the
rendered text is shifted by its syntax. An anchor that does not fit the text is
dropped and its sources kept; a citation with no usable source is dropped.
Titles, URLs and excerpts go in as text, never as HTML.

**Live and reloaded copies can differ.** Text on both sides of a file part streams
as two messages, each with its own citations, and is stored as one message
joined by a newline under a fresh id, its citations indexing the joined text. So
the answer draws as two bubbles live and one after a reload, each list read
against its own text. A rating given live names the streamed ids; after a
reload, the stored one. A split around reasoning or a provider compaction is stored
under the ids it streamed, so it draws and rates the same either way.

Copy and a rating's `content` leave the list out. Style it through the
`citations` part and the parts inside it, listed under
[Theming](theming.md#parts-and-slots). Its words are the strings `citations`
(token `{count}`) and `citationDocument`.

## The model a fallback answer came from

When a run's first model fails and a fallback model answers (pydantic-ai's
`ModelFallback`, or the agent runtime's own fallback helper), the answer gets a
muted **Answered by openai:gpt-5** line under its text, above its sources. Nothing to
opt in to: an answer the request's first model gave shows no line.

The line reads the assistant message's `metadata`, as a server that sends them
writes it: live from `TEXT_MESSAGE_END`, and after a reload from the stored message.
It is drawn only when `model_fallback` is `true` and `model_id` is a non-empty string,
and it names `model_id` as the server sent it (the id the model was configured by).

Copy and a rating's `content` leave the line out. Style it through the
`answered-by-model` part, or reword it with the string `answeredByModel` (token
`{model}`).

## A note and a footer under each answer

`data-answer-note` draws one muted line under every finished answer, the same text
under each, for example where the answers come from:

```html
<ag-ui-chat endpoint="/agent/" data-answer-note="Answered from your workspace data"></ag-ui-chat>
```

The attribute turns the note on and gives its text. A non-empty `strings.answerNote`
replaces that text, so a translated chat keeps one attribute and sets the note per
locale with the rest of its [strings](i18n.md). Read per answer: setting it later
changes the next answer, and a reopened thread redraws with the current value.

For content that differs per answer, set `renderMessageFooter`. It is handed a
`FooterMessage` and returns a node, or `null` for none:

```js
chat.renderMessageFooter = (message) => {
  const sources = message.metadata?.citations?.length ?? 0;
  if (sources === 0) return null;
  const line = document.createElement("small");
  line.textContent = `${sources} sources`;
  return line;
};
```

| `FooterMessage` field | |
| --- | --- |
| `id` | The message id, when the stream or the store named one; else `undefined`. |
| `content` | The answer's text as the model wrote it (markdown, not the rendered HTML). |
| `metadata` | The message's metadata as it arrived, unread: narrow it before use. |
| `restored` | `true` when the answer was redrawn from history rather than streamed just now. |

The renderer follows the [activity renderer's](server-pushed-ui.md) contract, for the
same reason: a restored answer is redrawn on every thread load, so it is a pure,
deterministic function of the message with no effect outside the node it returns. A
throw draws nothing for that answer and is logged; the rest of the transcript draws.
A framework that mounts into the node unmounts in `disposeMessageFooter(node)`, called
once for each node the component takes out of the transcript: a new chat, a thread
switch, a retry's redraw, or the element leaving the document.

Both sit in one `message-footer` part, after the answer's action row: the note as the
`answer-note` part, then your node. A failed run's message gets neither. Copy and a
rating's `content` leave both out, since neither is inside the answer's bubble.
Nothing changes for a host that sets neither.

## Quoting a selection

Select any text in the transcript and a small **Quote** offer floats beside it.
Taking it drops the selection into the composer as a markdown blockquote and
leaves the caret on a fresh line under it — a quotation is how a question
narrows to one part of an answer, so nothing is sent until you say what you are
asking.

Quoting **appends**, after whatever is already typed, so a second quotation is a
second thing being asked about rather than a replacement for the first. Long
selections are capped at 500 characters: select-all-then-quote is a gesture the
transcript already answers, and pasting the whole conversation back costs tokens
to say nothing.

Set `data-quote-selection="false"` to turn the offer off. The `quote-selection`
`part` styles it.

### The half that matters: selection in **your** page

The transcript is the easy half. A chat mounted beside a table, a diff or a
report is sitting in the surface the user actually works in — and *that*
selection is one no hosted chat can reach.

`offerQuoteInPage()` extends the same select-then-offer gesture to the whole
page. It is opt-in, because it listens on your document:

```js
const stop = chat.offerQuoteInPage();       // the whole page
chat.offerQuoteInPage(document.querySelector("#report")); // or one region
```

For a deliberate trigger instead of a selection, `quote(text)` is the seam
underneath:

```js
// "Ask about this row" — a button on each row of your own table.
row.querySelector(".ask").addEventListener("click", () => {
  chat.quote(row.innerText);
});
```

`quote()` never sends — pair it with [`sendMessage()`](quickstart.md#sending-from-your-own-ui)
if you want a one-click "explain this" that skips the composer entirely.

> **Do not write the four-line version of `offerQuoteInPage()`.**
> A `mouseup` listener that quotes every settled selection appends to the
> composer on every drag the user made to *read*, to copy, or to fix a typo —
> and it cannot tell a selection in your prose from one inside the user's own
> half-typed `<input>`, because Chrome reports a field's internal selection
> through `document.getSelection()` as an ordinary range over the field's
> **wrapper**. The text reads back perfectly and nothing about the range says
> where it came from; the only signal is `document.activeElement`. That guard,
> plus skipping the widget's own transcript, plus retiring a fixed-position
> affordance on scroll, is what the method is for.

> **Reading a selection out of a shadow tree takes care too.**
> Engines disagree about what `document.getSelection()` reports for a selection
> made *inside* a shadow root: WebKit rescopes the endpoints to the host element,
> so you get the whole widget and none of the words, while Chromium hands back
> the shadow nodes directly. `getComposedRanges` settles it, and this component
> uses it where it exists. `quotableSelection(container, roots)` is exported if
> you have the same problem in your own component.
