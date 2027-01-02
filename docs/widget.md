# Saved widgets

A widget is a surface an agent drew in a chat, saved on the server so it can be shown again
somewhere else: on a dashboard, a start page, beside a record. `<ag-ui-widget>` draws one of them
by its id. It needs no chat on the page, and starts no run. `<ag-ui-widgets>` draws
[a list of them](#a-list-of-widgets): the ones a viewer pinned, or all they may see.

```html
<ag-ui-widget data-widgets-url="/agent/widgets/" widget-id="42"></ag-ui-widget>
<script type="module">
  import { defineWidget } from "@artooi/agents-web-components/widget";
  defineWidget();
</script>
```

The server half is [the widgets contract](contract/widgets.md). django-ag-ui serves it from
0.107.0: see [its widgets page](https://artui.github.io/django-ag-ui/widgets/). A server that
checks CSRF, as Django does, also needs [the token](#authenticating) to refresh, act, pin, share or delete.

This element shows a widget that is already saved, and can pin it. [Saving one](#saving-a-widget)
is done from the chat that drew it, and [deleting one](#deleting) from the list.

There are two kinds, chosen when the widget is saved:

- A **live** widget reads its data again: when it loads, on its Refresh button and, if you ask for
  it, on an interval.
- A **snapshot** keeps the data as it was saved. It is never refreshed and its controls do nothing.

## Attributes

| Attribute | What it is |
| --- | --- |
| `data-widgets-url` | The widgets mount, such as `/agent/widgets/`. The element asks `<url><id>/` and the routes under it. |
| `widget-id` | The saved widget's id. `.` and `..` name no widget: it says "This widget could not be found." and sends nothing. |
| `refresh-seconds` | Refresh a live widget this many seconds after the last refresh ended. Unset, or not a positive number, sets no interval. |
| `chat-about` | Show the [Chat about this](#chat-about-this) button. Its value is what the agent looks at to begin with, `widget`, `data` or `both`; empty, or anything else, is `both`. |
| `block-remote-images` | Load no image from another origin than the page's. See [Images from other servers](#images-from-other-servers). |
| `data-print-button` | `"false"` takes the [Print button](#printing) off. It is on by default, and for any other value. |
| `data-print-page-header` | What stays of the lines the browser prints around a page, out of `page-number` and `date`; `"false"` is none. Unset, all of them stay. See [The browser's own lines](#the-browsers-own-lines). |
| `data-export-button` | `"false"` takes the [Export button](#exporting) off. It is on by default, and for any other value, on a widget with something to export. |
| `data-header-buttons` | The buttons that stand beside the title, by their part names; the others stand under the surface. Unset, it is `pin`. See [Where the buttons are](#where-the-buttons-are). |
| `data-csrf-token`, `data-csrf-cookie`, `data-csrf-header` | The CSRF token, or the cookie to read it from, and the header to send it in (`X-CSRFToken` by default). See [Authenticating](#authenticating). |

Nothing is sent until both `data-widgets-url` and `widget-id` are set. Changing either clears the
card and fetches the new widget. Setting or removing `block-remote-images` fetches the same widget
again.

## Where the buttons are

A card has two rows of buttons: one beside the title, the part `header`, and one under the surface, the
part `footer`. Pin stands beside the title and every other button in the row under the surface.
`data-header-buttons` names the ones you want beside the title instead, on one widget or on the list. It
holds part names with spaces between them, out of `pin`, `refresh`, `print`, `export`, `chat-about` and, on
a card of the list, `share` and `delete`:

```html
<ag-ui-widgets data-widgets-url="/agent/widgets/" data-header-buttons="pin refresh"></ag-ui-widgets>
```

| The value | Beside the title |
| --- | --- |
| Unset | Pin |
| Names | Those buttons. A name that is no button's is ignored |
| `""` | None: Pin is in the row under the surface too |
| `"pin refresh print export chat-about share delete"` | All of them, as before 0.51.0, which had no Export |

It says where a button stands, not whether the card has it: that is each button's own attribute. The
buttons keep one order, whatever order the names are in, and Tab follows it. A question that a button
opens, and the line that says what came of it, stand under the row the button is in. A row with no
button and no title takes no room. Changing the attribute on a drawn card moves its buttons, asks the
server nothing and keeps the focus.

## Properties

| Property | What it is |
| --- | --- |
| `headers`, `getHeaders`, `credentials`, `trustedOrigins` | How its requests are authenticated. See [Authenticating](#authenticating). |
| `catalog` | Your own A2UI components, or `null`. See [Your own components](#your-own-components). |
| `strings` | Your text in place of the English. See [Text and styling](#text-and-styling). |
| `exporters` | The formats you write, beside CSV and TSV. See [A format of your own](#a-format-of-your-own). |
| `shared` | Only read: whether others see the widget too, as its fetch said or [a list on the page](#sharing) has moved it since. `null` while no widget is shown. |
| `managed` | Only read: [who manages the widget](#who-manages-a-widget), or `null` for an ordinary one and while none is shown. |
| `formatToolPayload` | Draws the arguments on the question before an action that writes; `null` keeps the list. The chat's [property of this name](tool-calls.md#on-a-card-that-asks), with `source: {kind: "widget", id}`. |
| `argumentDisplays` | How those arguments read, a `Map` of tool name to `ArgumentDisplays`. See [Consent](#consent). |

## Methods

| Method | What it does |
| --- | --- |
| `refresh()` | Reads the data again. Returns a promise that resolves once the new data is drawn or the refresh has failed; it does not reject. While the widget is still loading, it resolves once the load and the refresh that follows it are done. |
| `reload()` | Fetches the widget itself again at once, drawing and data, a snapshot too. Returns a promise; it does not reject. See [Loading a widget again](#loading-a-widget-again). |
| `print()` | Opens the browser's print dialog for this widget alone. See [Printing](#printing). |
| `registerTool(tool)` | Gives the widget a tool your page holds. See [Data the page holds](#data-the-page-holds). |

Called too soon after the last refresh, `refresh()` resolves at once and the request goes when the
server's limit allows it. On a widget that could not be loaded it loads it again. On a snapshot,
and on a widget with nothing to refresh, it does nothing. While the element is
[trying again by itself](#when-the-server-does-not-answer), the Try again and Refresh buttons ask at
once, in place of the try that waits; `refresh()` leaves that try to come and resolves at once.

### Loading a widget again

`refresh()` reads the data of the widget that is drawn, when the server's limit allows it. `reload()` is for when
you know that the widget itself changed: it fetches the widget whatever `minRefreshSeconds` says, and a live one
then reads its data at once. A [list](#a-list-of-widgets) does the same for the cards you name.

| | `refresh()` | `reload()` |
| --- | --- | --- |
| Use it when | The data may have moved | The widget was saved again |
| Inside the server's limit | Waits for it | Fetches at once |
| A snapshot | Does nothing | Fetches it |
| Text typed in the card | Stays, unless the widget was updated | Is lost |

With django-ag-ui 0.149.0 or later, the page that holds the chat gets an
[`ag-ui-invalidate`](host-seams.md) event after the chat updated a widget. Its keys are `widgets` and
`widgets/<id>`:

```js
chat.addEventListener("ag-ui-invalidate", ({ detail: { keys } }) => {
  if (!keys.includes("widgets")) return;
  const ids = keys.filter((key) => key.startsWith("widgets/")).map((key) => key.slice("widgets/".length));
  for (const list of document.querySelectorAll("ag-ui-widgets")) list.reload({ widgets: ids });
  for (const widget of document.querySelectorAll("ag-ui-widget")) {
    if (ids.includes(widget.getAttribute("widget-id"))) widget.reload();
  }
});
```

An id is unique within one widgets mount. A page with two mounts looks only at the elements of the chat that
sent the event.

Call it when something changed, never on a timer: the server does not limit this fetch, and each call takes what
was typed. For data that moves by itself there is [`refresh-seconds`](#refreshing).

The card empties and is drawn anew, as [after an update](#when-the-widget-was-updated): it keeps its height, the
page does not scroll, focus that was in the card goes to the card, and `ag-ui-widget-loaded` is sent again. The
promise resolves once the widget is drawn and its data is read, or the load failed. Some calls wait:

- **The server told a refresh to wait** with `Retry-After`. The widget is fetched and drawn at once, its data is
  read when the wait is over, and the promise does not wait for that. Until then a place with no data is empty,
  and the card says "It refreshes again in 12 seconds.".
- **The server told the fetch itself to wait.** The card says "Could not load the widget. Trying again..." and the
  fetch is made when the wait is over. Try again waits too. The promise resolves at once. That is so whether the server
  said it before the call or in answer to it. The try is made once: told to wait again, the card says "Could not load
  the widget.", with Try again.
- **An action, its question or a pin is on its way.** That is answered first, and then the widget is fetched. The
  line that says what came of it stays. The promise resolves at once.
- **A try at a failed load is planned.** It is left to come, since it fetches the widget too. The promise resolves
  at once.

A load or a refresh that is on its way is dropped for the new one, and several calls in one task make one fetch.
In a listener of `ag-ui-widget-loaded` a call each time would never end.

## Refreshing

The server says how long to wait between two refreshes of a widget by one viewer
(`minRefreshSeconds`). The element never asks sooner, whatever `refresh-seconds` says. Someone who
presses Refresh too soon reads "It refreshes again in 12 seconds.", and it does. A card loaded
inside that limit, whose data the last refresh withheld or could not read, says so the same way
instead of showing empty places with no line. If the server still answers `429`, the element waits
as long as `Retry-After` says and asks again; that is not an error and fires no event. A browser hides `Retry-After` from a page on
another origin unless the server lists it in `Access-Control-Expose-Headers`; without it the
element waits the widget's own limit.

When the same widget stands on the page twice, an action taken on one is followed by a refresh of
the other as soon as the limit allows.

A refresh changes the values on the card and leaves the rest: focus stays, and so does text typed
in a field whose data the refresh does not read. The interval waits while the page is hidden, and
a refresh that came due meanwhile is sent when the page is shown again.

Every request a widget or a list sends is given up after 60 seconds, as if no answer came: a
refresh, an action, a pin, a share, a delete, and the loading of either, which then offers Try again.

### When the widget was updated

A widget may be saved again while a page has it open. The refresh that finds it changed writes nothing into
the old drawing: the card empties and the widget is loaded again, in its new form and with the data just
read. Focus that was in the card goes to the card itself, and `ag-ui-widget-loaded` is sent again. While an
action or a pin is on its way, or the card asks for a consent, this waits until that is answered, and the
line that says what came of it stays.

Data that [the page holds](#data-the-page-holds) is not in that load. The element asks the page's tools for it once
the new form is drawn, as the second half of the refresh that found the update, so the server's limit is not
met again.

The emptied card keeps the height it had until the new drawing and its data are in, so the page stays scrolled where it was. It
keeps it while the load is tried again too, and lets it go once the card says that the load failed. A new
drawing that is shorter makes the card shorter.

If the refresh after that reads another version than the one loaded, as when the widget was saved once more
meanwhile, or from a server whose copies lag behind, the card keeps what it shows and says "Could not
refresh. This is the data read Nov 30, 2026, 5:30 PM.". It does not load the widget again for that refresh. What comes next
depends on [`refresh-seconds`](#refreshing):

- With it, the next refresh is made at the interval, no closer together than the server's limit, and may load
  the widget again. A widget saved twice in a row catches up by itself. A server that never agrees costs one
  load for every two refreshes.
- Without it, no refresh is planned, so the card loads and reads nothing more by itself. The next refresh is
  one that is asked for, with the Refresh button, by a call of `refresh()` or after an action, and it may load
  the widget again.

This needs a server that sends [`version`](contract/widgets.md#when-the-widget-was-updated). From one that
does not, a refresh is drawn as it always was. Two things do not follow an update by themselves:

- A snapshot is never refreshed, so its open card shows the new form when the page
  [loads it again](#loading-a-widget-again).
- `reload()` on a [list](#a-list-of-widgets) keeps the card of a widget that is still listed, unless the call
  names it. The card follows at its own next refresh.

### When the server does not answer

A page opened while the server restarts recovers without a click. When loading a widget or refreshing
it gets no answer, a `502`, a `503` or a `504`, the element tries again by itself: up to four times,
after about 2, 4, 8 and 16 seconds, each with up to half as much added at random so that the cards of a
page do not all ask at once. No try is made while the page is hidden; one that came due meanwhile is
made when it is shown.

Until the last of them the card says "Could not load the widget. Trying again...", with Try again under
it, or "Could not refresh, trying again. This is the data read Nov 30, 2026, 5:30 PM.". The line is written once, so a
screen reader hears it once and not at each try. After the last try the card says that it failed, and
nothing more is sent until someone presses the button; a widget with `refresh-seconds` goes on with its
interval, one request each time, no closer together than the server's limit.

Pressing Try again or Refresh while a try waits sends one request at once in its place, and the count
starts over. So it does after a refresh that worked, another `widget-id` or `data-widgets-url`, and an
action that worked. A page that calls `refresh()` meanwhile, in the `ag-ui-widget-error` event for one,
changes none of this: the try that waits comes in its time, so a server that is down is not asked
again and again. Called when no try waits, after the last one failed, it asks at once and starts the
count over.

Such a refresh does not wait out the server's limit first, since the server most often never saw it. If
it did, it answers the next one with a `429`, which the element follows as above.

Only reading is repeated. **An action, a pin, a share and a delete are never sent again by the element**, and no
other answer is tried again by itself: not a `401`, `403`, `404` or `500`.

`<ag-ui-widgets>` reads its own list again by the same rules: after the same answers, up to four times, after
the same waits, and not while the page is hidden. It says "Could not load the widgets. Trying again...", once,
with Try again under it, and cards that are there already stay while it tries. Pressing Try again asks at once,
in place of a try that waits, and the count starts over. A page that calls `reload()` while a try waits sends
nothing: the try comes in its time and the promise resolves at once. Called when no try waits, `reload()` asks at
once and starts the count over. Another `data-widgets-url`, a change of `pinned`, and a pin or a share elsewhere
on the page that the list does not show yet, also read at once in place of the try. Each card goes on as above by
itself.

### What the viewer sees

Each part of a widget's data ends a refresh in one of these ways. One part never changes another.

| The data | On the card | The line under it |
| --- | --- | --- |
| Was read | The new value | none |
| Is refused: this viewer may not read it | Empty | "Some of this data is not shown: you may not read it." |
| Could not be read: its source failed, or is gone | Empty | "Some of this data could not be read." |
| Is frozen: the server could not bind it when the widget was saved | The saved value | "Kept as saved, not refreshed: " and the names. More than three are a list to open. |

Data that is refused or could not be read is emptied, so an old value is never taken for a new one.
When the whole request fails, the card keeps what it showed and says "Could not refresh. This is
the data read Nov 30, 2026, 5:30 PM."; data the page was still to supply is emptied. While the element still
[tries again by itself](#when-the-server-does-not-answer), it says that instead. A `401`, which is often
only a sign-in that expired, keeps the data too, and says "Your sign-in has expired. Sign in again to
refresh. This is the data read Nov 30, 2026, 5:30 PM."

A `403` or a `404` to the whole request is different: this viewer lost access, or the widget is gone.
The card empties, title and buttons too (a list's [Delete](#deleting) stays), and says "You may not see this widget." or "This widget could
not be found." with Try again, which fetches it anew. It asks nothing by itself after that. If an
action was on its way, the card drops its request and the line is the one an action without an answer
gets, "No answer came back, so it may have been done. Check before you try again." Django
also answers a missing or stale CSRF token with `403`, so a page that sends none loses the card at
its first refresh: see [Authenticating](#authenticating).

## Data the page holds

Some data is not on the server: what is selected in a table, the filters in the page's own state.
If the agent read it through a [tool your page registers](concepts.md#registering-tools), a refresh needs that tool
too. Register it on the widget with `refreshable: true`:

```js
const widget = document.querySelector("ag-ui-widget");
widget.registerTool({
  name: "read_selection",
  description: "Read the rows selected on this page.",
  parameters: { type: "object", properties: {} },
  refreshable: true,
  handler: () => ({ rows: selectedRows() }),
});
```

The name must be the one the agent called in the chat. The server asks for the call, the element
runs the handler and sends its result back to the server, which puts it into the widget.

**Never set `refreshable` on a tool that does something**: one that writes, sends, submits,
deletes, navigates, opens a dialog or asks the user. A refresh runs the handler by itself, on load
and on every interval, with nobody asked. Set it only on a tool that reads and changes nothing,
and that returns only what your server may see.

A tool that is not registered or does not say `refreshable: true`, and one whose `parameters` carry
`x-destructive: true`, is not run. Then, or when the handler throws, takes more than 10 seconds or
returns something JSON cannot hold, that data counts as not read.

The card then says only "Some of this data could not be read." The console says why: one warning for each
tool and reason on each widget, not repeated by the next refresh. It names the tool and what went wrong,
with the error where the handler threw, and never the arguments or the result:

```text
ag-ui-widget: the browser tool "read_selection" gave no data: it does not say refreshable: true
```

The usual causes are a tool registered on the chat and not on the widget or
[its list](#a-list-of-widgets), and a missing `refreshable: true`.

## Actions

A button on a live widget sends its action to the server, which decides what it is bound to. A
button whose action the widget binds to nothing is disabled, and every one is while an action is
on its way. The line under the card says how it ended: "Done.", "You may not do this.", "This can
no longer be done here.", or "That did not work." When no answer came back (no response, a `502`
or `504`, a success whose body could not be read, or nothing for 60 seconds), the server may have
run it, so the line says
"No answer came back, so it may have been done. Check before you try again." After an action that
worked, the widget refreshes.

### Consent

For an action that writes, a server by default first answers with the call it would make, and the
element asks. It shows the server's question (or "Run this action?"), the name of the tool and every
argument, with Agree and Decline. The arguments are a labelled list with nested values opened, and
**View raw** shows the exact JSON, never cut short. The list does not round a fraction, writes it with the
decimal sign of the nearest `lang` attribute, else of the browser's language, and tells apart "None", "Empty text", "Empty list" and
"Empty object". It opens every level, lists inside lists too, as
[every card that asks does](tool-calls.md#nested-objects-and-lists): a value inside more than twenty objects and
lists is written out as JSON in its place, and nothing is counted instead of shown. A string of nothing but spaces and line breaks reads as its JSON
text, quotes included. Control, invisible and direction-changing characters are written out as escapes in
both, a tab and a line break aside.
Set `argumentDisplays` to give the arguments titles, formats and choice labels, or to leave one out of the list, and
`formatToolPayload` to draw them yourself. Under either, View raw still shows every argument.
Where the list leaves one out, the question says how many beside View raw, as
[every card that asks does](tool-calls.md#arguments-a-card-leaves-out).

```js
const widget = document.querySelector("ag-ui-widget"); // or "ag-ui-widgets", for every card
widget.argumentDisplays = new Map([
  ["set_invoice_status", new Map([
    ["status", { title: "Status", choices: [{ const: "paid", title: "Paid" }] }],
    ["trace_id", { hidden: true }],
  ])],
]);
```

Nothing runs until the viewer agrees, and Decline sends nothing.
If the call has changed by then, the server answers with the new one and the viewer is asked again.

JavaScript rounds an integer past 2<sup>53</sup>: `9007199254740993` would be shown as
`9007199254740992`. So a call that holds an integer it would show as another one is never asked
about. There is no Agree button, nothing runs, and the line says "Not done: it holds a number too large
to be shown exactly, so there is no way to check it here." A server whose tool takes such a number,
a 64-bit id for one, should send it as a string, which is shown as it is. The same holds for the
data an action's `context` carries back: an id past 2<sup>53</sup> in it is rounded when the data is
read, so the action would name another record. Send it as a string there too.

A server may also take the action on the click alone, where its own code chose the tool and said that
this is enough. Then no question is shown: the line says "Done." and the widget refreshes.

## Snapshots

A snapshot shows when its data was saved and by whom: "Saved Nov 30, 2026, 5:30 PM by Ana Sousa",
in the language of the widget's nearest `lang` attribute, else of the viewer's browser, and in the viewer's time
zone. So do the lines that say when it was read or printed, and the date
[`data-print-page-header`](#the-browsers-own-lines) keeps. It has no Refresh button, and the controls drawn on it
are disabled. A shared snapshot shows every viewer the data its saver saw, so a server may not
allow one.

## Pinning

The Pin button pins or unpins the widget for this viewer alone, and the server remembers it. Its pin
is solid and upright while the widget is pinned, a tilted outline while it is not; its name stays "Pin" and
`aria-pressed` says which. [A pinned list](#a-list-of-widgets) shows the pinned ones.

A widget drawn twice on one page shows the same pin in both: each listens for `ag-ui-widget-pinned`
of its own `data-widgets-url` and `widget-id` on the document. A pin heard while one is still being
fetched, or while its own press is on its way, is kept: the fetch shows it, and a press that fails
goes back to it.

## Printing

Every drawn widget, in a list too, has a Print button. It opens the browser's print dialog, which can
also save a PDF, with that one widget on the paper and nothing else of the page. A surface that is not
saved has no such button. To have none, write the attribute, on one widget or on the list:

```html
<ag-ui-widget data-widgets-url="/agent/widgets/" widget-id="42" data-print-button="false"></ag-ui-widget>
```

`print()` does the same from your code, with or without the button. It returns a promise that resolves once
the dialog is closed or was refused; it does not reject. It does nothing while no widget is drawn or another
one is printing. A browser may refuse a dialog nobody pressed for, and a sandboxed frame opens one only with
`allow-modals`. Images still on their way are waited for, three seconds at most. For half a minute after a
print the browser refused, or until a press or a key on the page, the browser menu's own Print prints the
widget, not the page.

On the paper are the widget's title and the whole surface, however little of it the page showed, with what
is typed in it and without its buttons. Between them stand:

- when a live widget's data was read ("Data read Nov 30, 2026, 5:30 PM"), or when it is printed if none of
  it was read on this page; for a snapshot, when and by whom it was saved;
- the lines about a refresh that failed, and data that is not shown, was not read or is kept as saved. The
  first says "This is the data read before." here, since the line above it has the time.

While it waits for those images the button is busy, and after 300 ms a line under it says "Preparing to
print...". Both are gone when the dialog opens, and neither is ever on the paper, even if the page itself is
printed meanwhile.

To have no line that dates a live widget, set the [strings](#text-and-styling) `readAt` and `printedAt` to `""`.
The second is also the time under the heading of a [list's report](#printing-the-list).

It is dark on white whatever the page's theme. The font, sizes, accent and chart colours are your
[tokens](theming.md), the last two darkened where they would not show on white. The other colours are the
widget's own.

What to know when the page is yours to change:

- **The surface is moved, not copied**: to the end of `<body>` while the dialog is open, then back, with its
  focus and scroll positions. The callbacks of a custom element in it run again, and an `<iframe>` in it
  loads again.
- **`::part()` rules do not reach the paper**, and neither do custom properties of your own set on an element
  around the widget. Set those on `:root`.
- **[Your own components](#your-own-components) print as they are.** Give one that scrolls, or has buttons of
  its own, an `@media print` rule. A table too wide for the paper may be cut at its edge.
- **Margins and paper size** are the page's `@page` rule and what the viewer picks. With
  [`data-print-page-header`](#the-browsers-own-lines) the widget's margins take the place of your rule's, as long
  as the viewer keeps the dialog's default margins.
- **A long table repeats its header** on each sheet in Chromium and Firefox; WebKit, Safari's engine, prints it once.

A list also prints [all its cards as one report](#printing-the-list).

### The browser's own lines

Around each page a browser prints lines of its own: the date, the title, the address with its host, and the page
number. `data-print-page-header` says which of them stay, on one widget, or on the list for each card's Print and
for Print all:

```html
<ag-ui-widgets data-widgets-url="/agent/widgets/" data-print-page-header="page-number"></ag-ui-widgets>
```

| Value | Chrome and Edge, from 131 | Firefox | Safari |
| --- | --- | --- | --- |
| Unset | Its date, title, address and page number | Its title, address, page number and date | Its own lines |
| `"false"` | Nothing | Nothing | As unset |
| `"page-number"` | The page number | Its page number and date | As unset |
| `"date"` | The date | Its page number and date | As unset |
| `"page-number date"`, in any order | Both | Both | As unset |

A name that is not in the table is ignored, and a value with none that is, such as `"true"`, prints as unset. There
is none for the title or the address: Firefox has both on one line, and the widget's own title is on the paper.

What to know before you set it:

- **In Firefox the page number and the date come and go together**, since a page can only leave out the whole line.
- **Safari prints as it does without the attribute**, address included: it cannot repeat the space above and under
  the text on each page. So do Chrome and Edge before 130.
- **Chrome and Edge 130, that one version, keep the address** and the page number at the foot for every value but
  `"false"`, which leaves nothing there too.
- **All of this holds for the dialog's default margins.** A viewer who picks other margins there prints with
  those, and the browser's lines, address included, can come back; Chrome remembers that choice. Do not rely on
  the attribute to keep an address secret.
- **The margins are then 15mm on every side**, in place of those of your own `@page` rule, for these prints only.
  In Chrome a margin of yours that says `!important` stays, and the browser's lines may stay with it.
- **Of your own margin boxes, only text in the top ones is sure to stay**, such as `@top-center`. In Chrome
  `"false"` drops a bottom box, `page-number` puts its number in `@bottom-right` and `date` the date in
  `@bottom-left`, and with `date` alone a `@bottom-center` of yours prints but brings Chrome's page number back.

## Exporting

A widget with a [chart](#charts), or a [component of yours that offers its data](#data-to-export), has an
Export button. It asks for a format, and first which table or chart where there are several: each is its own
file, and they are never put together. CSV and TSV are built in, and you add the others. Where nothing
offers any rows there is no button. To have none at all, write the attribute, on one widget or on the list:

```html
<ag-ui-widget data-widgets-url="/agent/widgets/" widget-id="42" data-export-button="false"></ag-ui-widget>
```

**What is exported is the rows this page holds**, drawn or not, with their raw values: 1234.5, not "$1,234.50",
unless the tool sent it as text. The tool that filled the widget may have sent only a first page of them, and
the element is not told whether there are more. For everything, see
[The full data set](#the-full-data-set). A chart gives its category and the series it draws, and no other
field of its records.

When some of the widget's data is withheld from the viewer or could not be read, the question says "This export
is not complete." and why, your exporter is told, and the name of a CSV or TSV file ends in "(incomplete)". It
is said of the whole widget, since the element cannot tell which part the missing data belongs to. Data
[kept as saved](#what-the-viewer-sees) may be older than the rest: the card's own line names it, the file does not.

### CSV and TSV

The file is called after the widget and the item, less what a file name may not hold. It is UTF-8 with a
byte order mark, so that Excel reads accents, with a header row, and a cell is quoted where it has to be. A
row that lacks a value has an empty cell; an object or a list is written as JSON.

- **Formulas.** A spreadsheet runs text that begins with `=`, `+`, `-` or `@` as a formula, and an agent, or
  whoever wrote the data, may have put one there to send the sheet's other cells away. Such text, and text that
  begins with a tab or a line break, gets an apostrophe before it, which shows in the cell. Numbers do not, sent as
  text or not, with blanks around them or without: `-5` and `"-12.50"` stay as they are. So do `-5 €` and
  `-5%`. A signed number with a unit spelled in letters (`-5 EUR`) counts as text.
- **Semicolons.** Where the comma is the decimal sign, Excel expects semicolons in a CSV and opens this one in
  a single column, split where a text holds a semicolon or a line break. So in CSV and TSV alike, a semicolon or
  a line break inside a text gets an apostrophe after it where what follows would start a formula. It shows in
  the cell wherever the file is opened: a line that begins with a sign inside a longer text, such as an item of a
  list written with `-`, gets one too. In a row that begins with a signed number the other values are quoted, so
  that they cannot complete a formula there. A text that ends in a semicolon or a line break gets an apostrophe at
  its end, a number sent as such a text too. Those viewers should use TSV or Excel's Data > From Text/CSV, or you
  can put an exporter of your own in the place of the built-in one, with the id `csv`.
- **Long numbers.** A spreadsheet rounds a number of more than 15 digits, one written as text in the file too.
- **Downloads.** A sandboxed frame saves files only with `allow-downloads`. The page is not told that the
  browser blocked one, so the card says "Exported." all the same.

### A format of your own

Set `exporters` on `<ag-ui-widget>`, or on `<ag-ui-widgets>` for every card: a list of `{id, label, handler}`.
Each has a button after CSV and TSV; one with the id `csv` or `tsv` takes that one's place. The element ships
no Excel writer, since that needs a library. With [ExcelJS](https://github.com/exceljs/exceljs):

```js
const excel = {
  id: "xlsx",
  label: "Excel",
  handler: async ({ title, data }) => {
    const { default: ExcelJS } = await import("exceljs");
    const book = new ExcelJS.Workbook();
    const sheet = book.addWorksheet("Data");
    // The library reads some objects as formulas, so none is handed to it.
    const cell = (value) => (value !== null && typeof value === "object" ? JSON.stringify(value) : value);
    sheet.addRow(data.columns.map(({ label }) => label));
    sheet.addRows(data.rows.map((row) => data.columns.map(({ key }) => cell(row[key]))));
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([await book.xlsx.writeBuffer()]));
    link.download = `${title.replace(/[\\/:*?"<>|]/g, " ")}.xlsx`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
  },
};
document.querySelector("ag-ui-widget").exporters = [excel];
```

The handler is given one object, a `WidgetExport`:

| Key | What it is |
| --- | --- |
| `id`, `title` | The widget's |
| `data` | What the person chose: `{title, columns, rows}`. A column is `{key, label}`; a row holds raw values by `key`, and may lack one |
| `readAt` | A `Date`: when the data was read, or when a snapshot's was saved. `null` when none of it was read on this page |
| `withheld` | Whether the viewer may not read some of the widget's data |
| `unread` | Whether some of the widget's data could not be read |

**The values are as the page has them, with no apostrophe.** If your format is one a spreadsheet parses, such
as a CSV, guard against formulas as above. A library that writes text cells needs no guard. Say in your
file that data is missing when `withheld` or `unread` is set.

The card says "Exporting..." until the handler's promise resolves, then "Exported.". When it throws or
rejects, the card says "Could not export this.", the console has the error, and the widget goes on working. For a
person who closed a dialog of yours, reject with an `AbortError`, as the browser's own file picker does: the
card then says nothing. The data goes to this function alone: no [event](#events) carries it, and none is fired
for an export.

### The full data set

The page holds the rows a widget shows, and has no route to ask for the rest. To export all of them, have
your exporter call an endpoint you write, with the widget's id:

```js
const all = {
  id: "all",
  label: "All rows (CSV)",
  handler: async ({ id }) => {
    const response = await fetch(`/reports/widgets/${encodeURIComponent(id)}/export/`);
    if (!response.ok) {
      throw new Error(`export failed: ${response.status}`);
    }
    const link = document.createElement("a");
    link.href = URL.createObjectURL(await response.blob());
    link.download = "all-rows.csv";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
  },
};
```

That endpoint reads the data again **with the viewer's own permissions**, and looks up from the id what fills the
widget: [the page is never told](contract/widgets.md) which tools do.

## Chat about this

With `chat-about` a drawn widget, a snapshot too, has a Chat about this button. Without the attribute
there is none, since the widget cannot know whether the page has a chat to ask.

```html
<ag-ui-widget data-widgets-url="/agent/widgets/" widget-id="42" chat-about></ag-ui-widget>
<ag-ui-chat endpoint="/agent/" placement="floating"></ag-ui-chat>
```

Pressing it does one thing: the widget fires `ag-ui-chat-about` with `{id, title, include}`. That is
which widget, what it is called (its id when it has no title) and what of it to look at, and none of
its data. Your page picks the chat and hands it over:

```js
document.addEventListener("ag-ui-chat-about", ({ detail }) => {
  const chat = document.querySelector("ag-ui-chat");
  chat.setCollapsed(false);
  chat.chatAbout(detail);
});
```

The chat shows the widget as a chip in its composer and tells the agent about it on every turn. What
the agent is sent, and when the chip goes, is in
[What the chat is about](host-seams.md#what-the-chat-is-about-a-saved-widget). The agent needs a tool of your
server's to read the widget.

## Images from other servers

**By default a widget loads any image its surface names, from any server, as soon as it is drawn.**
An agent wrote the surface, and the data a refresh reads can name an image too. Text planted in what
the agent read, or in that data, can put private data in an image's address, and drawing the image
sends it to the other server. A shared widget does so in the browser of everyone who opens it.

Set `block-remote-images` to stop it. It is a boolean attribute, so a server template can write it
with no script, and it is on whatever its value is, `"false"` included:

```html
<ag-ui-widget data-widgets-url="/agent/widgets/" widget-id="42" block-remote-images></ag-ui-widget>
<ag-ui-widgets data-widgets-url="/agent/widgets/" pinned block-remote-images></ag-ui-widgets>
```

An image on another origin than the page's is then hidden and nothing is requested. The page's own
images and `data:` images still load. On the list it reaches every card, those already drawn too.

Like `blockRemoteImages` in a chat, it does not cover your own components, an address on your site
that redirects elsewhere or fetches a URL it is given (an image proxy, which even a
Content-Security-Policy does not stop, since your server makes the request), or a link a person
clicks.
[The chat's page](server-pushed-ui.md#images-from-other-servers) says more about each, and about a
Content-Security-Policy, which is the stronger guard.

## A list of widgets

`<ag-ui-widgets>` reads the server's list and draws an `<ag-ui-widget>` for each widget on it, newest
first. With `pinned` it lists the ones this viewer pinned, and without it every widget they may see.

```html
<ag-ui-widgets data-widgets-url="/agent/widgets/" pinned></ag-ui-widgets>
<script type="module">
  import { defineWidgets } from "@artooi/agents-web-components/widget";
  defineWidgets();
</script>
```

`defineWidgets()` defines `<ag-ui-widget>` too. The cards sit in as many columns as fit the element,
and in one where it is narrow.

| Attribute | What it is |
| --- | --- |
| `data-widgets-url` | The widgets mount. The element asks `<url>`, or `<url>?pinned=1`. Nothing is sent until it is set, and another one starts over. |
| `pinned` | List only the widgets this viewer pinned. |
| `data-delete-button` | `"false"` takes the [Delete button](#deleting) off every card. It is on by default, and for any other value. |
| `data-share-button` | `"false"` takes [Share and Stop sharing](#sharing) off every card. They are on by default, and for any other value, where the server says the viewer may use them. The line that says why a widget cannot be shared goes with them; the mark of a shared one stays. |
| `data-print-all-button` | `"false"` takes the list's own [Print all button](#printing-the-list) off. It is on by default, and for any other value. `data-print-button` is another one: it is about the Print button of each card. |
| `data-print-all-text` | What stays of the text beside the widgets in Print all, out of `heading`, `title`, `time` and `notes`; `"false"` is none. Unset, all of it stays. See [Printing the list](#printing-the-list). |
| `refresh-seconds`, `chat-about`, `block-remote-images`, `data-print-button`, `data-print-page-header`, `data-export-button`, `data-header-buttons`, `data-csrf-token`, `data-csrf-cookie`, `data-csrf-header` | As on one widget, for every card; the list's own request carries the token too. |

The properties are those of one widget: `headers`, `getHeaders`, `credentials`, `trustedOrigins`,
`catalog`, `strings`, `exporters`, `formatToolPayload` and `argumentDisplays`, and so is `registerTool(tool)`. Each reaches every card, those already drawn
and those that come later, so give them to the list and never to a card. Set them in the task that
inserts the list, or each card is fetched again for a late `catalog`.

One more is only read: `widgets`, the `{id, title, shared}` of each widget whose card the list shows now, in
its order. It is a copy, so changing it changes nothing in the list.

| The list | `widgets` |
| --- | --- |
| Has no answer yet, or its first read failed | Empty |
| Is being read again, or that read failed | What it had: the cards stay too |
| Is refused, `401` or `403`, or is taken out of the page | Empty, until it is read again |
| Lost a card with no read, as after a delete or an unpin | Without that one, at once |

A page whose code runs after the list was drawn has missed its [event](#what-the-list-says), and reads
`widgets` instead.

| Method | What it does |
| --- | --- |
| `reload()` | Reads the list again. Returns a promise that resolves once it is drawn, has failed, or a newer read took its place; it does not reject. While a [try by itself](#when-the-server-does-not-answer) waits, it sends nothing and resolves at once. |
| `reload({ widgets })` | The same, and [loads the widgets again](#loading-a-widget-again) whose ids are in the array `widgets`, or every one with `"all"`. An id that is not on the list is ignored. The promise waits for these too. |
| `registerTool(tool)` | Gives every card a tool your page holds. See [Data the page holds](#data-the-page-holds). |

A `reload()` that names no widget keeps the card of every widget still listed, with what is typed in it and the
focus on it. It does not refresh those cards: each refreshes by itself, as one widget does. Every card sends its own
requests, so a long list is many of them.

### Printing the list

Above the cards the list has a Print all button. It opens the browser's print dialog, which can also save a
PDF, with every card the list shows, in its order, as one report. A list of the pinned widgets prints only
those. Each card's own Print button still prints [that card alone](#printing).

The report begins with a heading, "Widgets" or "Pinned widgets", and when it was printed. Then come the
widgets, each with the title, time and lines it has when it is printed alone. They follow one another: a new
page starts where there is no more room, and no widget's title is left at the foot of a page without what it
is about. The browser proposes the heading and the day as the file's name, such as "Pinned widgets
2026-12-23". The heading is yours to change, in [`strings`](#text-and-styling): `report` and `reportPinned`.

No widget is left out without a word, unless you [ask for that](#only-the-widgets):

| The widget | In the report |
| --- | --- |
| Could not be loaded, or its viewer lost access | Its title and why, as its card says |
| Is still loading, or its data is being read for the first time | Waited for. The wait for all the widgets and their images is three seconds at most, since browsers forget the press after about five. One that is late is named with "This widget was not ready when this was printed." |
| Has an empty place that no line explains, as when the server asked it to wait | Printed, with "Some of this data could not be read." |
| Is deleted or unpinned before the dialog closes | Left out, and the others stay |

The button is busy for as long as the list waits for a card or an image, and after 300 ms the line
"Preparing to print..." stands under it, as on [one widget](#printing).

The button is there while at least one card shows its widget or is loading it, and the browser can print. To
have none, write the attribute:

```html
<ag-ui-widgets data-widgets-url="/agent/widgets/" pinned data-print-all-button="false"></ag-ui-widgets>
```

What [Printing](#printing) says of one card holds for each: its surface is moved, not copied, and is back once
the dialog is closed.

The element sets no limit on how many widgets a report has. A hundred, each with a chart and a table of 30
rows, made 101 pages in Chromium and were laid out in under a second. What limits a long list is the three
seconds: press Print all once its cards are drawn, since those still on their way are only named.

#### Only the widgets

`data-print-all-text` on the list says which of the text beside the widgets stays in the report. It is about
Print all alone: a card's own Print keeps its title, time and lines.

| Value | What stays beside the widgets |
| --- | --- |
| Unset | All of it |
| `"false"` | Nothing |
| `"heading"` | The report's heading and when it was printed |
| `"title"` | Each widget's title |
| `"time"` | When each widget's data was read, or it was printed or saved, and which data is kept as saved |
| `"notes"` | That a refresh failed, that data is not shown or was not read, and the title of a widget that is not there, with why |

Names combine, as in `"title time"`. One that is not in the table is ignored, and a value with none that is prints
all of it.

**Without `notes` a report with missing data does not say so.** A widget that could not be loaded, or was late, is
left out whole, its title included, and one whose refresh failed shows its old data with no word about it. If no
card has a widget by the time it prints, no dialog opens.

The name the browser proposes for the file stays the heading and the day. The browser's own lines are the other
attribute's, so a report with the widgets and nothing else sets both:

```html
<ag-ui-widgets data-widgets-url="/agent/widgets/" data-print-all-text="false" data-print-page-header="false"></ag-ui-widgets>
```

### Deleting

Each card in the list has a Delete button. A widget on its own has none. Pressing it asks first, in the
card: `Delete "Open invoices"?`, with Cancel and Delete. For a shared widget the question adds "It is
shared: deleting it takes it away from everyone." Cancel and Escape send nothing. While the request is on
its way the card says "Deleting...", and it cannot be cancelled or sent twice.

| The server answers | What the viewer sees |
| --- | --- |
| `204`, or `404`: it was gone already | The card goes |
| `403` | The card stays and says "You may not delete this widget." |
| Anything else, or nothing for 60 seconds | The card stays and says "Could not delete the widget."; deleting it again is safe |

Who may delete a shared widget is your server's rule. A row of its list may say it beforehand, as
[`deletable`](contract/widgets.md#deleting): a card whose row says `false` has no Delete button, and one whose
row does not say has it. django-ag-ui sends it from 0.120.0. The server checks again when it is asked. Django also answers a missing or stale CSRF token with `403`: see
[Authenticating](#authenticating).

When the card goes, focus moves from it to the next card, else the one before it, else the line that says
the list is empty, and a screen reader hears "Open invoices is deleted." A card that could not be loaded
has the button too, so a widget that can no longer be drawn does not stay for good. Reading the list again
keeps an open question open.

To have no button, write the attribute. A server template can do it with no script:

```html
<ag-ui-widgets data-widgets-url="/agent/widgets/" pinned data-delete-button="false"></ag-ui-widgets>
```

The page hears [`ag-ui-widget-deleted`](#following-a-delete-or-a-share) once the widget is gone, and the rest of
the page follows it. Another list of the same `data-widgets-url` drops its card, and the same widget drawn in an
`<ag-ui-widget>` empties and says "This widget could not be found.", with nothing asked of the server. One of
another URL does not follow. Neither does another tab: there the widget is found gone at the next refresh or
read, and a snapshot stays until the page is loaded again.

### Sharing

A widget is personal, seen by the person who saved it, or shared, seen by everyone your server shows
shared widgets to. A shared one says "Shared" beside the title of its card in the list. The mark is there
whether or not the card has a button, `data-share-button="false"` included; hide it with
`ag-ui-widgets::part(shared-mark) { display: none }`, or put [your own](#your-own-mark-on-a-shared-card) in its place.

Where the server says the viewer may move it, its card in the list has a Share button, or Stop sharing when it
is shared already. A widget on its own has neither. Pressing it asks first, in the card, and Cancel and Escape
send nothing.

| The button | What the question says |
| --- | --- |
| Share | `Share "Open invoices"?`, that everyone who sees shared widgets here will see it, and that its title and labels reach them as they are written, so check those first |
| Share, for a snapshot | The same, and that it keeps the data of the person who saved it, which everyone will see |
| Stop sharing | `Stop sharing "Open invoices"?`, that the others will no longer see it, and that it may go from this list too |

The widget is moved, not copied: it keeps its id, its data and everyone's pins.

**A shared widget is listed, not pinned.** The people it is shared with find it in a list without `pinned`,
and each pins it for themselves. A home page that lists only pinned widgets, with `pinned`, does not show it
to anyone who has not pinned it.

| The server answers | What the viewer sees |
| --- | --- |
| `200` | "Open invoices is shared." or "Open invoices is no longer shared.", and the list is read again |
| `400` | The card stays as it was, with the server's own message, such as which button would stop working. With the [reason](contract/widgets.md#why-a-scope-is-refused) `frozen_path`, `shareFrozenPath` instead |
| `403` | The card stays as it was and says "You may not share this widget." or "You may not stop sharing this widget." |
| `404`: it is gone | The card goes |
| Anything else, or nothing for 60 seconds | The card stays as it was and says "Could not share the widget." or "Could not stop sharing the widget."; asking again is safe |

A viewer who takes a widget back may be unable to see it afterwards, when somebody else saved it. The card
then goes as soon as the list is read, focus moves to the next one, and a screen reader hears "Team pipeline
is no longer shared."

The buttons come from the server. Each row of its list may name, as
[`scopes`](contract/widgets.md#sharing), the scopes this viewer may move the widget to, and a card has a
button only for a scope named there. django-ag-ui sends it from 0.114.0. An older server sends none, and its
cards look as they did. The server checks again when it is asked, so it can still refuse.

A live widget with data that stays as it was saved cannot be shared. Where the row says that this is what
keeps it back, as `shareRefused: "frozen_path"`, the card has a line in place of the button: "It cannot be
shared: some of its data stays as it was saved." django-ag-ui sends it from 0.120.0. A row with another
reason, or none, has no line.

Before you share widgets with people who use another mount, or another site, check that theirs has the same
tools under the same ids, and that its page has the same [`catalog`](#your-own-components). Otherwise a
refresh fails there, or a button can no longer be used. Nobody is shown which tools a widget calls, so the
question is the only review it gets.

To have no such button, write the attribute:

```html
<ag-ui-widgets data-widgets-url="/agent/widgets/" data-share-button="false"></ag-ui-widgets>
```

The page hears [`ag-ui-widget-shared`](#following-a-delete-or-a-share) once the server has kept a move. Another list
of the same `data-widgets-url` that shows the widget reads itself again, once.

An `<ag-ui-widget>` by itself draws no mark. Its [`shared`](#properties) says whether others
see the widget, and follows such a move.

### Who manages a widget

Where the server says that somebody made a widget for others to use
([the contract](contract/widgets.md#who-manages-a-widget)), a line under its title reads "Managed by Northwind",
in the list and on an `<ag-ui-widget>` by itself. There is nothing to switch on, and the line locks nothing: the
server still says for each widget whether it can be shared or deleted.

All the server says of it is in the `managed` of `<ag-ui-widget>`, and in the list's `widgets` and its
`ag-ui-widgets-loaded`: `{by, reason?, link?, custom?}` (the type `Managed`, with `ManagedLink`). The card shows
`by` alone. A page that shows the reason or the link, or reads its own keys in `custom`, takes them from there.

Your own logo can stand in place of the words. On a widget by itself it is a child in the slot `managed-mark`; in a
list, a child of the list in the slot `managed-mark-` followed by the widget's id:

```html
<ag-ui-widget data-widgets-url="/agent/widgets/" widget-id="8">
  <img slot="managed-mark" src="/static/northwind.svg" alt="Managed by Northwind" height="20" />
</ag-ui-widget>

<ag-ui-widgets data-widgets-url="/agent/widgets/">
  <a slot="managed-mark-8" href="/templates/"><img src="/static/northwind.svg" alt="Managed by Northwind" height="20" /></a>
</ag-ui-widgets>
```

Here a link is fine. It behaves as [your own mark on a shared card](#your-own-mark-on-a-shared-card) does: reading the
list again keeps it and the focus in it, it shows only on a widget that somebody manages, and your own CSS styles it.
Neither the words nor the logo are printed. For other words set `strings.managedBy`, with `{name}`; an empty text
leaves the line out, and your own logo still shows.

### Following a delete or a share

Two events tell your page what its viewer changed in a list, so that it can drop a copy of its own, log the
action or show a message:

```js
document.addEventListener("ag-ui-widget-deleted", ({ detail }) => {
  document.querySelector(`[data-widget-link="${CSS.escape(detail.id)}"]`)?.remove();
});
document.addEventListener("ag-ui-widget-shared", ({ detail }) => {
  showMessage(detail.shared ? "Shared with your team." : "Only you see it now.");
});
```

- Each is fired once for a change, however many elements show the widget, and cannot be prevented. To have no
  such change, take [the button](#deleting) off or have the server refuse it.
- One case can tell a delete twice: the same widget is being deleted from two lists at the same time, and the
  second list reads itself again without the widget before the first one's answer comes. Write a handler that a second
  event for the same `id` does no harm.
- A delete is told on a `204`, and on a `404`, where the widget was gone already. A share is told on its `200`.
  One that is refused or not answered fires `ag-ui-widget-error` alone. A share answered with a `404` fires none of
  these: the card goes, and nobody deleted the widget here.
- When your page hears one, the list's `widgets` has the change. The list a widget was deleted from is not
  read again, so it fires no `ag-ui-widgets-loaded`, and the `count` of the last one is out of date.
- A change whose answer comes after the list left the page, or was given another URL, fires nothing.

### As pins change

Unpin a card in the pinned list and it goes, once the server has kept that. Focus moves from it to the
next card, and a screen reader hears "Open invoices is no longer pinned."

The pinned list also listens for `ag-ui-widget-pinned` on the document. When a widget of the same
`data-widgets-url` is pinned or unpinned somewhere else on the page, it reads itself again, once. A
list without `pinned` does neither: there, the Pin button only changes.

### What the list says

| The list | What the viewer sees |
| --- | --- |
| Is on its way for the first time | "Loading the widgets..." |
| Has nothing on it | "No pinned widgets yet.", or without `pinned` "No widgets yet.", and [how one gets there](#the-sentence-on-a-list-with-nothing-on-it); [your own content](#your-own-content-on-an-empty-list) where you give some |
| Is refused, `401` | "Your sign-in has expired. Sign in again to see these widgets." and Try again; the cards go |
| Is refused, `403` | "You may not see these widgets." and Try again; the cards go |
| Got no answer, or a `502`, `503` or `504` | "Could not load the widgets. Trying again..." and Try again while the list [tries by itself](#when-the-server-does-not-answer), then as the next row; the cards that were there stay |
| Failed in any other way | "Could not load the widgets." and Try again; the cards that were there stay |

It fires one event, `ag-ui-widgets-loaded` (`WIDGETS_LOADED_EVENT`), each time it has drawn the list,
with `{count, widgets}` as its `detail`: how many there are, and the `{id, title, shared}` of each, in the
list's order, with `managed` too on one that [somebody manages](#who-manages-a-widget). The cards fire [their own](#events), which bubble through it, and a
delete or a share that failed is one of them. A list that fails fires none: `ag-ui-widget-error` is about one widget.

Its own texts are keys of the same [`strings`](#text-and-styling): `listLoading`, `listFailed`,
`listRetrying`, `listSignInExpired`, `listForbidden`, `noPinnedWidgets`, `noWidgets` and `unpinned`
(with `{title}`); and for the delete `delete`, `deletePrompt` (with `{title}`), `deleteShared`,
`deleteCancel`, `deleting`, `deleteForbidden`, `deleteFailed` and `deleted` (with `{title}`). For [sharing](#sharing) they are `share`, `sharePrompt`,
`shareWho`, `shareCheck`, `shareSnapshot`, `sharing`, `shareForbidden`, `shareFailed` and `shared`; for
taking back `unshare`, `unsharePrompt`, `unshareWho`, `unsharing`, `unshareForbidden`, `unshareFailed` and
`unshared`; for both `shareCancel` and `shareGone`; `shareFrozenPath` for a widget that cannot be shared, and
`sharedMark` for one that is, where an empty text leaves the word out; and `managedBy` (with `{name}`) for
[who manages a widget](#who-manages-a-widget). The two prompts, `shared`, `unshared` and `shareGone`
take `{title}`.

### The sentence on a list with nothing on it

Without `pinned` it reads: No widgets yet. Where an answer in the chat has a "Save as a widget" button, use it
to make one. It says "where" because the list cannot tell whether a chat offers [the save](#saving-a-widget). The
button's label in it is the default of the chat's `saveOpen`, which the list does not read: a page that
renames the button, or has none, gives the list its own `noWidgets`:

```js
registerA2ui(chat, { strings: { saveOpen: "Keep this" } });
list.strings = { noWidgets: 'No widgets yet. Use "Keep this" under an answer to make one.' };
```

With `pinned` it reads: No pinned widgets yet. Use Pin on a widget to keep it here. A page that renames that button
with `pin`, or hides it, gives the list its own `noPinnedWidgets`.

### Your own content on an empty list

A child of the list in the slot `empty` is shown in place of the sentence while the list holds no widget:
a link, a button, a few words about how to get one.

```html
<ag-ui-widgets data-widgets-url="/agent/widgets/" pinned>
  <p slot="empty">Nothing is pinned here yet. <a href="/widgets/">Pick from all the widgets</a></p>
</ag-ui-widgets>
```

- It shows only once an answer of the list had no widget in it, or its last card has gone. It is not there
  while the list is loading, after a read that failed or was refused, or before `data-widgets-url` is set.
- The sentence is still there for a screen reader, and is what it announces: your content is not part of the
  status region. Put nothing in it that has to be announced by itself. `::part(widgets-empty)` styles the
  sentence, which is not seen while you give content, so style your own element with your own CSS.
- One slot serves both lists. `pinned` is an attribute your page sets, so where it changes it, change the
  content with it.
- It stays in your page, so your own events and styles reach it. Add it, change it or take it away whenever
  you like. With none, the sentence shows as before.
- A `hidden` element in the slot shows nothing, and the sentence is still not seen.
- Where the focus is in your content and the list reads itself again, the content goes while it loads, and
  the focus moves to the list's status region.

## Saving a widget

A chat that draws A2UI surfaces can offer the save itself: set `data-widgets-url` on it and each
surface gets a "Save as a widget" button. See
[saving a surface as a widget](server-pushed-ui.md#saving-a-surface-as-a-widget). The chat then
fires `ag-ui-widget-saved` with the new id, which is all this element needs:

```js
chat.addEventListener("ag-ui-widget-saved", ({ detail }) => {
  document.querySelector("ag-ui-widget").setAttribute("widget-id", detail.id);
});
```

A page with a [pinned list](#as-pins-change) need not listen: give `registerA2ui` the option
[`pinOnSave`](server-pushed-ui.md#saving-a-surface-as-a-widget), and what a person saves is pinned
for them and shows there.

[The contract](contract/widgets.md#saving) has the request, for a page that sends its own.

## Your own components

A widget drawn in a chat with [components of your own](server-pushed-ui.md#a-hosts-own-components)
needs the same ones here. Set `catalog` to the object you give `registerA2ui`:

```js
import { defineWidget } from "@artooi/agents-web-components/widget";
import { myCatalog } from "./my-catalog.js";

defineWidget();
document.querySelector("ag-ui-widget").catalog = myCatalog;
```

Set it before `defineWidget()` or in the same task, or before you insert the element: a later change
fetches the widget again. It throws on a catalog `registerA2ui` would refuse; one set before
`defineWidget()` is named in the console instead. Keep the renderers of
every `catalogId` a widget was saved under; one saved under another id draws a notice.

### Charts

A widget draws a chart when its catalog has the Chart component. It is off by default here as in the
chat, and one catalog serves both:

```js
import { chartComponent, defineWidget } from "@artooi/agents-web-components/widget";

defineWidget();
document.querySelector("ag-ui-widget").catalog = {
  catalogId: "https://example.com/a2ui/v1/catalog.json", // the id given to registerA2ui
  ...chartComponent(),
};
```

Set it on `<ag-ui-widgets>` the same way. Only a chart the agent drew [with this
component](server-pushed-ui.md#a-chart-that-can-be-saved) can be saved: one from the `render_chart`
tool or pushed as a `chart` activity is not a surface, and has no Save as a widget button.

- **A refresh draws it again** from the rows it read.
- **Data that was refused, could not be read or came back empty** leaves "This chart has no data to
  show." in the chart's place, under its title. The card's own line says which it was, and the rest
  of the widget is drawn as before.
- **A recipe's answer for one path is limited by your server**, to 64 KB where django-spec-agents runs it. That is far
  less than the 20,000 points a chart can hold, so have the recipe add up by month or by customer
  rather than return every record.
- **Values have to be numbers.** Have the recipe turn a decimal sent as text into one. A field the
  tool formats, as `"$12.345"`, has none to draw.
- **The words in a chart's place come from the catalog**, `chartComponent({ empty, undrawable })`,
  not from the widget's `strings`, so a chat and a widget say the same.

The [chart tokens](theming.md) `--ag-ui-chart-1` to `--ag-ui-chart-6` and `--ag-ui-chart-max-width`
set on the page reach it as they reach the chat.

### Controls of your own

A renderer that sends an action should also call `scope.gate(action, (allowed) => ...)` and draw
its control disabled while `allowed` is `false`. Without it the control looks usable and does
nothing when the action is unbound or another one is on its way. In a chat it is `false` while the
chat [is busy](server-pushed-ui.md#a-press).

### Data to export

A renderer that shows data can offer it for [Export](#exporting), with `scope.offer(read)`:

```js
Table: ({ title, rows }, scope) => {
  const columns = [
    { key: "number", label: "Invoice" },
    { key: "total", label: "Total" },
  ];
  scope.offer(() => ({
    title: String(scope.resolve(title) ?? ""),
    columns,
    rows: scope.resolve(rows) ?? [],
  }));
  return drawTable(columns, rows, scope);
},
```

`read` is called when somebody exports, and whenever the surface's data changes, to know whether there is
anything to export, so keep it quick and have it read what is there now. Return `null` when there is none. A row's
fields that no column names, such as ids, are never exported. Name the columns yourself and do not take them from
the first row, which may lack one. A component whose data comes from elsewhere calls `scope.offer` again when that
changes. What was offered is dropped when the component is redrawn or removed. If `read` throws, that component
adds nothing to export and the console says why.

A component that offers nothing adds nothing. The built-in List is one: it has no column names, so a table drawn
with it cannot be exported.

## Links

A click on a link in a widget, and a button that calls `openUrl`, open a new tab. Each first fires the
cancelable `ag-ui-link`, the event the chat fires for [a link in an answer](messages.md#links-in-an-answer),
with the resolved `href` and a `messageId` of `null`. Its detail's type, `LinkDetail`, is a type of the
`./widget` entry too; the name is `LINK_EVENT` in the root entry. Cancel it to open a page of your own in place:

```js
document.addEventListener("ag-ui-link", (event) => {
  const url = new URL(event.detail.href);
  if (url.origin === location.origin) {
    event.preventDefault();
    router.push(url.pathname + url.search + url.hash);
  }
});
```

It fires on the `<ag-ui-widget>` and bubbles through a list around it. A link of your own beside the
surface, in a [mark](#your-own-mark-on-a-shared-card), the content of an empty list or what
`formatToolPayload` draws on a question, fires nothing.

## Events

Each bubbles and crosses shadow roots, so one listener on the document hears every widget. None
carries the widget's data.

| Event | When | `detail` |
| --- | --- | --- |
| `ag-ui-widget-loaded` | The widget is drawn, and again after [an update](#when-the-widget-was-updated). | `{id, mode, pinned}`; `mode` is `live` or `snapshot` |
| `ag-ui-widget-refreshed` | A refresh was answered and drawn. | `{id, ok, refused, unread}`, how many parts ended each way |
| `ag-ui-widget-acted` | An action was answered. | `{id, name, status}`; `status` is `ok`, `refused`, `unavailable` or `failed` |
| `ag-ui-widget-pinned` | A pin or unpin was saved, by these elements, or on the chat by a save under [`pinOnSave`](server-pushed-ui.md#saving-a-surface-as-a-widget). | `{id, pinned}` |
| `ag-ui-widget-deleted` | A widget was [deleted](#deleting) from a list. | `{id}` |
| `ag-ui-widget-shared` | A widget was [shared or taken back](#sharing) from a list. | `{id, shared}`; `shared` is `false` once it was taken back |
| `ag-ui-widgets-loaded` | A [list](#what-the-list-says) was read and its cards are there. | `{count, widgets}`; `widgets` has the `{id, title, shared, managed?}` of each |
| `ag-ui-chat-about` | [Chat about this](#chat-about-this) was pressed. | `{id, title, include}`; `include` is `widget`, `data` or `both` |
| `ag-ui-widget-error` | A request failed: each one, a [try](#when-the-server-does-not-answer) made by the element included. | `{id, during, status}`; `during` is `load`, `refresh`, `action`, `pin` or, from a list, `delete` or `share` (Stop sharing too) |

The names are exported as `WIDGET_LOADED_EVENT`, `WIDGET_REFRESHED_EVENT`, `WIDGET_ACTED_EVENT`,
`WIDGET_PINNED_EVENT`, `WIDGET_DELETED_EVENT`, `WIDGET_SHARED_EVENT`, `WIDGETS_LOADED_EVENT`, `CHAT_ABOUT_EVENT` and
`WIDGET_ERROR_EVENT`, and the details as the types `WidgetLoadedDetail`, `WidgetRefreshedDetail`, `WidgetActedDetail`,
`WidgetPinnedDetail`, `WidgetDeletedDetail`, `WidgetSharedDetail`, `WidgetsLoadedDetail`, `WidgetReference` and
`WidgetErrorDetail`. `ListedWidget` is one entry of `widgets`.

```js
document.addEventListener("ag-ui-widget-error", (event) => {
  console.warn("widget", event.detail.id, event.detail.during, event.detail.status);
});
```

## Errors

A card that loads says so after 300 ms, with a [spinner](theming.md#the-spinner), and so does the list: a fast
answer shows no such line, and its room is there from the start. Refreshing, exporting, sharing, deleting and a
widget's own actions show the spinner at once.

| What failed | What the viewer sees |
| --- | --- |
| Loading, `401` | "Your sign-in has expired. Sign in again to see this widget." and Try again |
| Loading, `403` | "You may not see this widget." and Try again |
| Loading, `404` | "This widget could not be found." and Try again |
| Loading, no answer, `502`, `503` or `504` | "Could not load the widget. Trying again..." and Try again while the element [tries by itself](#when-the-server-does-not-answer), then as the next row |
| Loading, anything else | "Could not load the widget." and Try again |
| Refreshing, `403` or `404` | Nothing of the widget: the line of a load that failed the same way (that of an action without an answer, if one was on its way), and Try again |
| Refreshing, `401` | The data read before, and "Your sign-in has expired. Sign in again to refresh. This is the data read Nov 30, 2026, 5:30 PM." |
| Refreshing, no answer, `502`, `503` or `504` | The data read before, and "Could not refresh, trying again. This is the data read Nov 30, 2026, 5:30 PM." while the element [tries by itself](#when-the-server-does-not-answer), then as the next row |
| Refreshing, anything else | The data read before, and "Could not refresh. This is the data read Nov 30, 2026, 5:30 PM." |
| An action, no answer, `502`, `504` or an unreadable success | "No answer came back, so it may have been done. Check before you try again."; nothing is sent again |
| An action that asks about [a number it cannot show](#consent) | "Not done: it holds a number too large to be shown exactly, so there is no way to check it here."; nothing is sent again |
| An action, anything else | "That did not work."; nothing is sent again |
| Pinning | The button goes back, and "Could not change the pin." |
| Deleting, in a list | The card stays, with [why](#deleting) |
| Sharing or taking back, in a list | The card stays as it was, with [why](#sharing) |
| [Exporting](#exporting) | The card stays as it was, and "Could not export this." No event is fired |

`status` in `ag-ui-widget-error` is the HTTP status, or `null` when no answer came. It is `200`
when the answer was not what the contract says (a pin or a delete answered with a `200` page, where
the contract says `204`), the surface could not be drawn, or an action asked about a number that
cannot be shown. An error inside the surface itself is logged to the console.

## Authenticating

Every request carries the same headers and cookies, as the [answer element](answer.md#authenticating)'s
do:

| Property | What it is |
| --- | --- |
| `headers` | Static headers sent with every request. |
| `getHeaders` | Read before each request and laid over `headers`, for a token that changes. May return a promise. |
| `credentials` | The cookie policy, as `fetch`'s own `credentials`; unset keeps the browser default. |
| `trustedOrigins` | Origins besides the page's that may receive the headers without a console notice. |

```js
widget.getHeaders = async () => ({ Authorization: `Bearer ${await auth.freshAccessToken()}` });
```

With cookies and CSRF, as in Django, attributes are enough:

```html
<ag-ui-widget data-widgets-url="/agent/widgets/" widget-id="42" data-csrf-cookie="csrftoken">
</ag-ui-widget>
```

See [Authenticating requests](authentication.md) for another origin.

## Text and styling

`strings` takes any of the keys of `WidgetStrings` and keeps the English for the rest. Keep the
`{time}`, `{name}`, `{names}`, `{count}`, `{seconds}`, `{tool}`, `{title}`, `{catalog}`, `{component}` and
`{id}` a text holds.

```js
widget.strings = { refresh: "Atualizar", savedBy: "Guardado {time} por {name}" };
```

The list of arguments in [the question before an action](#consent) has the chat's own words, under the
same keys: `toolPayloadViewRaw`, `toolPayloadHideRaw`, `toolPayloadYes`, `toolPayloadNo`,
`toolPayloadEmpty`, `toolPayloadEmptyText`, `toolPayloadEmptyList`, `toolPayloadEmptyObject`,
`toolPayloadItems`, `toolPayloadFields` and `toolPayloadItemOf`, whose `{index}` is an element's place
in its list. The line about arguments the list leaves out is `argumentNotShown` for one and
`argumentsNotShown`, with `{count}`, for more.

Where part of a surface cannot be drawn, the words in its place are `noticeCatalog`, `noticeComponent`
and `noticeCycle`, under [the keys a chat's surface has](i18n.md#the-words-of-an-a2ui-surface).

The lines about a request that failed are `failed`, `retrying`, `signInExpired`, `forbidden` and
`notFound` for loading, and `refreshFailed`, `refreshRetrying` and `refreshSignInExpired` for refreshing.
Each of these three takes `{time}`: when the data still on the card was read. Where none of it was read on this
page, `{time}` is the word `readBefore` ("before"), so translate that one too. A text of yours without
`{time}` is shown as it is.

The [Print](#printing) button is `print`, and the line on paper that dates a live widget is `readAt`, or
`printedAt` when its data was not read here, each with `{time}`. `printPreparing` is said while a print waits. For the [report of a list](#printing-the-list)
they are `printAll` for its button, `report` and `reportPinned` for its heading, `printedAt` under it, and
`notReady` for a widget that was late.

For the [export](#exporting) they are `export`, `exportPrompt` (with `{title}`), `exportWhich`,
`exportIncomplete`, `exportIncompleteName` (a file's name, with `{title}`), `exportCsv`, `exportTsv`,
`exportCancel`, `exporting`, `exported` and `exportFailed`.

What a [chart](#charts) with nothing to draw says is set in the catalog instead.

It reads the same [`--ag-ui-*` tokens](theming.md) as the other elements, and follows the page's
`color-scheme`. Its buttons take the [control sizes](theming.md#control-sizes): `--ag-ui-control-size-md`
in its rows, `--ag-ui-control-size-lg` where they answer a question, both 44px on a touch screen
unless you set them. A filled button is on, as a pressed *Pin*, or the answer that goes ahead, which is
`--ag-ui-danger` in the question *Delete* asks. A ring around a button is always the keyboard's focus.
Its parts:

| Parts | What they are |
| --- | --- |
| `widget`, `header`, `title` | The card, its top row and its title |
| `pin`, `refresh`, `print`, `export`, `chat-about`, `retry` | The buttons |
| `pin-icon` (plus `pin-icon-pinned` while pinned) | The pin inside its button; see [Your own pin](#your-own-pin) |
| `managed-mark` | The line under the title that says [who manages the widget](#who-manages-a-widget), on a card of the list too |
| `saved` | A snapshot's line: when and by whom |
| `surface` | What the agent drew; inside it are the [A2UI parts](server-pushed-ui.md#styling-a-surface) |
| `messages`, `withheld`, `unread`, `status` (plus `status-failed` while it says that something failed) | The lines under the surface |
| `print-status` | The line that says a print is being prepared; never on paper |
| `spinner` | The ring before a line, or in a button, that is [waiting](theming.md#the-spinner) |
| `frozen` | The line that names what is kept as saved |
| `export-question`, `export-prompt`, `export-incomplete`, `export-choice`, `export-item`, `export-formats`, `export-format`, `export-cancel` | What Export asks: its heading, the line that data is missing, the label and the list of what to export, the formats and the button of each, and Cancel |
| `export-status` (plus `export-status-failed`) | The line that says what came of it |
| `consent`, `consent-prompt`, `consent-tool`, `consent-arguments`, `consent-decline`, `consent-agree` | The question the server asks before it takes an action |
| `arguments-not-shown`, `arguments-not-shown-row`, `consent-raw-toggle` | In that question, the line that says how many arguments the list leaves out, the line with its View raw, and that View raw |
| `tool-card-raw-toggle`, `tool-card-fields`, `tool-card-field`, `tool-card-field-label`, `tool-card-field-value`, `tool-card-field-group`, `tool-card-field-items`, `tool-card-field-item`, `tool-card-field-item-label` | The arguments in that question and their View raw control, under [the names a chat's tool card gives them](tool-calls.md#readable-arguments-and-results) |

The list has the parts below of its own, and passes on each card's parts above, so
`ag-ui-widgets::part(title)` styles the title of every card. Of the A2UI parts inside `surface` it
passes on only [the states](server-pushed-ui.md#styling-a-surface), such as `a2ui-text-caption`: style the
components themselves in a list with the tokens.

| Parts | What they are |
| --- | --- |
| `widgets` | The grid of cards |
| `widgets-print` | The Print all button above it |
| `widgets-print-status` | The line under that button that says a print is being prepared; never on paper |
| `widgets-messages`, `widgets-status` (plus `widgets-status-failed` while the list could not be read), `widgets-empty` | What is said in place of it, or under it |
| `widgets-retry` | Its Try again button |
| `delete` | The Delete button on each card |
| `delete-question`, `delete-prompt`, `delete-shared`, `delete-cancel`, `delete-agree` | What it asks, the line for a shared widget, and the two buttons |
| `delete-status` (plus `delete-status-failed`) | The line under the header: on its way, or why the widget is still there |
| `share` | The Share or Stop sharing button on a card |
| `share-question`, `share-prompt`, `share-who`, `share-check`, `share-snapshot`, `share-cancel`, `share-agree` | What it asks: who will see the widget, what to check, the line for a snapshot, and the two buttons |
| `share-status` (plus `share-status-failed`) | The line under the header: on its way, done, or why not |
| `share-refused` | The line that says why the widget cannot be shared, where the server does |
| `shared-mark` | The word beside the title of a shared widget; not there where the page gives [its own mark](#your-own-mark-on-a-shared-card) |

Columns are at least 320px wide. Change that on the grid:

```css
ag-ui-widgets::part(widgets) { grid-template-columns: 1fr; }
```

### Your own pin

`pin-icon` holds the pin inside its button, and is `pin-icon-pinned` too while the widget is pinned, since
`::part()` takes no attribute selector. To draw another icon, leave the built-in pin undrawn with `fill` and
`stroke`, and paint yours through a CSS mask, which takes the button's text colour:

```css
ag-ui-widget::part(pin-icon),
ag-ui-widgets::part(pin-icon) {
  width: 1.1em;
  fill: none;
  stroke: none;
  background: currentColor;
  mask: url("/static/star-outline.svg") center / contain no-repeat;
}

ag-ui-widget::part(pin-icon-pinned),
ag-ui-widgets::part(pin-icon-pinned) {
  mask-image: url("/static/star.svg");
}
```

Give the two states two shapes, as the built-in pin does, so that colour is not all that tells them apart.
The button keeps its name: nothing drawn in the icon's part is read out.

### Your own mark on a shared card

An element of yours can stand in place of the word "Shared": an icon, a link to who can see the widget, their
avatars. Make it a child of the list, in the slot `shared-mark-` followed by the widget's id:

```html
<ag-ui-widgets data-widgets-url="/agent/widgets/">
  <a slot="shared-mark-5" href="/widgets/5/readers/">Finance team</a>
</ag-ui-widgets>
```

A page that does not know the ids beforehand reads them from the event the list fires each time it is drawn, or
from the list's `widgets` when its code may run later than that:

```js
const list = document.querySelector("ag-ui-widgets");
list.addEventListener("ag-ui-widgets-loaded", ({ detail }) => {
  for (const { id, title, shared } of detail.widgets) {
    const slot = `shared-mark-${id}`;
    if (!shared || [...list.children].some((each) => each.slot === slot)) {
      continue;
    }
    const link = document.createElement("a");
    link.slot = slot;
    link.href = `/widgets/${encodeURIComponent(id)}/readers/`;
    link.textContent = "Who sees this";
    link.setAttribute("aria-label", `Who sees ${title}`);
    list.append(link);
  }
});
```

- It takes the place of the word and of its rounded background, and of nothing else in the card's top row. A
  card you give nothing for keeps the word.
- For no mark at all on one card, give an element with `hidden`. For no word on any card, set
  `strings.sharedMark` to `""`; your own marks still show.
- It shows only while the widget is shared and its card has a title, so you can leave it there after Stop
  sharing. One for a widget the list does not have shows nowhere.
- It stays in your page, so your own CSS styles it, and `::part(shared-mark)` does not. It inherits the text
  colour and font of the card, those you set with `--ag-ui-fg` and `--ag-ui-font` included. Reading the list again
  neither builds nor moves it, and keeps the focus in it. Change it or take it away whenever you like.
- A link in it comes after the title and before the card's buttons in the Tab order. A long text wraps in a
  narrow card; give an image a width of its own, and let a row of avatars wrap or cap how many you show.
- It is not printed, as the word is not.
- The element puts nothing of the server's there. A title you write into it is text a person typed: set it with
  `textContent`, never as markup.

## Installing

`@artooi/agents-web-components/widget` is its own entry, and
`@artooi/agents-web-components/widget/bundle` is the same as one vendored file, about 264 KB
minified (about 87 KB gzipped). The main bundle does not carry it. It brings its own A2UI
renderers, so a page that shows only widgets needs nothing else.
