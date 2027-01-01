# What the server draws

## Charts

Markdown here goes through a narrow sanitiser and images are off by default — a
model-controlled image URL is fetched with no user interaction, which turns
prompt-injected page data into a zero-click exfiltration channel. So a chart
does not arrive as markup. It arrives as **data**, and the component builds the
SVG itself: the model chooses the numbers, the component chooses the DOM.

Off unless you ask for it, by either route or both:

```js
const chat = document.querySelector("ag-ui-chat");
chat.enableCharts(["tool", "activity"]);
```

Order does not matter. Calling it after the element is on the page redraws any
charts already in the restored history, so you do not have to reach the element
before it connects — which you generally cannot.

Specs are bounded, and anything outside is dropped rather than half-drawn: at
most **20,000 points** and **2,000 labels**, and every point a finite number no
larger than **1e15**. The first two keep a stored transcript from blocking the
main thread on every reload; the last one keeps the value range finite, since
scaling divides by it.

**`"tool"`** registers a `render_chart` tool the agent may call. The numbers are
in its context, so it can talk about them; it costs one model round.

**`"activity"`** draws a chart the server pushes as an `ACTIVITY_SNAPSHOT` with
`activityType: "chart"` (exported as `CHART_ACTIVITY_TYPE`). The data never
reaches the model, there is no extra round, and this is the only route that can
**update a chart in place** — the server repeats the same `messageId` to redraw
it, or sends an `ACTIVITY_DELTA` to move one series as a computation advances.

**Whether a pushed chart survives a reload depends on where the conversation is
stored.** A client-side store keeps activities, so it comes back. A server that
stores the thread as the model's message history does not — a pushed chart is
deliberately not in that history, which is the reason to push it. A chart the
agent asked for survives either way, because its spec travels as the tool call's
arguments and the component redraws from those without re-running anything.

