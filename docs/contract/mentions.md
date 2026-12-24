# The mentions contract

A mention names a thing in the composer, a person under `@` or a conversation under `#`, and the
agent is told what it names. `data-mentions-url` points at a server that offers mentions. This page
is the contract that server answers, with the schema [`mentions.schema.json`](mentions.schema.json):
the triggers it offers, the matches a search answers, and the reference a user message carries.

The chat reads it for [the composer's menu](../mentions.md), and sends and draws
[the reference](#the-reference-on-a-message), which a page can also pass to
[`sendMessage`](../quickstart.md#mentions-in-a-message-you-send) itself. A server can be checked with the
[conformance kit](#the-conformance-kit).

The surface sits beside the [levels](index.md#levels), as [widgets](widgets.md) does: its level is
`null`, so a server that serves it does not move the level it reaches, and a server that serves none
of it conforms as before. A server that serves it names it `mentions` in the
[capabilities document](capabilities.md), and an [agents directory](agents.md#route-urls) entry may
point at it with `mentions_url`.

## The promise

Declaring `mentions` promises more than the two reads: **the run reads `metadata.mentions`**. The
chat sends each mention the person picked as [a reference](#the-reference-on-a-message) on the
user message, and a server that serves this surface resolves those references and tells its agent
what they name. A server that offers the menu but never reads that key lets a person pick a mention
the agent is never told about. In a [capabilities document](capabilities.md), naming `mentions` in
`surfaces` is that promise; [the run](run.md) lists the key with the other extras that ride on it.

The conformance kit cannot prove the promise: it sends no run that carries a mention, so a server
that answers both reads and ignores the key passes it.

## Routes

`<url>` is `data-mentions-url`, ending in a slash. Every request carries the host's
[headers and credentials](../authentication.md), and every answer to a caller the server will not
serve is its own `401` or `403`.

| Route | Answers | Schema |
| --- | --- | --- |
| `GET <url>` | `200` the triggers | `$defs/triggers` |
| `GET <url>?trigger=<name>&q=<text>`, and `&thread=<id>` with a conversation open | `200` the matches; `404` for a name the list does not hold | `$defs/matches` |

## Triggers

`GET <url>` answers the triggers the server offers, one entry each:

<!-- def: triggers -->
```json
[
  { "name": "people", "trigger": "@", "label": "People" },
  { "name": "threads", "trigger": "#", "label": "Conversations" }
]
```

- `trigger` is **one character**, and not a letter, a digit, whitespace or `/`, which belongs to
  skills.
- No two entries share a `trigger` or a `name`.
- `name` is the word a search names the trigger by, and `label` what a menu calls it.

A client drops an entry that breaks a rule and keeps the rest. The conformance kit fails the whole
list. The schema's pattern refuses ASCII letters and digits, whitespace and `/`, written so that
any JSON Schema validator reads it; the kit also refuses a letter or digit of any other script, and
two entries that share a key.

## Searching

`GET <url>?trigger=<name>&q=<text>` answers what the caller may mention under that trigger, already
limited to what this caller may see:

<!-- def: matches -->
```json
[
  { "id": "42", "kind": "person", "label": "Ana Silva", "description": "Sales" },
  { "id": "7", "kind": "team", "label": "Analytics" }
]
```

- The query names the trigger by its `name`, never by its character: a raw `#` in a URL starts the
  fragment.
- `q` is what the person typed after the trigger. An empty `q` is valid and answers suggestions.
- A `name` the list does not hold answers `404`.
- `thread` is the id of the conversation the person is in, the `threadId` its [runs](run.md) carry, sent under every
  trigger. It is there so that a server can leave that conversation out of what it offers. It is **optional both ways**:
  a client leaves the key out while it knows that nothing has been sent in the conversation, and a server may ignore
  it. A chat whose own conversation store has no `isUnsent` cannot know that, and names a new conversation too, so a
  server must accept an id it does not know. It is a **claim from the browser**: a hint for what to leave out, never a
  reason to offer something, or to say whether a conversation exists.
- `kind` is the server's own word, and one trigger may answer several kinds (people and teams under
  `@`). `id` is a string, unique within its kind. `description` is optional.

## The reference on a message

A user message names what its mentions refer to in `metadata.mentions`, one reference each:

<!-- def: mentions -->
```json
[
  { "id": "42", "kind": "person", "label": "Ana Silva", "text": "@Ana Silva" }
]
```

- `text` is exactly what stands in the message's `content`, which stays readable by itself. There
  are no character offsets: the composer trims before it sends.
- The list is built at send, from the references whose `text` is still in the message. The key is
  absent when there are none.
- It travels in `metadata`, as [`attachments`](attachments.md#the-promise) does, because
  `@ag-ui/client` 1.0 strips every message key its schema does not declare
  ([why](../extensions.md#why-metadata-not-message-keys)). The key is in
  [Message metadata keys](../extensions.md#message-metadata-keys).

## What a server does with a reference

These rules are the contract's guidance for every server that reads `metadata.mentions`.

- **An id from the browser is a claim.** Each run resolves every reference again, as the run's
  user. The search having offered it proves nothing, and access may have gone since.
- **A reference that does not resolve is told to the agent in one wording**, the same for a thing
  that does not exist and one the user may not see, so that the answer does not reveal which:
  `not found or not permitted`, after the reference's `text`.
- **The resolved text is data other people wrote.** It goes inside the fenced client context, never
  beside the operator's instructions. `label` comes from the browser too, and is client text.
- **Resolve to a short text and the id.** A conversation resolves to its title; reading the
  conversation itself is a tool the host gives the agent.

## The conformance kit

The kit's `mentions` surface, under `--data-mentions-url`, reads and never writes. It reads the
trigger list, validates it, and fails it when two entries share a `trigger` or a `name`. It then
searches the list's first trigger by its `name` with an empty `q`; `--param trigger=<name>`
searches that one instead. It sends no `thread`, so a server that ignores the key passes. A list with no entry passes with a warning, and the search reads
`skipped`, not failed. The surface has no level, so it never changes the level a server reaches.
