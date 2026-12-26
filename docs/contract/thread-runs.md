# The thread-runs contract

A run that outlives its connection is reached beside its thread: the chat derives three routes from
the `data-threads-url` it already has, so this surface has no attribute of its own. A server serves
it only where it keeps runs (a run store); a chat whose server answers none of these routes still
runs, and only loses what each route gives. This page is the contract those routes answer: what
`DetachedRuns` (`src/core/detached_runs.ts`) and `TaskControls` (`src/core/task_controls.ts`) send,
and what they read. Schema: [`thread-runs.schema.json`](thread-runs.schema.json).

Every example is quoted from two fixtures recorded against django-ag-ui installed from PyPI
([its profile](django-ag-ui-profile.md)), with ids and timestamps replaced by stable stand-ins:
`tests/fixtures/detached_runs.json` (`scripts/record_detached_fixture.py`, the run log and cancel)
and `tests/fixtures/task_routes.json` (`scripts/record_task_routes_fixture.py`, the task routes).

## Routes

`<url>` is the threads URL, ending in a slash (`/agent/threads/`); `<id>` is the thread id and
`<task>` a task id and `<delegation>` a delegation id, each URL-encoded. Every request carries the host's
[headers and credentials](../authentication.md).

| Route | Answers | Read by the component |
| --- | --- | --- |
| `GET <url><id>/events/`, `Accept: text/event-stream` | `200`, the run's AG-UI events | a reattach and a reload mid-run replay it from `?after=0` |
| `GET <url><id>/events/?after=0&limit=1`, `Accept: application/json` | `200` page; `404 {"error"}` when the thread never ran | the probe: `run_id` and `status` |
| `POST <url><id>/cancel/` | `202`; `404 {"error"}` with no run in progress | nothing: best-effort |
| `POST <url><id>/tasks/<task>/steer/` | `202`, or a refusal | `reason` of a refusal |
| `POST <url><id>/tasks/<task>/answer/` | `202`, or a refusal | `reason` of a refusal |
| `POST <url><id>/tasks/<task>/cancel/` | `202`, or a refusal | `reason` of a refusal |
| `POST <url><id>/delegations/<delegation>/stop/`, [optional](#stopping-a-delegation) | `202`, or a refusal | `reason` of a refusal |
| `GET <url><id>/tasks/` | `200 {"thread_id", "run_id", "tasks": [...]}` | not read: a server may add it |

## The run log

`events/` is the log of the thread's current run, or its last one when none is live. Asked as
`text/event-stream`, it is an AG-UI stream: the run replayed, then followed until its
`RUN_FINISHED` or `RUN_ERROR`. A frame that comes from the log carries `id: <seq>`, and the numbers
may have gaps. A run that stopped with no terminal event in its log is closed with a `RUN_ERROR`, so
a replay always ends.

**A client must accept a stream that starts over, whatever `after` it sent.** A server may send the
whole run each time, or only the events past `?after=<seq>`; both conform, and django-ag-ui sends the
whole run [since 0.131.0](django-ag-ui-profile.md#versions). So a client that held part of the run
replaces its messages with the opening `MESSAGES_SNAPSHOT`, then applies every event that follows,
those it has seen included. The component always asks for `?after=0`, for which every server sends the
whole run, and a chat that rejoins a run starts over at that snapshot. The JSON page below always
starts after `after`.

A server that replays the whole run should open with one `MESSAGES_SNAPSHOT` of the thread the run
began on, the run's own user turn included. The snapshot must not hold text the run wrote: the events
write it again, so a client would show it twice. A server that starts after `after` puts what came
before in its snapshot instead.

As recorded, for a client that had read the log up to `3` and asked for `?after=3`. The stream starts
over, and `3` is sent again:

```text
data: {"type":"RUN_STARTED","timestamp":0,"threadId":"t1","runId":"r1","protocolVersion":"1.0"}

data: {"type":"MESSAGES_SNAPSHOT","messages":[{"id":"u-r1","role":"user","content":"Tell me the rest"}],"metadata":{"@ag-ui/client":{"authoritativeActivityTypes":null}}}

id: 3
data: {"type":"TEXT_MESSAGE_START","timestamp":0,"messageId":"id-1","role":"assistant"}

id: 4
data: {"type":"TEXT_MESSAGE_CONTENT","timestamp":0,"messageId":"id-1","delta":"partial answer and the rest"}

id: 5
data: {"type":"TEXT_MESSAGE_END","timestamp":0,"metadata":{"model_id":"function:function::stream_fn"},"messageId":"id-1"}

id: 6
data: {"type":"RUN_FINISHED","timestamp":0,"threadId":"t1","runId":"r1","outcome":{"type":"success"}}
```

The snapshot's `metadata` tells `@ag-ui/client` to drop every activity, such as a chart, that the
snapshot leaves out. The component drops them without it.

The same route asked as `application/json` answers one page of the log. The component asks for
one event (`?after=0&limit=1`) and reads two keys:

| Key | Type | Meaning |
| --- | --- | --- |
| `run_id` | string | The run the log belongs to. A chat that started that run itself does not follow it again. |
| `status` | string | `running`: a reload or a remount joins the run. `waiting`: the run is parked on an approval, drawn by the restore. Anything else (`idle`, `failed`) is a run that ended. |

A run the client left, still running, as recorded:

```json
{
  "thread_id": "t1",
  "run_id": "r1",
  "status": "running",
  "events": [
    {
      "seq": 1,
      "event": {
        "type": "RUN_STARTED",
        "timestamp": 0,
        "threadId": "t1",
        "runId": "r1",
        "protocolVersion": "1.0",
        "input": {"threadId": "t1", "runId": "r1", "messages": [...], "tools": [], "context": []}
      }
    }
  ],
  "after": 1,
  "done": false
}
```

The component treats any answer but a `200` page as "no run": a `404`, a fault, or a server
without the route. A thread that never ran:

```json
{
  "error": "the thread has no run",
  "thread_id": "t-never"
}
```

### What a server may add to the page

`thread_id`; `events`, each `{"seq", "event"}` with the AG-UI event as logged; `after`, the last
`seq` the page read (the next page's `?after=`); `done`, true once the run ended and the page holds
the rest of its log. A server may leave out entries it sends to no client, so a page can hold fewer
events than `limit`, or none, before the last one: read on by `after` until `done`, never by the
number of events. django-ag-ui also answers a strong `ETag` over the page and `304` to an
`If-None-Match` carrying it. The component reads none of these.

## Cancel

`POST <url><id>/cancel/` asks the server to stop the thread's run, which acts on it when it next
checks. The component sends it when the person stops a detached run (Stop, Escape, deleting the thread), and
reads no answer: a `404` means the run had already ended, which is what was asked, and a fault
leaves the run to its server's timeout. As recorded, accepted and then refused:

```json
{"thread_id": "t2", "cancel_requested": true}
```

```json
{"error": "the thread has no run in progress", "thread_id": "t2"}
```

## Task controls

A run that delegates to sub-agents shows each task on the progress panel, and the person may steer
it, answer its question, or stop it. Each control is one `POST` of a JSON body, sent once and never
retried (a steer sent twice is two messages). A `202` is the whole acknowledgement: the task's new
state arrives on the run's stream, never in the answer.

| Control | Body the component sends |
| --- | --- |
| `steer/` | `{"message": "<text>"}` |
| `answer/` | `{"question_id": "<id>", "answer": "<text>"}`, the id the run's stream named the question by |
| `cancel/` | `{"force": false}` to stop before the task's next model request, `{"force": true}` to stop it now |

### Refusals

A refused control answers a JSON body whose `reason` the component words the refusal by. These
codes are contract keys:

| `reason` | Status (django-ag-ui) | The component says |
| --- | --- | --- |
| `no_run` | `404` | the task has already finished |
| `no_task` | `404` | the task has already finished |
| `not_running` | `409` | the task has already finished |
| `not_waiting` | `409` | the task is no longer waiting on that question |
| `not_live_here` | `404` | the task can't be controlled from here |
| `remote` | `409` | the task can't be controlled from here |
| `no_delegation` | `404` | the sub-agent has already finished; [the stop](#stopping-a-delegation) only |
| `stopping` | `409` | the sub-agent is already stopping; [the stop](#stopping-a-delegation) only |
| any other, such as `invalid` (`400`) | | it couldn't reach the task |

An answer without a `reason` reads by its status: a `404` or `405` is a server without the routes
(can't be controlled from here), anything else couldn't reach the task. As recorded, a run served by another process, and a question
already answered:

```json
{
  "error": "the thread's run is not live here",
  "reason": "not_live_here",
  "thread_id": "t1"
}
```

```json
{
  "error": "the task is not waiting on that question",
  "reason": "not_waiting",
  "thread_id": "t1",
  "task_id": "id-1"
}
```

A task control reaches only a run live in the process that answers it: behind several workers, a
request that lands on another one is `not_live_here`. A task a server runs on a remote worker is
`remote`.

## Stopping a delegation

`POST <url><id>/delegations/<delegation>/stop/` stops one running delegation, any of them, whether
or not it runs under task control. `<delegation>` is the `delegationId` every
[sub-agent step](../tool-calls.md#delegated-sub-agents) carries: the parent's own call id, never a
task id. **The route is optional**: a server that does not serve it answers `404` or `405` and
still conforms, and the contract version did not change when it was added. **The component sends
it** from Stop on a delegation's row, once the server says it can stop that row, with the
[`stoppable` step](../tool-calls.md#stopping-a-delegation).

The request has no body. A `202` accepts the stop; the delegation's end arrives on the run's
stream, as for every control, closed with `SUBAGENT_ERROR` `code: "cancelled"`, and its parent
receives a result saying that a person stopped it and not to start it again unasked:

```json
{"thread_id": "t1", "delegation_id": "call-1", "stop_requested": true}
```

A refusal is a `taskRefusal` body, and its `reason` one of the [codes above](#refusals): `no_run`
and `not_live_here` as for a task, `no_delegation` when no running delegation has that id (it ended,
or never was), and `stopping` when a stop was already asked for it. A task-controlled delegation
can also be stopped by its task's `cancel/` with `{"force": true}`.

The [conformance kit](conformance.md) sends the stop only when given a `{delegation}`, to its own
thread, which has ended by then. A `404` with an `{"error"}` body, such as `no_run` or
`no_delegation`, is the route served and refusing, and passes; a `404` or `405` with no JSON reads
the route as `absent`.

### What a server may add

`GET <url><id>/tasks/` lists the live run's tasks; the component takes tasks from the run's stream
and never asks. As recorded, a task waiting on its question:

```json
{
  "thread_id": "t2",
  "run_id": "r2",
  "tasks": [
    {
      "task_id": "id-2",
      "delegation_id": "call-1",
      "agent": "researcher",
      "status": "running",
      "background": true,
      "question": {"question_id": "id-3", "question": "Which year?"}
    }
  ]
}
```

A `202` answer carries `thread_id`, `task_id` and `steered`, `answered`, or `cancel_requested` with
`forced`; a refusal carries `error`, `thread_id` and the `task_id` it named. None is read.