A server that wants the pushed chart back
opts in (the [django-ag-ui profile](contract/django-ag-ui-profile.md) names how):
a server's thread activity source materialises each activity
as an `activity` message in `GET <id>/`, and the component redraws it. The
[threads contract](contract/threads.md#restoring-a-pushed-chart) states the shape.

Either way the payload is the same shape:

```json
{
  "kind": "bar",
  "title": "Signups this week",
  "labels": ["Mon", "Tue", "Wed"],
  "series": [{ "label": "new", "points": [12, 19, 9] }]
}
```

`kind` is one of `bar`, `line`, `pie`, `scatter`, `stacked`; anything else is
drawn as a bar rather than refused. Every series needs exactly one point per
label — a shorter one misaligns every value after the gap, and a chart that is
subtly wrong still reads as authoritative, so the whole spec is dropped instead.
A pie's slices are its labels, so it draws the first series only.

**Neither route makes a chart a person can save.** Saving a [widget](widget.md) takes an A2UI
surface, so a chart to keep is drawn with [the Chart component](#a-chart-that-can-be-saved), on a
surface:

| Drawn by | In the chat | Saved as a widget |
| --- | --- | --- |
| the `render_chart` tool | with `enableCharts(["tool"])` | no |
| an activity of type `chart` | with `enableCharts(["activity"])` | no |
| the Chart component on an A2UI surface | with `chartComponent()` in your catalog | yes |

Theme the series with `--ag-ui-chart-1` … `--ag-ui-chart-6`, size it with
`--ag-ui-chart-max-width`, and style the block through the `chart-block`,
`chart-title` and `chart-legend` parts.

**A chart stops at its own width, and is sized in pixels rather than scaled to
them.** Two separate things, and a widened panel needs both.

It is drawn for the width the block actually has -- one SVG unit per CSS pixel
-- and redrawn when that width changes, so a 10px axis label is 10px in a 380px
panel and in a 1200px one. Where the labels no longer fit, the axis draws every
second or third rather than a smear of overlapping words. Below 220px it goes
back to scaling, since at that size nothing fits either way.

And it takes the width it needs rather than the width it is offered, capping at
`--ag-ui-chart-max-width` (**480px**): widening the panel should no more resize
a chart than it resizes a message. Raise the token for a bigger chart and the
labels stay 10px -- the cap is about how much room the drawing gets, never
about how big its type is. Height follows width inside a 160-320px band.

### Drawing something other than a chart

`render_chart` is built on a seam any tool can use. A `ClientTool` may declare a
pure `render` beside its `handler`:

```js
chat.registerTool({
  name: "show_route",
  description: "Draw the route on a map.",
  parameters: { type: "object", properties: { stops: { type: "array" } } },
  handler: () => "route shown",
  render: (args) => buildMapElement(args.stops),   // pure; no side effects
});
```

**`render` is the only half a restored transcript replays.** Replaying a tool's
*effect* is out of the question — re-running a form-filling tool on every reload
is a bug. The replay path is handed the `render` function alone, never the tool
that owns it, so the code that runs on restore cannot reach `handler` even by
mistake: adding a "no render? fall back to the handler" convenience there means
changing a type signature first, which is the moment the question gets asked.

That is why `render` has to be a pure, deterministic function of its arguments —
it runs again every time the conversation is restored.

## Drawing other things the server pushes

`activityType` is an open string the protocol does not enumerate — `"chart"` is
just the one the component ships a renderer for. Register your own and the
server can push anything it likes into the transcript:

```js
chat.registerActivityRenderer({
  type: "build_status",
  render: (content) => {
    const el = document.createElement("div");
    el.className = "build";
    el.textContent = `Build ${content.status}`;
    return el;   // null: could not be drawn; an empty fragment: nothing to draw
  },
});
```

**`render` runs again on every thread load**, so it carries the same contract as
a client tool's `render`: a pure function of `content` and the context it is
drawn in (below), deterministic, and free of effects outside the node it returns. Activities are materialised into
`role: "activity"` messages and persisted with the transcript, so a renderer that
writes to the page instead of returning DOM fires again on every restore.

The component places what you return, keyed by the activity's `messageId`, so a
server repeating an id **replaces** your node rather than adding a second one —
the same in-place update charts get, unless `render` hands back the node it was
given (below). Returning `null` removes whatever was there, with a console
warning: live and reload should agree, and the stored content is the version
that could not be drawn.

Content that is fine and has nothing to show — a record meant for the model, a
list with nothing in it for the user — returns an **empty `DocumentFragment`**
instead: nothing is drawn, nothing is logged, the type is not reported as
unhandled, and anything drawn under that `messageId` before is taken away. A
renderer that always returns one is how a type is known and deliberately drawn
as nothing.

`chart`, `compaction`, `suggestions` and the types below are registrations
exactly like yours, not privileged branches, so registering any of those names
**replaces the built-in**, before or after the element connects.

### Built in: what pydantic-ai's AG-UI adapter sends

pydantic-ai's own AG-UI adapter sends activities of its own, and each has a
built-in renderer, as has the record a cleaned file leaves, so none of them shows
in `unhandledActivityTypes`.

| `activityType` | Drawn as |
| --- | --- |
| `pydantic_ai_enqueued_messages` | Each user message's text as a user bubble (`message-user`), as text and never as HTML, in an `enqueued-messages` column with an `enqueued-messages-note` caption (string `enqueuedMessages`). Messages the run took in while it was working, through `RunContext.enqueue`. The text and files of another model's answer are drawn among them, in their place, as [below](#an-answer-a-tool-hands-on). Anything else in the list draws nothing. |
| `mcp-apps` | A run notice (`run-notice-mcp-app`) that the app view cannot be shown here, naming its `resourceUri` (string `mcpAppUnsupported`, token `{uri}`). |
| `pydantic_ai_file` | A file the model made: the picture when it is a raster image, and a download for any file. See [Files the model makes](#files-the-model-makes). |
| `pydantic_ai_uploaded_file` | A run notice (`run-notice-model-file`, string `modelFileUploaded`) that the model's provider keeps a file. The activity names it by the provider's id and has no bytes, so there is nothing to draw or save. |
| `django_spec_agents_stripped_file` | A run notice (`run-notice-model-file`, string `modelFileRemoved`) that a file was here and has been removed. It is what django-spec-agents' cleanup command leaves of a `pydantic_ai_file`. |
| `pydantic_ai_compaction`, `pydantic_ai_tool_availability_delta`, `pydantic_ai_model_settings_delta`, `pydantic_ai_capability_load_delta` | Nothing: records the adapter keeps for the model. |

`compaction`, the server's own notice, is separate and stays drawn. The
adapter's enqueued messages are drawn only: `@ag-ui/client` does not send
activities back to the server, so a later run does not see them as turns.

### Files the model makes

A model that makes an image, or any other file, sends nothing of it by default.
Turn on django-ag-ui's `PRESERVE_FILE_DATA` (0.112.0 or later) and each file
arrives as a `pydantic_ai_file` activity, `{ url, media_type }` with `url` a
base64 `data:` URL. The chat draws it live, and again from a stored thread:

- **A PNG, JPEG, GIF, WebP or AVIF** is drawn in an `<img>`, with
  `modelFileImage` as its alternative text, over its name, its size and a
  Download button.
- **Any other type**, HTML and SVG included, is the name, the size and the
  button. It is never drawn, framed or opened.
- **A file it cannot read** is a notice (`modelFileUnreadable`): one with no
  bytes, or with any URL but a base64 `data:` one. A remote address is neither
  fetched nor linked.

The file is treated as hostile, since the model may have read hostile text. One
whose `media_type` disagrees with its URL is not drawn. Download saves the bytes
as `application/octet-stream` and opens no tab, under a name the element makes
from the type (`image.png`, `file.html`, or `file.bin` for a type it does not
know), never one the model wrote. A saved HTML file is still a web page: opened
from disk, it runs.

A page with a Content-Security-Policy needs `data:` in its `img-src` for the
picture; without it the download is still there. A thread kept in the browser is
bound by the size of `sessionStorage`, which a few large images fill, so keep
threads on the server (`data-threads-url`) when a model makes images.

To draw files your own way, register a renderer for `pydantic_ai_file`: it
replaces the built-in one, and the URL is then yours to check. It is not asked
about a file inside `pydantic_ai_enqueued_messages`: register a renderer for that
type too, which then draws the whole delivery.

### An answer a tool hands on

A tool can run a second agent and hand its answer on to the run it is in, by
passing the response to `RunContext.enqueue`. The answer arrives inside the
`pydantic_ai_enqueued_messages` activity, and these are drawn in the order they
were sent, live and from a thread that stored the delivery as it was sent:

- **Its text**, as an answer's text is: sanitised markdown in a
  `message-assistant` bubble, with a copy button on each code block. An image in
  it is drawn only with `allowImages` on.
- **Its files**, by the rules [above](#files-the-model-makes).
- **The user's lines and a child session's report** sent with it. The
  `enqueuedMessages` caption is for the user's lines, and shows only when there
  is one.

Citations, tool calls, tool results, reasoning and system prompts in a delivery
are not drawn. A picture enqueued as part of a user turn is not a model's file
and is not drawn either: the server takes its bytes out of the thread.

The text is not the run's own answer, so it has no action row, no
`renderMessageFooter` and no announcement to a screen reader, and it does not
animate in. A click on a link in it fires
[`ag-ui-link`](messages.md#links-in-an-answer) with a `messageId` of `null`.

A thread the browser keeps stores the delivery as it was sent. On the server that
needs django-ag-ui 0.120.0 or later: an earlier version stores the delivery as
separate messages, so after a reload the text is an ordinary answer with its action
row, and a tool call in the delivery is drawn. If another message is sent before that
reload, the earlier version drops the delivery from the thread, and none of it is
drawn. A thread stored either way stays so.

### Updating a surface in place, and drawing it inert on replay

`render` takes a second argument, an `ActivityRenderContext`:
`{ messageId, previous, live }`. A one-argument renderer ignores it and keeps
working as before.

- **`previous`** is the node your renderer returned for this `messageId` last
  (`null` on the first draw). Update it and **return it**, and the component
  leaves it where it is instead of replacing it, so a field the user is typing
  into keeps its value and its focus when the server redraws the activity.
  Returning a new node replaces the old one, as before.
- **`live`** is `true` when the draw comes from the run in flight and `false`
  when a stored conversation is put back (a reload, a thread picked from the
  drawer, a Retry redrawing what came before it). **A surface drawn with
  `live: false` must be inert**: no button that acts, every input disabled. A
  restored surface is redrawn on every thread load, and acting on it would
  send an action from a turn the conversation has moved past.

```js
chat.registerActivityRenderer({
  type: "approval_form",
  render: (content, { previous, live }) => {
    const form = previous ?? document.createElement("form");
    if (previous === null) {
      form.append(document.createElement("input"), document.createElement("button"));
      form.querySelector("button").textContent = "Approve";
      form.onsubmit = (event) => {
        event.preventDefault();
        void chat.run({ forwardedProps: { action: "approve", note: form.elements[0].value } });
      };
    }
    for (const control of form.elements) control.disabled = !live;
    return form;
  },
});
```

### Letting go of what a renderer mounted

`render` must stay pure, so a renderer that mounts a framework tree into the
node it returns (a React root, a Vue app, a chart library with its own
listeners) needs somewhere to unmount it. That is `dispose`, an optional
`(node) => void` on the registration. The component calls it once for each node
it takes out of the transcript:

- a redraw under the same `messageId` that returns a new node (the old one is
  disposed after the new one is in its place);
- a render that returns `null`, or an empty `DocumentFragment`, for a
  `messageId` that had drawn something;
- the transcript being cleared: a new chat, a thread switch, a restore, and a
  Retry, which redraw from history and so draw every activity afresh;
- the element leaving the document.

It is **never** called for a node your renderer returned again as
`context.previous`: that node is still on screen. A node drawn from a
`DocumentFragment` is the wrapper the component put its children in, the same
node `previous` was. `dispose` belongs to the registration that drew the node,
so registering the type again later does not change who disposes what is
already drawn. A `dispose` that throws is logged and ignored, as a throwing
`render` is.

**Moving the element** (taking it out of the document and putting it back, as a
framework does when it reparents) disposes every drawn node on the way out, and
the reconnect redraws the conversation from history with `previous` `null`. The
component already rebuilds the transcript on a reconnect, so a node is never
kept across one: there is no deferred dispose to wait for.

```js
// React 18 and later
const roots = new WeakMap();
chat.registerActivityRenderer({
  type: "order_summary",
  render: (content) => {
    const node = document.createElement("div");
    const root = createRoot(node);
    root.render(<OrderSummary order={content} />);
    roots.set(node, root);
    return node;
  },
  dispose: (node) => {
    roots.get(node)?.unmount();
    roots.delete(node);
  },
});

// React 17: ReactDOM.render(<OrderSummary order={content} />, node) in render,
// and in dispose:
//   dispose: (node) => ReactDOM.unmountComponentAtNode(node),
```

Mounting into the node `render` returns is an effect, but one confined to that
node, which is what the purity rule allows; `dispose` is the one place that
effect is undone.

### Which carrier should the server use?

AG-UI leaves exactly two payload names open, and they are not
interchangeable:

| | Carrier | Reaches | Persisted | Replayed |
| --- | --- | --- | --- | --- |
| **Content** | `ACTIVITY_SNAPSHOT` | the transcript | yes | yes |
| **Imperative** | `CUSTOM` | your page, as [`ag-ui-custom`](host-seams.md#host-seams-the-spa-story) | no | no |

⇒ **Content has a place in the conversation and should come back. An imperative
has no place and no meaning once acted on** — replaying "refetch the board" on
every thread load is a bug, not a feature. If it has to survive a reload, it is
content.

### Finding out what arrived

An activity nobody registered for draws nothing and logs nothing — that is the
protocol's own answer, and warning would fire on every forward-compatible
server. But silence is hard to debug, so the names are readable:

```js
chat.unhandledActivityTypes; // ["build_status", …]
```

Note `"chart"` appears there until you call `enableCharts(["activity"])`, which
is the honest answer to "I pushed a chart and nothing happened".

## A2UI surfaces

An agent can describe a small interface as A2UI 1.0 components: a form, a
choice, a card with a button. The `./a2ui` entry draws it from the data the
server pushes, never from markup, and sends what the user does back as a run.

```js
import { registerA2ui } from "@artooi/agents-web-components/a2ui";

const chat = document.querySelector("ag-ui-chat");
registerA2ui(chat, {
  onError: (message) => console.warn(message), // the default
  blockRemoteImages: true, // see Images from other servers
});
```

`registerA2ui` does three things:

- registers the `a2ui-surface` activity renderer, the activity type
  `@ag-ui/a2ui-middleware` and a server's A2UI tool send;
- posts this renderer's catalog as a context entry on every run, under the
  description the server looks it up by, so the server offers the agent a
  `render_a2ui` tool for exactly these components. The catalog is
  `a2ui/v1/catalog.json` in this package, and its id is that file's URL;
- starts a run for each action a surface sends, with the action in
  `forwardedProps.a2uiAction` and the user turn the server stores for it, so
  the bubble drawn now is the one a reload shows. See [A press](#a-press).

It returns the function that stops posting the catalog.

The entry also exports the types a host writes against: `A2uiOptions`,
`A2uiHostCatalog`, `A2uiComponentSchema`, `ComponentRenderer`, `SurfaceScope`,
`OfferedData`, `OfferedColumn`, `A2uiComponent`, `CheckFailure`, `A2uiErrorMessage`, `A2uiHost`, `A2uiStrings`,
`ChartComponentStrings` and `WidgetSavedDetail`.

The catalog is the A2UI basic catalog's twelve components (Text, Image, Icon,
Row, Column, List, Card, Divider, Button, TextField, CheckBox, ChoicePicker)
and fourteen functions (required, regex, length, numeric, email, formatString,
formatNumber, formatCurrency, formatDate, pluralize, openUrl, and, or, not).
The format functions and pluralize follow the nearest `lang` attribute of the chat or widget, else the
browser's language, read as a surface is drawn; `formatDate` keeps the viewer's time zone.

An Image loads only an `http:` or `https:` URL, an image `data:` URL, or a
relative path on the page's own host; `openUrl` takes the same, minus `data:`.
Anything else the agent names draws no image and opens nothing. A click on a link in a surface, and
`openUrl` before it opens its URL, fire the cancelable
[`ag-ui-link`](messages.md#links-in-an-answer), so your page can open its own pages in place.
[Other servers' images](#images-from-other-servers) load unless you block them.

A surface restored from a stored conversation is drawn inert: its buttons do
nothing and its inputs are disabled, because acting on it would send an action
from a turn long past.

### A press

**While the chat runs or waits for the person, a surface takes no action.** Its buttons that send one
are disabled from the press, or from any other run, until that run has settled, and so while an
approval, a question or a confirmation is open. The fields stay usable, and so does a button that
runs a function in the page, such as `openUrl`. A press is never kept for later, since the form can
change under it. The focus returns to the button pressed, unless the person has moved it. A press the
chat refuses all the same, such as one made while a send of yours is held, is said under the surface.

**The person's bubble says what they did**: the action's `userMessage`, else the label of the button,
else the action's name in words (`submit_release` is "Submit release"). The turn posted and stored is
unchanged, with the action as JSON after that message, and `ag-ui-submit` hands you that text. The
bubble a reload draws, the conversation's title and preview, and
[Make this a routine](editors.md) leave the JSON out too. That is the title and preview the element
derives: with `data-threads-url`, the list shows the title and preview your server sends. Two limits:

- A title or a preview has no surface to read a label from, so it goes from the message to the name.
- The label is read from the surface as it is drawn then. Where one button is drawn for each item of a
  list, and their labels differ, the bubble says the name, because the action does not hold which was
  pressed. Have the agent give such an action a `userMessage`.

A turn is known by the id or the name the server gives it, so a message a person types is always
drawn as they typed it, whatever it looks like.

### Errors and notices

**Errors go to the host.** A2UI's `error` message (`VALIDATION_FAILED`,
`EXPRESSION_ERROR`, `EXECUTION_ERROR`, `INTEGRITY_ERROR`) is meant for the
agent, but neither `@ag-ui/a2ui-middleware` nor a conforming server carries one back
yet. So a live surface hands each error, as the spec's
`{version: "1.0", error: {code, surfaceId, message, path?}}`, to `onError`
(by default `console.warn`) once per draw of the surface; a redraw with new
content reports again. It draws a notice where it could not draw, and starts
no run. A component or a catalog this renderer does not hold is drawn as an
`a2ui-notice`. The line under a surface whose press was not sent is one too, and has the part
`a2ui-notice-unsent` as well. A button that takes no press is
`ag-ui-chat::part(a2ui-button-control):disabled`.

### Images from other servers

**By default an Image loads from any server the agent names, as soon as it is drawn and with no
click.** The address of an image can carry data. Text that someone planted in a record, a ticket or
a page the agent reads can make it draw an image whose address holds private data from the
conversation, and drawing it sends that data to the other server.

If your agent reads anything a stranger can write to, set `blockRemoteImages`:

```js
registerA2ui(chat, { blockRemoteImages: true });
```

An Image on another origin than the page's is then hidden and nothing is requested. Another port,
or `http:` on an `https:` page, is another origin. The page's own images and `data:` images still
load. It holds for every surface this chat draws: a new one, one drawn again, one restored from
history, and an address that arrives later in the surface's data.

It is off by default, so an update changes no page. A saved widget has the same switch, the
[`block-remote-images`](widget.md#images-from-other-servers) attribute.

It does not cover:

- **Your own components.** A renderer in your [`catalog`](#a-hosts-own-components) loads what it
  loads, so check any URL it takes from the agent.
- **A redirect, or a proxy.** The browser follows an address on your site that redirects to another
  server, so an open redirect on your site defeats it. So does an address on your site that fetches
  a URL it is given, such as an image proxy: the image then comes from your own origin, and a
  Content-Security-Policy does not stop that one either, since your server makes the request.
- **Links and `openUrl`.** They go wherever the agent says, but only once a person clicks, and your page
  can cancel each through [`ag-ui-link`](messages.md#links-in-an-answer). On a page
  served over plain `http:`, a browser may look up a link's host name before the click, and a host
  name can carry a little data.
- **Anything outside a drawn surface**, such as images in the chat's own messages. Those are off
  unless you set [`allowImages`](quickstart.md).

A Text never loads an image, with the option or without it.

A [Content-Security-Policy](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy/img-src)
with an `img-src` of the servers you trust is the stronger guard: the browser applies it to the
whole page, your own components and redirects included. Use it where you can, with this option
beside it.

### A host's own components

`catalog` adds components of your own to the twelve basic ones. Each is a schema
the agent reads and a renderer that draws it, under one name:

```js
registerA2ui(chat, {
  catalog: {
    catalogId: "https://example.com/a2ui/v1/catalog.json", // yours, not the basic one's
    components: {
      Gauge: {
        description: "A bar filled to a value out of a maximum.",
        properties: {
          label: { $ref: "DynamicString", description: "What is measured." },
          value: { $ref: "DynamicNumber", description: "The value now." },
          max: { type: "number", default: 100 },
          action: { $ref: "Action", description: "Run on a click." },
        },
        required: ["label", "value"],
      },
    },
    renderers: {
      Gauge: (component, scope) => {
        const button = document.createElement("button");
        button.disabled = !scope.live;
        const meter = document.createElement("meter");
        meter.max = typeof component.max === "number" ? component.max : 100;
        scope.watch(component.value, (value) => {
          meter.value = Number(value) || 0;
        });
        const label = document.createElement("span");
        scope.watch(component.label, (value) => {
          label.textContent = String(value ?? "");
        });
        button.append(label, meter);
        button.addEventListener("click", () => scope.act(component.action, component));
        return button;
      },
    },
  },
});
```

The page posts one catalog, the basic components and functions with yours, under
your `catalogId`, so every surface the agent makes from then on carries your id.
A surface stored earlier under the basic id still draws, with the basic
components alone.

**The renderer** is a `ComponentRenderer`: it gets the component as the agent
sent it and a `SurfaceScope`, and returns an element. Read a bindable property
through `scope.watch`, which calls back now and after each change; place
children with `scope.child` or `scope.children`; send an action with `scope.act`.
Mark the control that sends it `data-a2ui-control`, which is where its label is read for the
[bubble](#a-press), and draw it disabled while `scope.gate(component.action, apply)`
passes `false`: a chat takes no action [while it is busy](#a-press), and a saved widget none it
binds to nothing, and one at a time. A control that does not read it sends nothing then either, and a
chat says so under the surface.
A component that shows rows can offer them with `scope.offer`, so that a saved widget can
[export them](widget.md#data-to-export); a chat does nothing with it yet.
Set text as `textContent`: the values come from the agent, and nothing sanitises
markup a host writes itself. Check a URL before you load it, since
[`blockRemoteImages`](#images-from-other-servers) does not reach your renderer. A conforming server checks that the required
properties are there, not their types, so take any value without throwing: a
renderer that throws loses its whole surface to a console warning.

**Its style.** The element is drawn inside the chat's shadow root as
`part="a2ui-gauge"`, so the page styles it with `ag-ui-chat::part(a2ui-gauge)`.
Style what is inside it inline, or give inner elements parts of their own.

**A name belongs to one component.** `registerA2ui` throws, before registering
anything, when a host component has a basic component's name, when a schema has
no renderer or a renderer no schema, and when `catalogId` is empty or the basic
catalog's.

**Version the id.** A stored surface keeps the id it was made under. Adding a
component or an optional property breaks nothing; when you rename or remove one,
or change what a property means, take a new `catalogId`. A surface under an id
no longer registered draws the "cannot be drawn here" notice rather than
something wrong.

### A chart that can be saved

The package has one component of its own beside the basic ones, a Chart, and it is **off until you
add it to your catalog**. `chartComponent()`, from `./a2ui` and from `./widget`, returns its schema
and its renderer, to spread into a [catalog of your own](#a-hosts-own-components):

```js
import { chartComponent, registerA2ui } from "@artooi/agents-web-components/a2ui";

export const myCatalog = {
  catalogId: "https://example.com/a2ui/v1/catalog.json", // yours
  ...chartComponent(),
};
registerA2ui(chat, { catalog: myCatalog });
```

Beside components of your own, spread each half:

```js
const chart = chartComponent();
const myCatalog = {
  catalogId: "https://example.com/a2ui/v1/catalog.json",
  components: { Gauge, ...chart.components },
  renderers: { Gauge: renderGauge, ...chart.renderers },
};
```

Adding it breaks no stored surface, so a catalog keeps its id. A widget draws it once it has
[the same catalog](widget.md#charts).

The agent gives it one list of records and the names of the fields to draw, so a label and its
values are always of the same record:

```json
{
  "id": "invoiced",
  "component": "Chart",
  "kind": "line",
  "title": "Invoiced per month",
  "rows": { "@path": "/months" },
  "category": "month",
  "series": [{ "label": "Total", "field": "total" }, { "label": "Paid", "field": "paid" }]
}
```

with `{"months": [{"month": "Jan", "total": 120, "paid": 80}, ...]}` as the surface's data.
`rows`, `category` and `series` are required, and a server that checks surfaces refuses a chart
without them. `kind` and `title` are those of [the chat's charts](#charts), whose renderer draws this
one too, with the same tokens, parts and limits. A record's label may be text or a number, such as
a year, and a series without a `label` is named by its `field`. When the data changes, the chart is
drawn again.

**Only numbers are drawn.** Where a value is anything else, the whole chart gives way to a line of
text; no value is converted, left out or drawn as 0. Two cases to know of:

- A tool that formats a field answers with text such as `"$12.345"`, which no chart can be drawn
  of. Chart a field the tool leaves as a number, or have the tool answer with the plain value.
- A decimal is often sent as text, `"12345.67"`: Django REST framework does so by default, and
  django-spec-agents sends a `Decimal` so. It has to become a number before the chart reads it, in
  the tool or in a [widget's](widget.md#charts) recipe.

The text stands under the chart's title, and the rest of the surface is drawn as ever. It is
"This chart has no data to show." where there are no rows, and "This data cannot be drawn as a
chart." where the rows hold no chart. Replace either in the call; the catalog you give a widget says the same:

```js
chartComponent({ empty: "Sem dados.", undrawable: "Estes dados não dão um gráfico." });
```

A chart is as wide as the chat's own, up to `--ag-ui-chart-max-width`. Charts in a Row stand side by
side while each has 220px, and under each other where they do not.

### Saving a surface as a widget

With `data-widgets-url` on the chat, each surface that drew gets a "Save as a
widget" button under it, and the person keeps the surface outside the
conversation. The attribute names a server that answers the
[widgets contract](contract/widgets.md), such as django-ag-ui's `widgets/`:

```html
<ag-ui-chat endpoint="/ag-ui/" data-widgets-url="/ag-ui/widgets/"></ag-ui-chat>
```

Without the attribute, or with it empty, nothing is drawn and nothing is asked.
With `data-capabilities-url` set too, the document has to list `widgets` in its
`surfaces`. A `chat` object of your own needs every optional member of
`A2uiHost`; an `<ag-ui-chat>` has them. Set the attribute before the
conversation draws: a surface reads it when it is drawn. Under `<ag-ui-agents>` the
provider sets it from the mounted entry's `widgets_url`.

The button shows once the run that draws the surface has ended, and on a restored
surface as well: a save sends the agent nothing and repeats no action. It opens
a form that asks for:

- a title, which starts as the surface's first heading, or else its first text;
- who can see it: only the saver, or everyone who can see shared widgets;
- what it shows later: it keeps up to date (`live`), or stays as it is now
  (`snapshot`).

Opening the form reads the list at `data-widgets-url` once, and the form offers only
the [modes it names](contract/widgets.md#which-modes-to-offer) for each scope. A
shared snapshot therefore appears only where the server allows one, and the form
says that everyone will see the data as the saver sees it. The save and the list
go through the chat's `request`, with its headers and credentials.

While the list is read, and while a save is made, a line says so beside a
[spinner](theming.md#the-spinner). The one for the list comes only after 300 ms, so a fast
answer flashes nothing. *Save* has a spinner too, keeps its width and the focus, and takes no
second press: a live save can take up to a minute, and nothing is posted twice meanwhile. Then
the control lists the data that stays as it was saved and the buttons the widget
cannot run, and its button reads "Save another widget", since each save makes one.

When no answer comes back, the form says that the widget may have been saved, and to check first.
Saving again from that form sends the same [`saveKey`](contract/widgets.md#saving-once), so a server
that keeps it makes no second widget. The control then says that it was saved, that the save is
still running, or, where the form was changed meanwhile, that the first one was saved. A server
that does not keep the key saves again.

When nothing can be kept up to date, the form says so and offers a snapshot,
which it never picks by itself. Any refusal leaves the form open with what was
typed, and a redraw of the surface leaves the form as it is. A live widget with data that stays as it was
saved is not shared: django-ag-ui from 0.120.0 gives the
[reason](contract/widgets.md#why-a-scope-is-refused) `frozen_path`, and the form then says so in its own words,
`saveFrozenPath`. For any other refusal of who can see it, it shows the server's message.

A save fires `ag-ui-widget-saved` on the chat, bubbling and composed. Its `detail`
is `{ id, scope, mode }` as the server kept them, with no title and no data:

```js
chat.addEventListener("ag-ui-widget-saved", ({ detail }) => {
  board.add(detail.id); // your own page
});
```

To have a saved widget show in the person's pinned list with no further press, set `pinOnSave`:

```js
registerA2ui(chat, { pinOnSave: true });
```

The control then makes the request a widget's own Pin button makes,
[`PUT <data-widgets-url><id>/pin/`](contract/widgets.md#pinning), for the person who saved, with the
chat's headers, credentials and trusted origins. `ag-ui-widget-saved` fires first. Once the server has
answered `204`, `ag-ui-widget-pinned` fires on the chat, bubbling and composed, with
`{ id, pinned: true }`, and a [pinned list](widget.md#as-pins-change) on the page reads itself again.
Both names, `WIDGET_PINNED_EVENT` and `WidgetPinnedDetail` among them, are exported from `./a2ui`.

A pin the server did not keep (a refusal, a server with no pin route, no answer in a minute) leaves
the widget saved, says so under the surface (the string `savePinFailed`, with `{title}`), and fires no
second event. There is no event for the failure itself. The next save clears the line.

`options.strings` replaces any of the control's words, and of the
[notices a surface draws](i18n.md#the-words-of-an-a2ui-surface); `A2uiStrings` lists them:

```js
registerA2ui(chat, {
  strings: { saveOpen: "Pin to my board", savePersonal: "Just me" },
});
```

An empty [`<ag-ui-widgets>`](widget.md#the-sentence-on-a-list-with-nothing-on-it) list quotes `saveOpen`'s
default in its own `noWidgets`, so a page that renames the button gives the list that string too.

### The server's context cap

The catalog is posted as client context, and a server may cut that short for the
agent: django-ag-ui shows it 20,000 characters by default (`RUN_CONTEXT`'s
`MAX_CHARS`), shared by every context entry of the run. The basic catalog takes
12,143 of them, and a component of three or four described properties between 250
and 650 more. The [Chart component](#a-chart-that-can-be-saved) adds 884 to the
catalog it joins. Past the cap the agent reads a catalog cut in the middle, while
the server still checks surfaces against all of it.

A server that states its cap as `maxContextChars` in its
[capabilities document](contract/capabilities.md#body) has it compared: at the
first run, a catalog longer than the cap is reported once with `console.warn`,
naming both sizes. Nothing is cut or refused in the browser. **Without the key
nothing is reported**: not for a chat without `data-capabilities-url`, nor for a
server that does not state it, so measure a large catalog yourself. The
comparison is of the catalog alone; the host's other context entries take their
share of the same cap.

### Vendoring it

`./a2ui/bundle` (`dist/agents-web-components.a2ui.bundle.js`) is the same entry
as one file with everything inlined, to load beside the main bundle. It reaches
the element only through the `chat` it is handed, so it carries none of it. It
does carry its own copy of `marked` and DOMPurify, since Text draws markdown
through the same sanitiser as the transcript.

### Styling a surface

Each surface is an `a2ui-surface` part; every component on it carries
`part="a2ui-<kebab-case type>"` and `data-a2ui-id`, its id on the surface. The
parts are `a2ui-text`, `a2ui-image`, `a2ui-icon`, `a2ui-row`, `a2ui-column`,
`a2ui-list`, `a2ui-card`, `a2ui-divider`, `a2ui-button`, `a2ui-text-field`,
`a2ui-check-box` and `a2ui-choice-picker`, and `a2ui-chart` once you add the
[Chart component](#a-chart-that-can-be-saved), with the parts of
[any chart](#charts) inside it. A variant shows on the component as a
`data-` attribute: `data-variant` on Text and Image, `data-fit` on Image,
`data-justify` and `data-align` on Row and Column, `data-align` and
`data-direction` on List, `data-axis` on Divider, and `data-unknown` on an Icon
whose name has no glyph. These are for scripts and tests: a page's CSS cannot select
a part by its attribute. What a page gives a look of its own is a second part name:

| Part | On |
| --- | --- |
| `a2ui-text-caption` | a Text whose variant is `caption` |
| `a2ui-image-avatar` | an Image whose variant is `avatar` |
| `a2ui-icon-unknown` | an Icon whose name has no glyph, so a page can hide the gap |
| `a2ui-button-control-primary`, `a2ui-button-control-borderless` | the button of that variant |
| `a2ui-choice-picker-option-chip` | an option of a ChoicePicker drawn as chips |
| `a2ui-choice-picker-option-selected` | an option while it is chosen |
| `a2ui-text-field-input-invalid`, `a2ui-check-box-input-invalid`, `a2ui-choice-picker-invalid` | the control while a check fails as an error, once the user has been at it |
| `a2ui-text-field-message-error`, `a2ui-check-box-message-error`, `a2ui-choice-picker-message-error` | the message of a failing error |
| `a2ui-text-field-message-warning`, `a2ui-check-box-message-warning`, `a2ui-choice-picker-message-warning` | the message when the first failing check is a warning and none is an error |

```css
ag-ui-chat::part(a2ui-button-control-primary) {
  background: rebeccapurple;
}
```

A rule on the plain name also beats the component's own look for the state, so write
the state's rule after it. The rest repeats how the server laid the surface out (sizes,
fit, alignment, direction) and has no part: change it in what the server sends. A slot whose child has not arrived yet
holds a hidden `a2ui-placeholder`. An `@accessibility` label or description
lands on the component's native control where it has one (the `<button>`, the
`<input>`), and on the component otherwise. Inside the inputs:

- Button: `a2ui-button-control`, `a2ui-button-message`;
- TextField: `a2ui-text-field-label`, `a2ui-text-field-input`,
  `a2ui-text-field-message`;
- CheckBox: `a2ui-check-box-label`, `a2ui-check-box-input`,
  `a2ui-check-box-text`, `a2ui-check-box-message`;
- ChoicePicker: `a2ui-choice-picker-label`, `a2ui-choice-picker-filter`,
  `a2ui-choice-picker-options`, `a2ui-choice-picker-option`,
  `a2ui-choice-picker-input`, `a2ui-choice-picker-option-text`,
  `a2ui-choice-picker-message`.

The control that [saves a surface](#saving-a-surface-as-a-widget) is an
`a2ui-save` part after the surfaces, with `a2ui-save-button`, `a2ui-save-form`,
`a2ui-save-fields`, `a2ui-save-label`, `a2ui-save-input`, `a2ui-save-group`,
`a2ui-save-option`, `a2ui-save-note`, `a2ui-save-error`, `a2ui-save-offer`,
`a2ui-save-buttons`, `a2ui-save-submit`, `a2ui-save-close` and
`a2ui-save-status` inside it, and a `spinner` in the last line and in the submit button
while it works; that last line, while it says why a save failed, is also
`a2ui-save-status-failed`. Under `pinOnSave`, the line that says a widget was saved and not pinned is
`a2ui-save-pin-failed`, and also `a2ui-save-error`.

The surfaces read the element's theme tokens, so a theme set on `<ag-ui-chat>`
reaches them. A button and an option drawn as a chip are at least
`--ag-ui-control-size-md` tall, which is 44px on a touch screen unless you set it: see
[Control sizes](theming.md#control-sizes).

## MCP Apps views

A tool on an MCP server can come with a view: an HTML resource the
[MCP Apps](https://github.com/modelcontextprotocol/ext-apps) extension draws
beside its result. The agent pushes an `mcp-apps` activity naming the view and
its server; the `./mcp-apps` entry frames the view and speaks the host's end of
its bridge. Without it the element draws a notice that the view cannot be shown.

```js
import { registerMcpApps } from "@artooi/agents-web-components/mcp-apps";

const chat = document.querySelector("ag-ui-chat");
registerMcpApps(chat, {
  url: "/agent/mcp-apps/", // the host's route
  sandboxProxyUrl: "https://sandbox.example.com/proxy.html", // optional, another origin
});
```

The route takes a JSON `POST` of `{ serverId, method, params }`, sent through
`chat.request` so it carries the element's headers and credentials, and answers
as the server's does: `200` with `{ "result": ... }`, the MCP result object
(a tool result with `isError` is still a `result`), or `{ "error": { "code",
"message" } }` with a JSON-RPC code for a call it cannot relay, which a view's
`tools/call` is answered with as it is. Any other status or body fails the call
with `-32000`. `method` is `resources/read` (the view's HTML, read once per
server and URI for the page) or `tools/call` (a tool the view calls). A toolset
with no `id` sends no `serverId`, and its views draw the notice.

`url` may be a function, read on every request: a host that moves one element between agents
(a new `endpoint`) passes ``url: () => `${chat.endpoint}mcp-apps/` `` so views already drawn
post to the route of the agent the element is on now. A string is fixed at registration.

The view is framed once it first scrolls into sight: in a `srcdoc` frame with
`sandbox="allow-scripts"` and the view's CSP as the first `<meta>` of its head,
or, with `sandboxProxyUrl`, in the proxy on its own origin. When the view leaves
the document, in sight or not (a thread switch, a cleared conversation, or the
chat itself removed), its frame and bridge go, and it is framed again if it
returns. A `srcdoc` frame
inherits the host page's CSP, so a host with a strict `script-src` sets a proxy.

While it loads, a box of the frame's first height (320px) holds its place, and after 300 ms it says
"Loading the app view..." (string `mcpAppLoading`, part `mcp-app-loading`). The box is there from the
start of the read. Once the frame is placed it is one line under the frame, where it covers nothing of the
app, until the app sends `ui/notifications/initialized`, or `ui/notifications/size-changed` or
`ui/request-display-mode` if one of them comes first. An app may paint and never say so, so the box goes
five seconds after the frame is placed in any case. A view with a notice in its place has no box.

The package ships a proxy page, `@artooi/agents-web-components/mcp-apps/sandbox-proxy.html`
(`dist/sandbox-proxy.html`): one static file with its script inline. Serve it as is on a
second origin, one the page's own origin is not, and name its URL as `sandboxProxyUrl`. It
puts the view in an inner `sandbox="allow-scripts"` frame with the view's CSP as the first
`<meta>` of its head, so serve it with no CSP header of its own (an inner `srcdoc` frame
inherits one) and let the host page's `frame-src` reach that origin.

```sh
# The static site served at https://sandbox.example.com, not the chat's origin.
cp node_modules/@artooi/agents-web-components/dist/sandbox-proxy.html sandbox-site/proxy.html
```

```js
registerMcpApps(chat, {
  url: "/agent/mcp-apps/",
  sandboxProxyUrl: "https://sandbox.example.com/proxy.html",
});
```

**The bridge** is JSON-RPC over `postMessage` (MCP Apps 2026-01-26), read only
from the view's own frame:

| The view sends | The host |
| --- | --- |
| `ui/initialize` | answers with `hostContext`: `theme`, `styles.variables`, `locale`, `displayMode` (`inline` until it asks), `availableDisplayModes` (`["inline", "fullscreen"]` for a live view, `["inline"]` for a stored one), `containerDimensions` (inline, the frame's width and a `maxHeight` of 640; fullscreen, its `width` and `height`) and `platform: "web"` |
| `ui/notifications/initialized` | sends `ui/notifications/tool-input` (the call's arguments), then `ui/notifications/tool-result` |
| `ui/notifications/size-changed` | sets the frame's height, at most 640px; the view scrolls past it |
| `tools/call` | once the user allows it (below), sends it to the route with the view's `serverId` and answers its `result`, or its `error` with the route's code; declined, `-32000` "Tool call denied" |
| `ui/message` | once the user allows it (below), sends its text as the user's next message (`chat.sendMessage`); `isError` when nothing was sent; declined, `-32000` "Message sending denied" |
| `ui/open-link` | opens an `http(s)` URL in a `noopener` tab; `isError` for any other |
| `ui/request-display-mode` | `fullscreen` fixes the view over the page in the same frame, which does not reload, with an exit control (string `mcpAppExitFullscreen`); Escape, that control or `inline` returns it to the transcript at its height. Answers the mode it is in after: the current one for `pip`, and for a stored or torn-down view |
| `ui/notifications/request-teardown` | sends `ui/resource-teardown`, then closes the view to the notice |
| anything else | answers `-32601` |

`tools/call`, `ui/message` and `ui/open-link` are refused while the view is
drawn from a stored conversation rather than a live run, and once it has asked
to be torn down. Once initialised, the
view is sent `ui/notifications/host-context-changed` with what changed when the
`theme` attribute, the system scheme, the frame's width or its display mode does
(`displayMode` and `containerDimensions`, however it was switched). Fullscreen
shows the view's box as a manual popover, in the top layer, so it covers the
viewport above the host page's own layers whatever `--ag-ui-z-index` is and in
every placement; a browser without popover (Firefox before 125) draws it as a
fixed box inside the host's stacking context instead. One
view per registration is fullscreen at a time; a second's request returns the
first inline.

**A view never acts unseen.** A view's script runs as soon as it is framed and
can post at any moment, and the host cannot tell a click inside a cross-origin
sandboxed frame from a script: user activation there is not visible to the page.
So every `tools/call` and `ui/message` of a live view waits for the user in a
confirmation card under the view's frame (pinned under it while fullscreen),
which names the tool and its arguments, or shows the exact text to be sent.
Confirm runs it; Cancel answers the view `-32000`. The card takes the
confirmation card's styles and the `confirm` part (plus `mcp-app-consent`), its
prompts are the strings `mcpAppConfirmTool` and `mcpAppConfirmMessage`, and it
takes no focus, so a key meant for the composer cannot answer it. A view's
requests are asked one card at a time, in order; a card still waiting when the
view asks to be torn down, or leaves, is declined, and a request allowed after
the view went stored or asked to be torn down is refused. There is no setting
to turn it off. The MCP Apps specification allows exactly this: a host "MAY
request user consent" for `ui/message`, and may subject other requests "to
further user approval".

A view that navigates its own frame is closed to the notice: a `srcdoc` frame
seen by the host, a proxied one reported by the shipped proxy page with
`ui/notifications/sandbox-view-navigated`.

`styles.variables` are the element's own tokens, resolved in the scheme drawn
now, under the MCP Apps names: `--color-background-primary` (`--ag-ui-bg`),
`--color-text-primary` (`--ag-ui-fg`), `--color-border-primary`
(`--ag-ui-border`), `--font-sans` (`--ag-ui-font`), `--border-radius-md`
(`--ag-ui-radius`) and the shades between them, so a view themed from them
follows the chat's theme.

### A view from one of the user's connectors

A view whose `serverId` is `connector-<id>` comes from a remote MCP server a user connected
in the [connectors panel](connectors.md): a third party's HTML. It is drawn only when both
ends opt in: the server, when it serves connector views,
which stamps the activity with the connector (`connector: {id, name, host, editable}`) and
the `connectDomains` the host allows it, and the page with `sandboxProxyUrl`. Without the
proxy, from an older server, or with a stamp that does not name the connector its `serverId`
does, the call's card stands as a plain result and one line, `connectorViewWithheld`, takes
the view's place. A connector's view is never framed `srcdoc`.

Drawn, it differs from a first-party view in four ways:

- **Whose it is**, above the frame and outside it, in the host's own styling, inline and
  pinned above the frame in fullscreen: `connectorViewProvenance` ("View from {name}
  ({host}), your connector"), or `connectorViewProvenanceShared` for a connector the caller
  may not edit (`editable: false`). The part is `mcp-app-provenance`.
- **What it may reach.** Its CSP keeps only the declared `connectDomains` the host allowed
  (matched exactly), and every list drops a source that would reach the host page's own host
  (`*`, a bare scheme, the host or a wildcard over it). The declared `connectDomains` left
  out, outside the allow-list or reaching the host, are named under the provenance line
  (`connectorViewRefusedDomains`, part `mcp-app-refused`); a source dropped from the other
  lists is dropped without a word.
  `_meta.ui.domain` is never read.
- **What it may ask.** Its `ui/message` is refused with `-32000` "Message sending denied"
  before any card is shown, and nothing is sent. Its `tools/call` waits, every call, on a card
  naming the connector, its host, the tool and the arguments (`connectorViewConfirmTool`,
  tokens `{name}`, `{host}`, `{tool}`, the arguments below it); there is no always allow.
  Allowed, it goes to the route with the view's `serverId`, and a server that relays them
  runs it only if it is one of that connector's tools the user approved and turned on in the
  [connectors panel](connectors.md#the-tools-a-connectors-view-calls), answering any other with
  `-32602` and the reason, which the view receives. Declined, it is answered `-32000` "Tool
  call denied" and nothing is sent. An older server answers every one `-32601` once the user
  allows it. Its `ui/open-link` waits on a card naming the connector and the link's host
  (`connectorViewConfirmLink`, tokens `{name}`, `{host}`, `{linkHost}`); declined, it is
  answered `-32000` "Link opening denied". `ui/initialize` advertises `openLinks` and
  `serverTools`.
- **Not connected.** When the route refuses the read with `-32001` at `200` (the member has
  not connected the connector, or must sign in to it again), the view's place reads
  `connectorViewSignIn` ("Connect {name} to see this view."); the same code at `401` is the
  page's own session and reads as any failed read.

Every string is set as text: the name and host are the user's input and the remote server's.
