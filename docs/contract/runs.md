# The runs contract

`data-runs-url` points the chat at a server that keeps each run's steps, so a run can be continued
later or branched from. This page is the contract that server answers: the run index `RunIndex`
(`src/core/run_index.ts`) reads, and the two run routes beside it the checkpoint panel posts to.
Schema: [`runs.schema.json`](runs.schema.json).

Every example is quoted from `tests/fixtures/run_index.json`, recorded by
`scripts/record_run_index_fixture.py` against django-ag-ui installed from PyPI
([its profile](django-ag-ui-profile.md)), with timestamps replaced by stand-ins in the same order.

## Routes

`<url>` is the attribute's value, which ends in `runs/` (`/agent/runs/`); `<prefix>` is that value
without its `runs/` (`/agent/`); `<run>` is a run id, URL-encoded. Every request carries the host's
[headers and credentials](../authentication.md).

| Route | Answers | Read by the component |
| --- | --- | --- |
| `GET <url>` | `200 {"runs": [row, ...]}`, newest first | the checkpoint panel's rows |
| `POST <prefix>resume/<run>/` | an AG-UI run that continues `<run>` | the run, as any run |
| `POST <prefix>fork/<run>/` | an AG-UI run that branches from `<run>`, which stays as it was | the run, as any run |

The index is the caller's own runs: a server scopes it to whoever asks and refuses an anonymous
caller with its own `401` or `403`. The component treats any answer but a `200` list as no runs, and
draws the panel's empty state.

## The index

`GET <url>` answers `{"runs": [...]}`. The component offers resume and fork only for a row marked
`continuable`; the rest are not drawn. Resume is offered on one of them at most (`thread_id`, below),
so the order matters: the thread's newest run has to be its first row.

| Key | Type | Meaning |
| --- | --- | --- |
| `run_id` | string | The run the two routes take. |
| `continuable` | boolean | Whether the server holds a point to continue the run from. A run that never reached one (it failed at once) is `false`. |
| `started_at` | ISO 8601 string or `null` | Dates the row. |
| `parent_run_id` | string or `null` | The run this one continued or branched from; the row is marked as a branch when it is set. |

### What a server may add

| Key | Read by |
| --- | --- |
| `preview` | the row's label: the run's prompt on one line, already shortened by the server. Absent, `null` or empty, the row is labelled by its time and a short id. |
| `thread_id` | where Resume is offered: the first row of the thread on screen, if it is `continuable`, and no other. Without it no row offers Resume; Fork is offered either way. |

The index of a run, its resume, its fork and a run that failed at once, as recorded:

```json
{
  "runs": [
    {
      "run_id": "r5",
      "thread_id": "t3",
      "parent_run_id": null,
      "started_at": "2026-01-01T00:00:04+00:00",
      "continuable": false,
      "preview": null
    },
    {
      "run_id": "r3",
      "thread_id": "t2",
      "parent_run_id": "r1",
      "started_at": "2026-01-01T00:00:03+00:00",
      "continuable": true,
      "preview": "Try a smaller launch"
    },
    {
      "run_id": "r2",
      "thread_id": "t1",
      "parent_run_id": "r1",
      "started_at": "2026-01-01T00:00:02+00:00",
      "continuable": true,
      "preview": "Add a budget"
    },
    {
      "run_id": "r1",
      "thread_id": "t1",
      "parent_run_id": null,
      "started_at": "2026-01-01T00:00:01+00:00",
      "continuable": true,
      "preview": "Plan the launch"
    }
  ]
}
```

## Resume and fork

Each is the [run](run.md) POST at another URL: an AG-UI `RunAgentInput` in, an AG-UI event stream
out, governed by AG-UI's own schema. The server seeds the run from what it kept of `<run>`, so the
checkpoint panel sends `messages` with only the new turn. A resume is posted with the `threadId` of
`<run>`'s own thread, which then holds what `<run>` left plus the new exchange. A fork is posted with
a `threadId` the server has not seen, and leaves both `<run>` and its thread as they were.

Only a continuation's first request comes here. A page tool's result or an approval's answer is
posted to the run endpoint with the whole conversation, which for a fork the component first reads
from the [threads surface](threads.md), so the forked thread has to be readable there, the turns of
`<run>` included, by the time its `RUN_FINISHED` is sent.

When those turns can't be read there (the fork's run failed before it was stored, or the read
failed), the component posts to `fork/<run>/` again under the same `threadId`, with everything said
since the fork. Answer `409` when the server already holds that thread: without it, what the thread
holds is written over. Otherwise seed it as the first request. django-ag-ui takes what was posted
after the last assistant message, so there a fork whose run streamed part of an answer and was
never stored goes on without its first turn.

The
inbox answers a parked run's approvals through `resume/<run>/` with empty `messages` and AG-UI's
`resume` list, one entry per interrupt of the row. Both routes answered `200` with
`RUN_STARTED` ... `RUN_FINISHED`, as recorded. A run the server holds nothing for is refused:

```json
{
  "error": "no resumable run",
  "run_id": "r-missing"
}
```

## Two bases for one resume route

`resume/<run>/` is reached from two places, and each finds it from a different URL:

- The checkpoint panel derives it from `data-runs-url`: `RunIndex` cuts the last five characters,
  which it takes to be `runs/`, off the attribute and appends `resume/<run>/`.
- The inbox's in-place answer (`src/inbox/ag_ui_inbox.ts`) resolves `resume/<run>/` against the
  `endpoint` of the agent that owns the row, from the [agents directory](../agents.md).

The two meet at one route only when the agent's run endpoint is `<prefix>`, that is when
`data-runs-url` is `<endpoint>runs/`. A host therefore mounts the run index beside its run
endpoint, and gives `data-runs-url` ending in `runs/`: the component does not check the suffix,
and a value without it derives a wrong prefix for resume and fork. django-ag-ui mounts all of them
under one prefix, so its URLs agree as mounted.
