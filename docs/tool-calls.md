# Tool calls and sub-agents

## Tool-call display modes

How tool calls are drawn is set via the `data-tool-display` attribute (or `toolDisplay`
property), one of `grouped` / `inline` / `minimal` / `compact` / `full` (default `grouped`; an
absent or unknown value reads as `grouped`):

- `grouped` — the default. A run's consecutive tool calls fold into one quiet row, **"Worked
  through 5 steps"**, with a note such as **"1 failed"** beside it, and the calls one click down
  as compact rows, or in the mode `data-tool-group-display` names. Anything else in the turn (text, a confirmation, a question) ends the group, and
  the next call starts a new one; a call's own rendered output does not. A group of one call shows that call's own label. See
  [The step group](#the-step-group).
- `inline` — the lightest mode: a single status row (icon + summary, no card chrome) with the
  result behind its own toggle. Reads as one line of the answer — pairs with [the answer
  well](theming.md#the-answer-well).
- `minimal` — tool name + status pill only.
- `compact` — name + status, with arguments *and* result behind a single collapsed toggle.
- `full` — arguments visible, result behind the toggle. The default before `grouped`: set
  `data-tool-display="full"` to keep per-call cards.

Whichever mode is on, a settled card's body holds **two labelled regions** — `Arguments` and
`Result` (or `Error` / `Declined`) — each with its own part, a record drawn as a
[readable list](#readable-arguments-and-results) and anything else pretty-printed. They are
never run together into one block, so where the call ends and the answer begins is always
visible. Style them via the `tool-card-args` / `tool-card-result` parts, their headings via
`tool-card-section-label`, and the whole body via `tool-card-body`.

**A card names its status as a part.** `::part()` takes no attribute selector, so a rule on
`tool-card-status` reaches every outcome alike. The card and its status pill each carry a modifier
beside the base part, one of `pending`, `deferred`, `held`, `done`, `error`, `declined` or `interrupted`,
and it is replaced whenever the status changes. `deferred` is any call that waits for you, an open question
or confirmation included; `held` is an approved one that waits for the run's other approvals:

```css
ag-ui-chat::part(tool-card-error)        { border-color: crimson; }
ag-ui-chat::part(tool-card-status-error) { font-weight: 700; }
```

**The attribute is live.** Changing `data-tool-display` between the four card modes restyles every
card already in the transcript, the way `data-answer-well` does — the modes are pure visibility
over one DOM shape, selected by the shadow CSS from the host attribute. Grouping is decided as
each card is built: switching **to** `grouped` folds only the calls drawn afterwards, and
switching **away** from it flattens the groups already drawn, by CSS, into exactly the cards the
new mode builds (the group stops generating a box and its row is hidden).

### Choosing how a group draws its calls

Under `grouped`, an opened group draws its calls as `compact` rows unless the
`data-tool-group-display` attribute (or `toolGroupDisplay` property) names another of the card
modes: `full`, `minimal` or `inline`. Each draws the regions the flat card of that mode draws,
laid out as a row of the group's list rather than as a boxed card. An absent or unknown value
reads as `compact`; a host that wants the boxed cards back sets `data-tool-group-display="full"`.

```html
<ag-ui-chat endpoint="/agent/" data-tool-group-display="full"></ag-ui-chat>
```

It is read only under `grouped`. Under one of the four card modes the groups are flattened into
that mode's cards and the inner value is ignored; switching back to `grouped` applies it again.
It is live like the outer attribute: changing it restyles groups already in the transcript.

A call waiting on an approval shows its arguments and its Approve and Deny buttons in every inner
mode, as it does in every card mode. Neither button takes focus when the group opens for it: see
[Where focus goes when a card asks](#where-focus-goes-when-a-card-asks).

### The step group

Under `grouped` the row reads, by state:

| State (also the part `tool-group-<state>`) | Label | Mark |
| --- | --- | --- |
| `running` | "Working through 3 steps", and the running step's label as a note | spinner |
| `waiting` | "3 steps", with "1 waiting for you" (the ones not answered yet), or "waiting for the others" when the rest are in another group | accent dot |
| `done` | "Worked through 3 steps" | check |
| `error` | "Worked through 3 steps", with "1 failed" in the danger colour | error mark |
| `interrupted` | "Worked through 3 steps": none succeeded or failed, and one did not finish | the card's not-finished mark, muted |
| `declined` | "Worked through 3 steps": every one was declined | the card's declined mark, muted |

The check says a step succeeded, so a row settled on `done` has at least one that did. The
marks of `interrupted` and `declined` are the ones the card draws, and follow the same
[tokens](theming.md): `--ag-ui-ico-interrupted`, or a glyph of your own in
`--ag-ui-tool-icon-interrupted`, which wins, in every theme, and for a declined call
`--ag-ui-ico-declined`, or `--ag-ui-tool-icon-declined` under `classic` and `code`.

"N declined" is added as a note whenever a step was declined, and "N not finished" whenever a run
ended before a step did. While the group is folded, "N
pre-approved" is added when a reviewer model or a routine approved calls in it with no one asked;
opened, each of those cards says so itself and the row drops the count. `data-count` carries the number of steps and `data-open` whether the cards are showing; the head is a button with `aria-expanded`.

- **It opens itself while a step waits on you.** A server-side approval renders inside the gated
  call's own card, so a folded group would hide the question it is asking: the group opens when a
  step goes `deferred`, once per wait, and stays folded if you fold it again. It opens before the
  approval is drawn, so the approval scrolls into view, and it can take
  [focus](#where-focus-goes-when-a-card-asks) when nothing on the page holds it. A client-side
  confirmation and an `ask_user` question render in the answer beside the group rather than inside
  a card, so they are in view without it opening; the row still reads `waiting` ("1 waiting for
  you") while one is open, as the card carries a `data-asking` flag for the group to read, and its
  `data-status` stays `pending`.
- **A one-step group is named after its call, and the card's head is not repeated inside.** A turn
  with exactly one call reads as that call's label ("Fill field"), and the opened list shows the
  card without its own `tool-card-head` (the row's state mark and notes carry the status). The
  Details toggle and arguments stay, except under `data-tool-group-display="minimal"`, where the
  card is only its head: there the row draws no chevron, though it still opens for an approval. A
  call that records a decision or a pre-approval keeps that one note from its head, and its row
  opens onto it with a chevron, under minimal and with no arguments or result too. A card display
  mode keeps the whole head. A run that grows to two calls brings both heads back.
- **A running sub-agent does not open it.** The row keeps its spinner and names the delegation
  instead, "Delegated to researcher" (the `subAgentDelegatedTo` string). While the server can stop
  it, the folded row has a [Stop](#stopping-a-delegation) beside its head.
- **Repeated labels are told apart.** Two "Fill field" steps read "Fill field" and "Fill field
  (2)": the ordinal is an element of its own (part `tool-card-repeat`) beside the card's name, so
  `tool-card-name` is never rewritten, and a card mode hides the ordinal.
- **Rendered output stays in view.** A tool's `render` output is placed after the group, in call
  order, rather than inside it, so a chart is never one click down. It does not end the group: a
  later call joins the group above it, which is also how a restored conversation draws the run.

Parts: `tool-group` (with the state beside it as `tool-group-waiting`, `tool-group-running`,
`tool-group-done`, `tool-group-error`, `tool-group-interrupted` or `tool-group-declined`), `tool-group-head` (the button), `tool-group-icon`, `tool-group-label`,
`tool-group-meta` (holding one `.tool-group-note` per note), `tool-group-stop`, its mark
`tool-group-stop-icon` and
`tool-group-stop-error` (see [Stopping a delegation](#stopping-a-delegation)), `tool-group-list` (the cards), and
`tool-card-repeat` on a repeated step. The focus ring is `--ag-ui-ring` and the disclosure chevron
`--ag-ui-ico-chevron`. Strings (`strings` / `data-strings`): `toolGroupSteps`,
`toolGroupWorking`, `toolGroupWorked` (each with `{count}`, always 2 or more), `toolGroupWaiting`,
`toolGroupFailed`, `toolGroupDeclined`, `toolGroupInterrupted`, `toolGroupPreApproved` (each with `{count}`) and
`toolStepRepeat` (with `{n}`).

```html
<!-- Keep per-call cards, as before grouped was the default -->
<ag-ui-chat endpoint="/agent/" data-tool-display="full"></ag-ui-chat>
```

### While a call is being written

A tool call has a name before it has arguments, and a model may take seconds to write them. So the
card is on screen from the call's start (`TOOL_CALL_START`), with the spinner of a running call and
*preparing...* as its status, and the same card takes the arguments once they are complete. A row of
one step says it in its note. In the meantime the card has no arguments to open, `formatToolPayload`
is not asked about it, and a label filled from the arguments reads as its static one.

A `render_a2ui` call, whose arguments are a whole form, is called *Preparing a form* until it is
complete. A name you give the tool, with `toolSummaries` or in the `data-tools-url` catalog, is used
instead.

- A `load_capability` call and a sub-agent's call draw no early card: the first becomes a
  [notice](skills.md#run-notices-compaction-and-agent-skills), and the second is its panel's to show.
- A page tool still runs only once its call is complete.
- A run that stops, fails or ends first settles the card as *not finished*, and a step's row notes
  it. The chat never had the whole call, so `ag-ui-run-finished` does not list it.
- A call of the same id that starts or completes after that, as when the chat joins again a run the
  server kept going, takes that card's place.

The card has `data-preparing` and the part `tool-card-preparing` beside `tool-card-pending` (and
`tool-card-status-preparing`, `tool-card-icon-preparing`). The words are the strings `toolPreparing`
and `toolPreparingForm`. A client of your own hears the start as the optional
`AgUiClientHandlers.onToolCallStart`.

### Where focus goes when a card asks

An approval, a confirmation and an `ask_user` question are drawn by the run, often while someone is
still typing. So a card never takes focus from what holds it: the composer, a field, button or link
of the page, or a field in an iframe or a shadow root. The next key goes where it was meant to go,
and none answers the card.

A chat inside a frame cannot see what holds focus on the page around it. So where the frame's
document does not have focus, a card takes none, even with nothing focused inside the frame.

When nothing on the page holds focus, an approval or a confirmation takes it on the card itself,
never on a button. No key answers it from there, and `Tab` goes on to its controls. A
question puts focus in its first field, which sends nothing by itself.

| Focus is | Approval, confirmation | Question |
| --- | --- | --- |
| anywhere on the page | stays there | stays there |
| outside the frame the chat is in | stays there | stays there |
| nowhere | the card itself | the first option, or the text field |

After sending with `Enter` the composer still holds focus, so a second `Enter`
does not approve. `Shift+Tab` from the composer goes back to the card's controls.

Taking focus never scrolls. The chat scrolls the card into view, unless the reader has scrolled up,
when the jump button shows instead. It also says in its status region that a card is waiting: `announceAwaitingDecision` for an
approval or a confirmation, `announceAwaitingAnswer` for a question ([strings](i18n.md)).

A host that calls `requestApproval`, `requestConfirmation` or `requestQuestion` itself gets the same
focus rule and nothing more. The card announces nothing and never scrolls itself into view, so
scroll to it and announce it yourself. A host's own `approvalRenderer`, `confirmationRenderer` or
`askUserRenderer` decides where focus goes in what it draws.

### Readable arguments and results

With no configuration, a card draws the arguments, and a result that parses to a JSON object,
as a label/value list rather than as JSON:

- each key is labelled by the rule the card head uses for a tool name (`invoice_id` reads
  "Invoice id");
- a string or an integer is shown as written, keeping its line breaks;
- a number with a fraction draws through `Intl.NumberFormat` in the chat's locale (its nearest
  `lang` attribute, else the browser's) with at most two fraction digits and no grouping, so
  `1234.5678901` reads `1234.57` and `0.004` reads `0`; View raw keeps the exact value, a
  host that wants another rule formats it in `formatToolPayload`, and the
  [lists a person approves a call from](#exact-values-on-the-cards-that-ask) do not round;
- `true` and `false` read as `toolPayloadYes` / `toolPayloadNo`, and `null` or an empty string
  as `toolPayloadEmpty`;
- in a result, a nested array is drawn as its length (`toolPayloadItems`, "Items ({count})") and a
  nested object as its key count (`toolPayloadFields`, "Fields ({count})"), unless the page asks for
  [their contents](#nested-objects-and-lists). The arguments always show theirs.

Any other result (an array, a scalar, an empty object, text that is not JSON) keeps the
pretty-print. A region drawn as a list has a **View raw** control in its heading row
(`toolPayloadViewRaw`, then `toolPayloadHideRaw`) that swaps the list for the exact JSON the
card used to show, and back. Every key and value is set as text, never as markup.

A call waiting on an approval shows its arguments in every display mode, so the approver reads
this list too. Parts: `tool-card-section-head` (the heading row), `tool-card-raw-toggle`,
`tool-card-fields` (the list), `tool-card-field` (one row), `tool-card-field-label`,
`tool-card-field-value`; a value the card worded itself is also the part `tool-card-field-value-boolean`,
`tool-card-field-value-empty` or `tool-card-field-value-count`, and one written out as JSON is
`tool-card-field-value-json`. For a script or a test, `data-kind` holds the
same word, `text` for any other value, and `group` or `list` for an opened one.

#### Nested objects and lists

The arguments list opens what is nested in it, so a person approves a call they can read:

- an object is a group of its own rows, under its label;
- a list of plain values is a bulleted list beside its label;
- a list with an object or a list in it is numbered, each element headed by its place
  (`toolPayloadItemOf`, "{index} of {count}"), after the element's own `title` if the schema gives one;
- an empty object or list reads as `toolPayloadEmpty`, except
  [on a card that asks](#exact-values-on-the-cards-that-ask).

How deep it opens depends on the card:

- **A card that asks opens every level**, lists inside lists too, so a person sees all of what they
  approve. Those are the approval card, the tool card of a call waiting on an approval, the confirmation
  and both [consent](widget.md#consent) cards. A value inside more than twenty objects and lists is
  written out as JSON in its place, hidden fields included, and is never counted. There is no setting
  for this: one set low would hide what is approved.
- **Any other tool card opens three levels** of fields, the arguments being the first, and three lists
  inside one another. Anything deeper is drawn as its count, and is in View raw.

A list too tall for its box scrolls in it, and on a card that asks a shade lies on the lower edge until the
end is in view. The approval card's own list has no box, so there only a value written out as JSON scrolls.

A nested field marked [`x-hidden`](#what-the-server-says-about-each-argument)
is left out of the list, as a top-level argument is. A nested value whose every field is hidden (and a
list whose `items` are marked hidden) draws as its count, which says that something is there without
showing it. View raw and Edit as JSON show everything, hidden fields included, and a card that asks
[says how many it leaves out](#arguments-a-card-leaves-out).

A result keeps the counts, since it can hold far more than a call. A page that wants results opened
the same way, in the readable list and in [titled rows](#a-list-result-drawn-as-titled-rows), says so:

```html
<ag-ui-chat endpoint="/agent/" data-tool-result-nested="expand"></ag-ui-chat>
```

The attribute is read as each result is drawn, so a change reaches the results after it. Any other
value, or none, keeps the counts. Parts: `tool-card-field-group` (an object's rows),
`tool-card-field-items` (a list), `tool-card-field-item` (one element) and
`tool-card-field-item-label` (a numbered element's heading). The rows inside keep the parts above.

#### Exact values on the cards that ask

The list on an approval card that [offers editing](#editing-a-gated-call-before-approving-it), the
[confirmation](concepts.md) of a
client-side tool, the question an MCP App or a connector's view asks before it runs a tool, and a
saved widget's [consent question](widget.md#consent) ask a person to agree to a call, so their values
are not blurred:

- a number is not rounded, and a fraction has the locale's decimal sign and no grouping: `0.004` reads
  `0.004`, or `0,004` in German. It is the number the browser read, which holds about 16 significant
  digits: a server that needs more sends the value as a string;
- `null` reads as `toolPayloadEmpty` ("None"), an empty string as `toolPayloadEmptyText`
  ("Empty text"), an empty list as `toolPayloadEmptyList` ("Empty list") and an empty object as
  `toolPayloadEmptyObject` ("Empty object"), at every depth;
- a string of nothing but spaces and line breaks reads as its JSON text, quotes included: `" "`, or
  `"\n"` for a line break;
- a `date-time` argument has its seconds: `10:00:07` where other cards read `10:00`, in the locale's
  own form. A fraction of a second is left out.

The call's own tool card draws its arguments the same way from the moment a person is asked, by an approval
or by a client-side tool's confirmation, and keeps doing so after the answer or a Stop, as the record of what
was asked. Without `approveWithEdits` the approval card lists nothing, and the approver reads that list; a
`confirmationRenderer` may show less than the call, and that list is beside it. Every other tool card, and
every result, draws as described above.

From that moment it also writes a character a person cannot see, or one that turns the text around it, as
its `\u` escape, a tab and a line break aside: a control, a zero-width space or joiner, a direction mark, a
line separator. It does so in the list, under View raw and in a string `formatToolPayload` returns for the
question, as each card that asks does. The approval card's prompt, which the inbox shows too, and the labels
of its edit fields write them out too, since a server puts the raw arguments in its prompt, and so does
everything a view's question quotes: the message it would send, the link it would open, and the names of the
tool and its connector. The edit fields and the JSON field hold the real text, which is what an edit sends,
and an `approvalRenderer` is handed the prompt as it came.

Text that uses these characters on purpose shows them too. A family emoji reads as its three faces with
`\u200d` between them, an emoji drawn in color by a variation selector is followed by `\ufe0f`, and a line
of Arabic, Hebrew or Persian shows its direction marks (`\u200f`) and zero-width non-joiners (`\u200c`)
where they stand. What is sent is unchanged.

A `date-time` argument is still shown in the reader's own time zone; View raw has the text the call
sends, with its offset and any fraction of a second. A view's question reads no
[argument displays](#what-the-server-says-about-each-argument), so it lists that text as it is sent.

#### What the server says about each argument

The arguments list reads more of the tool's schema when it has it: a client tool's own
`parameters.properties`, else the `arguments` projection on the `data-tools-url` catalog's
entry, which a server that emits them, translated, for the request's locale.
Per argument:

- `title` replaces the prettified key;
- `oneOf: [{const, title}]` draws a value equal to a `const` as its `title` (the View raw JSON
  keeps the constant);
- `format: "date"` and `"date-time"` draw a string through `Intl.DateTimeFormat` in the
  chat's locale, when the whole string is a date the calendar has. Under `date` that is
  `YYYY-MM-DD`, drawn as its calendar day. Under `date-time` it is `YYYY-MM-DD`, then `T`, `t`
  or a space, then `HH:MM`, with optional `:SS` and fraction, and an optional `Z`, `z`,
  `+HH:MM` or `+HHMM` offset (or `-`); without an offset the time is read in the browser's
  zone. Anything else is drawn as written: a date-time under `date`, 31 February, hour 24, a
  date with words around it;
- `x-hidden: true` leaves the argument out of the list; View raw and Edit as JSON still show it, and a
  card that asks [says so](#arguments-a-card-leaves-out);
- `properties` says the same of an object's fields, and `items` of a list's elements (see
  [the tools contract](contract/tools.md#nested-arguments)). A nested key it does not describe reads
  under its prettified name.

Where two labels in one object would read alike, or one would be blank, a key with no `title` is labelled with the
exact key instead, as JSON writes it. The approval card's edit fields are labelled by the same rule.

A malformed `arguments` costs only itself: the entry keeps its label. The result region never
reads them, since a result's keys are not arguments; it reads the entry's `result` instead.

#### Arguments a card leaves out

A person should not approve something without being told that it is there. So where the list on a card that
asks leaves out an argument marked `x-hidden`, the card says how many, "1 argument is not shown" or "3
arguments are not shown", with **View raw** beside the line. There is no setting for it. To show an argument
in the list instead, stop marking it.

| Card | Where the line is |
| --- | --- |
| The approval card, under [`approveWithEdits`](#editing-a-gated-call-before-approving-it) | under the list, and under the fields while **Edit** is open. View raw then shows the call with the edits |
| The tool card of a call a person is asked about | in the heading row of its arguments, also once answered |
| The [confirmation](concepts.md) of a client-side tool | above the list |
| The [question before a widget's action](widget.md#consent) | above the list |

In a run that asks about several calls, each card speaks for its own call. An
`approvalRenderer` or a `confirmationRenderer` of your own draws no line, and the tool card beside it does.

The number is of this call, counted as the list is drawn:

- one for each hidden argument or field the call carries, `null` and empty ones too. One that the schema
  marks and the call does not have is not counted;
- a hidden field of a list's elements counts once in each element that has it: two parcels with a hidden
  `insured_for` are two;
- a list whose `items` are hidden counts one for each element;
- a hidden object or list counts once, whatever it holds;
- what is past the twenty levels a card opens is not counted, because it is written out as JSON there, hidden
  fields included. So the number is never less than what is left out.

There is no line where nothing is left out: with no hidden argument in the call, while View raw or the JSON
field shows the whole call, and on an approval or a confirmation whose every argument is hidden, which shows
the exact text at once. Nor is there one over arguments that your
[`formatToolPayload`](#on-a-card-that-asks) draws. It is given every argument, so what it leaves out is for it
to say; View raw stays beside it.

The line comes before the button that runs the call, and describes it, so a screen reader says it with
*Approve*, *Confirm* or *Agree* too. The strings are `argumentNotShown` for one and `argumentsNotShown`, with
`{count}`, for more. The parts are `arguments-not-shown` (the line), `arguments-not-shown-row` (the line and
its control, on the approval, the confirmation and a widget's question), and `approval-raw-toggle`,
`confirm-raw-toggle` and `consent-raw-toggle` (View raw on each), which is `tool-card-raw-toggle` on every card.

#### A list result drawn as titled rows

A server tool's result reads better as the records it holds than as `Items (12 items)`. When the
`data-tools-url` catalog's entry carries a `result` key (django-spec-agents sends one for a
spec whose output marks a label or a handle; see [the tools contract](contract/tools.md#an-entry)),
the result region draws one row per record:

- `result.rows` names the payload key the records sit under (`"items"` for a list or a page);
  without it the payload is itself the one record;
- a field whose role is `label` titles the row (a row without one is untitled);
- a field whose role is `handle` is left out: it is an identifier for other tools, never read out;
- every other field is a label/value pair as the readable list draws it, those with a `kind`
  (`moment`, `duration`, `amount`, ...) first, their row also the part
  `tool-card-field-kind-<kind>`, such as `tool-card-field-kind-moment`;
- the payload's other keys (a page's `page`, `hasNext`) follow as the readable list.

Roles drive layout only: a value is shown as the server sent it, so an ISO timestamp stays one,
and a readable moment is the server's own formatting. View raw still swaps in the JSON, and a
host's `formatToolPayload` still wins. A payload that is not the shape the roles describe (no
list under `rows`, an empty list, a record that is not an object) draws as the readable list,
and an entry without `result` draws as before. A catalog that loads after a card settled, as on
a restored thread, redraws that card's result as rows when it lands. Parts: `tool-card-rows` (the region),
`tool-card-row` (one record), `tool-card-row-title`, then the readable list's own parts.

### Drawing a card's body yourself

A thirty-field result is a wall of JSON where a host wanted a table, or a
sentence. `formatToolPayload` is the seam: it is asked about each region of each
card and may return a `Node` to take it over, a `string` to replace its text, or
`null` to leave the built-in rendering (the readable list, or the pretty-print)
alone. A region the host draws gets no View raw control, except where a
[person is asked about the call](#on-a-card-that-asks).

```js
chat.formatToolPayload = (payload) => {
  if (payload.kind !== "result" || payload.toolName !== "list_orders") {
    return null; // everything else keeps the default rendering
  }
  const table = document.createElement("table");
  // ... build it from JSON.parse(payload.text)
  return table;
};
```

Both halves come through the same hook, told apart by `kind`: `arguments`
carries the parsed record the call was made with, `result` the raw string the
tool returned plus the outcome it settled on. A region a formatter took over is
marked `data-formatted`, and is the part `tool-card-args-formatted` or `tool-card-result-formatted`
beside its own. The mark relaxes the preformatted whitespace the default
JSON block relies on — a table would otherwise inherit it as mangled cell
spacing. Whitespace only: the card's face, frame and scroll cap stay, so one long
payload still cannot stretch the transcript, and a host wanting different
typography restyles the `tool-card-result` part.

This is **presentation, not translation.** The card and the model already read
separate copies of a tool result — the model's is maintained by `@ag-ui/client`
from the same event — so a formatter changes what the person reads and nothing
the agent reads. That is what makes restyling safe here, and it is also why
*rewording* belongs on the server: renamed there, the new wording reaches the
model's prose too, instead of leaving the card disagreeing with the answer beside
it. A returned string is set as text, never parsed as markup — this is not a
second HTML channel into the transcript.

#### On a card that asks

`formatToolPayload` is asked about a call's arguments in each of these places:

| Where | When | `asked` | `source` |
| --- | --- | --- | --- |
| The call's tool card | as it is drawn | absent | absent |
| The same tool card | once more, when an approval or a client-side tool's confirmation is asked, also by your own `approvalRenderer` or `confirmationRenderer` | `true` | absent |
| The confirmation card of a client-side tool | as it is drawn | `true` | absent |
| The approval card, under [`approveWithEdits`](#editing-a-gated-call-before-approving-it) | as it is drawn | `true` | absent |
| The question of an MCP App or a connector's view | as it is drawn | `true` | set |
| A saved widget's question, through [its own property](widget.md#properties) | as it is drawn | `true` | set |

A tool card whose list you declined asks again when the tool catalog changes that list, with `asked` as it then
stands. A result is asked about on its tool card alone. `null` leaves the exact list. The payload's two more fields:

| Field | When | Value |
| --- | --- | --- |
| `asked` | a person is asked to approve the call | `true`; absent otherwise |
| `source` | the call is not the agent's own | `{kind: "mcp-app"}`, `{kind: "connector", name, host}` or `{kind: "widget", id}` |

```js
chat.formatToolPayload = (payload) => {
  if (payload.kind !== "arguments" || payload.toolName !== "pay" || payload.source) {
    return null; // a view's tool may be called "pay" too: only the agent's is ours
  }
  const { amount } = payload.args;
  return payload.asked ? `Pay exactly ${amount}` : `Pay about ${Math.round(amount)}`;
};
```

- **View raw stays** beside what you draw, with the exact call. What you round or leave out is approved all the same,
  and no line says [how many arguments are not shown](#arguments-a-card-leaves-out).
- **A formatter that throws** is logged and the built-in rendering is drawn, as if it had returned `null`. On a call's
  arguments that is so on every card, so the person can still read the call and answer. On a result the tool card
  draws its rows, list or raw text, and opens as usual; the run and a restored transcript carry on.
- Where `asked` is set, a returned string has the characters a person cannot see
  [spelled out](#exact-values-on-the-cards-that-ask), and `args` is a copy, so changing it changes nothing that is
  sent. A node is placed as it is.
- Return a new node each time: a call's tool card and the card that asks about it are on screen together, and one node
  for both is left on the card that asks.
- When a person is asked, what you return replaces what you drew on the tool card before, so text typed into a field
  there is lost unless you return the same node. Focus in a node that is replaced goes to View raw.
- **The tool card stays as it was asked about** once the question is answered or stopped: `asked` is not taken back, so
  it still shows what the person decided on.
- On the approval card you draw what is read, not what is edited. **Edit** and **Edit as JSON** stay under it and open
  the card's own fields in its place; a control in your node changes nothing that is sent.
- `approvalRenderer` and `confirmationRenderer` replace the card that asks, so what you return is not drawn there. The
  call's own tool card is still told `asked: true`, since the person may read the call on it while your UI is open.

A gated call carries the decision (`approved by you` / `declined by you`, part
`tool-card-decision`, attribute `data-decision`) — from the client-side confirmation card and
from the server-side approval interrupt alike. The prompt itself disappears once answered: a
prompt and a record are different objects, and the record is the card.

**The annotation is session-scoped**, like the "run interrupted" notice. AG-UI carries no
approval message — the answer rides `resume[]` as transient run input — so a reload restores the
tool call and its result but not the note that a human waved it through. If you need "who
approved what" durably, that is an audit concern rather than a transcript one; record it
server-side.

A call no person was asked about can still have been approved: by a reviewer model, or by a
routine's standing grant. No interrupt is raised for it, so the tool call card carries the mark.
When a result's `metadata.answered_by` (a server stamps it, live and on the
stored tool message) starts `reviewer:` or `routine:`, the card gets
`data-answered-by="reviewer"` or `"routine"` and a note in its head (part
`tool-card-answered-by`, strings `answeredByReviewer` / `answeredByRoutine`). Any other value,
and a result without the key, render exactly as before. Unlike the decision, the mark survives a
reload, because it is read off the stored message. It is display only: the server's audit record
is the authority.

If a tool's schema carries an `x-summary` string (use `X_SUMMARY_KEY`), the card shows it on the
label instead of the raw tool name.

### A label filled from the call's arguments

A tool can name what this call does rather than what the tool is. An `x-summary-template`
string at the schema root (use `X_SUMMARY_TEMPLATE_KEY`), or a `summary_template` on the
tool's entry in the `data-tools-url` catalog, holds `{name}` placeholders that the call's
top-level arguments fill: `"Search orders for {query}"` called with `{ "query": "acme" }`
labels the card head, and the step-group row, *Search orders for acme*. a server that
emits both from `@tool(summary_template=...)`.

The schema's template comes first, then the catalog's. Each placeholder fills from an
argument that is a non-empty string, a finite number or a boolean. If any placeholder
cannot be filled (the argument is missing, empty, nested or an array or object; the name is
dotted; or the template has a stray brace), the label is the static one, through the chain
above, never a half-filled sentence or literal braces. A filled value is set as text, so
markup in an argument shows as the characters it is. A tool without a template labels
exactly as before.

A placeholder whose argument is an enumerated choice fills with the choice's label, the one the
readable arguments list draws: with `status` declared as `oneOf: [{ "const": "late", "title":
"Running late" }]` (a client tool's `parameters.properties` first, then the catalog's
`arguments`), `"Search orders in {status}"` called with `{ "status": "late" }` reads *Search
orders in Running late*. A value no choice matches, or a tool that declares no choices, fills
with the raw value; a constant matches by strict equality, so `"1"` never matches `1`. Argument
titles and date formats do not apply in the template.

Every card leads with a **status icon** drawn entirely in CSS — a spinning ring while the call
runs, then a check / cross / slash / dotted ring on success / error / decline / not finished.
Re-theme it via custom properties (or the `tool-card-icon` part): `--ag-ui-tool-icon-done`,
`--ag-ui-tool-icon-error`, `--ag-ui-tool-icon-declined`, `--ag-ui-tool-icon-interrupted`
(quoted-string glyphs; the last is unset, and the dotted ring is the image in `--ag-ui-ico-interrupted`) and `--ag-ui-tool-spin-duration` (spinner
speed; the spin respects `prefers-reduced-motion`).

```html
<ag-ui-chat endpoint="/agent/" data-tool-display="compact"></ag-ui-chat>
```

## Delegated sub-agents

A run that hands work to a sub-agent reads as a stall. The parent's
`delegate_task` card sits at "running..." for the child's entire duration —
however many tools the child calls, however long it takes — with nothing on
screen to say anything is happening.

If your server narrates that, the component draws it. The wire is an ordinary
AG-UI `CUSTOM` event named `ag_ui.subagent`, carrying:

| Key | Meaning |
| --- | --- |
| `delegationId` | the **parent's own `delegate_task` tool-call id** — not the child's run id |
| `agent` | the child agent's name |
| `phase` | one of `started`, `tool_call`, `tool_result`, `finished`, `failed`, a [task phase](#task-control), or a [stop phase](#stopping-a-delegation) |
| `status` | a pre-rendered line, ready to show |
| `tool` | `toolCallId`, `name` and `ok`, on the two tool phases only |
| `task` | the task a [task phase](#task-control) names, on those phases only |

Exactly one `started` opens a delegation and exactly one `finished` or `failed`
closes it. `ok` is a tri-state: `null` while the child's call runs, `true` on a
result it accepted, `false` on one that came back to it.

Because the key is the *parent's* call id, the surface attaches to a card that
already exists rather than floating a second element with the same identity: one
**collapsed row per delegation**, live, carrying the server's `status` line and
nothing else, expanding onto the child's own tool calls. A ten-step child costs
one row until somebody opens it, and there is no second visual language — it
reads the way tool cards already read.

`status` is why the collapsed row needs no wording of its own. The structured
keys are there for a host that would rather write its own.

The row shows in **every** [display mode](#tool-call-display-modes), including
`minimal`. It sits outside the card body rather than in it, because the body is
what the density modes hide — and a live progress line that only appeared in
`full` would leave exactly the stall it exists to end. Same reasoning that shows
a deferred card's arguments whatever the mode.

**A failure carries no exception text on this channel, deliberately** — the same
reasoning that redacts a `RUN_ERROR`, since an exception's words are written for
an operator. The detail rides the ordinary tool result for that delegation, which
lands in the same card's `Result` region a few pixels below. Nothing here invents
words the server declined to send.

**None of it is persisted.** A `CUSTOM` event never enters the message list, so
nothing replays on a thread restore — which is the right half of the
[carrier split](server-pushed-ui.md#which-carrier-should-the-server-use): a delegation that was live
an hour ago is not live now, and replaying its progress would be a lie about a
run that is over. Reload mid-run and the tool card is still there; the nested
detail is not. That is the intended behaviour.

**A child's tool calls on the protocol's own events stay the child's.** A server may also send
them as `TOOL_CALL_*` events tagged with the delegation's `subagentRunId`, as a conforming server does
from 0.90.0. The component draws no card of the parent's for a tagged call and never runs it,
even when a frontend tool has the same name; the row above still follows the `CUSTOM` steps.
`@ag-ui/client` keeps those calls in the message list under the same tag. A restored thread
skips them, and a child's call left without a result is never answered for the parent.

Like `ag_ui.invalidate`, this name is **routed** rather than forwarded: it draws
itself and does not also arrive as an `ag-ui-custom` event. Every other name
still reaches your page untouched.

Style it through `tool-card-subagent` (the region inside the card), `subagent`,
`subagent-row`, `subagent-icon`, `subagent-status`, `subagent-steps`,
`subagent-step`, `subagent-step-icon` and `subagent-step-name`. The two glyph
states reuse the card's own `--ag-ui-tool-icon-done` / `--ag-ui-tool-icon-error`
properties and its spinner speed, so re-theming the cards re-themes these. The
row's own chrome comes from `subAgentWorking` and `subAgentSteps` in
[`UiStrings`](i18n.md#internationalization-i18n); everything else on the row is the
server's text.

### Task control

Under a server's task control a
delegation is a task the parent's model manages, and the row draws what happens to it. The
task's moments arrive on the same `ag_ui.subagent` event with `tool: null`, a server `status`
line and a `task` record:

| `phase` | When | `task` carries |
| --- | --- | --- |
| `backgrounded` | the task moved to the background | `taskId`, `reason` (`requested`, `auto`, `question`) |
| `steered` | the task was sent a message | `taskId`, `message`, `source` |
| `question` | the task asked the parent a question | `taskId`, `questionId`, `question` |
| `answered` | the question was answered | `taskId`, `questionId`, `answer`, `source` |
| `cancel_requested` | the task was asked to stop | `taskId`, `forced`, `source` |
| `retried` | a remote task's worker is running it again | `taskId`, `attempt` |

A server may make the steps carry what was said, cut at 8000 characters with
`truncated` beside it, and `source` says who acted: `user` for the controls below, `model` for
the run itself. The row shows the server's `status` line ("researcher: steered by you"); the
open question's text is drawn beside the Answer control, so only where the controls are. The panel's `data-phase` is the latest moment. What
outlasts a moment is an attribute on the `subagent` part, for a script or a test to read. A page's CSS cannot
select a part by its attribute, so it reaches the states through [parts of their own](#style-a-sub-agents-states).

| Attribute | Set |
| --- | --- |
| `data-task-id` | the task the steps name |
| `data-background` | once the task left the foreground; the value is the server's `reason` |
| `data-awaiting-answer` | from `question` until `answered`, or until the task settles |
| `data-cancel` | `requested` or `forced`, once a cancellation was asked for |
| `data-attempt` | a remote task's retry count, on `retried` |
| `data-source` | `user` or `model`: who acted on the latest steer, answer or cancel |
| `data-answerable` | the open question's id, only while the controls are live and Answer is offered |

A task closes on the protocol's events as before, and two `SUBAGENT_ERROR` codes are not the
child failing: `code: "cancelled"` settles the row as `data-phase="cancelled"` ("researcher was
cancelled", `subAgentCancelled`), and `code: "unfinished"`, sent when the run ends while a
background task is still open, as `data-phase="unfinished"` (`subAgentUnfinished`). Any other
code, or none, is `failed`, on the server's words. A resumed task opens a new delegation, with a
fresh `subagentRunId`, on the `delegate_task` call that resumed it, so it draws on that call's
card. None of it is stored, as above: a restored thread shows the cards and no task progress.

The glyph follows: a cancelled task draws the card's `--ag-ui-tool-icon-declined` and an
unfinished one its `--ag-ui-tool-icon-interrupted`, both muted, and an open question stops the
spinner for a still ring in the accent colour.

#### Style a sub-agent's states

Each state is a second name on its element, there while the state lasts:

| Part | On | While |
| --- | --- | --- |
| `subagent-running`, `subagent-waiting`, `subagent-finished`, `subagent-failed`, `subagent-cancelled`, `subagent-unfinished` | the panel | what its glyph shows; `waiting` is an open question |
| `subagent-status-running`, `subagent-status-waiting`, `subagent-status-finished`, `subagent-status-failed`, `subagent-status-cancelled`, `subagent-status-unfinished` | the server's line | the same state |
| `subagent-background` | the panel | from the moment the task left the foreground, and after it settles |
| `subagent-stopping` | the panel | from an accepted stop or cancel until the task settles |
| `subagent-cancel-force` | the Cancel button | it reads **Stop now** |
| `subagent-stop-sending`, `tool-group-stop-sending` | Stop, in the panel and on the folded row | its request is in flight |
| `subagent-step-running`, `subagent-step-done`, `subagent-step-failed` | one of the child's calls | how the call stands |

```css
ag-ui-chat::part(subagent-waiting) {
  border-left: 3px solid orange;
}
ag-ui-chat::part(subagent-status-failed) {
  color: crimson;
}
```

The line has a colour of its own, so a `color` on the panel does not reach it: write that rule on
`subagent-status-<state>`. The task's id, the server's `reason`, who acted and the retry count have
no part, being values rather than states.

#### Steer, answer and cancel

With `data-threads-url` set, a live task's row offers three controls beside it, in the
`subagent-controls` part:

- **Steer** opens a field (`subagent-reply`) whose text is sent to the task.
- **Answer** appears while the task waits on a question, beside the question's text
  (`subagent-question`), and sends the answer to that question.
- **Cancel** asks the task to stop before its next model request. Once that request is on the
  stream (`data-cancel="requested"`) the button reads **Stop now** and stops the task at once.

Each control is one `POST` to the route a server with a run store serves beside
the thread, with the element's headers and cookie policy:

| Control | Route | Body |
| --- | --- | --- |
| Steer | `<threads-url><thread>/tasks/<taskId>/steer/` | `{"message"}` |
| Answer | `<threads-url><thread>/tasks/<taskId>/answer/` | `{"question_id", "answer"}` |
| Cancel | `<threads-url><thread>/tasks/<taskId>/cancel/` | `{"force"}` |

The server acknowledges with `202`, and the row does not change until the step for the act
arrives on the stream: a control never sets a state itself. A request is sent once and never
retried, a `401` included, since a steer sent twice is two messages. A refusal is worded from
its `reason` code under the controls (`subagent-control-error`): `not_running`, `no_task` and
`no_run` as `subAgentControlFinished`, `not_waiting` as `subAgentControlNotWaiting`,
`not_live_here`, `remote` and a server without the routes as `subAgentControlUnavailable`, and
anything else as `subAgentControlFailed`. The controls are withdrawn when the task settles.

Under the default `grouped` tool display the controls sit inside the group's folded row: a
background task's delegating call settles as soon as the task goes to the background, so the
row reads done. Steer and Cancel are one click down. When the task asks a question, the group
opens itself, once for each question, so Answer and the question's text are in view; if the
user folds it again it stays folded until a new question arrives. A question with no question
id, or one shown with no live controls (no `data-threads-url`), does not open it.

The parts are `subagent-controls` (the region), `subagent-question`, `subagent-actions` (the
three buttons' row), `subagent-steer`, `subagent-answer`, `subagent-cancel`, `subagent-reply`,
`subagent-reply-input`, `subagent-reply-send` and `subagent-control-error`. Their text comes
from `subAgentControls` (the group's label), `subAgentSteer`,
`subAgentAnswer`, `subAgentCancelTask`, `subAgentForceCancel`, `subAgentSend`,
`subAgentSteerPlaceholder` and `subAgentAnswerPlaceholder`. The routes reach only a run live
in the process serving the request and only top-level tasks; anything else is refused and
worded as above.

### Stopping a delegation

A server that can stop a delegation, any delegation and not only a task, says so on the same
`ag_ui.subagent` event, with `tool: null`, a server `status` line and no `task`:

| `phase` | When | Carries |
| --- | --- | --- |
| `stoppable` | after `started`, when the server can stop this delegation | nothing more |
| `stop_requested` | the first stop it accepted for this delegation | `source: "user"` |

The stop itself is [the contract's stop route](contract/thread-runs.md#stopping-a-delegation),
keyed by `delegationId`, and the delegation then closes with `code: "cancelled"`, drawn as
cancelled as above. Like every step, neither is stored, so a restored thread does not have them.

With `data-threads-url` set, Stop is drawn from the first of those steps, or once a step names
the delegation's task, until the second, a forced cancel's `cancel_requested`, or the close. A
server that sends neither a `stoppable` step nor a task gets no Stop.

- **On the folded row**, beside its head, under the default `grouped` tool display. It stops the
  delegation the row names. When the row's note names none, because it counts what is waiting for
  you, names another step or says nothing (a background task's delegating call has settled), it
  stops that delegation or else the first that can be stopped, and the row adds
  `subAgentDelegatedTo` ("Delegated to researcher", or `subAgentWorking` for a sub-agent with no
  name) for it. Its accessible name and tooltip say which too ("Stop researcher"). When it passes
  from one delegation to another, a press is ignored for 500 ms, so one meant for the first does
  not stop the second. Opening the group hides it, since each panel inside has a control of its
  own.
- **In the delegation's own panel**, for a delegation that names no task: every running one has
  its own, so with several running the others are one click down. A task's panel keeps Steer,
  Answer and Cancel as above, with no second Stop.

| Delegation | Route | Body |
| --- | --- | --- |
| names no task | `<threads-url><thread>/delegations/<delegationId>/stop/` | none |
| names a task | `<threads-url><thread>/tasks/<taskId>/cancel/` | `{"force": true}` |

As for every control, the request is sent once and sets no state: Stop goes when the server's step
lands. A refusal is worded under the row, or under the panel's controls when the group is open:
`no_delegation` as `subAgentControlFinished`, `stopping` (a stop was already asked for) as
`subAgentControlStopping`, and the rest as for the task controls.

After the run's stream drops, Stop on a background task whose delegating call had returned stays,
as the panel's Cancel does, because the task may still be running on the server; a press on one
that has finished says so (`subAgentControlFinished`).

While its request is in flight Stop is `aria-disabled`, not `disabled`, so it keeps keyboard focus,
on a refusal too. When a focused Stop goes, focus moves to the folded row's head, or in an opened
group to the panel's row (the panel itself while the child has called no tool and the row opens
nothing). Focus elsewhere is left where it is.

The two steps change no `data-phase`, since the delegation works on through both. Where a stop
stands is on the `subagent` part too, for a script or a test:

| Attribute | Set |
| --- | --- |
| `data-stop` | `offered` while Stop can be pressed, `sending` while its request is in flight, `requested` once `stop_requested` arrived |
| `data-stop-refusal` | the words of a refused stop, until the next press or the end of the offer |

The parts are `tool-group-stop`, `tool-group-stop-icon` and `tool-group-stop-error` on the row, and
`subagent-stop` in the panel. The panel's button shows the word of the `stop` string. The row's
shows no word, only the composer's stop mark, so what it stops is named by the row's own note.
Both have `subAgentStop` as their accessible name and tooltip; for a sub-agent with no name the
row's is named `stop`.

To swap the row's mark for your own, style its part, `tool-group-stop-icon`: the drawn mark takes
the holder's `color`, so make that transparent and paint yours as its background:

```css
ag-ui-chat::part(tool-group-stop-icon) {
  color: transparent;
  background: url("/static/stop.svg") center / contain no-repeat;
}
```

A slot cannot be used, since the row repeats and a named slot can only be filled once.

### Child sessions

A child session (the agent runtime's `start_session`, or `delegate_to` for an
agent the person mentioned) runs headless in a thread of its own and sends
nothing into the parent's stream. What persists is its receipt, the call's tool
result (`{ agent_id, thread_id, run_id, note }`, and from `delegate_to` also
`handle` and `shown_name`), so the link is read from that, on the live result and
on a restore alike: **the card that started a child links to the child's thread,
and still does after a reload.** A refusal, or any other result, draws no link.

`delegate_to` only queues the work, so its receipt's `run_id` is `null`. Until a
worker starts it, a server may hold nothing for the thread (django-ag-ui lists no
row for it and answers `404` for its history). The link then opens an empty
thread, with no error and no breadcrumb, and django-ag-ui refuses a message sent
there.

- **A child that needs you.** When the thread list the chat holds (the drawer's
  listing, or `data-thread-status`'s watch) shows the child's row `waiting`, the
  link reads `childSessionNeedsYou` ("The researcher task needs you") instead of
  `childSessionOpen`, in the danger colour, and is also the part
  `child-session-link-waiting`. A colour of yours on `child-session-link` replaces the danger
  colour too, so give the waiting link its own in a rule after it. It still only opens the child:
  the parent never draws the child's approval or any control that answers it.
- **The breadcrumb.** When the thread on screen is a child (a server that sends parents
  lists `parent` on its row, read onto `ThreadMeta.parent`), a line between the
  header and the transcript reads `parentThread` ("From {title}"), or
  `parentThreadUnlisted` when the list does not hold the parent, and opens it.
- **The drawer** nests each child under its parent's row (`drawer-row-child`,
  inside a `drawer-children` group), in the parent's date group whatever the
  child's own date. A child whose parent is not listed, or that a filter matched
  without its parent, stands at the top level. `<ag-ui-threads>` nests its rows
  [the same way](threads.md#child-sessions).
- **A child's report and question.** When a child's report wakes its parent,
  a server marks what no user wrote with
  `metadata.origin`. The wake's own line (`wake`) is not drawn. A report
  (`task_output`) is drawn as a card titled `childReport` ("Report from helper") holding
  the plain `task.body`, never the `<task_output>` frame the model saw, and a question
  (`task_question`) as one titled `childQuestion` ("Question from helper"). The card's
  link reads `childSessionOpen` and opens `task.threadId` the way the card link does.
  Both arrive inside the run's enqueued-messages activity live, and as marked user
  messages in server-held history; each draws the same. Style both through `child-report`, `child-report-body`,
  `child-report-toggle` and `child-report-link`; a question is also the part
  `child-report-question`, and a report of a child that failed `child-report-failed`.

**The body of a report or a question** is drawn as
[an answer's markdown](messages.md#markdown-rendering) is, by the same sanitiser, with a copy
button on a code block and images only under `allowImages`. A link in it opens in a new tab and
fires no `ag-ui-link`.

**A long report is cut** to about eight lines, by its drawn height, with a button under it that
reads `childReportMore` ("Show more") or `childReportLess` ("Show less") and carries
`aria-expanded`. The title and the link stay in view. A report that fits, and every question, has
no button. The cut follows the panel's width, an opened report stays open until it is closed or
the transcript is drawn again, and a link past the cut opens the report when focus reaches it.

#### What an agent is called

A receipt's `agent_id` and a report's `agentName` name the configuration an agent runs on, which is
often a slug, and which several named agents may share. So the links and the titles above say, first
of these that there is:

- **the agent's name**, on a server that sends one: the receipt's `shown_name` and a report's
  `metadata.task.shownName` (django-spec-agents 0.82.0 and django-ag-ui 0.151.0). Neither is sent for
  an agent whose name says no more than its handle. A report reads its own `shownName`, so it is
  named even where the card that started the child is not on screen;
- **the handle of the agent the work went to**. On the link of a `delegate_to` card it is read from
  the receipt's `handle`, which django-spec-agents sends from 0.67.0 on, so a call approved with
  another handle (under `approveWithEdits`) keeps the approved one. A report or a question says its
  own `agentHandle`. One that carries neither key takes the name or handle of the link to its thread,
  while that card is in the transcript. For a receipt with no `handle` the call's own argument is
  read, and with neither the next line applies. The stored call holds the handle first proposed, so
  with an older server an approved change shows only until the transcript is drawn again (a reload,
  the thread opened again, or a Retry);
- **`formatAgentName`** for any other agent, given its configuration's id, where you set it;
- **the id** otherwise.

**Where two agents in the conversation would read the same**, because two share a name, or one's name
is another's handle, each name takes its handle beside it, as `Weekly report (weekly-report-7f3a)`,
on the links and reports already drawn too. An agent shown by its handle alone stays as it is.

```js
const names = { "invoice-research-v2": "Invoice research" };
chat.formatAgentName = (agentId) => names[agentId] ?? agentId;
```

It is not asked for a name or a handle, which already say who the agent is. Setting the property
renames the links and the titles on screen, and `null` puts the ids back; when your names arrive late,
set it again. Names, handles and what it returns are set as text, never as markup. If it throws, the
console says so and the id stands; the id stands too for a blank name or anything but a string, a
promise included. `data-agent-id` and the event below keep the id.

**Opening a thread asks first.** A link, a report's link or the breadcrumb dispatches
**`ag-ui-open-thread`** (`OPEN_THREAD_EVENT`, detail `{ agentId, threadId }`,
typed `OpenThreadDetail`), bubbling, composed and cancelable. `agentId` is the
receipt's `agent_id`, or the parent's store `scope` (`null` when unscoped). The
chat cannot tell which agent it serves, so unless a listener calls
`preventDefault()` it then opens the thread in place, as a drawer pick does,
letting go of a run in flight. A host whose child runs on another agent's mount
takes the event, opens that thread where it lives, and prevents the default (under an
[`<ag-ui-agents>` provider](agents.md#several-agents-under-one-provider) that is done for a listed agent):

```js
chat.addEventListener("ag-ui-open-thread", (event) => {
  if (event.detail.agentId !== null && event.detail.agentId !== "assistant") {
    event.preventDefault();
    openAgentThread(event.detail.agentId, event.detail.threadId);
  }
});
```

None of this but `formatAgentName` needs an opt-in. The breadcrumb and the needs-you wording wait for a list:
after a reload straight onto a child under a remote store, that is the first
drawer open, switch or `data-thread-status` tick.

## Editing a gated call before approving it

AG-UI's resume payload carries `editedArgs`, and the protocol gates it on the
agent's own `approveWithEdits` capability. The approval card can offer it:

```js
chat.approveWithEdits = true; // your server accepts editedArgs
```

**Off by default, and an assertion about your server rather than a
negotiation** — capabilities are not on the wire this component reads, so it
cannot check. Turned on against a server that ignores `editedArgs`, a user would
edit arguments it silently discards, which is worse than not offering.

The card then reads the call as the same labelled list the tool card draws,
[nested values](#nested-objects-and-lists) opened and
[numbers and empty values exact](#exact-values-on-the-cards-that-ask), and **Edit as JSON** opens a field with its
arguments as JSON in the list's place. Approving from the list sends the call as proposed. A call
with nothing to list, whose every argument is `x-hidden`, has the field at once. `editedArgs` rides
the resume payload **only when something actually changed**, so a server can tell
"approved as proposed" from "approved, but like this" without diffing what it
already sent. A host's [`formatToolPayload`](#on-a-card-that-asks) may draw the call in the list's place,
with View raw above it; the two ways to edit stay. Unparseable JSON, or JSON that is not an object, keeps the card
open with the reason on it rather than approving the original behind the user's
back. A call nested more than 500 levels deep is listed with Approve and Deny and neither way of editing it (a field
shown at once is read-only), and an edit typed that deep is refused as unparseable JSON is: it could not be sent.

Only offered for an interrupt naming a tool call this component holds a card
for — the card is where the arguments still are.

### Editing in fields rather than JSON

When the tool has an argument projection (the catalog's `arguments`, see
[What the server says about each argument](#what-the-server-says-about-each-argument), or a
client tool's own `parameters.properties`) and no argument is nested, the list has two buttons:

- **Edit** opens a field per argument, labelled as its row in the list is. The projection carries no
  type, so the field follows the value: a boolean is a checkbox, a number a number field, a
  value among the argument's `oneOf` choices a select over their titles that sends the
  choice's `const`, a `YYYY-MM-DD` day under `format: date` a date field, and anything else a
  text field (a text area if it has a line break). An `x-hidden` argument gets no field and is
  sent as it came, and [the card says so](#arguments-a-card-leaves-out). An emptied text field sends `""`, and one that was `null` stays `null`;
  an emptied number or date field refuses on the card, naming the field, as unparseable JSON
  does. A field left as it was is not an edit, so an untouched form approves as proposed.
- **Edit as JSON** opens the JSON field described above, unchanged.

A call with a nested argument, a `null` for an argument described as an object or a list, or a tool
with no projection, has Edit as JSON alone. The list keeps the tool card's
parts (`tool-card-fields`, `tool-card-field`), so a host's `::part` rule for them reaches it
too; the form's own are listed under [Parts and slots](theming.md#parts-and-slots).

### A card drawn before the tool catalog

A card that is asking when the tool catalog lands is redrawn under it: titles, formats, choice labels
and hidden arguments. The same holds for the confirmation card of a client tool whose schema describes
no argument. What was typed in the JSON field stays. A field the person changed keeps its value under
the new label; one whose argument turns out hidden is dropped, and that argument is sent as it was
proposed. An answered card is not redrawn.
