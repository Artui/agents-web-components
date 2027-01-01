# The django-ag-ui profile

[django-ag-ui](https://artui.github.io/django-ag-ui/) is one server that conforms to the WC's
contract; it does not define it. This page records what it sets for a WC host, so the other pages
can say "a conforming server" and link here. Another conforming server (go-services is one) keeps
its own profile in its own docs and links back.

## What it sets for a host

| Concern | django-ag-ui | What the host does |
| --- | --- | --- |
| CSRF header | `X-CSRFToken` | The chat's `headers` or `getHeaders()` carry it. A standalone editor sends it from `data-csrf-token` or the cookie `data-csrf-cookie` names, under the header `data-csrf-header` names (default `X-CSRFToken`). |
| CSRF cookie | `csrftoken` | Read the cookie and send its value in the header. |
| When CSRF is checked | Off on the run endpoint unless `csrf_exempt=False`; always on for the skill and routines editors unless `csrf_exempt=True` | Send the header on every write when the server enforces it. |
| Auth | Django's `request.user`: a session cookie, or a header (Bearer, API key) read by its `get_user` hook; a refusal is the server's own `401` or `403` | Set `credentials` for a cross-origin cookie, and `headers` or `getHeaders()` for a token; see [Authenticating requests](../authentication.md). |
| Item routes | A trailing slash, `<base><id>/`; Django does not redirect a `PUT` to add one | The WC sends the slash. |
| Ids in the URL | `identifier_too_long` as a `400 {"error", "code"}` for an over-long thread or run id | `RUN_ERROR` codes read the same way; see [Core concepts](../concepts.md). |

## Route mounts

One `AGUIServer.urls` mounted at a prefix serves these beside the run endpoint. Each is a
[surface](capabilities.md) of the contract.

| Mount | Attribute that points at it |
| --- | --- |
| `threads/`, `threads/<id>/`, `threads/<id>/read/`, `threads/<id>/children/` | `data-threads-url`; [the threads contract](threads.md) |
| `threads/<id>/events/`, `threads/<id>/cancel/`, `threads/<id>/tasks/` | read from the threads URL, with a run store; [the thread-runs contract](thread-runs.md) |
| `runs/`, `resume/<run_id>/`, `fork/<run_id>/` | `data-runs-url`, with a step store; [the runs contract](runs.md) |
| `tools/` | `data-tools-url` |
| `skills/`, `skills/editor/` | `data-skills-url`, `data-skill-editor-url` |
| `routines/` | `data-routines-url` |
| `attachments/`, `transcribe/` | `data-attachments-url`, `data-transcribe-url` |
| `connectors/`, `connectors/available/`, `connectors/<id>/authorize/`, `.../callback/` | `data-connectors-url` |
| the agents directory | `data-agents-url`, `data-inbox-url` |
| an answers mount | `src` of [`<ag-ui-answer>`](../answer.md); [the answers contract](answers.md) |

With a run store, the mount serves `events/`, `cancel/` and `tasks/` beside each thread even
when it serves no threads view; `read/` comes only with both the threads view and a conversation
store. `runs/`, `resume/` and `fork/` come only with a step store.

## Extras it sends

What a conforming server may ignore and django-ag-ui sends: `run_id` on a waiting thread row (so
an inbox row can be answered in place), `guides_offered` and `stopped` on a thread, the `ag_ui.*` custom events
listed in [Wire extensions](../extensions.md), `metadata.citations`, `metadata.connector`,
`metadata.answered_by`, and an agent entry's `capabilities`. Its tool catalog and activity stamps
carry the `x-*` keys the WC defines.

## Versions

The django-ag-ui release that first serves each surface or extra the WC reads. A neutral page
says what a server must serve; this is where the release lives.

| What the WC reads | django-ag-ui |
| --- | --- |
| Attachments under `metadata.attachments`, not only the top level; the 0.x client | 0.63.0 |
| `answered_by` stamped on a result | 0.81.0 |
| Detached runs, `threads/<id>/events/`, queued mounts (`firing_queue=`), run timeout | 0.82.0 |
| Stored skills (`skill_editor=True`) | 0.83.0 |
| Thread `status` with a run store | 0.84.0 |
| Routines (`routines/`); child sessions, the breadcrumb | 0.86.0 |
| The agents directory | 0.87.0 |
| A parked run's `run_id`, `step_store`; an agent entry's `capabilities` | 0.88.0, 0.88.1 |
| Threads view | 0.89.0 |
| Task control; `metadata.citations` | 0.90.0 |
| Task-control routes, step text, skill-policy `scope`, model fallback metadata | 0.91.0 |
| Connectors, `metadata.connector` | 0.93.0 |
| `connectors/available/`, non-editable connectors | 0.94.0 |
| The answers mount | 0.95.0 |
| Connector MCP App views | 0.96.0 |
| `appTools` | 0.98.0 |
| `ag_ui.connectors_need_connect` | 0.99.0 |
| `ag_ui.guides_offered`, `guides_offered` on a thread | 0.100.0 |
| `run_id` and `message_id` on a stored answer | 0.102.0 |
| A tools catalog entry's `result`, from django-spec-agents 0.41.0 | 0.103.0 |
| A skill's `scopes`, its move between scopes, `createScopes` | 0.129.0 |
| The whole run on every event stream of `threads/<id>/events/`, whatever `after` says; an older release starts after `after` | 0.131.0 |
| `answers/<skill>/cancel/` ([Cancel](answers.md#cancel)), on an answers mount with `detach=True` | 0.141.0 |
| `stopped` and `results` in a thread's `PATCH`, and `stopped` on the thread ([a run that met the round limit](threads.md#a-run-that-met-the-round-limit)); an older release answers `400` | 0.145.0 |

## Where its own docs are

- [Configuration](https://artui.github.io/django-ag-ui/configuration/): auth, CSRF, mounts.
- [Connectors](https://artui.github.io/django-ag-ui/connectors/), [Answers](https://artui.github.io/django-ag-ui/answers/), [Compaction](https://artui.github.io/django-ag-ui/compaction/), [Charts](https://artui.github.io/django-ag-ui/charts/#putting-a-pushed-chart-back-on-reload).
