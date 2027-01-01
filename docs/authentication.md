# Authenticating requests

The element talks to more than one endpoint. Beyond the AG-UI run itself, it may fetch the thread
index and a thread's messages, the tool-label and skill catalogs, the run index, and it may POST an
upload or a voice clip. **Every one of them is authenticated the same way**, by the element rather
than by the agent — so configuring authentication on a custom `agentFactory` authenticates the run
and nothing else, and the history drawer comes back empty because its request was anonymous.

| Request | Endpoint | Transport |
| --- | --- | --- |
| The agent run | `endpoint` | `fetch` (SSE), via `agentFactory` |
| Thread index / a thread's messages / rename / delete / its stop at the round limit | `data-threads-url` | `fetch` |
| Tool-label catalog | `data-tools-url` | `fetch` |
| Skill catalog | `data-skills-url` | `fetch` |
| The mentions' triggers and searches | `data-mentions-url` | `fetch` |
| Run index | `data-runs-url` | `fetch` |
| Voice transcription | `data-transcribe-url` | `fetch` |
| File upload | `data-attachments-url` | `XMLHttpRequest` (for progress events) |

## `headers` and `getHeaders`

`headers` is a plain record sent with every request above:

```js
chat.headers = { "X-CSRFToken": getCsrfToken() }; // the name is the server's: this is the django-ag-ui profile's
```

It is read at request time, but only an assignment changes it — so a token captured there is pinned
until you remember to assign again. For anything that rotates (a short-lived JWT, a re-issued CSRF
token) set **`getHeaders`** instead, a function consulted immediately before every request:

```js
chat.getHeaders = () => ({ Authorization: `Bearer ${auth.accessToken()}` });
```

Because it is called per request, a token refreshed between two requests reaches the second one —
including mid-conversation, on the cached agent's own stream.

The two **compose**: they are merged per key, `getHeaders` winning, so a fixed header and a rotating
one can be configured independently and neither silently drops the other.

```js
chat.headers = { "X-Client": "admin" };
chat.getHeaders = () => ({ Authorization: `Bearer ${auth.accessToken()}` });
// every request: X-Client: admin + a freshly-read Authorization
```

### An async `getHeaders`

`getHeaders` may return a Promise, so a host whose token has to be refreshed first can await that
refresh before the request goes:

```js
chat.getHeaders = async () => ({ Authorization: `Bearer ${await auth.freshAccessToken()}` });
```

Each request waits for the Promise, then goes out with what it resolved to, merged over `headers`
as above. That holds for every request the element makes: the agent run, the thread list and each
thread's detail, rename, delete and read, the thread watch (poll and stream), the run index, the
tool and skill catalogs, uploads, transcription and `request()`. It holds for `<ag-ui-agents>` too
(the directory, the inbox watch and its `request()`), for the answers `<ag-ui-inbox>` sends through
it, and for a `RemoteConversationStore` built with an async header provider.

**A rejected Promise fails that request, and nothing is sent without its headers.** The request
reports the failure as its own: `request()` rejects with the same error, the agent run fails as it
does when its request cannot be sent, an upload's chip shows its error, an inbox answer reads as not
sent, and the background reads (catalogs, the thread list, the watch, the run index) behave as they
do when the server is unreachable. The element does not retry; a request after the rejection asks
`getHeaders` again.

A synchronous `getHeaders` is read in the same tick as before, so it changes nothing about when a
request goes out.

