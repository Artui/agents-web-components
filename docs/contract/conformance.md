# The conformance kit

`agui-conformance` is a command in this package that checks a server against the contract of
the release it installed. It takes the server's URLs under the element's own attribute names,
sends each configured surface's requests, validates every answer against this release's
[schemas](index.md#schemas) and the run's stream against AG-UI's own, and reports each surface
and the [level](index.md#levels) reached. It needs Node 22 or later and nothing else: the
validator is built into the command.

```sh
npx -p @artooi/agents-web-components agui-conformance \
  --endpoint https://example.test/agent/ \
  --data-threads-url https://example.test/agent/threads/ \
  --data-runs-url https://example.test/agent/runs/ \
  --data-capabilities-url https://example.test/agent/capabilities/
```

## Options

Each surface's URL is given under its gate attribute, as on the element: `--endpoint`,
`--data-threads-url`, `--data-runs-url`, `--data-attachments-url`, `--data-transcribe-url`,
`--data-tools-url`, `--data-skills-url`, `--data-skill-editor-url`, `--data-routines-url`,
`--data-connectors-url`, `--data-capabilities-url`, `--data-agents-url`, `--data-inbox-url`,
`--data-widgets-url`, `--data-mentions-url`, `--data-named-agents-url` (the
[named agents](named-agents.md), which no element reads yet), and
the kit's own two: `--data-mcp-apps-url` (the `url` handed to `registerMcpApps`) and `--src` (an
`<ag-ui-answer src>`). A surface given no URL reads `unconfigured` and is not sent anything.
`thread-runs` is reached through `--data-threads-url`, as the chat reaches it.

| Option | What it does |
| --- | --- |
| `--config FILE` | A JSON object of the same keys, so the element's attributes can be copied; a flag given as well wins. |
| `--header "Name: value"` | Sent on every request; repeatable. A `csrftoken` cookie in a `Cookie` header is echoed as `X-CSRFToken` on every write, as the chat does. |
| `--param name=value` | A value for a route's `{name}` placeholder (below); repeatable. |
| `--no-run` | Skip the run POST: no model call. Level 0 then reads `untested`, so no level is reached. |
| `--writes` | Also send the routes that write. Off by default. |
| `--level N` | Exit 1 unless level N is reached. |
| `--json` | Print the report as JSON rather than text. |

The exit code is 0 when the server conforms (and reaches `--level`), 1 on any failure or a level
not reached, and 2 on a usage error.

## What it sends

In order: the capabilities document, then one run POST at `endpoint` (a fresh `threadId`, one user
message), then each configured surface's routes, in the route map's order. The run's `RUN_STARTED` names the thread and run
that later routes use for `{thread}` and `{run}`. Every other placeholder is captured from an
earlier answer (`{attachment}`, and `{skill}`, `{routine}` or `{agent}` from what the kit created) or taken
from `--param`: `{task}` and `{question}` for the task controls, `{answer}` and `{subject}` for
answers, `{message}` and `{widget}` for [widgets](widgets.md#the-conformance-kit), `{trigger}` for [mentions](mentions.md#the-conformance-kit) (taken from the trigger list unless given), `{scope}` for the [move of a skill](skill-editor.md#scopes) (a scope the disabled skill's `scopes` offers, never `--param`), `{delegation}` for the [delegation stop](thread-runs.md#stopping-a-delegation), `{server}` and `{uri}` for the MCP Apps bridge. `{uuid}` is neither: it is a fresh UUID at
each use (the `runId` and message `id` of a resume or fork), and a `--param uuid=` is not read. The
fork's `threadId` is a fresh UUID too, one the kit keeps to delete the thread afterwards, never a thread id the fork's stream names. A
route with a placeholder nobody filled reads `skipped`, naming it.

By default the kit sends only reads and the one run, which is a real model call on the server. A
route that writes runs only under `--writes`.

### What `--writes` changes on the server

`--writes` writes only to what the kit itself created. The run it started is resumed and forked,
each an AG-UI run input with a fresh `runId` and one user turn, so each is another model call, and
each answer is checked as the run's stream is. The resume is posted on the run's own thread. The
fork is posted on a thread id the server has not seen, which the fork creates, and then posted
again on the run's own thread, which the server holds: that second request must be answered `409`
and is reported as `../fork/{run}/ (held thread)`. A 2xx is not a failure, since a server
that allows it still serves the chat, but the result reads `skipped` with a warning that the server
forked into a thread it already holds. That server ran the model once more and added a turn to
the kit's own thread, which the next steps then rename and delete. Any other status fails. The
second request is sent only when the first fork passed. The thread has its run cancelled,
is renamed, marked read, and deleted after the resume and fork, and the thread the fork created is
deleted after it, from the same [threads surface](threads.md), with a warning on that delete when
it fails. Without a configured threads surface the forked thread stays on the server. A write the chat sends without a
body (`read/`, the thread's `cancel/`, `DELETE`) is sent without one. Without
a run (`--no-run`, or a run whose stream named no thread) every write to a `{thread}` or `{run}`
reads `skipped`: a thread read from the list, or given with `--param`, is never written to. So is
a run whose `RUN_STARTED` names a thread other than the `threadId` the kit posted: the kit owns the
thread only when the server echoes the id it asked for, so a server that answers on a thread of its
own (a standing one, say) is read but never cancelled, renamed, marked read, resumed, forked or
deleted. It owns the run only when `RUN_STARTED` also names the `runId` the kit posted, so a stream
that echoes the thread but names a standing run is never resumed or forked, though the thread's own
writes go ahead. Each such write reads `skipped`, and its reason names both ids: the thread (or run)
the kit posted and the one its stream named. A fork that reads `skipped` creates no thread, so
the kit deletes none for it, and the held-thread request after it reads `skipped` too. A
skill, routine or named agent named with `--param` is not written either.

A [widget](widgets.md#the-conformance-kit) is saved from the kit's own run thread and deleted at
the end of the walk, so it stays behind only when the delete itself fails or the save's answer
does not match the schema; a widget named with `--param widget=` is read without `--writes`, and with it the
walk writes to the widget it saved, never to that one.

Some of what it creates stays behind, because no route deletes it:

- **One skill per run of the command**, left disabled. It is named `agui-conformance-` and eight
  hex digits, fresh each time. Where the answer to disabling it says it is off and
  lists `scopes`, the kit then moves it to the first of them that is not its own, so it can stay
  behind, still disabled, where others see it. Otherwise the move reads `skipped`.
- **One routine per run of the command**, left disabled, only on a server without the
  [delete route](routines.md#deleting) or while its firing is still running. The kit deletes the
  routine it created at the end of the walk: `404` or `405` reads the route as absent, and `409`
  passes with a warning.
- **One named agent per run of the command**, turned off, on a server whose list says `canCreate`, and the
  account it acts as, where the server makes one. It is named `agui-conformance` and may use no tool unasked.
  It stays as the server created it when the answer to the create does not match the schema, since the kit then
  does not know its id, or when it holds an id the list already held. A create answered with the `409` of
  `needs_steward` makes none.
- **One attachment**, uploaded as a small text file, unless the server refuses its type (below).
- **One forked thread**, when the threads surface is not configured or the delete of it fails.
- **A real firing of that routine.** The routine's "run now" route starts it, as the button in the
  editor does, so the server runs its agent once.

Point `--writes` at a server whose data can take that, never at a production account.

### Requests it expects to be refused

With `--writes` the [named agents](named-agents.md#the-conformance-kit) surface is also sent requests the contract
refuses, each about the agent the kit created or an id no agent has. Each is a result of its own, under the
route's path and a label, such as `{agent}/ (enabled and limits)`, and passes on the refusal the contract asks for:
its status, and a body that matches the schema.

## Reading the report

Each route reads one of:

- `pass`: the status is one the route accepts, and the body validates against its `$defs`.
- `fail`: a status the route does not accept, a body that is not JSON, or a body that does not
  validate. The report names the schema pointer (`threads.schema.json#/$defs/row`) and each error.
- `absent`: a 404 or 405 from a route the contract lets a server leave out, and also a 400 from the list with
  [read-only skills](skill-editor.md#skills-the-caller-may-only-read).
- `skipped`: not sent, with the reason (a write without `--writes`, a placeholder with no value),
  or sent and answered where the contract asks for a different status and the server is not failed
  for it, which carries a warning (a fork into a thread the server already holds).

The attachments upload is a `text/plain` file, and a server's allowlist may not include that type
(the [attachments](attachments.md#refusals) contract lists a type outside it among the refusals,
answered `415`). A `415` carrying the contract's `{"error"}` body reads `skipped`, with a reason
naming the type the kit sent, and does not fail the server: no attachment was checked, so the
surface cannot pass on it and level 3 is not reached on that upload. Any other status, or a `415`
without that body, fails as before.

A list that validated zero rows is a warning: it passed without checking a row.

A surface passes when no route fails and at least one passes. The level reached is the highest N
whose every surface, and every surface below it, passes (a surface given no URL does not). Every
surface is still reported, so a server that stops at level 1 still shows its attachments passing.
`agents`, `inbox`, `answers`, `widgets`, `mentions` and `named-agents` carry no level.

With the defaults, a server that serves every surface reports level 2. Level 3 needs `--writes`:
`attachments` and `transcribe` have only routes that write, so without it they read `skipped`.
Level 4 also needs `--param server=... --param uri=...`, the MCP server and the `ui://` resource
whose read the `mcp-apps` route answers.

The capabilities document is checked against what was probed: a surface it declares that fails is
an error, a surface it declares that was given no URL is a warning, and a configured surface it
leaves out is a warning, since a chat reading the document would not use it. `mcp-apps` is the
exception: the chat reaches it through `registerMcpApps` whatever the document declares, so leaving
it out warns of nothing. A `contractVersion`
below this release's is a warning, as it is in the chat.

## The route map

Which method and path answers which `$defs` is in
[`surfaces.json`](surfaces.json), shipped beside the schemas: per surface its level, gate
attribute, schema and routes, each with its `method`, `path` (relative to the gate's URL), `def`,
whether it `writes`, and the body it sends (`{uuid}` in it is a fresh UUID). The fork's body names
`{thread}`, the held thread it is sent to second; the kit's first fork replaces that `threadId`
with a fresh UUID of its own. Its test pins each
route and body to the request the component sends (the routes no element
sends yet, the list of one scope of `widgets`, the list of `skill-editor` with
[read-only skills](skill-editor.md#skills-the-caller-may-only-read) and all of `named-agents`, are held to their schema instead), and `scripts/check-contract` hashes it with
the schemas, so a newly required route raises the [contract version](index.md#version) as a
schema change does.

## From a server's own tests

The same checks are a library, for a test suite running in Node:

```js
import { probe, validateBody } from "@artooi/agents-web-components/conformance";

const row = validateBody("threads.schema.json", "row", body);
// { ok, pointer: "threads.schema.json#/$defs/row", errors: [...] }

const report = await probe({ urls: { "data-threads-url": `${base}/agent/threads/` } });
// { ok, level, surfaces, warnings, errors }, as the command's --json prints it
```

`probe` takes the command's options as `{ urls, headers, params, run, writes }`, and a `fetch` of
your own, such as one bound to an in-process test client.
