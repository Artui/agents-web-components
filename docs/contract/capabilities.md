# Capabilities document

What a server serves, read by a chat with `data-capabilities-url` and by a provider's chat through
its directory entry's `capabilities_url`. The chat's side is in
[A lone chat's capabilities document](../agents.md#a-lone-chats-capabilities-document); the schema
of the required part is [`capabilities.schema.json`](capabilities.schema.json).

## Route

`GET <capabilities_url>` answers `200` with a JSON object. It is sent through the chat's
`request()`, so it carries the host's headers and credentials like every other surface request.
Any other status, a body that is not JSON, or a JSON value that is not an object, reads as level 0, and
so does no answer within ten seconds.

A server without a document answers `404`. Any other failure leaves the chat not knowing whether the
server keeps `threads`, and a chat with `data-threads-url` then
[sends nothing into a conversation that already exists](../agents.md#a-conversation-that-already-exists).

## Body

AG-UI's `AgentCapabilities` (camelCase; an undeclared key is absent, never `false`), plus three
top-level keys of this contract. Every other key is kept as served, `custom` included.

| Key | Type | Meaning |
| --- | --- | --- |
| `contractVersion` | integer, from 1 | The contract version the server conforms to. Any value promises the run reads a tool call's `metadata.outcome`. Below the chat's version, or absent, the chat warns once and still applies `surfaces`. |
| `surfaces` | array of strings | The optional surfaces served, by name. Absent or not an array reads as level 0; `[]` declares none. |
| `maxContextChars` | integer, from 1, optional | The most characters of client context the server shows the agent in one run: the `value` of every `context` entry, summed, counted in Unicode code points; descriptions are not counted. [`registerA2ui`](../server-pushed-ui.md#the-servers-context-cap) warns when its catalog alone is longer. Absent, or not an integer from 1, nothing is compared. |

```json
{"contractVersion": 1, "surfaces": ["threads", "thread-runs", "runs", "attachments"],
 "identity": {"name": "helper"}, "transport": {"streaming": true, "resumable": true},
 "multimodal": {"input": {"file": true}}, "maxContextChars": 20000}
```

## Surface names

`threads`, `thread-runs`, `runs`, `tools`, `skills`, `skill-editor`, `routines`, `attachments`,
`transcribe`, `connectors`, `mcp-apps`, `widgets`, `mentions`, `named-agents`. The run itself is implicit; `agents`, `answers`
belong to other elements, and [`widgets`](widgets.md) to a chat only where `registerA2ui` offers to
save a surface. An unknown name is
ignored. A name declares that the server serves the surface;
the route still comes from the chat's attribute (or the directory entry's `*_url` key). Naming
[`attachments`](attachments.md#the-promise) promises the run reads `metadata.attachments`, and
naming [`mentions`](mentions.md#the-promise) that it reads `metadata.mentions`.

An `<ag-ui-routines>`, `<ag-ui-skills>` or `<ag-ui-connectors>` element bound to a chat with
`for` (or its `chat` property) reads the same document through that chat's `getCapabilities()` and
makes no request to a surface it omits: it draws nothing, as the chat hides its button, and leaves
the chat's `ag-ui-open-editor` event unanswered. A `surfaces` that is not an array declares nothing
for it, as for the chat. A document that could not be read is not one that omits the surface: the
element [says so, with Try again](../editors.md), which has the chat read it again. Bound to no chat, to a chat without `data-capabilities-url`, or through an `<ag-ui-agents>`
provider, it behaves as before.

## Levels

The document declares surfaces, not a level. Level 0 is the AG-UI run POST alone: what a chat with
`data-capabilities-url` uses when the document is missing, unreadable or has no `surfaces` list. A
document that could not be read is [told to the page](../agents.md#when-the-document-could-not-be-read),
which can have the chat read it again.
