# The widgets contract

A widget is a surface an agent drew in the chat, saved and shown outside it. `data-widgets-url`
points at a server that keeps them. This page is the contract that server answers, with the
schema [`widgets.schema.json`](widgets.schema.json).

**No element reads `data-widgets-url` yet.** The surface is defined ahead of the elements that
use it, so a server can be built to it, and checked with the [conformance kit](conformance.md),
before one lands. Nothing in the chat or any other element sends these requests today, and a host
has nothing to opt into. No server serves it yet either, so the examples below are written by
hand rather than recorded, and `tests/contract_widgets_schema.test.ts` validates each against its
`$defs` entry.

The surface sits beside the [levels](index.md#levels), as [answers](answers.md) and the
[agents directory and inbox](agents.md) do: its level is `null`, so a server that serves it does
not move the level it reaches, and a server that serves none of it conforms as before. Declaring
it in the [capabilities document](capabilities.md) is the server's to do when an element reads
the document.

## What a widget is

A saved widget is presentation plus bindings, not a conversation.

- **The presentation** is the A2UI 1.0 operations of one surface and the `catalogId` they were
  drawn under. They replay on their own.
- **A data path** is a JSON Pointer into the surface's data model. Each is either `bound`, kept
  current by calling the tools that produced it, or `frozen`, kept as the snapshot taken at save.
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
| `POST <url>` with `{"threadId", "messageId", "title", "scope", "timezone"}` | `201` the saved widget | `$defs/saveRequest`, `$defs/saved` |
| `GET <url>` (`?scope=personal` or `shared`, `?pinned=1`) | `200 {"widgets": [row, ...]}` | `$defs/list` |
| `GET <url><id>/` | `200` the widget; `404` | `$defs/detail` |
| `DELETE <url><id>/` | `204`; `404` | none |
| `POST <url><id>/refresh/` | `200` each bound path's outcome; `429` inside the floor | `$defs/refresh` |
| `POST <url><id>/refresh/` with `{"clientResults": {...}}` | `200`, as above; the second leg | `$defs/refreshRequest`, `$defs/refresh` |
| `POST <url><id>/actions/` with an A2UI action | `200` what became of it | `$defs/actionRequest`, `$defs/actioned` |
| `PUT <url><id>/pin/` | `204`; `404` | none |
| `DELETE <url><id>/pin/` | `204`; `404` | none |

A `400` (a body that is not what the route takes), a `403` and a `404` are `{"error": "..."}`
(`$defs/error`), as is the `429`.

## Saving

`POST <url>` names the message whose surface to save, in its thread, and how to file it:

<!-- def: saveRequest -->
```json
{
  "threadId": "thread-1",
  "messageId": "message-3",
  "title": "Open invoices",
  "scope": "personal",
  "timezone": "Europe/Lisbon"
}
```

`scope` is `personal`, seen by the person who saved it, or `shared`, seen by everyone the server
shows shared widgets to. `timezone` is the saver's (an IANA name): a recipe that reads a window
such as "today" resolves it in this zone for every viewer. The server answers `201` with the
widget as it kept it, and which of its data paths are bound and which are frozen:

<!-- def: saved -->
```json
{
  "id": "widget-1",
  "title": "Open invoices",
  "scope": "personal",
  "paths": [
    { "path": "/invoices", "binding": "bound" },
    { "path": "/budget", "binding": "bound" },
    { "path": "/rate", "binding": "bound" },
    { "path": "/currency", "binding": "frozen" }
  ]
}
```

A server decides which paths it can bind. A path it cannot bind stays `frozen`, and a server may
refuse to save a `shared` widget with a frozen path, since each viewer would see the saver's
snapshot (a `400` `{"error"}`).

## Listing

`GET <url>` answers `{"widgets": [...]}`, the widgets the caller may see, newest first. `?scope=`
keeps one scope, and `?pinned=1` only the widgets the caller has pinned. A row:

<!-- def: row -->
```json
{
  "id": "widget-1",
  "title": "Open invoices",
  "scope": "personal",
  "pinned": true,
  "createdAt": "2026-01-01T00:00:00+00:00",
  "updatedAt": "2026-01-01T00:00:00+00:00"
}
```

`pinned` is the caller's own: [a pin is per viewer](#pinning).

## Fetching

`GET <url><id>/` answers what an element needs to draw the widget and keep it current:

<!-- def: detail -->
```json
{
  "id": "widget-1",
  "title": "Open invoices",
  "scope": "personal",
  "pinned": true,
  "catalogId": "https://example.test/catalogs/invoices/v1",
  "operations": [
    {
      "version": "1.0",
      "createSurface": { "surfaceId": "invoices", "catalogId": "https://example.test/catalogs/invoices/v1" }
    }
  ],
  "paths": [
    { "path": "/invoices", "binding": "bound" },
    { "path": "/budget", "binding": "bound" },
    { "path": "/rate", "binding": "bound" },
    { "path": "/currency", "binding": "frozen" }
  ],
  "minRefreshSeconds": 60
}
```

- `operations` are A2UI 1.0 agent-to-renderer messages, in order, for the renderer to apply as it
  would a chat's. `catalogId` is the catalog they were drawn under; the renderer draws a notice
  for one it does not serve.
- `paths` lists each data path's `binding`. A `frozen` path's value is the saved snapshot, in
  `operations`. A `bound` path's value in `operations` is what the server last refreshed for this
  viewer, or absent: **never the saver's value**, unless the viewer is the saver.
- `minRefreshSeconds` is the shortest time the server allows between two refreshes of this widget
  by this viewer. An element asks no more often.

## Refreshing

`POST <url><id>/refresh/` (an empty JSON object) re-reads every bound path and answers `200` with
one entry per **bound** path, in the order `paths` lists them; a frozen path is never in it:

<!-- def: refresh -->
```json
{
  "paths": [
    { "path": "/invoices", "status": "ok", "value": [{ "number": 7, "total": 120 }] },
    { "path": "/budget", "status": "refused" },
    { "path": "/rate", "status": "client" }
  ],
  "clientCalls": [{ "id": "call-1", "tool": "read_selection", "args": { "scope": "page" } }]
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
{ "clientResults": { "call-1": { "selection": "invoice 7" } } }
```

keyed by the call's `id`. The server evaluates them against the recipe and answers `200` in the
same shape: the `client` paths now `ok` (or `failed`, when a call's result is missing or
unusable), with no `clientCalls` left. The second leg is **not counted against the floor**: it
finishes a refresh already counted.

### The floor

A refresh asked again for the same widget and viewer sooner than `minRefreshSeconds` after the
last one is a `429` with a `Retry-After` header (whole seconds) and `{"error": "..."}`. A server
may raise the floor for one widget, and says so in the next fetch. The floor is per widget and
per viewer: another viewer's refresh does not spend it.

<!-- def: error -->
```json
{ "error": "refreshed too recently; retry in 42 seconds" }
```

## Actions

`POST <url><id>/actions/` carries an A2UI action a viewer took on the drawn surface, as the
renderer reports it (the renderer-to-agent `action` message of A2UI 1.0):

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
is optional. The server finds what the widget binds to that action and answers `200`:

<!-- def: actioned -->
```json
{ "status": "ok", "operations": [] }
```

`status` is `ok`, `refused`, `unavailable` or `failed`, as for a refresh path: an action the
widget binds nothing to is `unavailable`, and one the viewer may not take is `refused`. The
answer is a `200` for each, so a server that binds nothing is told apart from one that is down.
`operations` is optional: A2UI messages for the renderer to apply, such as an updated data model.
A server may hold an action that writes until the viewer has confirmed it.

## Pinning

`PUT <url><id>/pin/` pins the widget and `DELETE` unpins it, each `204` with no body and each
repeatable. **A pin is per viewer**: pinning a shared widget changes it for the caller alone,
and `pinned` in a row or a fetch is the caller's. `404` for a widget the caller may not see.

## Deleting

`DELETE <url><id>/` answers `204`. Whether a caller may delete a shared widget the caller did not
save is the server's rule; a refusal is `403` `{"error"}`.

## The conformance kit

The kit's `widgets` surface sends `GET` on the list (plain, `?scope=personal`, `?pinned=1`)
without `--writes`. With `--writes` it saves a widget from the run's thread and the message
`--param message=<id>` names, then fetches, pins, refreshes, sends one action named
`agui-conformance`, unpins and deletes it. Without a `{message}` the save reads `skipped`, and
so does everything after it that names the widget; give `--param widget=<id>` to read an
existing widget with no writes (under `--writes` the walk uses the widget it saved, never that
one). A server that does not bind that action answers it `unavailable`
and passes. The surface has no level, so it never changes the level a server reaches.
