# The named agents contract

A named agent is an agent people know by name, such as "Weekly report": it has a handle, instructions of
its own, limits, and a person who answers for it. This page is the contract of a server that lists named
agents and lets people create and edit them. Its schema is
[`named-agents.schema.json`](named-agents.schema.json).

**`<ag-ui-named-agents>` and the chat's `data-named-agents-url` read this surface.** Where this page says
what a client does, it says what they do, and a host's side is on [Named agents](../named-agents.md).
`--data-named-agents-url` is also an option of the
[conformance kit](#the-conformance-kit).

**Every answer shown is recorded from django-ag-ui 0.152.0** with django-spec-agents 0.83.0, and a test holds
each to that recording and to its `$defs` entry in the schema. Request bodies are written by hand, and the
recording sends each to the same server.

The surface sits beside the [levels](index.md#levels), as [mentions](mentions.md) do: its level is `null`, so
it never changes the level a server reaches, and a server without it conforms as before. A server that
serves it names it `named-agents` in the `surfaces` of its [capabilities document](capabilities.md).

A server serves the surface only where it stores all three texts, `name`, `description` and `instructions`.

## Not the agents directory

The [agents directory](agents.md) also answers `{"agents": [...]}`, and lists something else:

| | The directory | This surface |
| --- | --- | --- |
| Attribute | `data-agents-url` | `data-named-agents-url` |
| An entry is | an agent the server mounts: a configuration with its own run endpoint and routes | a stored agent that runs on such a configuration, which many may share |
| Made by | a developer, in code | a person, through this route |
| Identified by | `id`, which `agent="<id>"` names | `handle`, which a mention names |
| Written here | never | created, edited, limited, turned on and off |

An entry of the directory may point at this surface with
[`named_agents_url`](agents.md#the-named-agents-url). The list then holds the named agents that run on that
entry's configuration, a create makes one on it, and `grantable` names its tools.

## Routes

`<url>` is `data-named-agents-url`, and the client adds the trailing slash when it is missing. `<id>` is the
row's `id`, URL-encoded, and the item route ends in a slash: a server must answer that form. Every request
carries the host's [headers and credentials](../authentication.md), and every write is a JSON body with
`Content-Type: application/json`.

| Route | Answers | Schema |
| --- | --- | --- |
| `GET <url>` | `200` the list | `$defs/list` |
| `POST <url>` with a draft | `201` the new row; `400`; `403`; `409` | `$defs/draft`, `$defs/agent` |
| `PUT <url><id>/` with a draft | `200` the row; `400`; `403`; `404` | `$defs/draft`, `$defs/agent` |
| `PATCH <url><id>/` with `{"enabled"}` | `200` the row; `400`; `403`; `404`; [`409`](#nobody-answers-for-it) | `$defs/enabledRequest`, `$defs/agent` |
| `PATCH <url><id>/` with `{"limits"}` | `200` the row; `400`; `403`; `404` | `$defs/limitsRequest`, `$defs/agent` |

**Only the `GET` is required.** A server that lets nobody write may leave the other routes out and answer them
`404` or `405`. It then says so in the list: no `canCreate`, `canWrite` or `canSetLimits` that is `true`. There is
no route that reads one agent, and none that deletes one: turning it off is enough.

## The list

`GET <url>` answers every named agent the caller may see, on and off, in the server's order and with no
paging. A caller who sees none gets `[]`. A body without an `agents` array is a failed read.

<!-- def: list recorded: listEditor -->
```json
{
  "agents": [
    {
      "id": "12",
      "handle": "weekly-report-7f3a9c21b04e",
      "name": "Weekly report",
      "description": "Sums up the week for the team.",
      "instructions": "Be brief. Name the three largest changes first.",
      "state": "on",
      "pausedReason": "",
      "ownTools": ["list_invoices"],
      "canMention": true,
      "canWrite": true,
      "canSetLimits": true,
      "steward": "Ana Silva",
      "limits": { "runUsd": "0.5000", "dayUsd": null }
    },
    {
      "id": "15",
      "handle": "triage",
      "name": "",
      "description": "",
      "instructions": "",
      "state": "paused",
      "pausedReason": "Its own work failed too often in a row.",
      "ownTools": [],
      "canMention": false,
      "canWrite": false,
      "canSetLimits": false,
      "steward": "Marc Roux"
    }
  ],
  "canCreate": true,
  "grantable": [
    { "name": "list_invoices", "destructive": false },
    { "name": "send_reminder", "destructive": true }
  ]
}
```

Beside `agents`, both keys are optional:

| Key | Type | Meaning |
| --- | --- | --- |
| `canCreate` | boolean, optional | Whether this caller may create one. Absent reads as `false`. |
| `grantable` | `[{"name", "destructive"}]`, optional | The tools `ownTools` may be given, in the shape the [routines list](routines.md#the-list) has. Required once any row has `canSetLimits: true`, and left out otherwise. `destructive` marks a tool that still asks a person before each call. |

A new agent may be the first whose limits the caller may set, so a client reads the list again after a create.

## A named agent

| Key | Type | Meaning |
| --- | --- | --- |
| `id` | string | What the item route takes. |
| `handle` | string | Its fixed, unique name for the server. A [mention](#mentioning-one) names it, and a [routine's `actor`](routines.md#a-routine) holds it. |
| `name` | string | What people call it, as it is stored. `""` when it has none. Two agents may share one. |
| `shownName` | string, optional | What to call it on screen, where the server words that itself, such as `Weekly report (Acme)`. Absent or `""`: the client shows `name`, and `handle` where that is empty too. Never sent back: an editor edits `name`. |
| `description` | string | What it is for. May be `""`. |
| `instructions` | string | How it should work, added to its configuration's own. May be `""`. |
| `state` | `on`, `paused` or `off` | `paused` is off with a reason, `off` is off without one. |
| `pausedReason` | string, optional | Why it was paused. Required, and not `""`, when `state` is `paused`. Absent or `""` otherwise. |
| `steward` | string, optional | Who answers for it, as a name to show and never an id. Absent or `""` for nobody. |
| `ownTools` | `[string]`, optional | The tools it may use in work that no person asked for. `[]` is none. Required with `canSetLimits: true`. |
| `canMention` | boolean, optional | Whether this caller may have it work for them: see [Mentioning one](#mentioning-one). |
| `canWrite` | boolean, optional | Whether this caller may change its texts and turn it on and off. |
| `canSetLimits` | boolean, optional | Whether this caller may set its limits. `true` only beside `canWrite: true`. |
| `limits` | object, optional | What it may spend: see [Limits](#limits). Sent only beside `canWrite: true`, required with `canSetLimits: true`, and otherwise left out, not `null`. |

The six without "optional" are required in every row. **A flag that is absent reads as `false`.** The flags are
hints for drawing controls: the server checks each write again, and may still refuse it.

**Everyone who sees an agent sees its instructions**, since it could repeat them to anyone who asks. Only its
`limits` are kept to those who may write it.

### Keys of your own

A server may add any other key to a row. **A client keeps each one as it was sent and hands it to the page with
the row**, so that a host can show a team or a cost centre beside its agents. It draws none of them, and sends
none back in a write.

- Put an underscore in the name, such as `acme_team`. This contract's own keys on a row never hold one, so a
  later version does not take yours.
- Everyone who gets the row gets the key, so put nothing in it that they may not read.

### Mentioning one

`canMention: true` is a promise about [the run](mentions.md#the-promise): a message whose `metadata.mentions`
names the agent, with the `kind` `agent` and the row's `handle` as `id`, reaches it when this caller sends it
while `state` is `on`. A server whose run reads no such mention sends `false`, or leaves the key out.

## Creating and editing

A create and a replace send the same draft:

<!-- def: draft -->
```json
{
  "name": "Weekly report",
  "description": "Sums up the week for the team.",
  "instructions": "Be brief. Name the three largest changes first."
}
```

| Key | At most |
| --- | --- |
| `name` | 120 characters |
| `description` | 300 characters |
| `instructions` | 20,000 characters |

All three keys are required, as strings, and each may be `""`. The server enforces the lengths, counted in
Unicode code points, and answers `400` with the `field`. It may trim whitespace, so the answer holds the texts
as stored, and a client shows those. Any other key in a draft is ignored, `handle` among them.

**A create** answers `201` with the whole row. The server makes the handle, and nobody types one: it keys what
the agent remembers and spends, so whoever chose it could take another agent's place. What else a new agent
starts with is the server's to say: its `state`, its `steward`, its `limits`. Two things are fixed:

- `ownTools` is empty. A new agent works only when a person asks it, until someone who may set its limits says
  otherwise.
- `canWrite` is `true` for the caller who made it.

An agent that could not run is not saved.

**A replace** changes the three texts and nothing else, so an edit made from an old page never turns an agent on
or changes why it was paused. The last of two replaces wins.

A change to the instructions counts from the agent's next run.

## Turning one off and on

`PATCH <url><id>/` holds exactly one of `enabled` and `limits`. Both, or neither, is a `400`.

<!-- def: enabledRequest -->
```json
{ "enabled": false }
```

The answer is the whole row. `false` makes an agent that is on `off`, and leaves a paused one as it is, with its
reason. `true` makes it `on` and clears the reason.

### Nobody answers for it

An agent runs only while somebody answers for it. Turning on one whose steward is missing, or may no longer
answer for it, is a `409` with the code `needs_steward`, and changes nothing. So is turning on one that is
already `on`, when its steward has gone since.

<!-- def: needsSteward recorded: needsSteward -->
```json
{
  "error": "Nobody answers for this agent, so it cannot be on.",
  "code": "needs_steward"
}
```

The client asks the person whether they will answer for it, and sends the same request with `answerForIt`:

<!-- def: enabledRequest -->
```json
{ "enabled": true, "answerForIt": true }
```

- The server makes the caller its steward, if they may be, and answers `200` with the row.
- If they may not be, the answer is the same `409` again. A client that sent `answerForIt` shows the `error`
  then, and does not ask again.
- A steward who may still answer is never replaced, whatever `answerForIt` says.
- `answerForIt` counts only beside `"enabled": true`, and absent reads as `false`.

A create answers the same `409` when the agent would start `on` with nobody to answer for it. A draft cannot
carry `answerForIt`, so a client shows the `error`.

## Limits

`limits` in a row holds two amounts, each `null` for no limit. Both hold in every run of the agent, whoever
asked for it:

| Key | Meaning |
| --- | --- |
| `runUsd` | The most it may spend in one run. |
| `dayUsd` | The most it may spend in one UTC day. |

An amount is in US dollars, **as a string**, so that no digit is lost: digits, at most eight, and then at most
four more after a point, such as `"5"` or `"0.50"`. No sign and no exponent. `"5"` and `"5.0000"` are the same
amount, and `"0"` lets it spend nothing.

A write replaces both amounts and `ownTools`, so all three are required:

<!-- def: limitsRequest -->
```json
{
  "limits": {
    "runUsd": "0.50",
    "dayUsd": "5",
    "ownTools": ["list_invoices", "send_reminder"]
  }
}
```

<!-- def: agent recorded: limited -->
```json
{
  "id": "12",
  "handle": "weekly-report-7f3a9c21b04e",
  "name": "Weekly report",
  "description": "Sums up the week for the team.",
  "instructions": "Be brief. Name the three largest changes first.",
  "state": "on",
  "pausedReason": "",
  "ownTools": ["list_invoices", "send_reminder"],
  "canMention": true,
  "canWrite": true,
  "canSetLimits": true,
  "steward": "Ana Silva",
  "limits": { "runUsd": "0.5000", "dayUsd": "5.0000" }
}
```

`ownTools` may already hold a tool that `grantable` does not name, such as one that was removed. A client sends
it back unless the person takes it out, and the server accepts a name the agent already has. It may refuse any
other name that `grantable` does not hold, with a `400` whose `field` is `ownTools`. A server that cannot count
what its agents spend should refuse an amount, with a `400` on its key, rather than save a limit it cannot keep.

## Refusals

| Status | When | Body |
| --- | --- | --- |
| `400` | The body is not what the route takes | `{"error", "field", "code", "params"}`, all but `error` optional |
| `401`, `403` | The caller is not signed in, or the CSRF token is missing or wrong | The server's own, which may not be JSON |
| `403` | The caller sees the agent and may not do this to it, or may not create one | `{"error"}` |
| `404` | No agent the caller may see has this id, or it is gone. The two read the same | `{"error"}` |
| `409` | [Nobody answers for it](#nobody-answers-for-it) | `{"error", "code": "needs_steward"}` |
| `415` | A write that is not `application/json` | `{"error"}` |

A refused write changes nothing. `error` is a sentence for the person. Any other status is a failure, and a
client then shows words of its own, not the body.

An agent the caller sees and may not write is a `403` here. The [skill editor](skill-editor.md#routes) answers
`404` there, because its list holds only what the caller may write, and this one holds all they may see.

A `400` says more where it can, as [a routine's](routines.md#a-refusal-and-its-field) does:

| Key | Type | Meaning |
| --- | --- | --- |
| `field` | string, optional | The key of the request at fault: `name`, `description`, `instructions`, `enabled`, `answerForIt`, `limits`, `runUsd`, `dayUsd` or `ownTools`. Required when a text is too long, missing or not a string, and absent when no one key is at fault. |
| `code` | string, optional | The rule that was broken, so that a page can word it in its own language. For a text that is too long: `name_too_long`, `description_too_long` or `instructions_too_long`. Any other is the server's own word. |
| `params` | object, optional | The values a text for that rule needs, such as `limit`. |

<!-- def: error recorded: nameTooLong -->
```json
{
  "error": "An agent's name has at most 120 characters.",
  "field": "name",
  "code": "name_too_long",
  "params": { "limit": 120 }
}
```

A server that scans instructions refuses flagged ones the same way:

<!-- def: error recorded: instructionsFlagged -->
```json
{
  "error": "The content scanner refused these instructions: it asks the agent to ignore its other instructions",
  "field": "instructions"
}
```

A `400` with no `field`, to a `PATCH` that holds both keys:

<!-- def: error recorded: bothKeys -->
```json
{
  "error": "Send exactly one of 'enabled' and 'limits'."
}
```

## The conformance kit

The kit's `named-agents` surface, under `--data-named-agents-url`, reads the list. It fails a list that does not
match the schema, and one where two rows share an `id` or a `handle`. The schema also holds the rules between
keys: a `paused` row without its reason, an `on` or `off` row with one, `limits` sent to a caller who may not
write, and a row whose limits may be set without `limits`, `ownTools` or the list's `grantable`.

The rest writes, so it runs only under [`--writes`](conformance.md#what---writes-changes-on-the-server):

- **Where the list does not say `canCreate: true`**, it sends one create, which must be refused: `403`, `404` or
  `405`.
- **Where it does**, the kit creates an agent named `agui-conformance`, turns it off, replaces its texts while it
  is off, sends its own limits back and turns it on. Each answer must be the row, except that the create and
  turning it on may answer the `409` with `needs_steward` instead. A create that does made no agent, so the
  kit sends nothing more.
- **The create** must hold the texts sent, `canWrite: true` and no `ownTools`. Its `id` must be none the list
  held: where it is one, the kit sends nothing more, since that agent is not its own.
- **After each later write** the `id` and the `handle` must be the ones the create answered. The replace must
  hold its texts and leave the `state`, `ownTools` and `limits` as they were. The limits answer must hold the
  amounts and the tools sent. Amounts are compared as numbers, so `"0.5"` is `"0.5000"`, and `null` is only
  `null`. A key that both rows leave out is the same in both. If the row has no `canSetLimits: true`, the
  limits must be refused with a `403`.
- **Then it sends requests the contract refuses**, and checks the status and the body of each: a name of 121
  characters (`400`, `field: "name"`), a `PATCH` with both keys and one with neither (`400`), a write that is not
  JSON (`415`), and a `PATCH` to an id no agent has (`404`).
- **Last, it turns the agent off again.** The row must still hold the texts of the replace, since a refused
  write changes nothing.

The agent stays on the server, turned off, because no route deletes it. So does the account it acts as, where
the server makes one.

The kit cannot check what depends on who asks: a caller who is not signed in, a wrong CSRF token, a row the
caller may see and not write, or `answerForIt`. It proves nothing about `canMention` either, since it sends no
mention. Test those on the server.
