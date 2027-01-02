import type { WidgetSavedDetail } from "../a2ui/save_control.js";
import type {
  ATTACHMENT_EVENT,
  BAR_HEIGHT_EVENT,
  CAPABILITIES_ERROR_EVENT,
  CUSTOM_AGENT_EVENT,
  DOCK_WIDTH_EVENT,
  FEEDBACK_EVENT,
  HOW_IT_WORKS_EVENT,
  INVALIDATE_EVENT,
  LINK_EVENT,
  MAXIMIZE_EVENT,
  MESSAGE_ACTION_EVENT,
  MISSED_CALLS_EVENT,
  NAMED_AGENT_ASK_EVENT,
  NAMED_AGENTS_CHANGE_EVENT,
  NAMED_AGENTS_LIST_EVENT,
  OPEN_EDITOR_EVENT,
  OPEN_THREAD_EVENT,
  ROUTINES_CHANGE_EVENT,
  RUN_FINISHED_EVENT,
  RUN_STARTED_EVENT,
  SHEET_DETENT_EVENT,
  SKILL_COPY_EVENT,
  SKILLS_CHANGE_EVENT,
  STATE_EVENT,
  SUBMIT_EVENT,
  TABS_EVENT,
  THEME_EVENT,
  THREAD_EVENT,
  THREAD_TITLE_EVENT,
  THREADS_CHANGE_EVENT,
  TOGGLE_EVENT,
  ToolGroupDisplayMode,
  UNREAD_EVENT,
  WELCOME_EVENT,
  WIDGET_PINNED_EVENT,
  WIDGET_SAVED_EVENT,
} from "../constants.js";
import type { ThreadsTransport } from "../core/conversation_store.js";
import type { AttachmentsDetail } from "../core/events/attachments_detail.js";
import type { BarHeightDetail } from "../core/events/bar_height_detail.js";
import type { CapabilitiesErrorDetail } from "../core/events/capabilities_error_detail.js";
import type { CustomAgentDetail } from "../core/events/custom_agent_detail.js";
import type { DockWidthDetail } from "../core/events/dock_width_detail.js";
import type { FeedbackDetail } from "../core/events/feedback_detail.js";
import type { InvalidateDetail } from "../core/events/invalidate_detail.js";
import type { LinkDetail } from "../core/events/link_detail.js";
import type { MaximizeDetail } from "../core/events/maximize_detail.js";
import type { MessageActionDetail } from "../core/events/message_action_detail.js";
import type { MissedCallsDetail } from "../core/events/missed_calls_detail.js";
import type { NamedAgentAskDetail } from "../core/events/named_agent_ask_detail.js";
import type { NamedAgentsChangeDetail } from "../core/events/named_agents_change_detail.js";
import type { NamedAgentsListDetail } from "../core/events/named_agents_list_detail.js";
import type { OpenEditorDetail } from "../core/events/open_editor_detail.js";
import type { OpenThreadDetail } from "../core/events/open_thread_detail.js";
import type { RoutinesChangeDetail } from "../core/events/routines_change_detail.js";
import type { RunFinishedDetail } from "../core/events/run_finished_detail.js";
import type { RunStartedDetail } from "../core/events/run_started_detail.js";
import type { SheetDetentDetail } from "../core/events/sheet_detent_detail.js";
import type { SkillCopyDetail } from "../core/events/skill_copy_detail.js";
import type { SkillsChangeDetail } from "../core/events/skills_change_detail.js";
import type { StateDetail } from "../core/events/state_detail.js";
import type { SubmitDetail } from "../core/events/submit_detail.js";
import type { TabsDetail } from "../core/events/tabs_detail.js";
import type { ThreadDetail } from "../core/events/thread_detail.js";
import type { ThreadTitleDetail } from "../core/events/thread_title_detail.js";
import type { ThreadsChangeDetail } from "../core/events/threads_change_detail.js";
import type { ToggleDetail } from "../core/events/toggle_detail.js";
import type { UnreadDetail } from "../core/events/unread_detail.js";
import type { WelcomeDetail } from "../core/events/welcome_detail.js";
import type { ToolDisplayMode } from "../ui/progress/tool_call_card.js";
import type { WelcomeForm } from "../ui/welcome/welcome_form.js";
import type { WidgetPinnedDetail } from "../widget/types.js";
import type { Flag, Numeric, OnByDefault, Present } from "./attribute_values.js";

