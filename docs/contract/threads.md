# The threads contract

`data-threads-url` points the chat at a server that keeps conversations. This page is the
contract that server answers: what `RemoteConversationStore` (the store the attribute builds)
asks for, and what it reads from the answers. It is written from one conforming server, django-ag-ui ([its profile](django-ag-ui-profile.md)), and split into what the component **requires** and what
that server **adds**. Any server that keeps to the first part works.

Every example below is quoted from `tests/fixtures/thread_status.json`, recorded by
`scripts/record_thread_status_fixture.py` against django-ag-ui installed from PyPI, with
timestamps, ids and ETags replaced by stable stand-ins (`etag-1`, `id-2`, times in order). Those of
[a run that met the round limit](#a-run-that-met-the-round-limit) are from
`tests/fixtures/round_limit.json`, which `scripts/record_round_limit_fixture.py` records the same way.

## Routes

`<url>` is the attribute's value, ending in a slash (`/agent/threads/`); `<id>` is the thread id,
URL-encoded. Every request carries the host's [headers and credentials](../authentication.md).

| Route | Answers | Required by the component |
| --- | --- | --- |
| `GET <url>` | `200 {"threads": [row, ...]}` | yes: the conversation list |
| `GET <url><id>/` | `200 {"thread_id", "messages": [...], "guides_offered"?: [...], "stopped"?: {...}}`; `404 {"error": "not found"}` | yes: opening a thread |
| `PATCH <url><id>/` with `{"title"}` | `200 {"thread_id", "title"}`; `400` on an empty title; `404` | rename |
| `PATCH <url><id>/` with `{"stopped", "results"}` | `200 {"thread_id", "stopped"}`; `400`, `404` or `409` when it is not taken | optional: [a run that met the round limit](#a-run-that-met-the-round-limit) |
| `DELETE <url><id>/` | `204`; a server may answer `409` when cancelling a child session fails | delete |
| `POST <url><id>/read/` | `204`, or `404` | only beside a run store (see [thread status](#thread-status-keys)) |
| `GET <url><id>/children/` | `200 {"children": [...]}`, `404` | optional |

An auth refusal is the server's own `401` or `403`; a server routes it through the same auth
seam as the agent endpoint. `?limit=` on the list is clamped by the server to its configured
cap, so a client cannot ask for more than the server allows.

## The list

`GET <url>` answers `200` with `{"threads": [...]}`, newest first as the server orders them.

### Row keys every server sends

| Key | Type | Meaning |
| --- | --- | --- |
| `thread_id` | string | The id the detail and mutation routes take. |
| `title` | string | Shown in the list. |
| `updated_at` | ISO 8601 string or `null` | Sorts and dates the row. |
| `preview` | string | A line of the latest message with text from the person or the agent (roles `user` and `assistant`), never a tool's raw answer or a system note, and empty when there is none. This is guidance: a server that sends another line still conforms. Plain text is best; markdown is accepted. The web component removes markdown from it once, as it draws the row and as it filters, so plain text that looks like markdown (`__init__`, `*args`) is read as markdown. |

### Thread status keys

Only beside a run store. A row carries `status` (`idle`, `running`, `waiting` or `failed`) and
`last_read_at` (ISO 8601, or `null` for a thread never read, which the component shows unread
unless it is running); `reason` (string or `null`) only when `failed`;
`interrupts` only when `waiting`, each an AG-UI `Interrupt` in camelCase.

A waiting approval, as recorded:

```json
{
  "thread_id": "t-approve",
  "title": "Please delete invoice 7",
  "updated_at": "2026-01-01T00:00:04.000000+00:00",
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
  "run_id": "r3"
}
```

A failed row, and an idle one that has been read:

```json
{
  "thread_id": "t-failed",
  "title": "Please fail",
  "updated_at": "2026-01-01T00:00:06.000000+00:00",
  "preview": "Please fail",
  "parent": null,
  "routine": null,
  "agent_id": "helper",
  "status": "failed",
  "last_read_at": null,
  "reason": "error"
}
```

```json
{
  "thread_id": "t-read",
  "title": "Hello",
  "updated_at": "2026-01-01T00:00:02.000000+00:00",
  "preview": "partial answer and the rest",
  "parent": null,
  "routine": null,
  "agent_id": "helper",
  "status": "idle",
  "last_read_at": "2026-01-01T00:00:01.000000+00:00"
}
```

An interrupt has `id` (`int-<toolCallId>`), `reason` (`tool_call`), `message`, `toolCallId` and
`metadata` of `{"destructive": bool, "kind": "approval" | "question" | "external"}`. A server
writes the approval prompt (or the tool name) as `message`. A server that keeps the raw call in
`message` may add the prompt as `metadata["x-confirm"]`: the inbox words an approval row by it.

A listing whose rows carry no `status` means the server has no run store. The component then
sends no `read/` POST and never asks for interrupts.

### What a server may add

Optional. The component works without each, and each is read by one feature:

| Key | Where | Read by |
| --- | --- | --- |
| `run_id` | a `waiting` row, only when the mount can resume runs (a step store) | the inbox's in-place answer, which resumes that run |
| `agent_id` | every row of a mount with an id, beside a run store | the [agents provider](../agents.md#several-agents-under-one-provider)'s inbox, to say which agent owns a row |
| `parent` | `{"thread_id", "scope"}` for a child session, else `null` (always sent) | child sessions listed under their parent thread |
| `routine` | `{"id", "name"}` for a thread a routine fired, else `null` (always sent) | the routine's name on the row |
| top-level `agent` | `{"id", "name", "description"}`, beside `threads` | nothing: it names the mount that answered, and the component takes agents from its own directory route |
| `GET <url><id>/children/` | rows of `thread_id`, `agent_id` and status keys | not read by the component |

The mount's identity object, as recorded:

```json
{
  "id": "helper",
  "name": "Helper",
  "description": "Answers questions."
}
```

## Caching: ETag and 304

The list is the polled and streamed resource, so it is conditional.

- The server sends a strong `ETag` over the body, `Cache-Control: private, no-cache` and
  `Vary: Accept`.
- `If-None-Match` carrying that ETag, `*`, or the ETag weakened (`W/`) answers `304` with the
  ETag and no body.
- The component keeps its last listing with its ETag. A `304` reuses that listing. A `200` without
  an `ETag` header is kept as **no listing**: the next list is a full `GET`, and
  `waitingInterrupts` asks the server every time.

The recorded `304`:

```json
{
  "status": 304,
  "etag": "\"etag-1\"",
  "body": null
}
```

## The stream

A list request with `Accept: text/event-stream` is the live form (`data-thread-status="stream"`).

- Under ASGI the server answers frames of `id: <etag>`, then `data: <the list body>`, then a blank
  line; `Last-Event-ID` naming the current ETag skips the unchanged first frame, so a reconnect
  sends nothing until the list changes. It sends a comment heartbeat when configured and ends
  after five minutes so the client reconnects and authenticates again.
- Under WSGI the same request answers plain JSON. The component sees `application/json` and polls
  instead.

One recorded frame (the body is abbreviated here; the fixture holds the whole frame):

```text
id: "etag-2"
data: {"threads":[...],"agent":{...}}
```

The same request with that frame's ETag as `Last-Event-ID` sent no first frame within the
recorder's wait (`streamSkipped` is `null`). Under WSGI the answer was `200`
with content type `application/json`.

## The detail

`GET <url><id>/` answers `200` with `{"thread_id", "messages": [...]}`, the AG-UI messages in
camelCase, in order. A server may also carry `"guides_offered": [...]`, the
names of the guides the thread's runs offered, first seen first; the component reads them before
drawing the messages, so a `load_capability` call for one reads as reading that guide. The key
is optional: without it every load reads as a skill. So is `"stopped": {...}`, which says that the thread
stands at [the page's round limit](#a-run-that-met-the-round-limit). A missing thread, and another user's
thread, are the same answer:

```json
{
  "status": 404,
  "etag": null,
  "body": {
    "error": "not found"
  }
}
```

The component falls back to its local cache on any non-OK answer. After any but a `404` it also says
that the conversation could not be loaded, and posts no run on the thread until it has:
[A conversation that could not be loaded](../durability.md#a-conversation-that-could-not-be-loaded).
So answer `404` only for a thread the caller does not have. It never asks for a thread it
minted and has not sent, so a first visit does not cost a `404`.

A thread whose last run finished, as recorded:

```json
{
  "thread_id": "t-approve",
  "messages": [
    {
      "id": "u-r3",
      "role": "user",
      "content": "Please delete invoice 7"
    },
    {
      "id": "id-2",
      "role": "assistant",
      "toolCalls": [
        {
          "id": "call-1",
          "type": "function",
          "function": {
            "name": "delete_invoice",
            "arguments": "{\"target\":\"invoice-7\"}"
          }
        }
      ]
    },
    {
      "id": "id-3",
      "role": "tool",
      "content": "deleted invoice-7",
      "toolCallId": "call-1"
    },
    {
      "id": "id-4",
      "role": "assistant",
      "content": "Deleted."
    }
  ]
}
```

### Restoring a waiting approval

The component offers the approval card for a waiting thread only when **every** interrupt of the
row has a `toolCallId` and `metadata.kind` equal to `"approval"`: a resume answers every interrupt,
and only approvals can be answered there. A row with one question among them offers none.

The detail must hold the assistant message with that `toolCalls` entry and **no** tool message
answering it. The recorded messages of the thread parked on `call-1`:

```json
[
  {
    "id": "u-r3",
    "role": "user",
    "content": "Please delete invoice 7"
  },
  {
    "id": "id-2",
    "role": "assistant",
    "toolCalls": [
      {
        "id": "call-1",
        "type": "function",
        "function": {
          "name": "delete_invoice",
          "arguments": "{\"target\":\"invoice-7\"}"
        }
      }
    ]
  }
]
```

### Restoring a pushed chart

`messages` may carry activity entries, `{"id", "role": "activity", "activityType", "content"}`,
and the component redraws each one it knows (a `chart` with
[`enableCharts`](../server-pushed-ui.md#charts)). A server may not store pushed activities in
the model history on purpose; it materialises them at their anchor when the server is given a
a thread activity source (django-ag-ui's is on its [profile](django-ag-ui-profile.md)). A chart anchored after the user message, as recorded:

```json
{
  "thread_id": "t-chart",
  "messages": [
    {
      "id": "u-r7",
      "role": "user",
      "content": "Chart it"
    },
    {
      "id": "chart-1",
      "role": "activity",
      "activityType": "chart",
      "content": {
        "kind": "bar",
        "series": [
          {
            "name": "Sales",
            "points": [
              1,
              2,
              3
            ]
          }
        ]
      }
    },
    {
      "id": "id-5",
      "role": "assistant",
      "content": "partial answer and the rest"
    }
  ]
}
```

## Rename and delete

`PATCH <url><id>/` with a JSON `{"title": "..."}`:

```json
{
  "status": 200,
  "etag": null,
  "body": {
    "thread_id": "t-chart",
    "title": "Sales"
  }
}
```

An empty or blank title is `400`, a missing thread `404`:

```json
{
  "status": 400,
  "etag": null,
  "body": {
    "error": "a non-empty 'title' is required"
  }
}
```

`DELETE` answers `204` with no body.

## A run that met the round limit

A page answers its own tools' calls with the next run, and stops after a number of such rounds
(`data-max-tool-rounds`). No run carries the results of the last round, so the page sends them on their
own, with why it stopped. **Taking them is optional.** A server that does lets **Continue** be offered
[in any tab and on any device](../concepts.md#continue-after-a-reload); with one that does not, it is
offered after a reload of the same tab only.

`PATCH <url><id>/`, with the host's headers and credentials:

```json
{
  "stopped": {
    "run_id": "r3",
    "reason": "round-limit",
    "limit": 3
  },
  "results": [
    {
      "id": "page-status",
      "role": "tool",
      "toolCallId": "status",
      "content": "\"filled\""
    },
    {
      "id": "page-featured",
      "role": "tool",
      "toolCallId": "featured",
      "content": "User declined the action.",
      "error": "denied"
    }
  ]
}
```

| Key | What the chat sends |
| --- | --- |
| `stopped.run_id` | The `runId` of the last run's `RUN_STARTED`: the run that left the calls open. |
| `stopped.reason` | `round-limit`, the only one there is. |
| `stopped.limit` | The page's limit, a whole number above 0. |
| `results` | The AG-UI tool messages of the calls that run left to the page. `error` is how a call ended if it did not succeed: `failed`, `denied` or `interrupted`. There is no `metadata`. |

```json
{
  "status": 200,
  "body": {
    "thread_id": "t4",
    "stopped": {
      "run_id": "r3",
      "reason": "round-limit",
      "limit": 3
    }
  }
}
```

From then on `GET <url><id>/` has the results among its `messages`, each with its `error`, and the same
`stopped` beside them. Leave `stopped` out again once the thread's next run starts, however that run
ends. The chat offers **Continue** on a thread with a `stopped` whose `reason` is `round-limit`, unless a
run of it goes on or waits on an approval. It ignores any other reason. Without a `limit` it names its own. On any tool
message it reads an `error` as how the call ended, if its `metadata` has no `outcome`: one of the three
words above, and any other text as `failed`.

What the chat does with each answer:

| Answer | Meaning | The chat |
| --- | --- | --- |
| `200` with `stopped` | Stored. The same request sent again answers the same. | Drops its own record. |
| `400` | The server does not take a stop, or a result is for a call that run did not leave open (django-ag-ui then names them in `calls`). | Keeps the results in the tab, and does not send them again. |
| `404` | The caller has no such thread. | The same. |
| `409` | `run_id` is not the thread's last run, or that run goes on, failed, or waits on a person. | The same. |
| anything else, or nothing within ten seconds | It may pass. | Keeps the results in the tab. Sends them again if **Continue** fails before its run starts. |

The refusal of an earlier run, as recorded:

```json
{
  "status": 409,
  "body": {
    "error": "the thread does not end on that run",
    "thread_id": "t4"
  }
}
```

The chat holds the next run of the thread until the answer, for ten seconds at most (not that of an
`agentFactory` agent without `fetch`), since a run that starts first could be stored without the
results. Store nothing of a request you refuse.

Beside a run store such a thread can still be listed as `waiting`, with an entry in `interrupts` for each
call left to the page, as django-ag-ui does. The chat goes by the thread's own `stopped`.

## Reading a thread

`POST <url><id>/read/` marks the thread read and answers `204`; an unknown thread answers `404`:

```json
{
  "status": 404,
  "etag": null,
  "body": {
    "error": "not found"
  }
}
```
