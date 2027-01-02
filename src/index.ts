// The package root. The element itself is the `./chat` entry (src/chat.ts).

export { AgUiAgents } from "./agents/ag_ui_agents.js";
export { defineAgents } from "./agents/define_agents.js";
export type {
  AgentChangeDetail,
  AgentEntry,
  AgentsChangeDetail,
  AgentsChat,
  AgentsErrorDetail,
  InboxChangeDetail,
  InboxRow,
  InboxServerRow,
  InboxState,
  InboxTransport,
} from "./agents/types.js";
export {
  AGENT_CHANGE_EVENT,
  AGENTS_CHANGE_EVENT,
  AGENTS_ERROR_EVENT,
  AGENTS_TAG,
  ATTACHMENT_EVENT,
  BAR_HEIGHT_EVENT,
  CAPABILITIES_ERROR_EVENT,
  CHART_ACTIVITY_TYPE,
  COMPACTION_ACTIVITY_TYPE,
  CONNECTORS_NEED_CONNECT_CUSTOM_NAME,
  CUSTOM_AGENT_EVENT,
  DOCK_WIDTH_EVENT,
  ELEMENT_TAG,
  FEEDBACK_EVENT,
  GUIDES_OFFERED_CUSTOM_NAME,
  HEADER_CONTROLS,
  type HeaderControl,
  HOW_IT_WORKS_EVENT,
  INBOX_CHANGE_EVENT,
  INVALIDATE_CUSTOM_NAME,
  INVALIDATE_EVENT,
  LINK_EVENT,
  LOAD_CAPABILITY_TOOL,
  MAX_TOOL_ROUNDS,
  MAXIMIZE_EVENT,
  MESSAGE_ACTION_EVENT,
  MESSAGE_ACTIONS,
  MESSAGE_ROLE,
  MISSED_CALLS_EVENT,
  NAMED_AGENT_ASK_EVENT,
  NAMED_AGENTS_CHANGE_EVENT,
  NAMED_AGENTS_LIST_EVENT,
  OPEN_EDITOR_EVENT,
  OPEN_THREAD_EVENT,
  PAGE_MAP_HANDLE_ATTRIBUTE,
  PAGE_MAP_IGNORE_ATTRIBUTE,
  PAGE_MAP_LIMITS,
  ROUTINES_CHANGE_EVENT,
  RUN_FINISHED_EVENT,
  RUN_STARTED_EVENT,
  SHEET_DETENT_EVENT,
  SKILL_COPY_EVENT,
  SKILLS_CHANGE_EVENT,
  STATE_EVENT,
  SUBMIT_EVENT,
  SUGGESTIONS_ACTIVITY_TYPE,
  TABS_EVENT,
  THEME_EVENT,
  THREAD_EVENT,
  THREAD_TITLE_EVENT,
  THREADS_CHANGE_EVENT,
  TOGGLE_EVENT,
  TOOL_CALL_STATUS,
  TOOL_DISPLAY,
  TOOL_GROUP_DISPLAY,
  TOOL_OUTCOME,
  type ToolGroupDisplayMode,
  UNREAD_EVENT,
  WELCOME_EVENT,
  X_CONFIRM_KEY,
  X_DESTRUCTIVE_KEY,
  X_NAVIGATES_KEY,
  X_SUMMARY_KEY,
  X_SUMMARY_TEMPLATE_KEY,
} from "./constants.js";
export type { ActionMessage } from "./core/action_message.js";
export type { ActivityRegistration } from "./core/activity_registration.js";
export type { ActivityRenderContext } from "./core/activity_render_context.js";
export type { ActivityRenderer } from "./core/activity_renderer.js";
export {
  AgUiClient,
  type AgUiClientConfig,
  type AgUiClientHandlers,
  type AgUiMessageIds,
  type AgUiRunInputs,
  type AgUiRunRequest,
  type AgUiToolCall,
  type AgUiToolCallStart,
  type ExecuteTool,
  type InterruptResponse,
  type ResolveInterrupts,
  type RunErrorInfo,
  type ToolExecution,
} from "./core/agui_client.js";
export { type AttachmentRef, messageAttachments } from "./core/attachment.js";
export type { CapabilitiesDocument } from "./core/capabilities_document.js";
export { ConnectionLostError } from "./core/connection_lost_error.js";
export {
  type ClientConversationStore,
  type ContinueRecord,
  type ForkRecord,
  type NavigationCheckpoint,
  SessionStorageStore,
  type ThreadMeta,
  type ThreadParent,
  type ThreadRefusal,
  type ThreadRoutine,
  type ThreadStatus,
  type ThreadsTransport,
} from "./core/conversation_store.js";
export {
  type AgentFactory,
  createHttpAgent,
  type HttpAgentOptions,
} from "./core/create_http_agent.js";
export type { AttachmentsDetail } from "./core/events/attachments_detail.js";
export type { BarHeightDetail } from "./core/events/bar_height_detail.js";
export type { CapabilitiesErrorDetail } from "./core/events/capabilities_error_detail.js";
export type { CustomAgentDetail } from "./core/events/custom_agent_detail.js";
export type { DockWidthDetail } from "./core/events/dock_width_detail.js";
export type { FeedbackDetail } from "./core/events/feedback_detail.js";
export type { InvalidateDetail } from "./core/events/invalidate_detail.js";
export type { LinkDetail } from "./core/events/link_detail.js";
export type { MaximizeDetail } from "./core/events/maximize_detail.js";
export type { MessageActionDetail } from "./core/events/message_action_detail.js";
export type { MissedCallsDetail } from "./core/events/missed_calls_detail.js";
export type { NamedAgentAskDetail } from "./core/events/named_agent_ask_detail.js";
export type {
  NamedAgentsChange,
  NamedAgentsChangeDetail,
} from "./core/events/named_agents_change_detail.js";
export type { NamedAgentsListDetail } from "./core/events/named_agents_list_detail.js";
export type { OpenEditorDetail } from "./core/events/open_editor_detail.js";
export type { OpenThreadDetail } from "./core/events/open_thread_detail.js";
export type { RoutinesChange, RoutinesChangeDetail } from "./core/events/routines_change_detail.js";
export type { RunErrorDetail } from "./core/events/run_error_detail.js";
export type { RunFinishedDetail } from "./core/events/run_finished_detail.js";
export type { RunStartedDetail } from "./core/events/run_started_detail.js";
export type { SheetDetentDetail } from "./core/events/sheet_detent_detail.js";
export type { SkillCopyDetail, SkillCopyDraft } from "./core/events/skill_copy_detail.js";
export type { SkillsChange, SkillsChangeDetail } from "./core/events/skills_change_detail.js";
export type { StateDetail } from "./core/events/state_detail.js";
export type { SubmitDetail } from "./core/events/submit_detail.js";
export type { TabsDetail } from "./core/events/tabs_detail.js";
export type { ThreadDetail } from "./core/events/thread_detail.js";
export type { ThreadTitleDetail } from "./core/events/thread_title_detail.js";
export type { ThreadsChangeDetail } from "./core/events/threads_change_detail.js";
export type { ToggleDetail } from "./core/events/toggle_detail.js";
export type { ToolRun } from "./core/events/tool_run.js";
export type { UnreadDetail } from "./core/events/unread_detail.js";
export type { WelcomeDetail } from "./core/events/welcome_detail.js";
export type { FooterMessage } from "./core/footer_message.js";
export { MemoryStore } from "./core/memory_store.js";
export { type MentionRef, messageMentions } from "./core/mention.js";
export type { MentionMatch } from "./core/mention_match.js";
export type { MessageAction } from "./core/message_action.js";
export type { MessageActionsProvider } from "./core/message_actions_provider.js";
export type { MessageFooterRenderer } from "./core/message_footer_renderer.js";
export type { MessageRole } from "./core/message_role.js";
export type { PollWait } from "./core/poll_clock.js";
export { RemoteConversationStore } from "./core/remote_conversation_store.js";
export type { RunErrorFormatter } from "./core/run_error_formatter.js";
export { RunIndex, type RunRow } from "./core/run_index.js";
export type { SendMessageOptions } from "./core/send_message_options.js";
export type { ThreadTab } from "./core/thread_tabs.js";
export { type ToolOutcome, toolStatusFromOutcome } from "./core/tool_outcome.js";
export {
  type TranscribeHandler,
  type TranscribeOptions,
  transcribeAudio,
} from "./core/transcribe_audio.js";
export {
  type UploadHandler,
  type UploadOptions,
  uploadAttachment,
} from "./core/upload_attachment.js";
export { clickElement } from "./dom/click_element.js";
export { type FillFieldOptions, fillField } from "./dom/fill_field.js";
export { flash } from "./dom/flash.js";
export type { FlashOptions } from "./dom/flash_ring.js";
export { focusWithFlash } from "./dom/focus_with_flash.js";
export {
  type HighlightOverlayOptions,
  showHighlightOverlay,
} from "./dom/highlight_overlay.js";
export { type HighlightClickOptions, highlightThenClick } from "./dom/highlight_then_click.js";
export { prefersReducedMotion } from "./dom/prefers_reduced_motion.js";
export { pressButton } from "./dom/press_button.js";
export { type PressOptions, pressThenClick } from "./dom/press_then_click.js";
export type { RingOwnerOptions } from "./dom/ring_color.js";
export { type ScrollOptions, scrollIntoCenterView } from "./dom/scroll_into_center_view.js";
export { selectControl } from "./dom/select_control.js";
export { type SelectOptions, selectOption } from "./dom/select_option.js";
export { setControlValue } from "./dom/set_control_value.js";
export { setNativeChecked } from "./dom/set_native_checked.js";
export { setNativeValue } from "./dom/set_native_value.js";
export { toggleCheckbox } from "./dom/toggle_checkbox.js";
export { type ToggleOptions, toggleControl } from "./dom/toggle_control.js";
export { type TextLikeElement, type TypeOptions, typeInto } from "./dom/type_into.js";
export type { NamedAgent, NamedAgentLimits } from "./named_agents/types.js";
export type { EditorSkill, EditorSkillDraft } from "./skills/editor_skill.js";
export type { Skill } from "./skills/skill.js";
export {
  type ChatSurface,
  type ChatSurfaceReport,
  createChatSurfaceTools,
} from "./tools/chat_surface_tools.js";
export { type ClientTool, ClientToolRegistry } from "./tools/client_tool_registry.js";
export { CHAT_CORNERS, type ChatCorner, isChatCorner } from "./tools/is_chat_corner.js";
export { isDestructive } from "./tools/is_destructive.js";
export { isNavigates } from "./tools/is_navigates.js";
export {
  createPageActionTools,
  PAGE_ACTIONS,
  type ResolvePageTarget,
} from "./tools/page_action_tools.js";
export { type PageAlert, pageAlertsFrom } from "./tools/page_alerts_from.js";
export type { PageMapKind } from "./tools/page_map.js";
export { createPageMapContext, type PageMap } from "./tools/page_map.js";
export { type PageMapFromOptions, pageMapFrom } from "./tools/page_map_from.js";
export { createPageStateTools, type PageState } from "./tools/page_state.js";
export type {
  ArgumentChoice,
  ArgumentDisplay,
  ArgumentDisplays,
} from "./tools/parse_argument_displays.js";
export type { ResultDisplay, ResultField } from "./tools/parse_result_display.js";
export { parseToolCatalog, type ToolCatalogEntry } from "./tools/parse_tool_catalog.js";
export { resolvePageMapHandle } from "./tools/resolve_page_map_handle.js";
export {
  createRouteTools,
  type Route,
  type RouteMap,
  type RouteWithParams,
} from "./tools/route_map.js";
// Charts. `CHART_ACTIVITY_TYPE` above is the wire name a server sets on an
// ACTIVITY_SNAPSHOT; these are the shape it carries and the renderer itself,
// for a host building its own visual on the same seam.
export type { ChartKind, ChartSeries, ChartSpec } from "./ui/charts/chart_block.js";
export { renderChart } from "./ui/charts/chart_block.js";
export { chartSpecFrom } from "./ui/charts/chart_spec_from.js";
export { CHART_TOOL_NAME } from "./ui/charts/chart_tool.js";
// Quoting. The transcript wires these itself; they are exported for the half
// the component cannot reach -- a selection made in the **host page**, which
// a host reads its own way and hands to `AgUiChat.quote()`.
export { asQuote, MAX_QUOTE_CHARS } from "./ui/excerpts/as_quote.js";
export {
  attachQuoteOffer,
  type PageQuoteOffer,
  type PageQuoteOfferOptions,
} from "./ui/excerpts/page_quote_offer.js";
export { type QuotableSelection, quotableSelection } from "./ui/excerpts/quote_selection.js";
export { CheckpointMenu, type CheckpointVerb } from "./ui/history/checkpoint_menu.js";
export {
  type RelativeTimeFormatter,
  relativeTime,
} from "./ui/history/relative_time.js";
export {
  type ApprovalOptions,
  type ApprovalRenderer,
  type ApprovalRequest,
  requestApproval,
} from "./ui/interrupts/approval_card.js";
export {
  type ConfirmationOptions,
  type ConfirmationRenderer,
  type ConfirmationRequest,
  requestConfirmation,
} from "./ui/interrupts/confirmation_card.js";
export {
  type QuestionOptions,
  type QuestionRenderer,
  type QuestionRequest,
  requestQuestion,
} from "./ui/interrupts/question_card.js";
export type { Place } from "./ui/place/place.js";
export type { WidgetInclude, WidgetReference } from "./ui/place/widget_reference.js";
export type { AgentNameFormatter } from "./ui/progress/agent_display_name.js";
export { prettifyToolName } from "./ui/progress/prettify_tool_name.js";
export type { PayloadDisplay } from "./ui/progress/readable_payload.js";
export {
  type SettledStatus,
  ToolCallCard,
  type ToolCallCardOptions,
  type ToolCallStatus,
  type ToolDisplayMode,
  type ToolPayload,
  type ToolPayloadFormatter,
  type ToolPayloadSource,
} from "./ui/progress/tool_call_card.js";
export { messageActionBar } from "./ui/transcript/message_action_bar.js";
export {
  attachMessageActions,
  type MessageActionsOptions,
} from "./ui/transcript/message_actions.js";
export { type RenderMarkdownOptions, renderMarkdown } from "./ui/transcript/render_markdown.js";
export { renderSuggestionChips } from "./ui/transcript/suggestion_chips.js";
export {
  MAX_SUGGESTION_CHARS,
  MAX_SUGGESTIONS,
  suggestionPrompts,
} from "./ui/transcript/suggestion_prompts.js";
export { DEFAULT_UI_STRINGS, mergeUiStrings, type UiStrings } from "./ui/ui_strings.js";
export { VERSION } from "./version.js";
