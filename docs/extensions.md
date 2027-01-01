# Wire extensions

Everything the component reads or sends beyond core AG-UI, in one place. A server that
speaks plain AG-UI works; a server that implements these (django-ag-ui does: see its [profile](contract/django-ag-ui-profile.md)) gets the
richer UI. Each row cites the `src/` file that owns it. A guard test
(`tests/extensions_doc.test.ts`) fails when `src/` names an `ag_ui.*` extension this page
omits.

## Why metadata, not message keys

The real `@ag-ui/client` `HttpAgent` strips every key a message schema does not declare
from the outgoing `RunAgentInput`. A tool outcome or an attachment ref written at the top
level of a message never reaches the server. `metadata` is declared open, so these ride
there ([`src/core/agui_client.ts`](https://github.com/Artui/agents-web-components/blob/main/src/core/agui_client.ts)
`withTopLevelKeysInMetadata`). A conversation stored by an earlier release has them at the
top level; the reader falls back to that when the metadata has none.

## CUSTOM event names

A `CUSTOM` event's `name` is matched exactly. Every name below still reaches the host page
as the `ag-ui-custom` DOM event, except `ag_ui.invalidate` and `ag_ui.subagent`, which the
element consumes.

| Name | Value | Direction | Producer | Source | Described in |
| --- | --- | --- | --- | --- | --- |
| `ag_ui.invalidate` | `{ keys: string[], reason?: string }` | server to client | any tool or hook; django-ag-ui | `src/constants.ts` (`INVALIDATE_CUSTOM_NAME`), `src/core/run_handlers.ts` | [Public API surface](api.md) |
| `ag_ui.subagent` | `{ delegationId, agent, phase, status, tool, task }` | server to client | django-ag-ui sub-agents and task control | `src/constants.ts` (`SUBAGENT_CUSTOM_NAME`), `src/ui/progress/subagent_update.ts` | [Delegated sub-agents](tool-calls.md#delegated-sub-agents) |
| `ag_ui.skills_changed` | `{ name }` | server to client | django-ag-ui `SKILLS_CHANGED_EVENT_NAME` | `src/constants.ts` (`SKILLS_CHANGED_CUSTOM_NAME`), `src/skills/ag_ui_skills.ts` | [Skills](skills.md) |
| `ag_ui.connectors_changed` | `{ id, name }` | server to client | django-ag-ui `CONNECTORS_CHANGED_EVENT_NAME` | `src/constants.ts` (`CONNECTORS_CHANGED_CUSTOM_NAME`), `src/connectors/ag_ui_connectors.ts` | [Connectors](connectors.md) |
| `ag_ui.connectors_need_connect` | `{ connectors: [{ id, name, host, editable, sharedCredential }] }` | server to client | django-ag-ui `CONNECTORS_NEED_CONNECT_EVENT_NAME` | `src/constants.ts` (`CONNECTORS_NEED_CONNECT_CUSTOM_NAME`), `src/connectors/connect_row.ts` | [Connectors](connectors.md) |
| `ag_ui.guides_offered` | `{ names: string[] }` | server to client | django-ag-ui, once per run before its first text | `src/constants.ts` (`GUIDES_OFFERED_CUSTOM_NAME`), `src/core/run_handlers.ts` | [Skills](skills.md) |
| `ag_ui.connector_authorized` | `{ type, id, ok }` | popup to opener | django-ag-ui connector callback page | `src/constants.ts` (`CONNECTOR_AUTHORIZED_MESSAGE`), `src/connectors/connectors_view.ts` | [Connectors](connectors.md) |

`ag_ui.connector_authorized` is **not** a `CUSTOM` event: it is a `window.postMessage` the
callback page sends to the window that opened it, accepted only from the popup the panel
opened and only on the origin of its connectors URL.

## Message metadata keys

Read from `message.metadata` (or the event's `metadata`) by the component.

| Key | On | Value | Direction | Source |
| --- | --- | --- | --- | --- |
| `outcome` | tool message | a tool outcome string (`TOOL_OUTCOME`) | both | `src/core/agui_client.ts`, `src/core/utils.ts` |
| `attachments` | user message | `[{ id, name, mime, size, url? }]` | client to server | `src/core/agui_client.ts`, `src/core/attachment.ts` |
| `mentions` | user message | `[{ id, kind, label, text }]`, [the mentions contract](contract/mentions.md#the-reference-on-a-message) | client to server | `src/core/agui_client.ts`, `src/core/mention.ts` |
| `citations` | assistant text end | server citation list | server to client | `src/core/agui_client.ts`, `src/ui/history/conversation_history.ts` |
| `answered_by` | tool result | who answered the call | server to client | `src/core/agui_client.ts` |
| `model_id`, `model_fallback` | assistant message | the model that answered, and whether a fallback | server to client | `src/ui/transcript/answered_by_model.ts` |
| `connector` | tool call, interrupt | `{ id, name, host, editable }` | server to client | `src/ui/progress/connector_provenance.ts` |
| `origin`, `task` | assistant message | `task_output` / `task_question` (or `wake`) with `{ body, agentName, threadId, outcome }` | server to client | `src/ui/progress/child_session_message.ts` |
| `kind`, `destructive` | interrupt | `approval`, and whether to draw the destructive mark | server to client | `src/inbox/ag_ui_inbox.ts` |
| `x-confirm` | interrupt | confirmation prompt text | server to client | `src/tools/confirm_phrase.ts` |

## RunAgentInput.forwardedProps keys

Keys of the run's `forwardedProps`, a WC contract that django-ag-ui implements.

| Key | Value | When | Source | Described in |
| --- | --- | --- | --- | --- |
| `detach` | `true` | the run should outlive its connection (`data-detach-runs`, or an inbox answer) | `src/core/agui_client.ts`, `src/inbox/ag_ui_inbox.ts` | [Runs that outlive their connection](concepts.md#runs-that-outlive-their-connection) |
| `a2uiAction` | `{ userAction }` | an action a live A2UI surface sends | `src/a2ui/action_request.ts` | [A2UI surfaces](server-pushed-ui.md#a2ui-surfaces) |

## RunAgentInput.context entries

Every round sends these as `{ description, value }` entries (the value a JSON string).

| `description` | Value | When | Source |
| --- | --- | --- | --- |
| `page_map` | the host's page map (`pageMapFrom`) | when a page-map provider is set; withheld with the place | `src/tools/page_map.ts`, `src/constants.ts` (`PAGE_MAP_CONTEXT`) |
| `place` | `{ label, detail?, href?, route_id? }` | when a place is shown and not excluded | `src/ui/place/place_chip.ts`, `src/constants.ts` (`PLACE_CONTEXT`) |
| `widget` | `{ id, title, include }` (`include` is `widget`, `data` or `both`), never the widget's data | while `chatAbout()` has set a widget and its chip is shown; not withheld with the place | `src/ui/place/reference_chip.ts`, `src/constants.ts` (`WIDGET_CONTEXT`) |

## Tool schema keys

Keys of a tool's JSON Schema (all at the root but `x-hidden`), a WC contract that django-ag-ui implements
(`src/constants.ts`).

| Key | Meaning |
| --- | --- |
| `x-destructive` | gate the call behind the confirmation card |
| `x-confirm` | the confirmation prompt, instead of the generic one |
| `x-summary` | a short label for the card |
| `x-summary-template` | a label with `{name}` placeholders filled from the arguments |
| `x-navigates` | the handler reloads the page; checkpoint and resume after |
| `x-hidden` | on an argument property, or on one nested in it under `properties` or `items`: a readable view leaves it out, and a card that asks says how many it does (`src/tools/parse_argument_displays.ts`) |
