# The routines contract

`data-routines-url` points the chat at a server that runs saved prompts on a schedule. This page is
the contract that server answers: what `RoutinesClient` (which `<ag-ui-routines>` and the chat's
panel use) asks for, and what it reads from the answers. It is written from one conforming server,
django-ag-ui ([its profile](django-ag-ui-profile.md)). Its schema is
[`routines.schema.json`](routines.schema.json), and it states only the required part.

Every example below is quoted from `tests/fixtures/routines.json`, recorded by
`scripts/record_routines_fixture.py` against django-ag-ui installed from PyPI.

## Routes

`<url>` is the attribute's value; the component adds the trailing slash when it is missing, and
`<id>` is the routine id, URL-encoded. Every request carries the host's
[headers and credentials](../authentication.md), and every write is a JSON body.

| Route | Answers | Required by the component |
| --- | --- | --- |
| `GET <url>` | `200 {"routines": [...], "grantable": [...]}` | yes: the list and what may be granted |
| `POST <url>` with a draft | `201` a routine; `400`; `409` for an unconfirmed destructive grant | create |
| `PUT <url><id>/` with a draft | `200` a routine; `400`; `409` | replace whole |
| `PATCH <url><id>/` with `{"enabled"}` | `200` a routine | pause and resume |
| `POST <url><id>/run/` with `{}` | `202 {"runId", "threadId"}`; `409` while the last firing runs | run now |
| `GET <url><id>/runs/` | `200 {"runs": [...]}`, newest first | the last firings |
| `DELETE <url><id>/` | `204`; `404`; `409` while its firing runs | optional: delete, offered only when the list [says so](#deleting) |

A refusal carries `{"error": "<message>"}`, and may [name its field](#a-refusal-and-its-field); an auth refusal is the server's own `401` or `403`.

## A routine

| Key | Type | Meaning |
| --- | --- | --- |
| `id`, `name`, `prompt` | string | The routine, and the prompt each firing runs. |
| `schedule` | object | `{"kind": "weekly", "weekdays": [int], "at": "HH:MM"}` (weekday `0` is Monday) or `{"kind": "interval", "every_hours": number}`. |
| `timezone` | string | The zone `at` is read in. |
| `enabled` | boolean | Absent reads as on. |
| `pausedReason` | string | Why the sweep paused it; `""` when it did not. |
| `nextFireAt` | ISO 8601 string or `null` | `null` while paused. |
| `preapprovedTools` | `[{"name", "destructive"}]` | The tools each firing may run unasked. |
| `lastThreadId` | string or `null` | The thread of the latest firing. |
| `actor` | string | Optional: the handle of the [named agent](named-agents.md) it runs as, `""` for none. The named agents panel reads it, to list an agent's scheduled work. |
| `standingDuty` | boolean | Optional, and not read: whether it is a standing duty, which nobody requested. |
| `canOpenThread` | boolean | Optional: whether its firings' threads are the caller's. Absent reads as yes. |

The component drops a listed routine missing `id`, `name`, `prompt`, `timezone`, or a schedule it
can read, and treats the other keys as optional with the defaults above. Others a server adds
(`agentId`, `lastRunId`) are not read. The last result of a routine opens the latest firing's thread.
With `canOpenThread` `false` it is plain text, after a run now as well, since the server would not
give the caller that thread. As recorded, a routine the caller created:

```json
{
  "status": 201,
  "body": {
    "id": "1",
    "name": "standup",
    "agentId": "helper",
    "prompt": "Run standup.",
    "schedule": {
      "kind": "weekly",
      "weekdays": [
        0,
        1,
        2,
        3,
        4
      ],
      "at": "08:00"
    },
    "timezone": "Europe/Paris",
    "enabled": true,
    "pausedReason": "",
    "nextFireAt": "2026-11-24T07:00:00+00:00",
    "preapprovedTools": [
      {
        "name": "look",
        "destructive": false
      }
    ],
    "lastRunId": null,
    "lastThreadId": null,
    "actor": "",
    "standingDuty": false,
    "canOpenThread": true
  }
}
```

A standing duty, listed to a caller who may write and run it but is not its agent's steward, so
its firings' threads are not theirs:

```json
{
  "id": "3",
  "name": "triage inbox",
  "agentId": "helper",
  "prompt": "Triage the inbox.",
  "schedule": {
    "kind": "weekly",
    "weekdays": [
      0,
      1,
      2,
      3,
      4
    ],
    "at": "08:00"
  },
  "timezone": "Europe/Paris",
  "enabled": true,
  "pausedReason": "",
  "nextFireAt": "2026-11-24T07:00:00+00:00",
  "preapprovedTools": [],
  "lastRunId": "run-2",
  "lastThreadId": "9e2f4a86c1d74b35bf08a6e3d5c1724b",
  "actor": "triage",
  "standingDuty": true,
  "canOpenThread": false
}
```

An interval schedule, from a routine granted a destructive tool:

```json
{
  "kind": "interval",
  "every_hours": 6
}
```

## The list

`grantable` lists what a routine may be granted, each tool with its `destructive` flag. A list
without a `routines` array is a failed read; one without `grantable` offers nothing to grant.
`canDelete`, optional, is `true` from a server that serves [the delete](#deleting); a list without
it offers no Delete:

```json
{
  "status": 200,
  "body": {
    "routines": [],
    "grantable": [
      {
        "name": "look",
        "destructive": false
      },
      {
        "name": "drop_table",
        "destructive": true
      }
    ],
    "canDelete": true
  }
}
```

## The draft and the destructive grant

A create and a replace send `name`, `prompt`, `schedule`, `timezone`, `enabled`,
`preapprovedTools` (tool names) and `confirmDestructive`: every destructive tool in the grant,
named again on every write, edits included. A grant that names a destructive tool unconfirmed is
refused with `409` and the tools in `destructive`, which the component reads to ask:

```json
{
  "status": 409,
  "body": {
    "error": "Granting drop_table lets each firing run a destructive tool unasked: name it in confirmDestructive to grant it.",
    "destructive": [
      "drop_table"
    ]
  }
}
```

A schedule that is neither shape is `400`:

```json
{
  "status": 400,
  "body": {
    "error": "A schedule is {'kind': 'weekly', 'weekdays', 'at'} or {'kind': 'interval', 'every_hours'}, and nothing else.",
    "field": "schedule",
    "code": "schedule_malformed"
  }
}
```

### A refusal and its field

A `400` may also say which field broke which rule. All three keys are optional, and were added within
contract version 1:

| Key | Type | Meaning |
| --- | --- | --- |
| `field` | string | The key of the draft at fault: `name`, `prompt`, `schedule`, `timezone`, `preapprovedTools` or `confirmDestructive`. Absent when no one field is. |
| `code` | string | The rule that was broken, such as `name_too_long`. |
| `params` | object | The values a text for that rule needs, such as `limit`. |

The form shows the message under the field. It shows it above the fields when `field` is absent or is one
the form does not have, such as `agentId`. The message is the server's `error`, unless the host has a
string for the `code`, named `routineRefused:<code>`: the values in `params` fill its tokens, a list
joined with commas. The strings hold no text for any code, so a code no host has worded, a new one
included, shows `error`. As recorded, a name that is too long, and a grant of tools the agent does not
have:

```json
{
  "status": 400,
  "body": {
    "error": "A routine needs a name of at most 120 characters.",
    "field": "name",
    "code": "name_too_long",
    "params": {
      "limit": 120
    }
  }
}
```

```json
{
  "status": 400,
  "body": {
    "error": "The agent offers no tool named missing, retired.",
    "field": "preapprovedTools",
    "code": "tool_unknown",
    "params": {
      "tools": [
        "missing",
        "retired"
      ]
    }
  }
}
```

A host words the first with its limit:

```js
chat.strings = { "routineRefused:name_too_long": "Keep the name to {limit} characters." };
```

The same string words a refused pause, run now or delete that carries the code, where there is no form
to show it in.

## Pause, run now, and the firings

`PATCH` with `{"enabled": false}` pauses and `true` resumes; the answer is the whole routine.
A run now works paused or not, and answers `202` with the thread the firing runs in, which the
component opens (`runId` is not read):

```json
{
  "status": 202,
  "body": {
    "runId": "run-1",
    "threadId": "b410a72b0f63455b988d1b30af25b8e0"
  }
}
```

While the last firing has not finished, a second run now is refused:

```json
{
  "status": 409,
  "body": {
    "error": "Its last firing has not finished yet."
  }
}
```

`runs/` lists the firings, each with `threadId` (string or `null`) and `state`: `pending`,
`lapsed`, `finished`, or absent when the queue cannot say. Two keys are optional: `startedAt`, when
the firing started, and `finishedAt`, when it ended, each an ISO 8601 date or `null`, since a
server may not know them for an old firing. The component shows the latest firing's `startedAt`
beside its result, in the viewer's time, and says nothing of a time when it is absent, `null` or
not a date; it does not read `finishedAt`. The recording below is from a server with no store of
its runs, which sends both as `null`.

```json
{
  "status": 200,
  "body": {
    "runs": [
      {
        "runId": "run-1",
        "threadId": "b410a72b0f63455b988d1b30af25b8e0",
        "state": "pending",
        "startedAt": null,
        "finishedAt": null
      }
    ]
  }
}
```

A firing whose `state` is `finished` may also carry `outcome`, how it ended. The key is optional, and
was added within contract version 1:

| `outcome` | The firing | The row reads |
| --- | --- | --- |
| `completed` | ended with an answer | Finished |
| `error` | failed | Failed |
| `cancelled` | was cancelled | Cancelled |
| `timed_out` | ran out of time | Timed out |
| `waiting` | stopped to ask a person, and its thread still waits | Waiting for an answer |

A server leaves it out when it does not know, and sends `waiting` only while the thread still waits: once
the person has answered, the key is absent. A client treats a value it does not know as absent, which
reads Finished, and ignores an `outcome` beside any other `state`. The component does not ask again about
a firing that waits, so its row changes when the list is next loaded. As recorded, a firing that failed:

```json
{
  "status": 200,
  "body": {
    "runs": [
      {
        "runId": "run-1",
        "threadId": "b410a72b0f63455b988d1b30af25b8e0",
        "state": "finished",
        "outcome": "error",
        "startedAt": null,
        "finishedAt": null
      }
    ]
  }
}
```

## Deleting

`DELETE <url><id>/`, with no body, deletes a routine and answers `204`; the conversations its
firings started are not deleted. `404` for a routine that is not the caller's, or is already gone,
and `409` while its latest firing has not finished, each with `{"error"}`.

The route is optional, and was added within contract version 1. A server that serves it says so with
`"canDelete": true` in [the list](#the-list); the component draws a Delete button on each row only
then, so it never sends the route to a server that would refuse it. Delete asks first, naming the
routine and saying its conversations are kept. The row goes on a `204`, and stays on any other
answer, with the server's `error` under it, or a line of its own when there is none.

The [conformance kit](conformance.md) sends the delete last, to the routine it created. A `404` or
`405` reads as `absent`, a server without the route. A `409` passes with a warning: the kit's own
run now may not have finished, and the routine is then left behind.

## Routine threads

A thread a routine fired is marked in the [threads list](threads.md#what-a-server-may-add) by its
`routine` key, `{"id", "name"}`, and a thread a user typed carries `null`.
