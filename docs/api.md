# Public API surface

Everything below is re-exported from the package root ([`src/index.ts`](https://github.com/Artui/agents-web-components/blob/main/src/index.ts)), except
`AgUiChat` and `defineChat`, which are the `./chat` entry. The vendored build splits the same
way: `agents-web-components.bundle.js` ([`src/bundle.ts`](https://github.com/Artui/agents-web-components/blob/main/src/bundle.ts)) carries the `./chat` entry alone,
and `agents-web-components.root.bundle.js` ([`src/bundle_root.ts`](https://github.com/Artui/agents-web-components/blob/main/src/bundle_root.ts)) everything below
([the vendored file set](install.md#the-vendored-file-set)). Internal modules import from leaf
paths.

## Element & registration

| Export | Kind | Summary |
| --- | --- | --- |
| `AgUiChat` | class | The `<ag-ui-chat>` Custom Element (`./chat`). |
| `defineChat()` | function | Register the element (`./chat`); a no-op if it is already registered, and throws if another class holds the tag. |
| `MessageRole` | type | Role of a rendered chat message. |
| `SubmitDetail` | type | `detail` shape of the submit event. |
| `ThreadDetail` | type | `detail` shape of the `ag-ui-thread` event (`{ threadId, previousThreadId, reason }`). |
| `OpenThreadDetail` | type | `detail` shape of the `ag-ui-open-thread` event (`{ agentId, threadId }`). |
| `ToggleDetail` | type | `detail` shape of the `ag-ui-toggle` event (`{ collapsed }`). |
| `MaximizeDetail` | type | `detail` shape of the `ag-ui-maximize` event (`{ maximized }`). |
| `SheetDetentDetail` | type | `detail` shape of the `ag-ui-sheet-detent` event (`{ detent }`). |
| `BarHeightDetail` | type | `detail` shape of the `ag-ui-bar-height` event (`{ height }`). |
| `DockWidthDetail` | type | `detail` shape of the `ag-ui-dock-width` event (`{ width, side }`). |
| `ThreadTitleDetail` | type | `detail` shape of the `ag-ui-thread-title` event (`{ threadId, title }`). |
| `UnreadDetail` | type | `detail` shape of the `ag-ui-unread` event (`{ unread, threadIds }`). |
| `WelcomeDetail` | type | `detail` shape of the `ag-ui-welcome` event, and of `chat.welcomeShown` (`{ form, newcomer }`). |
| `ThreadsChangeDetail` | type | `detail` shape of the `ag-ui-threads-change` event (`{ threads }`). |
| `OpenEditorDetail` | type | `detail` shape of the `ag-ui-open-editor` event (`{ editor, fromConversation, connectorId? }`). |
| `CapabilitiesErrorDetail` | type | `detail` shape of the `ag-ui-capabilities-error` event (`{ url, status }`). |
| `RoutinesChangeDetail` | type | `detail` shape of the `ag-ui-routines-change` event (`{ id, change }`). |
| `RoutinesChange` | type | What was done to a routine: `created`, `edited`, `paused`, `resumed` or `deleted`. |
| `NamedAgentsListDetail` | type | `detail` shape of the `ag-ui-named-agents-list` event (`{ agents }`). |
| `NamedAgentsChangeDetail` | type | `detail` shape of the `ag-ui-named-agents-change` event (`{ id, change, agent }`). |
| `NamedAgentsChange` | type | What was done to a named agent: `created`, `edited`, `enabled`, `disabled` or `limited`. |
| `NamedAgentAskDetail` | type | `detail` shape of the `ag-ui-named-agent-ask` event (`{ agent }`). |
| `NamedAgent` | type | One [named agent](named-agents.md) as the server lists it, every key of its own kept as sent. |
| `NamedAgentLimits` | type | What it may spend (`{ runUsd, dayUsd }`): US dollars as text, or `null` for no limit. |
| `SkillsChangeDetail` | type | `detail` shape of the `ag-ui-skills-change` event (`{ id, change }`). |
| `SkillsChange` | type | What was done to a stored skill: `created`, `edited`, `enabled`, `disabled`, `shared` or `unshared`. |
| `SkillCopyDetail` | type | `detail` shape of the `ag-ui-skill-copy` event (`{ id, draft }`). |
| `SkillCopyDraft` | type | What a new-skill form opens with after Copy as my own (`{ name, description, body, userInvocable, modelInvocable }`); a listener may change it. |
| `AgUiAgents` | class | The headless `<ag-ui-agents>` provider: the agents directory, the inbox, and the chat it mounts on an entry. See [Several agents under one provider](agents.md#several-agents-under-one-provider). |
| `defineAgents()` | function | Register `<ag-ui-agents>`; a no-op if it is already registered, and throws if another class holds the tag. |
| `AgentEntry` | type | One directory entry: `id`, `name`, `description`, `endpoint` and one URL per route, `null` where the mount serves none (`routines_url`, `capabilities_url`, `connectors_url`, `widgets_url`, `mentions_url` and `named_agents_url` may be absent from an older server), and `capabilities`, optional: what the mount declares of AG-UI's `AgentCapabilities`. |
| `CapabilitiesDocument` | type | What `getCapabilities()` on `<ag-ui-chat>` resolves: AG-UI's `AgentCapabilities` plus `contractVersion`, `surfaces` and the optional `maxContextChars`, every other key as served. See [A lone chat's capabilities document](agents.md#a-lone-chats-capabilities-document). |
| `InboxRow` | type | An inbox row: a `ThreadMeta` plus `agentId`. |
| `InboxServerRow` | type | An inbox row as the server lists it: a thread row plus `agent_id`. |
| `InboxTransport` | type | How the inbox is watched: `poll` or `stream`. |
| `InboxState` | type | Whether the provider's inbox was read: `off` (no `data-inbox-url`), `loading`, `read` or `failed`. |
| `AgentsChat` | type | The part of `<ag-ui-chat>` the provider drives. |
| `AgentsChangeDetail` | type | `detail` shape of the `ag-ui-agents-change` event (`{ agents }`). |
| `AgentsErrorDetail` | type | `detail` shape of the `ag-ui-agents-error` event (`{ during, status }`). |
| `InboxChangeDetail` | type | `detail` shape of the `ag-ui-inbox-change` event (`{ threads }`). |
| `AgentChangeDetail` | type | `detail` shape of the `ag-ui-agent-change` event (`{ agent }`). |
| `AttachmentsDetail` | type | `detail` shape of the `ag-ui-attachments` event (`{ attachments, pending }`). |
| `StateDetail` | type | `detail` shape of the `ag-ui-state` event (`{ state }`). |

## AG-UI client & agent

| Export | Kind | Summary |
| --- | --- | --- |
| `AgUiClient` | class | Orchestration layer over an AG-UI `AbstractAgent`. |
| `AgUiRunRequest` | type | What `run` takes, on the element and on `AgUiClient` (`{ forwardedProps, runId?, message? }`). |
| `AgUiClientConfig` / `AgUiClientHandlers` / `AgUiRunInputs` | type | Client config, lifecycle handlers, per-run input providers. The optional `AgUiClientHandlers.onRunStarted(runId)` hears each round's `RUN_STARTED`. The optional `onTakesUp()` says, before any request, that the interaction takes up a run that had started before it. It is called `onTakesUp(holder)` when a refused start is answered by joining the run that holds the thread, `holder` being that run's id. The optional `onToolCallStart(call)` hears a tool call as it starts, before its arguments; `onToolCall` follows once they are complete. |
| `AgUiToolCall` / `AgUiToolCallStart` / `ToolExecution` / `ExecuteTool` | type | Tool-call shape, the same without the arguments (`AgUiClientHandlers.onToolCallStart`), execution result, executor signature. |
| `AgUiMessageIds` | type | Which message `AgUiClientHandlers.onTextEnd` completed: its `messageId`, and the `runId` its `RUN_STARTED` named. |
| `ToolOutcome` | type | The `TOOL_OUTCOME` values as a union. |
| `toolStatusFromOutcome` | function | Map a wire outcome to the card status it settles into; anything absent or unrecognised is a success. |
| `ConnectionLostError` | class | Raised (→ `onError`) when a run's stream closes with no terminal AG-UI event. |
| `RunErrorInfo` | type | The second argument `AgUiClientHandlers.onError` gets for a `RUN_ERROR`, or for a non-2xx run POST whose JSON body carries a string `code`: that `code`. For such a body, the message is the body's `error` when it is a string. A stream closed without ending the run gives `code: "disconnected"` with `worded: true`: the message is already the chat's own words. |
| `createHttpAgent(options)` | function | Default agent factory (wraps `HttpAgent`). |
| `AgentFactory` / `HttpAgentOptions` | type | Factory signature and its options. |
| `ResolveInterrupts` | type | Resolver for server-side-tool approval interrupts (one decision per interrupt). |
| `InterruptResponse` | type | One interrupt's answer: `resolved` (with an optional payload) or `cancelled`. |

## Tools & flags

| Export | Kind | Summary |
| --- | --- | --- |
| `ClientToolRegistry` | class | Per-element tool registry. |
| `ClientTool` | type | A frontend tool declaration. |
| `isDestructive(parameters)` | function | Read the `x-destructive` flag. |
| `isNavigates(parameters)` | function | Read the `x-navigates` flag. |
| `createPageActionTools(enabled, resolveTarget)` | function | Build the opt-in `scroll_to` / `drag_and_drop` tools. |
| `PAGE_ACTIONS` | const | The page-action opt-in tokens (`scroll` / `drag`). |
| `createChatSurfaceTools(surface)` | function | Build the opt-in `read_chat_surface` / `move_chat` / `minimise_chat` / `restore_chat` tools, which let the agent move the panel it is speaking from. |
| `ChatSurface` | type | The narrow port those tools drive — `describeSurface` / `moveTo` / `setCollapsed`. The element satisfies it. |
| `ChatSurfaceReport` | type | What `describeSurface()` answers: placement, collapsed, collapseTo, collapsible, movable, draggable, fullBleed, and the panel's box against the viewport it sits in. |
| `ChatCorner` | type | `"top-left"` / `"top-right"` / `"bottom-left"` / `"bottom-right"` — the argument to `moveTo`. |
| `CHAT_CORNERS` | const | Those four, as a list. |
| `isChatCorner(value)` | function | Whether a string names one of them. |
| `ResolvePageTarget` | type | `(target) => HTMLElement \| null` — the page-target resolver. |
| `X_DESTRUCTIVE_KEY` / `X_NAVIGATES_KEY` | const | The JSON-Schema extension keys. |
| `parseToolCatalog(data)` | function | Parse a fetched `data-tools-url` catalog into a `Record<string, ToolCatalogEntry>` — whole entries, not bare summaries, so a caller can reach `description` too. Malformed input yields an empty map rather than throwing. |
| `ToolCatalogEntry` | type | One row of that catalog. |
| `ArgumentDisplays` | type | A catalog entry's `arguments` projection, read: argument name to its `ArgumentDisplay` (a `Map`). |
| `ArgumentDisplay` | type | How one argument reads: `{ title?, format?, choices?, hidden?, properties?, items? }`, the last two holding the displays of an object's fields and of a list's elements. |
| `ResultDisplay` | type | A catalog entry's `result`, read: `{ rows?, fields }`, the payload key a list's records sit under and field name to its `ResultField`. See [titled rows](tool-calls.md#a-list-result-drawn-as-titled-rows). |
| `ResultField` | type | How one result field reads: `{ role, kind? }` (`role` is `label`, `handle` or `content`). |
| `ArgumentChoice` | type | One choice of an enumerated argument: `{ const, title? }`. |
| `prettifyToolName(name)` | function | Last fallback of the tool-card label chain (`delete_record` reads as *Delete record*). |

## Host seams

| Export | Kind | Summary |
| --- | --- | --- |
| `createRouteTools(...)` | function | Build the built-in `route.*` tools. |
| `Route` / `RouteMap` | type | Navigable-route shapes. |
| `RouteWithParams` | type | A route resolved with `:param` path segments + leftover query params. |
| `createPageMapContext(...)` | function | Build the per-run `page_map` context entry. |
| `PageMap` | type | The compact page-surface shape. |
| `pageMapFrom(root?, options?)` | function | Read a page map from the live DOM, with no field values; opt in with `chat.getPageMap = () => pageMapFrom()`. |
| `PageMapFromOptions` / `PageMapKind` | type | Its options (per-kind `limits`) and the kinds it lists. |
| `pageAlertsFrom(root?)` | function | The shown `role="alert"` texts `pageMapFrom` lists under `alerts`, as `[{ text }]` and with no stamping, for a hand-built page map. |
| `PageAlert` | type | One of its entries: `{ text }`. |
| `resolvePageMapHandle(target)` | function | The default `resolvePageTarget`: `document.querySelector`, then, for a `[data-agent-handle="n"]` handle only, the open shadow roots. |
| `PAGE_MAP_HANDLE_ATTRIBUTE` / `PAGE_MAP_IGNORE_ATTRIBUTE` / `PAGE_MAP_LIMITS` | constant | `data-agent-handle`, `data-agent-ignore`, the default caps. |
| `Place` | type | Where the user is: what `getPlace` returns and the chip draws. |
| `WidgetReference` / `WidgetInclude` | type | The saved widget a conversation is about, `{id, title, include}`: what `chatAbout` takes and `ag-ui-chat-about` carries. `include` is `"widget"`, `"data"` or `"both"`. |
| `createPageStateTools(binding)` | function | Build `read_<name>` / `set_<name>` tools. |
| `PageState` | type | A page-state binding declaration. |
| `Skill` | type | A launchable prompt (chip / `/`-command). |
| `EditorSkill` | type | A stored skill as the skill editor endpoint serves it. |
| `EditorSkillDraft` | type | What the skill editor sends to create or replace one. |
| `RunStartedDetail` | type | `ag-ui-run-started` detail: the thread, and the `runId` the server gave the interaction's first run. |
| `RunFinishedDetail` / `ToolRun` | type | `ag-ui-run-finished` detail: the tools an interaction ran, which side ran them, how it ended, and the `runId` of its start, absent when it had none. |
| `MissedCallsDetail` | type | `ag-ui-missed-calls` detail: the thread, and the calls that ran on it that no `ag-ui-run-finished` lists, or that one listed before they had run. |
| `RunErrorDetail` | type | Why a run failed: `{ message, code?, status? }`, the `error` of a failed run-finished detail and what `formatRunError` is handed. |
| `CustomAgentDetail` | type | `ag-ui-custom` detail: an AG-UI `CUSTOM` event's `name` and `value`, verbatim. |
| `InvalidateDetail` | type | `ag-ui-invalidate` detail: the resource `keys` that moved, and the `reason`. |
| `FeedbackDetail` | type | `ag-ui-feedback` detail: the rated message's `messageId`, its `threadId`, the `runId` that streamed it (live only), its `content`, the `rating` and whether it was `withdrawn`. See [Storing a rating](messages.md#storing-a-rating). |
| `relativeTime` | function | The built-in locale-neutral timestamp formatter (`"5m ago"`), for a host building on it. |
| `RelativeTimeFormatter` | type | What `formatRelativeTime` takes: an epoch-ms timestamp in, row text out. |
| `AgentNameFormatter` | type | What `formatAgentName` takes: an agent id in, the name to show for it out; see [What an agent is called](tool-calls.md#what-an-agent-is-called). |
| `renderSuggestionChips` | function | Draw a `suggestions` activity as chips that send themselves; `null` when nothing survives. |
| `suggestionPrompts` | function | The usable prompts in a `suggestions` activity's content, bounded and trimmed. |
| `attachMessageActions` | function | Give a finished bubble its action row (copy, and feedback when a handler is passed). |
| `messageActionBar` | function | The empty action row for a bubble, created if it has none — the shared shell both callers use. |
| `MessageActionsOptions` | type | What `attachMessageActions` takes: `strings`, a `text` source, an optional `html` source for the rich clipboard flavour, an optional `onFeedback`. |
| `ActivityRenderer` | type | Draws one activity from its `content` and an `ActivityRenderContext`. Pure: it runs again on every restore. |
| `ActionMessage` | type | The finished answer `messageActions` is asked about: `{id, content}`. See [Your own buttons in the row](messages.md#your-own-buttons-in-the-row). |
| `FooterMessage` | type | The finished answer `renderMessageFooter` is handed: `id`, `content`, `metadata`, `restored`. |
| `MessageAction` | type | One host button for an answer's action row: `{id, label, icon?}`; `icon` is an SVG string, sanitised. |
| `MessageActionDetail` | type | `ag-ui-message-action` detail: `{id, messageId, threadId, content}`. |
| `LinkDetail` | type | `ag-ui-link` detail: `{href, messageId}`, the clicked link's resolved target and the answer it is in (`null` when it has no id, and in a surface or a widget). See [Links in an answer](messages.md#links-in-an-answer). |
| `MessageActionsProvider` | type | The host's buttons for one finished answer (`AgUiChat.messageActions`), after the built-in ones. Pure: it runs again on every restore. |
| `MessageFooterRenderer` | type | Draws the footer under one finished answer (`AgUiChat.renderMessageFooter`), or `null` for none. Pure: it runs again on every restore. |
| `ActivityRenderContext` | type | What a renderer is told besides the content (`{ messageId, previous, live }`): the node it drew last for that id, and whether the draw is live. |
| `ActivityRegistration` | type | What `registerActivityRenderer` takes: `type`, `render`, an optional `removedNotice`, an optional `dispose(node)` called once for each node the component takes out of the transcript (never for one returned again as `previous`), and `connectorViews`, which lets the renderer draw a connector's MCP Apps view (a `connector-<id>` view the server stamped). `registerMcpApps` sets it only with a `sandboxProxyUrl`; a custom renderer that sets it is held to no proxy, so it must never frame such a view `srcdoc`. |

## Durability

| Export | Kind | Summary |
| --- | --- | --- |
| `SessionStorageStore` | class | Default per-tab conversation store. |
| `MemoryStore` | class | Conversation store held in page memory: writes nothing to `sessionStorage` or `localStorage`; `clear()` with no argument empties it. |
| `RemoteConversationStore` | class | Server-backed store over a `data-threads-url` endpoint; its read-only `local` is the store holding the thread pointer and checkpoints. |
| `ClientConversationStore` | type | The persistence seam. |
| `PollWait` | type | The last argument of `new RemoteConversationStore()`, `(run: () => void) => () => void`: calls `run` when the next poll is due, and returns what cancels the wait; see [Durability](durability.md#who-the-stored-conversation-belongs-to-user-key). |
| `ThreadTab` | type | One open thread in `tabs` (`{ threadId, title }`). |
| `TabsDetail` | type | `ag-ui-tabs` event detail (`{ tabs, reason }`). |
| `ThreadMeta` | type | A thread-drawer row (`{ threadId, title, updatedAt, preview, unread?, status?, reason?, interrupts?, parent?, routine? }`, `routine` `{ id, name }` on a thread a routine started); see [Thread status](threads.md#thread-status), [Child sessions](tool-calls.md#child-sessions) and [Routines](skills.md#routines). |
| `ThreadParent` | type | A child thread's parent, as `ThreadMeta.parent` names it (`{ threadId, scope }`, `scope` `null` in an unscoped store). |
| `ThreadRefusal` | type | Why a store did not keep a rename or a delete, as its `changeRefused` answers (`{ reason }`, `null` without one); see [A list that could not be read](durability.md#a-list-that-could-not-be-read). |
| `ThreadRoutine` | type | The routine that started a thread, as `ThreadMeta.routine` names it (`{ id, name }`). |
| `ThreadStatus` | type | A thread's run status as the server lists it: `idle`, `running`, `waiting` or `failed`. |
| `ThreadsTransport` | type | How `watchThreads` follows the list: `poll` or `stream`. |
| `NavigationCheckpoint` | type | The pre-reload checkpoint marker. |
| `ContinueRecord` | type | What a run left that offers Continue, for a reload: `{ ending, turn, results }`, `ending` `{ limit }` or `{ error }`. See [Continue after a reload](concepts.md#continue-after-a-reload). |
| `ForkRecord` | type | What the tab keeps of a fork whose earlier turns are not read yet: `{ run, first }`. |
| `RunIndex` | class | Reads a `data-runs-url` run index and derives its resume / fork endpoints. `listFailed()` tells a list that could not be read from an empty one. |
| `RunRow` | type | One run index row (`{ run_id, thread_id, parent_run_id, started_at, continuable, preview? }`). |
| `CheckpointMenu` | class | The *Continue a run* panel. |
| `CheckpointVerb` | type | `"resume" \| "fork"`. |

## Attachments

| Export | Kind | Summary |
| --- | --- | --- |
| `uploadAttachment(file, options)` | function | The built-in upload (multipart, progress) → `AttachmentRef`. |
| `UploadOptions` | type | `{ url, headers?, credentials?, onProgress?, signal? }`. `credentials` is spelled as a fetch mode but carried by `XMLHttpRequest.withCredentials`, so only `"include"` is distinguishable. |
| `UploadHandler` | type | `(file, onProgress, signal?) => Promise<AttachmentRef>` — the `uploadHandler` swap seam (tus / S3). The signal fires when the tray removes a chip or the element is torn down; a handler that honours it aborts its own transport, so a cancelled upload leaves no orphaned file on the server. |
| `AttachmentRef` | type | The durable upload ref (`{ id, name, mime, size, url? }`). |
| `messageAttachments(message)` | function | Read the refs a restored user message carries: from its `metadata`, or from the top level where an earlier release stored them. |

## Mentions

[The menu](mentions.md) is `data-mentions-url` on the chat and needs no import.

| Export | Kind | Summary |
| --- | --- | --- |
| `MentionRef` | type | One thing a user message names (`{ id, kind, label, text }`), as [the mentions contract](contract/mentions.md#the-reference-on-a-message) states it. |
| `MentionMatch` | type | What [`mention()`](mentions.md#a-mention-from-your-page) on the element takes: `{ id, kind, label, description? }`. It does not read `description`. |
| `messageMentions(message)` | function | Read the mentions a user message carries in its `metadata`, dropping any malformed one. |
| `SendMessageOptions` | type | What `sendMessage` on the element, and `send` on `AgUiClient`, take after the content (`{ attachments?, mentions? }`). The attachments alone, as an array, still work in its place. |

## Voice input

| Export | Kind | Summary |
| --- | --- | --- |
| `transcribeAudio(audio, options)` | function | The built-in transcription POST (multipart) → the transcript text. |
| `TranscribeOptions` | type | `{ url, headers?, credentials? }` — `credentials` as fetch's own cookie mode. |
| `TranscribeHandler` | type | `(audio) => Promise<string>` — the `transcribeHandler` swap seam (Web Speech, direct-to-provider). |

## UI & DOM primitives

| Export | Kind | Summary |
| --- | --- | --- |
| `ToolCallCard` | class | A live tool-call card for the transcript. |
| `ToolCallStatus` / `SettledStatus` / `ToolDisplayMode` | type | Card lifecycle states + display mode. |
| `ToolGroupDisplayMode` | type | How an opened step group draws its calls (`TOOL_GROUP_DISPLAY`'s values). |
| `RunErrorFormatter` | type | Words for a failed run's bubble (`AgUiChat.formatRunError`); a string is sanitised markdown, a node is inserted, `null` keeps the default. |
| `ToolPayloadFormatter` | type | Draws one region of a card's body, or the arguments on a card that asks about a call (`formatToolPayload` on `AgUiChat`, `AgUiWidget` and `AgUiWidgets`); `null` falls through to the built-in rendering. |
| `ToolPayload` | type | The region being drawn: `arguments` (the parsed record) or `result` (the raw string and its outcome). Arguments also say `asked: true` where a person is asked to approve the call, and `source` when the agent does not make it. |
| `ToolPayloadSource` | type | Who makes a call the agent does not: an MCP App's view, a connector's view with its `name` and `host`, or a saved widget with its `id`. |
| `ToolCallCardOptions` | type | Per-card wiring beyond name / args / label / strings: `formatPayload`, `display` (a `PayloadDisplay`, read by the arguments region only) and `nestedResult` (how the result draws nested values, `count` or `expand`, asked as it is drawn). |
| `PayloadDisplay` | type | How a card's arguments read: `{ arguments?, locale?, nested?, exact? }`, an `ArgumentDisplays` map, the `Intl` locale dates and non-integers draw in, whether nested values draw as a `count` or `expand` (a tool card's arguments, the approval card and the confirmation always expand), and whether numbers keep every digit and each empty value reads as its own words, with every level opened rather than three (the approval card and the confirmation always do). |
| `requestConfirmation(host, request, options?)` | function | Append the inline confirmation card to the transcript. |
| `ConfirmationRequest` | type | What the card displays. |
| `ConfirmationOptions` | type | `{ signal?, strings?, display?, formatPayload?, onAlwaysAllow? }` — abort resolves the card as declined; `strings` localizes it; `display` (a `PayloadDisplay`) titles and formats the arguments, without which each reads under its own name; `formatPayload` (a `ToolPayloadFormatter`) draws them itself; passing `onAlwaysAllow` is what adds the third button. |
| `ConfirmationRenderer` | type | Replace the built-in confirmation card outright (`AgUiChat.confirmationRenderer`): `(request, { signal, onAlwaysAllow? }) => Promise<boolean>`, where only `true` runs the call. See [your own confirmation](concepts.md#your-own-confirmation-confirmationrenderer). |
| `UiStrings` | type | The flat table of every user-facing string. |
| `DEFAULT_UI_STRINGS` | const | The English defaults (the override floor). |
| `mergeUiStrings(overrides)` | function | Merge a partial override over the defaults. |
| `renderMarkdown(text, options?)` | function | Render sanitized markdown/HTML (marked + DOMPurify). |
| `RenderMarkdownOptions` | type | `{ allowImages? }` — opt `<img>` back into the sanitized output. |
| `requestApproval(host, request, options?)` | function | Append the inline approval card that gates a server-side tool. |
| `ApprovalRequest` | type | What that card displays (`{ message?, toolName?, args? }`). |
| `ApprovalOptions` | type | `{ signal?, strings?, onEdit?, display?, metadata?, alwaysAllow? }` — abort resolves the card as denied; `strings` localizes it; passing `onEdit` offers the call's arguments for editing and is called only when they actually changed; with `onEdit` the call reads as a labelled list with Edit as JSON, and `display`, its argument projection, labels it and gives a flat call Edit (a field per argument) too; `metadata` is the interrupt's, whose `connector` adds the line naming it; `alwaysAllow` (`{ tool, save }`) offers Always allow beside that line, `save(connectorId)` called on a ticked approval without the card waiting. |
| `ApprovalRenderer` | type | Replace the built-in approval card outright (`AgUiChat.approvalRenderer`). |
| `requestQuestion(host, request, options?)` | function | Append the inline `ask_user` card (radios and/or free text). |
| `QuestionRequest` | type | What that card asks. |
| `QuestionOptions` | type | `{ signal?, strings? }` — abort resolves it with an empty answer. |
| `QuestionRenderer` | type | Replace the built-in question card outright (`AgUiChat.askUserRenderer`). |
| `renderChart(spec)` | function | Draw one spec as a self-contained block, or `null` when it says nothing. |
| `chartSpecFrom(value)` | function | Read an arbitrary payload into a `ChartSpec`, or `null` if it cannot be drawn honestly. |
| `ChartSpec` / `ChartSeries` / `ChartKind` | type | A chart as data, one named series, and how it is drawn. |
| `chartComponent(strings?)` | function | The Chart component's schema and renderer, `{ components, renderers }`, to spread into the `catalog` given to `registerA2ui` and to a widget; in no catalog until then. Exported from `./a2ui` and `./widget`, not from the root. See [a chart that can be saved](server-pushed-ui.md#a-chart-that-can-be-saved). |
| `ChartComponentStrings` | type | What it says where it draws no chart: `empty` and `undrawable`. Exported from `./a2ui` and `./widget`. |
| `attachQuoteOffer(options)` | function | The page-side select-then-quote offer, with its guards. `AgUiChat.offerQuoteInPage()` is the one-line form. |
| `PageQuoteOffer` / `PageQuoteOfferOptions` | type | The live offer (`{ element, detach }`) and what it takes. |
| `quotableSelection(container, roots, near?)` | function | The current selection when it lies inside `container`, read through the shadow-aware API where the engine has one. `near` is where the gesture ended, used to pick the line the offer hangs from. |
| `QuotableSelection` | type | `{ text, rect }` — what was selected, and where it sits. |
| `asQuote(text)` | function | Shape text as a markdown blockquote with a blank line after it. |
| `MAX_QUOTE_CHARS` | const | The cap a quotation is truncated to (500). |
| `typeInto` / `highlightThenClick` / `pressThenClick` / `selectOption` / `toggleControl` / `scrollIntoCenterView` / `flash` / `focusWithFlash` / `prefersReducedMotion` | function | Animation primitives. |
| `showHighlightOverlay` | function | Ring a host-page element from an overlay drawn outside it, optionally dimming everything else or flowing a gradient round it. Returns a function that removes it. |
| `HighlightOverlayOptions` | type | Options for `showHighlightOverlay`. |
| `fillField` / `clickElement` / `pressButton` / `selectControl` / `setControlValue` / `toggleCheckbox` | function | DOM-driver primitives. |
| `setNativeValue` / `setNativeChecked` | function | Set a control via its native prototype setter (React-controlled inputs). |
| `TypeOptions` / `HighlightClickOptions` / `PressOptions` / `SelectOptions` / `ToggleOptions` / `FlashOptions` / `ScrollOptions` / `FillFieldOptions` / `TextLikeElement` / `RingOwnerOptions` | type | Primitive option shapes. `RingOwnerOptions` is the `chat` the ring-drawing ones share; see [Ring colour](concepts.md#ring-colour). |

## Constants

| Export | Summary |
| --- | --- |
| `ELEMENT_TAG` | The registered tag name (`ag-ui-chat`). |
| `SUBMIT_EVENT` | The submit CustomEvent name. |
| `THREAD_EVENT` | The conversation-changed CustomEvent name (`ag-ui-thread`). |
| `OPEN_EDITOR_EVENT` | The open-an-editor CustomEvent name (`ag-ui-open-editor`), fired cancelable under `data-editors="external"`; see [The editors on a page of their own](editors.md#the-editors-on-a-page-of-their-own). Importable from the root and from `./chat`, `./skills`, `./routines`, `./connectors` and `./named-agents`, with its `OpenEditorDetail` type. |
| `SKILL_DRAFT_EVENT` | The draft-a-skill CustomEvent name (`ag-ui-skill-draft`), fired cancelable by `<ag-ui-skills>`; importable from `./skills`. See [The skills element](editors.md#the-skills-element). |
| `ROUTINES_OPEN_THREAD_EVENT` | The open-a-routine's-thread CustomEvent name (`ag-ui-routines-open-thread`), fired cancelable by `<ag-ui-routines>` for a last result; importable from `./routines`. See [The routines element](editors.md#the-routines-element). |
| `ROUTINES_CHANGE_EVENT` | The kept-routine-write CustomEvent name (`ag-ui-routines-change`), fired by `<ag-ui-routines>`, and by a chat for its own panel; importable from `./routines`. See [Keeping a list fresh](editors.md#keeping-a-list-fresh). |
| `SKILLS_CHANGE_EVENT` | The kept-skill-write CustomEvent name (`ag-ui-skills-change`), fired by `<ag-ui-skills>`, and by a chat for its own panel; importable from `./skills`. See [Keeping a list fresh](editors.md#keeping-a-list-fresh). |
| `SKILL_COPY_EVENT` | The copy-a-skill CustomEvent name (`ag-ui-skill-copy`), fired cancelable by `<ag-ui-skills>`, and by a chat for its own panel, when Copy as my own is pressed; importable from the root and from `./skills`. See [A skill you may use and not change](skills.md#a-skill-you-may-use-and-not-change). |
| `NAMED_AGENTS_LIST_EVENT` | The named-agents-read CustomEvent name (`ag-ui-named-agents-list`), fired by `<ag-ui-named-agents>`, and by a chat for its own panel, each time the list is read. This and the next two are importable from the root and from `./named-agents`. See [Named agents](named-agents.md#events). |
| `NAMED_AGENTS_CHANGE_EVENT` | The kept-agent-write CustomEvent name (`ag-ui-named-agents-change`), fired the same way for each change the server kept. |
| `NAMED_AGENT_ASK_EVENT` | The Ask-it CustomEvent name (`ag-ui-named-agent-ask`), fired the same way, cancelable. See [Ask it](named-agents.md#ask-it). |
| `WIDGET_SAVED_EVENT` | The widget-saved CustomEvent name (`ag-ui-widget-saved`), fired on the chat when a surface is saved as a widget, with `WidgetSavedDetail`; importable from `./a2ui`, which fires it, and from `./widget`. See [A2UI surfaces](server-pushed-ui.md#a2ui-surfaces). |
| `OPEN_THREAD_EVENT` | The open-another-thread CustomEvent name (`ag-ui-open-thread`), fired cancelable by a child-session link or a parent breadcrumb; see [Child sessions](tool-calls.md#child-sessions). |
| `THREAD_TITLE_EVENT` | The thread-title CustomEvent name (`ag-ui-thread-title`). |
| `CAPABILITIES_ERROR_EVENT` | The unread-capabilities CustomEvent name (`ag-ui-capabilities-error`), fired by a chat for each read of its capabilities document that failed; see [When the document could not be read](agents.md#when-the-document-could-not-be-read). |
| `TABS_EVENT` | The tabs CustomEvent name (`ag-ui-tabs`); see [Open threads (tabs)](header-and-panel.md#open-threads-tabs). |
| `THREADS_CHANGE_EVENT` | The thread-list CustomEvent name (`ag-ui-threads-change`), fired by a chat watching its list under `data-thread-status`. |
| `AGENTS_TAG` | The provider's tag name (`ag-ui-agents`). |
| `AGENTS_CHANGE_EVENT` | The directory CustomEvent name (`ag-ui-agents-change`). |
| `AGENTS_ERROR_EVENT` | The failed-read CustomEvent name (`ag-ui-agents-error`): the directory or the inbox could not be read. |
| `INBOX_CHANGE_EVENT` | The inbox CustomEvent name (`ag-ui-inbox-change`). |
| `AGENT_CHANGE_EVENT` | The agent-switch CustomEvent name (`ag-ui-agent-change`). |
| `TOGGLE_EVENT` | The collapse-toggle CustomEvent name (`ag-ui-toggle`). |
| `MAXIMIZE_EVENT` | The maximized-state CustomEvent name (`ag-ui-maximize`). |
| `SHEET_DETENT_EVENT` | The bottom sheet's detent CustomEvent name (`ag-ui-sheet-detent`): every open, at the first detent, and each rest at another one. |
| `BAR_HEIGHT_EVENT` | The bottom bar's height CustomEvent name (`ag-ui-bar-height`). |
| `DOCK_WIDTH_EVENT` | The docked panel's width CustomEvent name (`ag-ui-dock-width`). |
| `UNREAD_EVENT` | The unread-count CustomEvent name (`ag-ui-unread`). |
| `THEME_EVENT` | The theme-change CustomEvent name (`ag-ui-theme`), `detail` `{ scheme }`. |
| `HOW_IT_WORKS_EVENT` | The CustomEvent the item and the link [How this works](welcome.md#how-this-works) fire before the panel opens, cancelable (`ag-ui-how-it-works`). |
| `WELCOME_EVENT` | The welcome-shown CustomEvent name (`ag-ui-welcome`); see [Knowing what was shown](welcome.md#knowing-what-was-shown). |
| `RUN_STARTED_EVENT` | The interaction-started CustomEvent name (`ag-ui-run-started`), with `RunStartedDetail`; see [Host seams](host-seams.md#host-seams-the-spa-story). |
| `RUN_FINISHED_EVENT` | The interaction-finished CustomEvent name (`ag-ui-run-finished`). |
| `MISSED_CALLS_EVENT` | The CustomEvent name for calls that no interaction-finished event lists as run (`ag-ui-missed-calls`); see [Host seams](host-seams.md#host-seams-the-spa-story). |
| `CUSTOM_AGENT_EVENT` | The agent-`CUSTOM` CustomEvent name (`ag-ui-custom`). |
| `INVALIDATE_EVENT` | The resource-invalidation CustomEvent name (`ag-ui-invalidate`). |
| `FEEDBACK_EVENT` | The message-rating CustomEvent name (`ag-ui-feedback`). |
| `MESSAGE_ACTION_EVENT` | The CustomEvent a host message action fires on press (`ag-ui-message-action`). |
| `LINK_EVENT` | The CustomEvent a plain click on a link in an answer, a surface or a widget fires, and `openUrl` before it opens its URL, cancelable (`ag-ui-link`); `preventDefault()` keeps the browser off the link. |
| `SUGGESTIONS_ACTIVITY_TYPE` | The `activity_type` carrying follow-up prompts (`suggestions`). |
| `MAX_SUGGESTIONS` | Most prompts one push draws (4). Mirrors the server's cap. |
| `MAX_SUGGESTION_CHARS` | Longest one prompt may be (120). Mirrors the server's cap. |
| `INVALIDATE_CUSTOM_NAME` | The AG-UI `CUSTOM` `name` that carries one (`ag_ui.invalidate`). Every extension name: [Wire extensions](extensions.md). |
| `CONNECTORS_NEED_CONNECT_CUSTOM_NAME` | The `CUSTOM` `name` of the connectors a run left out (`ag_ui.connectors_need_connect`). |
| `GUIDES_OFFERED_CUSTOM_NAME` | The `CUSTOM` `name` naming the guides a run offered (`ag_ui.guides_offered`). |
| `ATTACHMENT_EVENT` | The attachments-changed CustomEvent name (`ag-ui-attachments`). |
| `STATE_EVENT` | The shared-state CustomEvent name (`ag-ui-state`). |
| `CHART_ACTIVITY_TYPE` | The `ACTIVITY_SNAPSHOT` type a server sets to push a chart. |
| `CHART_TOOL_NAME` | The name the built-in chart tool registers under (`render_chart`). |
| `COMPACTION_ACTIVITY_TYPE` | The `ACTIVITY_SNAPSHOT` type reporting a trimmed history. |
| `LOAD_CAPABILITY_TOOL` | The agent-side capability-loading tool's name. |
| `MESSAGE_ROLE` | Message role constants. |
| `MESSAGE_ACTIONS` | The message-action tokens `data-message-actions` selects by (`copy` / `retry` / `feedback`). |
| `HEADER_CONTROLS` | The names `data-hidden-controls` [leaves a header control out by](header-and-panel.md#leaving-controls-out-of-the-header), as a readonly tuple. `HeaderControl` is the type of one. |
| `TOOL_CALL_STATUS` | Tool-call card status constants. |
| `TOOL_DISPLAY` | Tool-call display-mode constants (`inline` / `minimal` / `compact` / `full`). |
| `TOOL_GROUP_DISPLAY` | How an opened step group draws its calls under `grouped` (`inline` / `minimal` / `compact` / `full`). |
| `TOOL_OUTCOME` | How a tool call ended, as a server states it on `TOOL_CALL_RESULT` (`success` / `failed` / `denied`). |
| `X_CONFIRM_KEY` | Confirmation-prompt key: on a tool's JSON Schema for a client-side confirmation, and in an AG-UI interrupt's `metadata` for a server-side approval. |
| `X_SUMMARY_KEY` | JSON-Schema key carrying a short tool-card label. |
| `X_SUMMARY_TEMPLATE_KEY` | JSON-Schema key carrying a tool-card label with `{name}` placeholders filled from the call's arguments. |
| `MAX_TOOL_ROUNDS` | Upper bound on tool-call → re-run rounds per send. |
| `VERSION` | The package version string. |
