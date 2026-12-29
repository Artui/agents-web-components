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
`src/answer/ag_ui_answer.ts` (its `#load`, `#post`, `#settle` and `#follow`).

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

A `400` (no `subject`) and a `404` (unknown skill or subject, or a subject the caller may not
read) are `{"error": "..."}`. The streams are AG-UI event streams; the element reads `RUN_STARTED`'s `threadId` and `runId`
and the assistant's `TEXT_MESSAGE_*` text, and the answer is whole at `RUN_FINISHED`; a `RUN_ERROR` or a stream
cut short fails it.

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
| a live `events/` stream that holds the connection while the run writes | the element reads it to its end either way |