A [capabilities document](agents.md#a-conversation-that-already-exists) refused with `401` holds a
conversation that already exists: the chat says that it could not be loaded, and sends nothing into it.
Once the page has a token that works, `chat.retryCapabilities()` reads the document and then the conversation, as the
chat's own **Try again** does.

### Retrying a `401` once

A token can expire between the moment `getHeaders` hands it over and the moment the server reads
it. Set **`data-retry-unauthorized`** (or `chat.retryUnauthorized = true`) and a request the server
refuses with `401` goes once more, after awaiting `getHeaders` again, so a host that refreshes in
`getHeaders` gets the fresh token onto the retry:

```html
<ag-ui-chat endpoint="/agent/" data-threads-url="/agent/threads/" data-retry-unauthorized></ag-ui-chat>
```

It is **off by default**, so nothing changes until a host sets it, and it is read at each request.
Only requests that are safe to send twice retry: the tool and skill catalogs, the run index, the
capabilities document, the thread list and each thread's detail, the thread watch (poll and stream), the run log a reattach
replays and probes, a thread's rename, delete and read mark, the stop it is told at the round limit,
and a `GET` or `HEAD` through `request()`. **Under this attribute the agent run `POST`, uploads, transcription, Stop's
`cancel/`, a task's steer, answer and cancel, and any other write through `request()` are sent
once.** A second `401` is the answer, handled as a `401` is without the opt-in.

The run `POST` has an opt-in of its own, **`data-retry-unauthorized-run`** (or
`chat.retryUnauthorizedRun = true`), also off by default and read at each request. A run refused
with `401` is sent once more, with the same body and with `getHeaders` awaited again; a queued
start, the same `POST`, retries the same way. A second `401` fails the run as the first would have.
Set it only if your server answers `401` before it starts anything: a server that refuses after
starting the run would run the model, and its tools, twice. Either attribute works without the
other, and neither makes an upload, a transcription, Stop's `cancel/` or a task control retry.

```html
<ag-ui-chat endpoint="/agent/" data-retry-unauthorized data-retry-unauthorized-run></ag-ui-chat>
```

`<ag-ui-agents>` takes the same attribute and property for its own requests (the directory, the
inbox watch and a `GET` or `HEAD` through its `request()`); an inbox answer is a run `POST` and is
sent once. A `RemoteConversationStore` or `RunIndex` built by hand takes it as a last constructor
argument, a function read per request, and `createHttpAgent` as `retryUnauthorized` in its options.
`createHttpAgent` also takes `retryUnauthorizedRun`. A host's own `agentFactory` decides for its
agent's requests itself: the element passes it both options.

## Cross-origin cookies (`credentials`)

If your API is on a different origin from the page — `app.example.com` calling `api.example.com`
counts, subdomains are cross-origin — the browser's default of `same-origin` sends **no cookies at
all**. The requests still go out; they arrive unauthenticated, and the server answers `401` while
looking perfectly configured. Set the cookie policy explicitly:

```html
<ag-ui-chat endpoint="https://api.example.com/agent/" credentials="include"></ag-ui-chat>
```

```js
chat.credentials = "include"; // mirrors the attribute
```

It takes `fetch`'s own three modes — `omit`, `same-origin`, `include` — applies to every request in
the table above, and is read per request, so a late assignment applies to everything after it.
Anything else is rejected where you wrote it: an unknown value assigned as a property throws, and an
unknown value in the attribute is reported to the console and ignored, rather than becoming a `401`
later on.

The server has to agree: `Access-Control-Allow-Credentials: true` and a concrete
`Access-Control-Allow-Origin` (the wildcard is invalid with credentials).

One asymmetry: uploads use `XMLHttpRequest` for real progress events, and its cookie switch is
two-state. `include` turns it on; every other value leaves it off. `omit` therefore cannot suppress
cookies on a *same-origin* upload — supply your own `uploadHandler` if that matters.

## Where those credentials are allowed to go

Every URL in the table above is a plain HTML attribute, and `headers` / `getHeaders` are attached to
whatever they name. That is what makes a cross-origin agent work — and it is also why a page must
never build one of those attributes out of a URL parameter, a CMS field, or anything else it did not
choose itself. Whoever supplies the value chooses where the token goes: the browser preflights the
custom header, any server willing to answer receives it, and it leaves on the element's first
request, before the user has typed anything.

Treat all seven as trusted configuration. When any of them resolves to another origin, the element
says so on the console once per origin, naming the destination and the header names it is about to
send. That covers all seven, not the agent endpoint alone: the tool catalog, the skills list, the
thread index, the attachment upload and the transcription endpoint carry the same headers, and
reporting only the agent would report the least interesting of them.

To confirm destinations you chose on purpose and silence the notice, name their origins:

```js
chat.trustedOrigins = ["https://api.example.com"];
```

That covers every endpoint the element requests itself, and is forwarded to `createHttpAgent`, so a
host that does not override `agentFactory` needs nothing else. A custom factory can also be given
the option directly:

```js
chat.agentFactory = (options) =>
  createHttpAgent({ ...options, trustedOrigins: ["https://api.example.com"] });
```

Origins are compared as `URL.origin` produces them — scheme, host and port. A notice is a notice,
not a refusal: nothing is blocked, because a cross-origin agent is a supported deployment and
refusing would break working installations to defend against a page that is already interpolating
untrusted data into its own markup.

## Framework hosts: configure before you insert

`headers`, `getHeaders` and `credentials` are read when a request is made, so they can be set at any
time. Several other things are read once, while the element **connects**: `strings`, `uploadHandler`
and `transcribeHandler` (they decide whether the attach and voice affordances exist at all) and
every chrome-building `data-*` attribute — and the catalogs and thread history are requested at, or
just after, that same moment.

React attaches `ref`s *after* it inserts the node, which puts the canonical integration on the wrong
side of that boundary. Create the element, configure it, then append:

```jsx
function Assistant() {
  const host = useRef(null);

  useEffect(() => {
    defineChat();
    const chat = document.createElement("ag-ui-chat");

    // Configure first - every one of these is read as the element connects.
    chat.setAttribute("endpoint", "/agent/");
    chat.setAttribute("data-threads-url", "/agent/threads/");
    chat.credentials = "include";
    chat.getHeaders = () => ({ Authorization: `Bearer ${auth.accessToken()}` });
    chat.registerTool(myTool);

    // ...then insert it.
    host.current.appendChild(chat);
    return () => chat.remove();
  }, []);

  return <div ref={host} />;
}
```

A property set on an element that is on the page before its `defineX()` has run is kept, on
`<ag-ui-chat>` and every other element of the package: the element takes it when it is defined,
before its first request. One it would refuse then is named in the console, and the element goes on
without it. A method is not there to call until the element is defined.

Writing it as `<ag-ui-chat ref={...} />` in JSX and configuring in the ref callback mostly works —
the catalog requests are held back one microtask precisely so a ref assigned in the same commit is
honoured — but the thread-history request is **not** deferred, so that one goes out with whatever
was configured at insertion. It starts at insertion because the restore is what a `sendMessage()`
from the same commit waits on: a restore that had not started yet would have nothing to hold it,
and the send would go out without the conversation.

If your credentials can only arrive later still — an awaited token, a passive effect — call
**`reload()`** once they land:

```js
const token = await auth.login();
chat.getHeaders = () => ({ Authorization: `Bearer ${token}` });
await chat.reload();
```

`reload()` re-runs everything the element loads on startup (tool catalog, skills, thread history)
with the configuration as it then stands. It is a reload, not a merge: the in-flight run is
cancelled, messages waiting to be sent are cleared and the transcript is rebuilt from the persisted
history, so call it when configuration lands rather than between turns. Its promise resolves once the
conversation on screen has loaded, or the chat says that it could not be.

When the missing token also failed the read of a
[capabilities document](agents.md#a-conversation-that-already-exists), `chat.retryCapabilities()` reads it again and
keeps a message the person sent meanwhile, which `reload()` clears.

### The same boundary in four frameworks

Each framework reaches that pre-insertion window differently, and only one of them reaches it
declaratively. Built and driven in all four:

| Host | Pre-insertion window | What to do |
| --- | --- | --- |
| React | None — refs attach after insertion | `createElement`, configure, `appendChild` (above) |
| **Vue 3** | **Yes** — a directive's `beforeMount` | Attributes in the template, properties in the directive |
| Svelte 5 | None — `use:` actions and `$effect` run after insertion | Same as React |
| Angular | None — bindings apply during change detection | Same as React, in `ngOnInit` with `@ViewChild({ static: true })` |

**Vue** is the one host that can configure declaratively, because a custom directive's `beforeMount`
runs while the element is still detached:

```vue
<script setup>
const vConfigure = {
  beforeMount(element) {
    element.getHeaders = () => ({ Authorization: `Bearer ${token()}` });
    element.registerTool(myTool);
  },
};
</script>

<template>
  <ag-ui-chat v-configure endpoint="/agent/" data-threads-url="/agent/threads/" />
</template>
```

Tell Vue's compiler the tag is a custom element, or it will warn and try to resolve a component:
`vue({ template: { compilerOptions: { isCustomElement: (tag) => tag === "ag-ui-chat" } } })`.

**Svelte 5**'s `use:` action and `$effect` both run after the node is in the DOM, so build the
element by hand in an `$effect` and append it — the React shape, in runes. **Angular** needs
`CUSTOM_ELEMENTS_SCHEMA` on the component and, if it wraps the panel in its own component, one line
of CSS: `:host { display: contents }`. Angular's host element otherwise lands between your grid and
the children it sizes, and the panel renders a few hundred pixels tall in the middle of the page.

### React 17 and 18: events, activity renderers and styles

React before 19 passes an unknown JSX prop to a custom element as an *attribute* (a function
becomes the string `"() => ..."`) and never wires `onag-ui-run-finished={...}` to a CustomEvent.
So on 17 and 18 the element is built, configured and listened to by hand, in the same effect that
creates it. The snippets below were run against React 17.0.2 and 18.3.1 with MUI 5.18 and emotion
11.14 in Chromium, the package installed from a build of this repository.

**A hook that owns the element.** It creates, configures and appends in an effect, listens with
`addEventListener`, and removes both listeners and the element on unmount. Event names are the
constants in the [API reference](api.md#constants): `ag-ui-run-started`, `ag-ui-run-finished`, `ag-ui-thread`,
`ag-ui-custom`, `ag-ui-feedback` and the rest. They bubble and are composed, so a listener on the
element is enough.

```jsx
import { useEffect, useRef } from "react";
import { defineChat } from "@artooi/agents-web-components/chat";

export function useAgentChat({ endpoint, onRunFinished, onThread, configure }) {
  const host = useRef(null);
  // Read through a ref, so a new callback each render does not recreate the element.
  const handlers = useRef({ onRunFinished, onThread });
  handlers.current = { onRunFinished, onThread };

  useEffect(() => {
    defineChat();
    const element = document.createElement("ag-ui-chat");
    element.setAttribute("endpoint", endpoint);
    configure?.(element); // credentials, getHeaders, registerTool, registerActivityRenderer ...

    const finished = (event) => handlers.current.onRunFinished?.(event.detail);
    const thread = (event) => handlers.current.onThread?.(event.detail);
    element.addEventListener("ag-ui-run-finished", finished);
    element.addEventListener("ag-ui-thread", thread);

    host.current.appendChild(element);
    return () => {
      element.removeEventListener("ag-ui-run-finished", finished);
      element.removeEventListener("ag-ui-thread", thread);
      element.remove();
    };
  }, [endpoint]);

  return host; // <div ref={useAgentChat({ ... })} />
}
```

**Rendering a React tree into an activity.** `render` returns a node and the component places it.
Hand React that node as its container, and render again into `context.previous` on a redraw: the
tree is then updated, not remounted, so a field the user is typing into keeps its value and
focus. Draw inert when `context.live` is false, as every activity renderer must (see
[Updating a surface in place](server-pushed-ui.md#updating-a-surface-in-place-and-drawing-it-inert-on-replay)).

=== "React 17"

    ```jsx
    import ReactDOM from "react-dom";

    chat.registerActivityRenderer({
      type: "approval_form",
      render: (content, { previous, live }) => {
        const node = previous ?? document.createElement("div");
        ReactDOM.render(<Approval content={content} live={live} />, node);
        return node; // the same node: placed where it was, not replaced
      },
      dispose: (node) => ReactDOM.unmountComponentAtNode(node),
    });
    ```

=== "React 18"

    ```jsx
    import { createRoot } from "react-dom/client";

    chat.registerActivityRenderer({
      type: "approval_form",
      render: (content, { previous, live }) => {
        const node = previous ?? document.createElement("div");
        node.__root ??= createRoot(node);
        node.__root.render(<Approval content={content} live={live} />);
        return node;
      },
      dispose: (node) => node.__root?.unmount(),
    });
    ```

Handlers inside the shadow root work on 17 and 18. React 17 attaches its synthetic events to the
*render container* (the node you returned), not to `document` as 16 did, and that container is
inside the shadow root, so a click on a button in the tree reaches its `onClick` (checked: one
click, one handler call, on both).

**Unmount the tree in the registration's `dispose(node)`.** The chat calls it once for each node
it takes out of the transcript (a redraw that returns a new node, a new chat, a thread switch, the
element leaving the page), and never for the node your renderer handed back as
`context.previous`, so the root that redraw updated stays mounted. Without `dispose` the root
keeps its state, effects and timers until the page goes. See
[Letting go of what a renderer mounted](server-pushed-ui.md#letting-go-of-what-a-renderer-mounted).

**MUI and emotion inside the shadow root.** emotion writes its `<style>` tags into
`document.head`, which a shadow tree does not inherit, so an MUI component in an activity renders
unstyled. Give it a cache whose `container` is the element's open `shadowRoot`, or the
node you return:

```jsx
import createCache from "@emotion/cache";
import { CacheProvider } from "@emotion/react";
import { Button } from "@mui/material";

// in render, on the first draw (previous === null); `element` is the <ag-ui-chat>:
node.__cache = createCache({ key: "awc", container: element.shadowRoot });

function Approval({ content, live, cache }) {
  return (
    <CacheProvider value={cache}>
      <Button variant="contained" disabled={!live}>{content.label}</Button>
    </CacheProvider>
  );
}
```

Without the cache the button rendered grey with its styles in `document.head`; with it the
styles land in the shadow root and the button is MUI blue. MUI surfaces that portal to `document.body` (menus, dialogs, tooltips) leave the shadow root and
need their own treatment; this recipe was run with an inline button only.

For plain CSS that should reach the chat's own parts, use
[`extraStyles`](theming.md#d-extrastyles-the-last-mile): constructed sheets, adopted beside the built-in one, and fine under a
strict CSP.

```js
const sheet = new CSSStyleSheet();
sheet.replaceSync(".chat { outline: 3px solid red; }");
chat.extraStyles = [sheet];
```

**What React 19 changes.** React 19 treats a custom element as one: a prop that names a property
of the element is assigned as a property, and `on<EventName>` registers a listener for that
event, so `getHeaders={...}` and `onag-ui-run-finished={...}` work in JSX (checked on 19.3.1). The
`useEffect` shape above still works unchanged, and still earns its keep: it is the way to
configure *before* the element is inserted, which the section above explains is what the startup
requests need. The activity renderer needs no change, except that `ReactDOM.render` is gone, so
use the `createRoot` form.
