# The widgets contract

A widget is a surface an agent drew in the chat, saved and shown outside it. `data-widgets-url`
points at a server that keeps them. This page is the contract that server answers, with the
schema [`widgets.schema.json`](widgets.schema.json).

[django-ag-ui](https://artui.github.io/django-ag-ui/widgets/) serves it from 0.107.0. The
examples below are cut down from its answers, and `tests/contract_widgets_schema.test.ts`
validates each against its `$defs` entry. `<ag-ui-widget>` reads `data-widgets-url`: it fetches
one widget by its id, refreshes it, sends its actions and pins it. `<ag-ui-widgets>` reads the list,
whole or the viewer's pinned ones, and draws one of those for each row. A chat with `registerA2ui`
reads it to [save a surface](../server-pushed-ui.md#saving-a-surface-as-a-widget), and reads the
list for the modes to offer. `<ag-ui-widgets>` also sends [the delete](#deleting) and [the move to another scope](#sharing). No element sends the list of one scope yet. A server can be checked with the [conformance kit](conformance.md).

The surface sits beside the [levels](index.md#levels), as [answers](answers.md) and the
[agents directory and inbox](agents.md) do: its level is `null`, so a server that serves it does
not move the level it reaches, and a server that serves none of it conforms as before. A server
that serves it names it `widgets` in the [capabilities document](capabilities.md).

## What a widget is

A saved widget is presentation plus bindings, not a conversation.

- **The presentation** is the A2UI 1.0 operations of one surface and the `catalogId` they were
  drawn under. They replay on their own.
- **A data path** is a JSON Pointer into the surface's data model. Each is either `bound`, kept
  current by calling the tools that produced it, or `frozen`, kept as the snapshot taken at save.
- **The mode** is `live` or `snapshot`, chosen at save and never changed. A `live` widget has
  data paths a refresh reads again. A `snapshot` keeps all of its data as it was saved: it is
  never refreshed and [takes no actions](#actions). Every body that describes a widget states it.
- **The recipe** behind a bound path (which tools, with which arguments, on which toolset, and
  how their results are reshaped) is the server's own record. It **never goes on the wire**:
  no body on this page names a recipe, and an element needs none of it to draw or refresh a
  widget. A server may keep it however it likes.

## Routes

`<url>` is `data-widgets-url`, ending in a slash; `<id>` is the widget's id, URL-encoded. Every
request carries the host's [headers and credentials](../authentication.md), and every answer to a
caller the server will not serve is its own `401` or `403`.

| Route | Answers | Schema |
| --- | --- | --- |
| `POST <url>` with `{"threadId", "messageId", "title", "scope", "timezone", "mode", "saveKey"}` | `201` the saved widget; `200` for [a repeat](#saving-once); `400`; `403`; `404`; `409`; `429`; `503` | `$defs/saveRequest`, `$defs/saved` |
| `GET <url>` (`?scope=personal` or `shared`, `?pinned=1`) | `200 {"widgets": [row, ...]}` | `$defs/list` |
| `GET <url><id>/` | `200` the widget; `404` | `$defs/detail` |
| `PATCH <url><id>/` with `{"scope"}`, [optional](#sharing) | `200` the widget; `400`; `403`; `404` | `$defs/scope`, `$defs/saved` |
| `DELETE <url><id>/` | `204`; `403`; `404` | none |
| `POST <url><id>/refresh/` | `200` each bound path's outcome; `409` for a snapshot; `429` inside the floor | `$defs/refresh` |
| `POST <url><id>/refresh/` with `{"clientResults": {...}}` | `200`, as above; the second leg; `409` when no refresh waits for it | `$defs/refreshRequest`, `$defs/refresh` |
| `POST <url><id>/actions/` with an A2UI action | `200` what became of it; `400`; `409` for a snapshot | `$defs/actionRequest`, `$defs/actioned` |
| `PUT <url><id>/pin/` | `204`; `404` | none |
| `DELETE <url><id>/pin/` | `204`; `404` | none |

Every body sent is JSON, under `Content-Type: application/json`; a server may answer any other
type `415`. A `400` (a body that is not what the route takes), a `403`, a `404`, a `409`, a `429`
and a `503` are `{"error": "..."}` (`$defs/error`). A `429` carries `Retry-After`, in whole
seconds; a server on another origin than the page has to name it in
`Access-Control-Expose-Headers`, or the browser hides it from the element. A `400` may add
`field`, the key of the request at fault, such as `mode`, so that an element can say it beside the
right control. A `409` to a save adds `reason`, which [tells its two apart](#saving-once), and a
`400` whose `field` is `scope` may add one too, which [says why](#why-a-scope-is-refused).

## Saving

`POST <url>` names the message whose surface to save, in its thread, and how to file it:

<!-- def: saveRequest -->
```json
{
  "threadId": "thread-1",
  "messageId": "message-3",
  "title": "Open invoices",
  "scope": "personal",
  "timezone": "Europe/Lisbon",
  "mode": "live",
  "saveKey": "save-1"
}
```

`scope` is `personal`, seen by the person who saved it, or `shared`, seen by everyone the server
shows shared widgets to. `timezone` is the saver's (an IANA name): a recipe that reads a window
such as "today" resolves it in this zone for every viewer. A request with no
`mode` asks for `live`. It carries no binding and no recipe: the server works both out, and ignores any it is sent.
`saveKey` is optional, and makes [a repeat](#saving-once) safe.
The component waits two minutes for a save's answer.

The server answers `201` with the
widget as it kept it, and which of its data paths are bound and which are frozen:

<!-- def: saved -->
```json
{
  "id": "widget-1",
  "title": "Open invoices",
  "scope": "personal",
  "mode": "live",
  "paths": [
    { "path": "/budget", "binding": "bound" },
    { "path": "/invoices", "binding": "bound" },
    { "path": "/rate", "binding": "bound" },
    { "path": "/currency", "binding": "frozen" }
  ],
  "actions": [
    { "name": "mark_paid", "binding": "bound" },
    { "name": "archive", "binding": "unbound" }
  ]
}
```

This answer is not a [row](#listing). `pinned`, `createdAt` and `updatedAt` may be left out of it,
and one it does carry means what it means in a row. An element does not take a missing `pinned` for
`false`: the list has all three.

A server decides which paths it can bind. A path it cannot bind stays `frozen`, and a server may
refuse to save a `shared` widget with a frozen path, since each viewer would see the saver's
snapshot (a `400` `{"error"}` whose `field` is `scope`, with the
[reason](#why-a-scope-is-refused) `frozen_path`).

`actions` lists each action the surface's components send, once by name, and whether the widget
binds it. An `unbound` one does nothing, so an element disables its control and may say so at the
save. What an action is bound to is not here: [a consent](#consent) names it, where the server asks.
With no `actions`, an element learns of an unbound one from the answer to it. On a snapshot every
action is `unbound`.

A server **never turns one mode into the other**. A `live` save with no path and no action it can
bind is not saved: it is a `400` whose `field` is `mode`, and an element may then offer a snapshot where
[the list says it can](#which-modes-to-offer). When the server could not find out, because what
works the bindings out failed or ran out of time, it is a `503`, and the same save may succeed
later. A message the server holds no surface for, in a thread of the caller's, is a `404`. A surface
drawn in another version of A2UI than 1.0 is a `400` with no `field`, live or snapshot.

A caller the server does not let save in that scope and mode is a `403`. Working the bindings out
costs the server work, so it may limit how many live saves a caller makes: one too many is a `429`
with `Retry-After`. Nothing is stored by any of these refusals.

### Saving once

A save may take a minute, and its answer can be lost on the way. So that a repeat makes no second
widget, a client may send a `saveKey`: 1 to 128 characters of `A-Z a-z 0-9 _ -`, which mean nothing
to the server and which nobody else would make, such as a UUID. It makes one per save and sends the
same one with each repeat. To save the same surface twice on purpose, it makes a new one.

**The key is optional on both sides.** A server that does not keep it ignores it and saves again, as
it does for a request without one. Nothing tells a client beforehand which it has, so until a
server answers one of the `409`s below, an element does not say that a repeat is safe. A server that
keeps it answers a `saveKey` of any other form with a `400` whose `field` is `saveKey`.

**A key belongs to the signed-in person who sent it**, at this widgets URL. The same key from
someone else is another key, and no answer tells one person of another's.

Once the caller is let in and the body has the form above, the server looks the key up before its
other checks, so a repeat does not count against the limit on live saves:

| The key | The answer |
| --- | --- |
| is new | The save runs, as it does without one, and holds the key meanwhile. |
| is held by a save that has not ended | `409`, `"reason": "still_saving"`, whatever the body |
| made a widget, from this same body | `200` with that widget, in the shape of the first `201`; nothing is saved |
| made a widget, from a different body | `409`, `"reason": "body_changed"`; nothing is saved |

<!-- def: error -->
```json
{ "error": "this save is still running", "reason": "still_saving" }
```

- **Two requests with one key at the same moment make one widget.** Taking the key is one atomic
  step: one request saves, and the other is told `still_saving`.
- **The same body** has an equal value under every key but `saveKey`. The server compares JSON
  values as they were sent, so neither the order of the keys nor the spacing counts, and a body
  with no `mode` differs from one that asks for `live`. It does not compare the surface: a client
  whose surface was drawn differently since makes a new key.
- **The server keeps the key for 24 hours** from the moment the widget was saved. It may hold it in a
  cache, with no record beside the widget. A key that has lapsed, or that a cache lost sooner, is new
  again, and a repeat then makes a second widget.
- **A refused save releases its key** before the refusal is sent, since nothing was stored. The next
  request with it is a new save, with the same body or another. A request refused before the key is
  looked up, such as a `401` or a malformed body, releases nothing.
- **A key is settled by how its save ended, whether or not the caller still waited.** If the widget
  was stored, the key is kept; if not, it is released. A save that stopped without ending, as in a
  restart, lets its key go once it can no longer be running, after ten minutes at most.
- **A key whose widget is gone counts as new when it is looked up**, and so does one whose widget the
  caller may no longer see.

After a lost answer the chat says that the widget may have been saved, and to check. Saving again
from the same form repeats the key, also where the form was changed, so a `body_changed` tells the
person that the first widget was made; the save after that one has a new key.

### Snapshots

A `snapshot` save reads no tool and works nothing out. Its one path is `""`, the whole of the
data, `frozen`:

<!-- def: saved -->
```json
{
  "id": "widget-2",
  "title": "Invoices at the end of March",
  "scope": "personal",
  "mode": "snapshot",
  "savedAt": "2026-01-01T00:00:00+00:00",
  "savedBy": "Ana Sousa",
  "paths": [{ "path": "", "binding": "frozen" }]
}
```

`savedAt` is when the data was saved and `savedBy` the display name of who saved it. Every body
that describes a snapshot (this one, a row, a fetch) carries `savedAt`, and `savedBy` unless that
person is gone. An element shows both, because the data is as that person saw it then.

A `shared` snapshot shows every viewer the saver's own data, so a server refuses one with a `403`
unless its operator allows it.

## Listing

`GET <url>` answers `{"widgets": [...]}`, the widgets the caller may see, newest first. `?scope=`
keeps one scope, and `?pinned=1` only the widgets the caller has pinned; any other value of
either filters nothing. A row:

<!-- def: row -->
```json
{
  "id": "widget-1",
  "title": "Open invoices",
  "scope": "personal",
  "mode": "live",
  "pinned": true,
  "createdAt": "2026-01-01T00:00:00+00:00",
  "updatedAt": "2026-01-01T00:00:00+00:00"
}
```

`pinned` is the caller's own: [a pin is per viewer](#pinning). `scopes`, optional, names the scopes
this caller may [move the widget to](#sharing). `deletable` and `shareRefused`, optional too, say
whether this caller may [delete it](#deleting) and [why it cannot be shared](#why-a-scope-is-refused).
`managed`, optional, says [who manages it](#who-manages-a-widget).

### Which modes to offer

The list may say which modes this caller may save in each scope, as `modes`:

<!-- def: list -->
```json
{
  "widgets": [],
  "modes": { "personal": ["live", "snapshot"], "shared": ["live"] }
}
```

An element offers only what is listed, and no save where both lists are empty. With no `modes` it
offers `live` in both scopes and no snapshot. It is a hint for drawing a form: the save is checked again, and may still be refused.

## Fetching

`GET <url><id>/` answers what an element needs to draw the widget and keep it current:

<!-- def: detail -->
```json
{
  "id": "widget-1",
  "title": "Open invoices",
  "scope": "personal",
  "mode": "live",
  "pinned": true,
  "catalogId": "https://example.test/catalogs/invoices/v1",
  "operations": [
    {
      "version": "1.0",
      "createSurface": { "surfaceId": "invoices", "catalogId": "https://example.test/catalogs/invoices/v1" }
    }
  ],
  "paths": [
    { "path": "/budget", "binding": "bound" },
    { "path": "/invoices", "binding": "bound" },
    { "path": "/rate", "binding": "bound" },
    { "path": "/currency", "binding": "frozen" }
  ],
  "actions": [{ "name": "mark_paid", "binding": "bound" }],
  "minRefreshSeconds": 60,
  "version": 3
}
```

- `operations` are A2UI 1.0 agent-to-renderer messages, in order, for the renderer to apply as it
  would a chat's. `catalogId` is the catalog they were drawn under; the renderer draws a notice
  for one it does not serve.
- `paths` lists each data path's `binding`. A `frozen` path's value is the saved snapshot, in
  `operations`. A `bound` path's value in `operations` is what the server last refreshed for this
  viewer, or absent: **never the saver's value**, unless the viewer is the saver. The path `""`
  is the whole of the data.
- `actions` lists each action's `binding`, as [the save's answer](#saving) does.
- `minRefreshSeconds` is the shortest time the server allows between two refreshes of this widget
  by this viewer. An element asks no more often, and never for a snapshot.
- `version` is optional: an integer of 1 or more that goes up each time the widget's content is
  [saved again](#when-the-widget-was-updated). Sharing it, or taking it back, does not change it.

### Who manages a widget

A widget that someone made for others to use, such as one a vendor's team keeps for its customers, may say who
manages it, as `managed`, in its row and in its fetch:

<!-- def: row -->
```json
{
  "id": "widget-4",
  "title": "Renewals this quarter",
  "scope": "shared",
  "mode": "live",
  "scopes": [],
  "deletable": false,
  "managed": {
    "by": "Northwind",
    "reason": "Customer Success keeps it up to date.",
    "link": { "url": "https://help.example/templates", "label": "About templates" },
    "custom": { "templateId": "renewals-2" }
  }
}
```

Its keys, and what an element may do with the link, are those of
[a skill's `managed`](skill-editor.md#who-manages-a-row). It is a label and locks nothing: `scopes` and
`deletable` say what this caller may do, and the server checks each request. An answer to a save or to a move
may leave it out, and an element does not take that to mean that nobody manages the widget. A widget has no
`copyable`, because no route copies one: a person has the agent draw it again and saves that drawing.

`<ag-ui-widget>` and `<ag-ui-widgets>` show `by` on the card, and hand all of it to the page: in `ag-ui-widget-loaded`
and `ag-ui-widgets-loaded`, and in their `managed` and `widgets`. Neither shows `reason` or `link`.

## Refreshing

Only a `live` widget refreshes: a snapshot's refresh is a `409`, however often it is asked.
`POST <url><id>/refresh/` (an empty JSON object) re-reads every bound path and answers `200` with
one entry per **bound** path, in the order `paths` lists them; a frozen path is never in it:

<!-- def: refresh -->
```json
{
  "paths": [
    { "path": "/budget", "status": "refused" },
    { "path": "/invoices", "status": "ok", "value": [{ "number": 7, "total": 120 }] },
    { "path": "/rate", "status": "client" }
  ],
  "clientCalls": [{ "id": "c1", "tool": "read_selection", "args": { "scope": "page" } }],
  "version": 3
}
```

### What each status means

| Status | Meaning | `value` |
| --- | --- | --- |
| `ok` | The path was read again. | present: the path's new data, which may be `null` |
| `refused` | The viewer may not read what feeds this path. | absent |
| `unavailable` | What feeds this path is gone or has changed, so the server will not call it. | absent |
| `failed` | The read was attempted and failed. | absent |
| `client` | The browser holds this path's data: its call is in `clientCalls`. | absent until the second leg |

A refused path **carries no data from the person who saved it**: its entry has no `value`, and
neither the refresh nor a later fetch fills the path from the saver's snapshot. An element
empties a refused path rather than keeping what it drew before, and may say once, under the
surface, that something was withheld. One path's status never changes another's: a refresh with
a refused path and an ok one is still a `200`. The schema holds the rule: a `value` on any status
but `ok` fails `$defs/refreshPath`.

**Refresh replays read-only tools only.** A tool that writes, or that the server does not know to
be read-only, is never called by a refresh, whoever asks: its path is `frozen` at save, or
`refused` or `unavailable` at refresh. Acting on a write is [an action](#actions), never a refresh.

### Client calls

Some data lives in the browser: a tool the page registers, not one the server runs. For such a
path the server answers `client` and lists the call to make in `clientCalls`:
`{"id", "tool", "args"}`. `tool` and `args` name a tool the **client** holds and the arguments
to call it with; they are part of the page's own tool surface, not the recipe, which (the server
tools, their arguments, their toolset ids, and the reshaping of results) stays on the server.

The refresh has two legs. The element runs each call and posts the results to the same route:

<!-- def: refreshRequest -->
```json
{ "clientResults": { "c1": { "selection": "invoice 7" } } }
```

keyed by the call's `id`. The server evaluates them against the recipe and answers `200` in the
same shape: the `client` paths now `ok` (or `failed`, when a call's result is missing or
unusable), with no `clientCalls` left. The second leg is **not counted against the floor**: it
finishes a refresh already counted. A server keeps what the first leg read for a few minutes and
for one second leg. With nothing kept (no first leg, too late, already finished, or the widget was
saved again in between) the second leg is a `409`, and an element starts over with a first leg
once the floor allows it. A result under an id that was not in `clientCalls` is ignored.

### When the widget was updated

A page may hold a widget open while its content is saved again. The next refresh then reads the new
widget's paths, which need not be the ones the page has drawn. A server that lets a widget be updated
says so with `version`, on the fetch and on **both legs** of a refresh: the version of the widget the
answer was made from. It is optional on each, and neither a row of the list nor the save's answer has it.

An element compares the two for equality only, never for which is higher. Where a refresh answers another
`version` than the fetch did, the element takes nothing from it, sends no second leg, and fetches the
widget again. The refresh was counted against [the floor](#the-floor) as any other, so that fetch should
carry the values it just read. It cannot carry what the browser has still to read: where a first leg said so
and the fetch is of its version, the element then sends the second leg of that refresh. Where the refresh after that fetch differs once more, as from a replica
that lags, the element treats it as failed and does not fetch again for it. A later refresh that differs may
fetch once more, so a server that never agrees gets at most one fetch for every two refreshes, and no more
than the first where nothing asks for another refresh. With no `version` on either answer, it draws the
refresh as it is.

### The floor

A refresh asked again for the same widget and viewer sooner than `minRefreshSeconds` after the
last one is a `429` with a `Retry-After` header (whole seconds) and `{"error": "..."}`. A server
may raise the floor for one widget, and says so in the next fetch. The floor is per widget and
per viewer: another viewer's refresh does not spend it. **One refresh passes early** after each of
this viewer's [actions](#actions) on the widget that ended `ok`.

<!-- def: error -->
```json
{ "error": "this widget was refreshed moments ago" }
```

## Actions

`POST <url><id>/actions/` carries an A2UI action a viewer took on the drawn surface, as the
renderer reports it (the renderer-to-agent `action` message of A2UI 1.0). A snapshot takes no
actions: on one, the answer is a `409`, so an element draws a snapshot's controls inert.

<!-- def: actionRequest -->
```json
{
  "name": "mark_paid",
  "surfaceId": "invoices",
  "sourceComponentId": "pay-7",
  "timestamp": "2026-01-01T00:00:00Z",
  "context": { "invoice": 7 }
}
```

`name`, `surfaceId`, `sourceComponentId`, `timestamp` and `context` are required; `userMessage`
and `consent` are optional. The server finds what the widget binds to that `name`, and takes from
`context` only the values that binding reads. **A body never says what to call**: a tool or a
binding it carries is ignored. **Hold an integer past 2<sup>53</sup> as a string in the data a
`context` may carry back**, a 64-bit id for one: JavaScript rounds such a number when the element
reads the data, so `context` would carry another record's id and the action would name that one. The
answer is a `200`:

<!-- def: actioned -->
```json
{ "status": "ok" }
```

| Status | Meaning |
| --- | --- |
| `ok` | The action was taken. |
| `consent` | Nothing ran yet: the viewer is asked first, about the call in `consent`. |
| `refused` | The viewer may not take it. |
| `unavailable` | The widget binds nothing to it, or what it was bound to is gone or has changed. |
| `failed` | It was attempted and failed, or `context` lacks a value it needs. |

Each is a `200`, so a server that binds nothing is told apart from one that is down.
The component waits 60 seconds for an answer, then says that the action may have been done: a
server whose action takes longer should start it and answer `ok`.

After an `ok` the element [refreshes](#refreshing) the widget, and the floor lets that refresh
through. The answer carries no data of its own, except that a server may send `operations`: A2UI
messages for the renderer to apply, such as an updated data model.

### Consent

By default a server asks before it takes an action that writes, and the first answer says what would
run:

<!-- def: actioned -->
```json
{
  "status": "consent",
  "consent": {
    "token": "5f0c7d",
    "tool": "set_invoice_status",
    "arguments": { "invoice": 7, "status": "paid" },
    "prompt": "Mark this invoice as paid?"
  }
}
```

The element shows the viewer the prompt, the tool and **all** of the arguments: they may hold a
value the person who saved the widget chose. `prompt` is absent where the server has no question
of its own.

**Send an integer past 2<sup>53</sup> in the arguments as a string**, a 64-bit id for one. JavaScript
rounds such a number, so an element would show the viewer another one than the tool gets. An element
refuses a consent it cannot show exactly: it asks nothing and posts no token.

If the viewer agrees, the element posts the same action again with the token:

<!-- def: actionRequest -->
```json
{
  "name": "mark_paid",
  "surfaceId": "invoices",
  "sourceComponentId": "pay-7",
  "timestamp": "2026-01-01T00:00:00Z",
  "context": { "invoice": 7 },
  "consent": "5f0c7d"
}
```

- **A server may answer `ok` to the first post**, where its own code, not a model and not the
  request, chose the tool and said that the click is enough. An element must accept that, and draws
  no card.
- **The token names that exact call**: the widget as it is saved now, the viewer, the tool, its
  arguments and the prompt. If any of them changed since, nothing runs and the answer is another
  `consent`, to be shown again. An element never posts a token the viewer did not agree to.
- **It is not a secret and not single use.** Posting it twice takes the action twice, so an
  element disables the control while a request is in flight.

## Pinning

`PUT <url><id>/pin/` pins the widget and `DELETE` unpins it, each `204` with no body and each
repeatable. **A pin is per viewer**: pinning a shared widget changes it for the caller alone,
and `pinned` in a row or a fetch is the caller's. `404` for a widget the caller may not see.

## Sharing

`PATCH <url><id>/` with `{"scope": "shared"}` shares a widget the caller saved as personal, and
`{"scope": "personal"}` takes a shared one back. **The route is optional**: a server that does not
serve it answers `404` or `405` and still conforms, and the contract version did not change when it
was added. `<ag-ui-widgets>` sends it from [each card's Share button](../widget.md#sharing), only for a
scope the row's `scopes` names.

The widget is moved in place, not copied: its id, its content and every viewer's pin stay. Who sees
a shared widget is the server's rule, as for [the save](#saving): the same people it would show a
widget saved as shared. Taken back, it is shown only to those the server shows a personal widget
to; other viewers' pins are kept but not shown, and an open page gets a `404` at its next fetch.

- **`200`** answers the widget in the shape of [the save's](#saving) (`$defs/saved`), with its new
  `scope`. Asking for the scope it already has changes nothing and answers the same.
- **`400`** `{"error", "field": "scope"}` when the server will not move it, with a message saying
  why: a live widget whose recipe freezes a path, a button that would stop working once others
  press it, or the host's own refusal, such as taking back a widget nobody would then see (delete
  it instead).
- **`403`** when the caller may not change the widget, or may not share a snapshot of their data.
- **`404`** for a widget the caller may not see, or one already gone. Two moves at once end as the
  last one says; a delete that came first answers `404`.

A row may say which moves this caller may make, as `scopes`, the scopes the widget can be moved to:

<!-- def: row -->
```json
{
  "id": "widget-2",
  "title": "Team pipeline",
  "scope": "shared",
  "mode": "live",
  "scopes": ["personal"]
}
```

A server that serves the route sends `scopes` in every row, `[]` where the caller may make no move.
A row without it offers no move: an older server sends none and has no route. `modes` cannot stand
in for it, since a server older than the route sends `modes` too. Like `modes`, it is a hint for
drawing a control: the move is checked again, and may still be refused.

### Why a scope is refused

The `400` of a save or of a move whose `field` is `scope` may carry `reason`, a word for why, so that
an element can say it in the page's language:

| `reason` | Why |
| --- | --- |
| `frozen_path` | A live widget with a `frozen` path is not shared: each viewer would see the saver's data there |
| `unavailable_button` | A button would stop working once others press it; the `error` says which |
| `no_viewer` | Nobody would see the widget once it is taken back |

<!-- def: error -->
```json
{
  "error": "A shared live widget cannot freeze \"/currency\".",
  "field": "scope",
  "reason": "frozen_path"
}
```

A row may say the first beforehand, as `shareRefused`, where a frozen path is all that keeps this
caller from sharing the widget. A caller who could not share it anyway is told nothing:

<!-- def: row -->
```json
{
  "id": "widget-3",
  "title": "Invoices to chase",
  "scope": "personal",
  "mode": "live",
  "scopes": [],
  "deletable": true,
  "shareRefused": "frozen_path"
}
```

The elements have words of their own for `frozen_path`, in the row, for the save and for the move. They
do not name the path, which can be a key of the data. For any other `reason`, or none, they show `error`,
and for any other `shareRefused` they show nothing.

## Deleting

`DELETE <url><id>/` answers `204`. Whether a caller may delete a shared widget the caller did not
save is the server's rule; a refusal is `403` `{"error"}`. `404` for a widget the caller may not see,
or one that is already gone. A row may say it beforehand as `deletable`, `true` or `false`. Like
`scopes` it is a hint: the delete is checked again.

`<ag-ui-widgets>` sends it from [each card's Delete button](../widget.md#deleting), with no body, once
the viewer has answered its question. A card whose row has `deletable: false` has no such button; one
whose row does not say, as an older server's does not, has it. It takes the
card away on a `204` and on a `404`, and keeps it on a `403`, saying that this viewer may not delete it,
and on anything else. `scope` in the [row](#listing) is what lets it say that a widget is shared. It
waits 60 seconds for the answer.

## The conformance kit

The kit's `widgets` surface sends `GET` on the list (plain, `?scope=personal`, `?pinned=1`)
without `--writes`. With `--writes` it saves a widget from the run's thread and the message
`--param message=<id>` names, then fetches it, asks to [move it](#sharing) to `personal`, the
scope it was saved in, so nothing is shared, pins, refreshes, sends one action named
`agui-conformance`, unpins and deletes it. A `404` or `405` to the move reads `absent`, not failed. Without a `{message}` the save reads `skipped`, and
so does everything after it that names the widget; give `--param widget=<id>` to read an
existing widget with no writes (under `--writes` the walk uses the widget it saved, never that
one). A server that does not bind that action answers it `unavailable`
and passes. The kit sends no `saveKey`, because a server that ignores one conforms. The surface has
no level, so it never changes the level a server reaches.