/** The attributes a host sets on `<ag-ui-chat>`, but for `anchor`, which a ref sets. */
export interface ChatAttributes {
  "anchor-side": "above" | "below" | "auto";
  "collapse-to": "auto" | "bar" | "none" | "peek";
  collapsed: boolean;
  credentials: RequestCredentials;
  "data-answer-note": string;
  "data-answer-well": Present;
  "data-attachment-accept": string;
  "data-attachment-max-bytes": Numeric;
  "data-attachments-url": string;
  "data-autofocus": Present;
  "data-capabilities-url": string;
  "data-collapse-icon":
    | "panel-close"
    | "chevron-up"
    | "chevron-down"
    | "chevron-left"
    | "chevron-right";
  "data-connector-presets": string;
  "data-connectors-button": Present;
  "data-connectors-url": string;
  "data-detach-runs": Flag;
  "data-editors": "external";
  "data-greeting": "on" | "off";
  "data-hidden-controls": string;
  "data-icon-url": string;
  "data-launcher-drag": OnByDefault;
  "data-launcher-icon-url": string;
  "data-max-tool-rounds": Numeric;
  "data-mentions-url": string;
  "data-message-actions": string;
  "data-named-agents-url": string;
  "data-newcomer": "true" | "false";
  "data-page-actions": string;
  "data-paste-attach": "off" | Numeric;
  "data-poll-interval": Numeric;
  "data-poll-runs": Present;
  "data-prompt-chips": Flag;
  "data-quote-selection": OnByDefault;
  "data-retry-unauthorized": Flag;
  "data-retry-unauthorized-run": Flag;
  "data-routine-minute-step": Numeric;
  "data-routines-url": string;
  "data-runs-url": string;
  "data-sheet-detents": string;
  "data-sheet-dismissible": OnByDefault;
  "data-sheet-undimmed": Numeric;
  "data-side": "left" | "right";
  "data-skill-editor-button": Present;
  "data-skill-editor-url": string;
  "data-skills": string;
  "data-skills-url": string;
  "data-slash-commands": Flag;
  "data-small-viewport": "off" | "sheet";
  "data-small-viewport-breakpoint": Numeric;
  "data-stall-seconds": Numeric;
  "data-start-open": Present;
  "data-starters": string;
  "data-strings": string;
  "data-text-animation": "none" | "fade" | "word";
  "data-theme-toggle": Present;
  "data-thread-status": ThreadsTransport;
  "data-threads-cache": OnByDefault;
  "data-threads-search": "auto" | "always" | "never";
  "data-threads-url": string;
  "data-tool-display": ToolDisplayMode;
  "data-tool-group-display": ToolGroupDisplayMode;
  "data-tool-result-nested": "count" | "expand";
  "data-tools-url": string;
  "data-transcribe-url": string;
  "data-unread-badge": OnByDefault;
  "data-welcome": WelcomeForm;
  "data-welcome-facts": string;
  "data-welcome-text": string;
  "data-widgets-page": string;
  "data-widgets-url": string;
  density: "comfortable" | "compact";
  endpoint: string;
  maximized: boolean;
  maxlength: Numeric;
  placement: "floating" | "bottom-left" | "side" | "sidebar" | "page" | "embedded" | "full";
  "show-usage": Flag;
  theme: string;
  "title-text": string;
  "user-key": string;
  "user-name": string;
}

/** The events `<ag-ui-chat>` fires; the two of widgets need `registerA2ui`. */
export interface ChatEvents {
  [ATTACHMENT_EVENT]: AttachmentsDetail;
  [BAR_HEIGHT_EVENT]: BarHeightDetail;
  [CAPABILITIES_ERROR_EVENT]: CapabilitiesErrorDetail;
  [CUSTOM_AGENT_EVENT]: CustomAgentDetail;
  [DOCK_WIDTH_EVENT]: DockWidthDetail;
  [FEEDBACK_EVENT]: FeedbackDetail;
  [HOW_IT_WORKS_EVENT]: null;
  [INVALIDATE_EVENT]: InvalidateDetail;
  [LINK_EVENT]: LinkDetail;
  [MAXIMIZE_EVENT]: MaximizeDetail;
  [MESSAGE_ACTION_EVENT]: MessageActionDetail;
  [MISSED_CALLS_EVENT]: MissedCallsDetail;
  [OPEN_EDITOR_EVENT]: OpenEditorDetail;
  [OPEN_THREAD_EVENT]: OpenThreadDetail;
  [NAMED_AGENT_ASK_EVENT]: NamedAgentAskDetail;
  [NAMED_AGENTS_CHANGE_EVENT]: NamedAgentsChangeDetail;
  [NAMED_AGENTS_LIST_EVENT]: NamedAgentsListDetail;
  [ROUTINES_CHANGE_EVENT]: RoutinesChangeDetail;
  [RUN_FINISHED_EVENT]: RunFinishedDetail;
  [RUN_STARTED_EVENT]: RunStartedDetail;
  [SHEET_DETENT_EVENT]: SheetDetentDetail;
  [SKILL_COPY_EVENT]: SkillCopyDetail;
  [SKILLS_CHANGE_EVENT]: SkillsChangeDetail;
  [STATE_EVENT]: StateDetail;
  [SUBMIT_EVENT]: SubmitDetail;
  [TABS_EVENT]: TabsDetail;
  [THEME_EVENT]: { readonly scheme: "light" | "dark" };
  [THREAD_EVENT]: ThreadDetail;
  [THREAD_TITLE_EVENT]: ThreadTitleDetail;
  [THREADS_CHANGE_EVENT]: ThreadsChangeDetail;
  [TOGGLE_EVENT]: ToggleDetail;
  [UNREAD_EVENT]: UnreadDetail;
  [WELCOME_EVENT]: WelcomeDetail;
  [WIDGET_PINNED_EVENT]: WidgetPinnedDetail;
  [WIDGET_SAVED_EVENT]: WidgetSavedDetail;
}
