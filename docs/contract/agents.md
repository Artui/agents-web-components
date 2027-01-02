# The agents directory and inbox

`<ag-ui-agents>` reads two routes: the directory of agents (`data-agents-url`) and the inbox of
every agent's threads (`data-inbox-url`). This page is the contract a server answers there, with
the schema [`agents.schema.json`](agents.schema.json). It is written from two conforming servers,
django-ag-ui's `AgentsDirectory` ([its profile](django-ag-ui-profile.md)) and go-services'
`aguistore` directory, and split into what the component **requires** and what a server **adds**.
How a host uses the provider is on [Agents and the inbox](../agents.md).

**An agent here is a mount**: a configuration a developer set up in code, with its own run endpoint. The
agents people create and name, which run on such a configuration, are
[named agents](named-agents.md), a surface of their own. [The two side by
side](named-agents.md#not-the-agents-directory).

The django-ag-ui examples are quoted from `tests/fixtures/agents_directory.json`, recorded by
`scripts/record_agents_directory_fixture.py` against django-ag-ui installed from PyPI over three
mounts (`helper` with a run and step store, `plain` with a run store, `bare` with none), with
timestamps and ETags replaced by stable stand-ins. The two mounts with a store share django's
default conversation table, which lists every thread under each mount, so the recorder narrows
each mount's listing to its own threads, as two separate stores would. go-services' bodies are its own goldens,
`aguistore/testdata/agui/directory/agents.json` and `inbox.json`, copied into
`tests/fixtures/go_services_directory.json` with the commit they come from.
`tests/contract_agents_schema.test.ts` validates both servers' bodies against the schema and
feeds them to the provider.

## Routes

Both routes answer `GET` only. Every request carries the provider's
[headers and credentials](../authentication.md).

| Route | Answers | Schema |
| --- | --- | --- |
| `GET <data-agents-url>` | `200 {"agents": [entry, ...]}` | `$defs/directory` |
| `GET <data-inbox-url>` | `200 {"threads": [row, ...]}` | `$defs/inbox` |
| either, refused | `401` or `403` `{"error": "..."}` | `$defs/error` |

A plain `200` with the body is all the provider requires. Conditional requests and the inbox
stream are optional; see [what a server may add](#what-a-server-may-add).

## The directory

`GET <data-agents-url>` answers `{"agents": [...]}`, one entry per agent the caller may use, in
the server's order. The provider mounts its chat on the entry its `agent` attribute names, or the
first. Read by `AgUiAgents.refresh` in `src/agents/ag_ui_agents.ts`.

### Entry keys every server sends

| Key | Type | Meaning |
| --- | --- | --- |
| `id` | string | The agent's id: what `agent="<id>"` names, the inbox rows' `agent_id`, and the chat's storage namespace while it is mounted on this entry. |
| `name` | string | Shown wherever the agent is named. |
| `description` | string | May be empty. |
| `endpoint` | string | The chat's `endpoint`: the run POST. |

### Route URLs

Each URL key fills one chat attribute when the chat is mounted on the entry (`CHAT_ATTRIBUTES` in
`src/agents/ag_ui_agents.ts`). A URL is a string, or `null` for a route the mount does not serve;
`null` and an absent key both leave the attribute unset, except `connectors_url`, `widgets_url`,
`mentions_url` and `named_agents_url`, which a server may be older than. `null` in one removes the attribute, and an entry
without the key leaves the attribute as it is: the page's own value, where no entry has replaced it.
A switch from an entry with the key to one without it therefore keeps the first entry's URL, and the
page's own value does not come back. A server that sends one of these keys should therefore send it
in every entry, with `null` where the mount does not serve the route. The page's side is in [URLs an
older server does not send](../agents.md#urls-an-older-server-does-not-send).

| Key | Fills | Surface |
| --- | --- | --- |
| `tools_url` | `data-tools-url` | `tools` |
| `threads_url` | `data-threads-url` | [`threads`](threads.md) |
| `runs_url` | `data-runs-url` | `runs` |
| `skills_url` | `data-skills-url` | `skills` |
| `skill_editor_url` | `data-skill-editor-url` | `skill-editor` |
| `routines_url` | `data-routines-url` | `routines` |
| `attachments_url` | `data-attachments-url` | `attachments` |
| `transcribe_url` | `data-transcribe-url` | `transcribe` |
| `capabilities_url` | `data-capabilities-url` | the [capabilities document](capabilities.md) |
| `connectors_url` | `data-connectors-url` | `connectors` |
| `widgets_url` | `data-widgets-url` | [`widgets`](widgets.md): where the chat saves a surface it drew |
| `mentions_url` | `data-mentions-url` | [`mentions`](mentions.md) |
| `named_agents_url` | `data-named-agents-url` | [`named-agents`](named-agents.md): see [below](#the-named-agents-url) |

django-ag-ui sends every key, `null` for a route it does not mount (`capabilities_url` and
`connectors_url` since 0.101.0, `widgets_url` since 0.113.0, `mentions_url` since 0.114.0);
go-services sends every key but `capabilities_url`, `connectors_url`, `widgets_url`,
`mentions_url` and `named_agents_url`. No URL key is required, and the last three are optional
additions, so the contract version does not change with them.

### The named agents URL

`named_agents_url` is optional: a string, or `null` where the mount does not serve its
[named agents](named-agents.md). It fills the chat's `data-named-agents-url`, and an
[`<ag-ui-named-agents>`](../named-agents.md) under the provider reads it. Like the three keys above that an
older server may not send, it belongs in every entry or in none: `null` removes the attribute, and an entry
without the key leaves it as it was.

### `capabilities`

Optional. AG-UI's `AgentCapabilities` under its wire keys, as the mount declares them; an
undeclared key is absent, never `false`. It is AgentCapabilities alone, not the
[capabilities document](capabilities.md): it carries no `contractVersion` and no `surfaces`, so a
chat learns its surfaces from `capabilities_url`, not from the entry. `AgUiAgents.getCapabilities`
hands it to a host.

A django-ag-ui entry with a run and step store, as recorded:

```json
{
  "id": "helper",
  "name": "Helper",
  "description": "The helper mount.",
  "endpoint": "/helper/",
  "tools_url": "/helper/tools/",
  "threads_url": "/helper/threads/",
  "runs_url": "/helper/runs/",
  "skills_url": null,
  "skill_editor_url": null,
  "routines_url": null,
  "attachments_url": null,
  "transcribe_url": null,
  "capabilities_url": "/helper/capabilities/",
  "connectors_url": null,
  "capabilities": {
    "identity": {
      "name": "Helper",
      "description": "The helper mount."
    },
    "transport": {
      "streaming": true,
      "resumable": true
    },
    "tools": {
      "supported": true,
      "clientProvided": true
    },
    "execution": {
      "maxExecutionTime": 300000
    },
    "humanInTheLoop": {
      "supported": true,
      "approvals": true,
      "interrupts": true
    }
  }
}
```

A go-services entry that declares nothing:

```json
{
  "id": "billing",
  "name": "Billing",
  "description": "",
  "endpoint": "/billing/agent",
  "tools_url": null,
  "threads_url": null,
  "runs_url": null,
  "skills_url": null,
  "skill_editor_url": null,
  "routines_url": null,
  "attachments_url": null,
  "transcribe_url": null,
  "capabilities": {}
}
```

## The inbox

`GET <data-inbox-url>` answers `{"threads": [...]}`: every agent's [threads rows](threads.md#the-list),
newest first by `updated_at`. Read by `#pollInbox` and `toInboxRow` in
`src/agents/ag_ui_agents.ts`, and drawn by `<ag-ui-inbox>`.

A row is a threads row, held to the same schema (`threads.schema.json#/$defs/row`, its status
keys and interrupts included), plus:

| Key | Type | Required | Meaning |
| --- | --- | --- | --- |
| `agent_id` | string | yes | The directory entry the thread belongs to. |
| `run_id` | string | no | A `waiting` row's parked run, sent only when its mount can resume runs. When every interrupt of the row is a non-destructive approval, `<ag-ui-inbox>` answers it in place at the entry's `<endpoint>resume/<run_id>/`. |

A waiting row from the mount with a step store, as recorded:

```json
{
  "thread_id": "helper-approve",
  "title": "Please delete invoice 7",
  "updated_at": "2026-01-01T00:00:01.000000+00:00",
  "preview": "Please delete invoice 7",
  "parent": null,
  "routine": null,
  "agent_id": "helper",
  "status": "waiting",
  "last_read_at": null,
  "interrupts": [
    {
      "id": "int-call-1",
      "reason": "tool_call",
      "message": "delete_invoice",
      "toolCallId": "call-1",
      "metadata": {
        "destructive": true,
        "kind": "approval"
      }
    }
  ],
  "run_id": "r2"
}
```

The same row from the `plain` mount, which has no step store, carries no `run_id`. A row without
it, or with a destructive call such as this one, is not answered in place: the inbox opens the
thread on its agent instead.

### What a server may add

| Key or behaviour | Where | Read by |
| --- | --- | --- |
| a strong `ETag`; `If-None-Match` carrying it answers `304` with no body, as on the [threads list](threads.md#caching-etag-and-304) | both routes | the provider sends each route's last ETag and keeps its listing on a `304`; without an `ETag` every request is a full `GET` |
| `Accept: text/event-stream` answered with frames of `id: <etag>` and `data: <the inbox body>`, as the [threads stream](threads.md#the-stream) | the inbox | `data-inbox-transport="stream"`; a JSON answer to it is polled instead |
| `?limit=<n>` | the inbox | nothing in the component; django-ag-ui caps each mount's share, clamped to that mount's own cap, and cuts nothing across mounts |
| the threads row's optional keys (`parent`, `routine`, ...) | each row | as on [threads](threads.md#what-a-server-may-add) |

## Findings

- **go-services' inbox golden conforms.** Its seeded interrupts carry `"reason": "tool_call"`,
  as its own approval interrupt (`aguiadk/approval.go`) does; the schema test validates the golden
  copied in from go-services `d8aee13`.
- **Every directory entry may carry a connectors URL.** `connectors_url` is in django-ag-ui's
  entries since 0.101.0 and maps to `data-connectors-url`; go-services' entries do not carry it
  yet.
- **A recorded directory carries `widgets_url` from django-ag-ui 0.113.0.** Its entry for a mount
  with saved widgets names the route and the others say `null`; go-services' entries do not carry
  it yet, and until a server sends it a page sets `data-widgets-url` itself.
