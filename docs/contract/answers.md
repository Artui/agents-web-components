# The answers contract

`<ag-ui-answer src skill subject>` asks a server for one stored answer about one subject, and has
it written when there is none. This page is the contract that server answers, with the schema
[`answers.schema.json`](answers.schema.json). It is written from one conforming server,
django-ag-ui's `AnswersServer` ([its profile](django-ag-ui-profile.md)), and split into what the
component **requires** and what that server **adds**. How a host places the element is on
[the answer page](../answer.md).

Every example is quoted from `tests/fixtures/answers.json`, recorded by
`scripts/record_answer_fixtures.py` against django-ag-ui from PyPI.
`tests/contract_answers_schema.test.ts` validates each JSON body against the schema and shows the
element draws each stored answer. The consumer is `AgUiAnswer` in
`src/answer/ag_ui_answer.ts` (its `#load`, `#post`, `#settle`, `#follow` and `#cancelRun`).

## Routes

`<base>` is `src` with a trailing slash, `<skill>` the `skill` attribute and `<subject>` the
`subject` attribute, each URL-encoded. Every request carries the host's
[headers and credentials](../authentication.md).

| Route | Answers | Schema |
| --- | --- | --- |
| `GET <base>answers/<skill>/?subject=<subject>` | `200` an answer, done or running; `404` when none is stored | `$defs/answer`, `$defs/error` |
| `POST <base>answers/<skill>/` with `{"subject"}` | `200` an AG-UI event stream that writes the answer, or `200` the stored answer; `409` while one is being written | `$defs/answer`, `$defs/busy` |
| `POST` with `{"subject", "regenerate": true}` | `200` an event stream that writes it again; `403` when the caller may not | `$defs/error` |
| `GET <base>answers/<skill>/events/?subject=<subject>&after=0` | `200` the AG-UI event stream of the run writing the answer, replayed from the start | AG-UI's own |
| `POST <base>answers/<skill>/cancel/` with `{"subject"}`, optional | `202` once the cancel is recorded; `403` when the caller may not; `404` with no run in progress | [Cancel](#cancel); `$defs/error` |

A `400` (no `subject`) and a `404` (unknown skill or subject, or a subject the caller may not
read) are `{"error": "..."}`. The streams are AG-UI event streams; the element reads `RUN_STARTED`'s `threadId` and `runId`
and the assistant's `TEXT_MESSAGE_*` text, and the answer is whole at `RUN_FINISHED`, unless that event's
`outcome` is `{"type": "cancelled"}`. Such an outcome, a `RUN_ERROR` or a stream cut short fails it.

## How the element walks the routes

1. `GET` the answer. A `200` whose `status` is `done` shows `text`; a `200` that is `running`
   follows the run (step 3). A `404` goes to step 2 when a reader's click opened the element;
   opened from code (the `open` property or attribute), the element shows its empty state and
   sends nothing more until a click or `generate()`.
2. `POST` with the subject. A `text/event-stream` answer is read to its end and shown. A JSON
   answer is settled as in step 1, a `409` included: it names the run being written, so the
   element follows it.
3. `GET events/?after=0` and read the stream to its end.
4. After a streamed or followed answer has finished and its response has closed, `GET` the answer
   once more, for `generated_at`, `degraded` and `can_regenerate`. A reply that is not `done`, or
   whose `run_id` is not the streamed run's, changes nothing, and the element does not ask again.

Regenerate is step 2 with `"regenerate": true`. Any other status fails the element.

## Cancel

`POST <base>answers/<skill>/cancel/` with `{"subject": "<subject>"}` asks the server to stop the run
that is writing the answer. **The route is optional.** A server needs it only if its runs outlive their request;
one that ends the run when the request closes does not serve it, and still conforms. Nothing announces it: a
host that knows its server has it sets `data-cancel-on-stop` on the element, and without that the element never asks.

With it, the element sends one such `POST` when the reader stops an answer (the Stop control or `stop()`),
after closing its own request, with the headers, CSRF token and credentials of the answer's `POST`. It reads no answer:

| Status | Meaning |
| --- | --- |
| `202` | The cancel is recorded. django-ag-ui's body is `{"thread_id": "...", "cancel_requested": true}`. |
| `400` | The body names no `subject`. |
| `403` | The answer is shared and this caller may not cancel it. |
| `404` | An unknown skill, a subject the caller may not read, no run in progress, or a server without the route. |

**A `202` does not promise that nothing is stored.** The run acts on the cancel when it next checks
(django-ag-ui: within about ten seconds) and then stores nothing, so a previous answer stays. A run that
completes before that still stores its answer. `GET` the answer to learn how it ended.

django-ag-ui 0.151.0 and later end the stream of a run that was cancelled, or that passed its run timeout, with
`RUN_FINISHED` carrying `"outcome": {"type": "cancelled"}`, on the `POST`'s own stream and on `events/`
(recorded in `tests/fixtures/cancelled_outcome_answer.json`). The element fails the answer once that response has
closed, whether or not it asked for the cancel.

A server may instead end a cancelled run's stream with a plain `RUN_FINISHED`, as django-ag-ui 0.150.0 does. So when
the element follows a run after asking for a cancel, and the stream ends that way, it shows the text as the answer only
if the `GET` sent once the stream has closed gives that run's `run_id`, and fails otherwise.

The request names an answer and not a run, so it stops whichever run is writing that answer when it arrives. Record the
cancel before answering: the element holds its next `POST` for the same answer until this one is answered, or has gone
60 seconds without an answer, so that a late cancel does not end the newer run.

## The answer body

| Key | Type | Required | Meaning |
| --- | --- | --- | --- |
| `thread_id` | string | yes | The run's thread; a body without a `done` text must name it, or the element fails. |
| `status` | `"done"` or `"running"` | yes | `done` shows `text`; `running` follows the run. |
| `text` | string | when `done` | The answer, Markdown; a running body's is not read. |
| `can_regenerate` | boolean | no | `false` hides the regenerate control; absent reads as `true`. |
| `generated_at` | ISO 8601 string or `null` | no | When the stored answer was written; the host API's `generatedAt`. |
| `degraded` | boolean | no | The answer was written with a tool failing; the host API's `degraded`. |
| `run_id` | string or `null` | no | The run that wrote the answer; the host API's `runId`, `null` when absent. |
| `message_id` | string or `null` | no | The assistant message that holds the answer; the host API's `messageId`, `null` when absent. |

A stored answer, as recorded:

```json
{
  "thread_id": "ans-694f3a3e8d615963eeccb1217e7f29137dd24f70",
  "status": "done",
  "text": "**Event 42** was *created* by the importer.",
  "generated_at": "2026-12-02T16:07:51.413646+00:00",
  "degraded": false,
  "can_regenerate": true
}
```

One being written:

```json
{
  "thread_id": "ans-694f3a3e8d615963eeccb1217e7f29137dd24f70",
  "status": "running",
  "text": "",
  "generated_at": null,
  "degraded": false,
  "can_regenerate": true
}
```

A shared answer, one written once for every reader, says `"can_regenerate": false`, and its
regenerate answers `403`.

## Busy and errors

A `POST` while the answer is being written answers `409` with the run to follow:

```json
{
  "error": "the answer is being generated",
  "thread_id": "ans-694f3a3e8d615963eeccb1217e7f29137dd24f70"
}
```

Every other refusal is `{"error": "..."}` alone: `404 {"error": "no such answer"}`,
`403 {"error": "regenerate is not allowed"}`.

## What a server may add

| Key or behaviour | Read by |
| --- | --- |
| `run_id`, `message_id` | the element's host API (`runId`, `messageId`); django-ag-ui sends them from 0.102.0; an older server leaves them out |
| `answers/<skill>/cancel/` | the element under `data-cancel-on-stop`; django-ag-ui serves it from 0.141.0 on a mount with `detach=True` |
| `"outcome": {"type": "cancelled"}` on `RUN_FINISHED` | the element, which fails the answer; django-ag-ui sends it from 0.151.0 |
| a live `events/` stream that holds the connection while the run writes | the element reads it to its end either way |
