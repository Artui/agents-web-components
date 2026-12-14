# Saved widgets

A widget is a surface an agent drew in a chat, saved on the server so it can be shown again
somewhere else: on a dashboard, a start page, beside a record. `<ag-ui-widget>` draws one of them
by its id. It needs no chat on the page, and starts no run.

```html
<ag-ui-widget data-widgets-url="/agent/widgets/" widget-id="42"></ag-ui-widget>
<script type="module">
  import { defineWidget } from "@artooi/agents-web-components/widget";
  defineWidget();
</script>
```

The server half is [the widgets contract](contract/widgets.md). django-ag-ui serves it from
0.107.0: see [its widgets page](https://artui.github.io/django-ag-ui/widgets/). A server that
checks CSRF, as Django does, also needs [the token](#authenticating) to refresh, act or pin.

**There is no save control and no list of pinned widgets in the component yet.** This element
shows a widget that is already saved, and can pin it. [Saving one](#saving-a-widget) is a request
your page sends.

There are two kinds, chosen when the widget is saved:

- A **live** widget reads its data again: when it loads, on its Refresh button and, if you ask for
  it, on an interval.
- A **snapshot** keeps the data as it was saved. It is never refreshed and its controls do nothing.

## Attributes

| Attribute | What it is |
| --- | --- |
| `data-widgets-url` | The widgets mount, such as `/agent/widgets/`. The element asks `<url><id>/` and the routes under it. |
| `widget-id` | The saved widget's id. |
| `refresh-seconds` | Refresh a live widget this many seconds after the last refresh ended. Unset, or not a positive number, sets no interval. |
| `data-csrf-token`, `data-csrf-cookie`, `data-csrf-header` | The CSRF token, or the cookie to read it from, and the header to send it in (`X-CSRFToken` by default). See [Authenticating](#authenticating). |

Nothing is sent until both `data-widgets-url` and `widget-id` are set. Changing either clears the
card and fetches the new widget.

## Properties

| Property | What it is |
| --- | --- |
| `headers`, `getHeaders`, `credentials`, `trustedOrigins` | How its requests are authenticated. See [Authenticating](#authenticating). |
| `catalog` | Your own A2UI components, or `null`. See [Your own components](#your-own-components). |
| `strings` | Your text in place of the English. See [Text and styling](#text-and-styling). |

## Methods

| Method | What it does |
| --- | --- |
| `refresh()` | Reads the data again. Returns a promise that resolves once the new data is drawn or the refresh has failed; it does not reject. |
| `registerTool(tool)` | Gives the widget a tool your page holds. See [Data the page holds](#data-the-page-holds). |

Called too soon after the last refresh, `refresh()` resolves at once and the request goes when the
server's limit allows it. On a widget that could not be loaded it loads it again. On a snapshot,
and on a widget with nothing to refresh, it does nothing.

## Refreshing

The server says how long to wait between two refreshes of a widget by one viewer
(`minRefreshSeconds`). The element never asks sooner, whatever `refresh-seconds` says. Someone who
presses Refresh too soon reads "Refreshed moments ago. It refreshes again in 12 seconds.", and it
does. If the server still answers `429`, the element waits as long as `Retry-After` says and asks
again; that is not an error and fires no event. A browser hides `Retry-After` from a page on
another origin unless the server lists it in `Access-Control-Expose-Headers`; without it the
element waits the widget's own limit.

A refresh changes the values on the card and leaves the rest: focus stays, and so does text typed
in a field whose data the refresh does not read. The interval waits while the page is hidden, and
a refresh that came due meanwhile is sent when the page is shown again. Each request of a refresh
is given up after 60 seconds.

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
the data read before."; data the page was still to supply is emptied.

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

## Actions

A button on a live widget sends its action to the server, which decides what it is bound to. A
button whose action the widget binds to nothing is disabled, and every one is while an action is
on its way. The line under the card says how it ended: "Done.", "You may not do this.", "This can
no longer be done here." or "That did not work." After an action that worked, the widget refreshes.

### Consent

For an action that writes, the server first answers with the call it would make, and the element
asks. It shows the server's question (or "Run this action?"), the name of the tool and every
argument, with Agree and Decline. Nothing runs until the viewer agrees, and Decline sends nothing.
If the call has changed by then, the server answers with the new one and the viewer is asked again.

## Snapshots

A snapshot shows when its data was saved and by whom: "Saved Nov 30, 2026, 5:30 PM by Ana Sousa",
in the viewer's own language and time zone. It has no Refresh button, and the controls drawn on it
are disabled. A shared snapshot shows every viewer the data its saver saw, so a server may not
allow one.

## Pinning

The Pin button pins or unpins the widget for this viewer alone, and the server remembers it. What
a pin means is up to your page: `GET <url>?pinned=1` [lists the pinned ones](contract/widgets.md#listing).

## Saving a widget

Saving is one request, `POST <url>`, which names the chat message the surface was drawn in. The
element does not send it; your page does:

```js
const response = await fetch("/agent/widgets/", {
  method: "POST",
  headers: { "Content-Type": "application/json", "X-CSRFToken": readCookie("csrftoken") },
  body: JSON.stringify({
    threadId,
    messageId,
    title: "Open invoices",
    scope: "personal", // or "shared"
    mode: "live", // or "snapshot"
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  }),
});
const { id } = await response.json();
document.querySelector("ag-ui-widget").setAttribute("widget-id", id);
```

[The contract](contract/widgets.md#saving) has every answer, and the routes that list and delete.

## Your own components

A widget drawn in a chat with [components of your own](server-pushed-ui.md#a-hosts-own-components)
needs the same ones here. Set `catalog` to the object you give `registerA2ui`:

```js
import { defineWidget } from "@artooi/agents-web-components/widget";
import { myCatalog } from "./my-catalog.js";

defineWidget();
document.querySelector("ag-ui-widget").catalog = myCatalog;
```

Set it in the same task as `defineWidget()`, or before you insert the element: a later change
fetches the widget again. It throws on a catalog `registerA2ui` would refuse. Keep the renderers of
every `catalogId` a widget was saved under; one saved under another id draws a notice.

A renderer that sends an action should also call `scope.gate(action, (allowed) => ...)` and draw
its control disabled while `allowed` is `false`. Without it the control looks usable and does
nothing when the action is unbound or another one is on its way. In a chat it is always `true`.

## Events

Each bubbles and crosses shadow roots, so one listener on the document hears every widget. None
carries the widget's data.

| Event | When | `detail` |
| --- | --- | --- |
| `ag-ui-widget-loaded` | The widget is drawn. | `{id, mode, pinned}`; `mode` is `live` or `snapshot` |
| `ag-ui-widget-refreshed` | A refresh was answered and drawn. | `{id, ok, refused, unread}`, how many parts ended each way |
| `ag-ui-widget-acted` | An action was answered. | `{id, name, status}`; `status` is `ok`, `refused`, `unavailable` or `failed` |
| `ag-ui-widget-pinned` | A pin or unpin was saved. | `{id, pinned}` |
| `ag-ui-widget-error` | A request failed. | `{id, during, status}`; `during` is `load`, `refresh`, `action` or `pin` |

The names are exported as `WIDGET_LOADED_EVENT`, `WIDGET_REFRESHED_EVENT`, `WIDGET_ACTED_EVENT`,
`WIDGET_PINNED_EVENT` and `WIDGET_ERROR_EVENT`, and the details as the types `WidgetLoadedDetail`,
`WidgetRefreshedDetail`, `WidgetActedDetail`, `WidgetPinnedDetail` and `WidgetErrorDetail`.

```js
document.addEventListener("ag-ui-widget-error", (event) => {
  console.warn("widget", event.detail.id, event.detail.during, event.detail.status);
});
```

## Errors

| What failed | What the viewer sees |
| --- | --- |
| Loading, `401` or `403` | "You may not see this widget." and Try again |
| Loading, `404` | "This widget could not be found." and Try again |
| Loading, anything else | "Could not load the widget." and Try again |
| Refreshing | The data read before, and a line that says so |
| An action | "That did not work."; nothing is sent again |
| Pinning | The button goes back, and "Could not change the pin." |

`status` in `ag-ui-widget-error` is the HTTP status, or `null` when no answer came. It is `200`
when the answer was not what the contract says, or the surface could not be drawn. An error inside
the surface itself is logged to the console.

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
`{time}`, `{name}`, `{names}`, `{count}`, `{seconds}` and `{tool}` a text holds.

```js
widget.strings = { refresh: "Atualizar", savedBy: "Guardado {time} por {name}" };
```

It reads the same [`--ag-ui-*` tokens](theming.md) as the other elements, and follows the page's
`color-scheme`. Its parts:

| Parts | What they are |
| --- | --- |
| `widget`, `header`, `title` | The card, its top row and its title |
| `pin`, `refresh`, `retry` | The buttons |
| `saved` | A snapshot's line: when and by whom |
| `surface` | What the agent drew; inside it are the [A2UI parts](server-pushed-ui.md#styling-a-surface) |
| `messages`, `withheld`, `unread`, `status` | The lines under the surface |
| `frozen` | The line that names what is kept as saved |
| `consent`, `consent-prompt`, `consent-tool`, `consent-arguments`, `consent-decline`, `consent-agree` | The question before an action that writes |

## Installing

`@artooi/agents-web-components/widget` is its own entry, and
`@artooi/agents-web-components/widget/bundle` is the same as one vendored file, about 175 KB
minified (about 57 KB gzipped). The main bundle does not carry it. It brings its own A2UI
renderers, so a page that shows only widgets needs nothing else.
