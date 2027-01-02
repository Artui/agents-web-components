// The shadow stylesheet, composed from one module per concern. Each module is
// a plain string constant so the element can adopt the whole sheet without a
// build-time CSS pipeline, and the shadow boundary scopes every class name.
//
// The list below is in cascade order, and that order is load-bearing: two
// rules of equal specificity resolve by which comes later, and several
// modules restate a state another module set at rest. A module moves in this
// list only with a browser test that pins what the move changes. The split
// that produced these modules moved no rule, so the composed sheet is the
// single stylesheet it replaced: the rules and their order are unchanged and
// only comments differ, which is also why a few small rules still sit in a
// neighbouring concern's module.
//
// The features the element loads on first use (the skill editor, routines and
// connectors panels, the sub-agent progress, the skills menu) bring their own
// module: composeStyles takes what has loaded and puts each in the slot it
// held when the sheet was one string, so a loaded feature cascades exactly as
// it did, and a sheet without it has none of its rules.
//
// Every module is a template literal: a backtick or a dollar-brace inside a
// CSS comment ends it, and tsc reports the error far from the edit.

import { BUSY_STYLES } from "./busy/busy_styles.js";
import { CHART_STYLES } from "./charts/chart_styles.js";
import { ATTACHMENT_STYLES } from "./composer/attachment_styles.js";
import { COMPOSER_STYLES } from "./composer/composer_styles.js";
import { SKILL_STYLES } from "./composer/skill_styles.js";
import { DRAWER_ROUTINE_STYLES } from "./history/drawer_routine_styles.js";
import { HISTORY_STYLES } from "./history/history_styles.js";
import { LOAD_FAILURE_STYLES } from "./history/load_failure_styles.js";
import { APPROVAL_STYLES } from "./interrupts/approval_styles.js";
import { CONFIRMATION_STYLES } from "./interrupts/confirmation_styles.js";
import { QUESTION_STYLES } from "./interrupts/question_styles.js";
import { MODEL_FILE_STYLES } from "./model_files/model_file_styles.js";
import { PLACE_STYLES } from "./place/place_styles.js";
import { COLLAPSE_STYLES } from "./placement/collapse_styles.js";
import { DOCK_STYLES } from "./placement/dock_styles.js";
import { EMBEDDED_STYLES } from "./placement/embedded_styles.js";
import { LAUNCHER_STYLES } from "./placement/launcher_styles.js";
import { PAGE_STYLES } from "./placement/page_styles.js";
import { PRESET_STYLES } from "./placement/preset_styles.js";
import { RESIZE_STYLES } from "./placement/resize_styles.js";
import { SHEET_STYLES } from "./placement/sheet_styles.js";
import { SIDEBAR_STYLES } from "./placement/sidebar_styles.js";
import { SMALL_VIEWPORT_STYLES } from "./placement/small_viewport_styles.js";
import { CHILD_SESSION_REPORT_STYLES } from "./progress/child_session_report_styles.js";
import { CONNECTOR_PROVENANCE_STYLES } from "./progress/connector_provenance_styles.js";
import { MCP_APP_VIEW_STYLES } from "./progress/mcp_app_view_styles.js";
import { RUN_NOTICE_STYLES } from "./progress/run_notice_styles.js";
import { THOUGHTS_STYLES } from "./progress/thoughts_styles.js";
import { TOOL_GROUP_STYLES } from "./progress/tool_group_styles.js";
import { TOOL_STEP_STYLES } from "./progress/tool_step_styles.js";
import { BUTTON_STYLES } from "./shell/button_styles.js";
import { FRAME_STYLES } from "./shell/frame_styles.js";
import { HEADER_MENU_STYLES } from "./shell/header_menu_styles.js";
import { PANEL_VIEW_STYLES } from "./shell/panel_view_styles.js";
import { SELECT_STYLES } from "./shell/select_styles.js";
import { THEME_STYLES } from "./shell/theme_styles.js";
import { TOKEN_STYLES } from "./shell/token_styles.js";
import { CLASSIC_STYLES } from "./themes/classic_styles.js";
import { CLASSIC_TOKENS } from "./themes/classic_tokens.js";
import { CODE_STYLES } from "./themes/code_styles.js";
import { CODE_TOKENS } from "./themes/code_tokens.js";
import { LEDGER_STYLES } from "./themes/ledger_styles.js";
import { LEDGER_TOKENS } from "./themes/ledger_tokens.js";
import { MODERN_STYLES } from "./themes/modern_styles.js";
import { QUIET_STYLES } from "./themes/quiet_styles.js";
import { SCHEME_STYLES } from "./themes/scheme_styles.js";
import { SOFT_STYLES } from "./themes/soft_styles.js";
import { SOFT_TOKENS } from "./themes/soft_tokens.js";
import { ANSWERED_BY_MODEL_STYLES } from "./transcript/answered_by_model_styles.js";
import { ATTACHMENT_CHIP_STYLES } from "./transcript/attachment_chip_styles.js";
import { CITATION_STYLES } from "./transcript/citation_styles.js";
import { GREETING_STYLES } from "./transcript/greeting_styles.js";
import { MESSAGE_ACTION_STYLES } from "./transcript/message_action_styles.js";
import { MESSAGE_STYLES } from "./transcript/message_styles.js";
import { TRANSCRIPT_STYLES } from "./transcript/transcript_styles.js";
import { WELCOME_STYLES } from "./welcome/welcome_styles.js";

/** The rules of the features loaded on first use, each once its chunk has arrived. */
export interface LazyStyles {
  readonly controls?: string;
  readonly skillEditor?: string;
  readonly skillOnly?: string;
  readonly routines?: string;
  readonly howItWorks?: string;
  readonly connectors?: string;
  readonly namedAgents?: string;
  readonly subagents?: string;
  readonly skillsMenu?: string;
}

/** The element's built-in sheet, with the rules of each loaded feature in its slot. */
export function composeStyles(lazy: LazyStyles = {}): string {
  return [
    // Quiet's tokens are the defaults; each theme's tokens follow, then the
    // scheme, then density, so density="compact" outranks a theme's own scale.
    TOKEN_STYLES,
    CLASSIC_TOKENS,
    CODE_TOKENS,
    SOFT_TOKENS,
    LEDGER_TOKENS,
    SCHEME_STYLES,
    THEME_STYLES,
    PRESET_STYLES,
    PAGE_STYLES,
    // Ahead of the phone block and no heavier than it: a docked panel is still
    // full-bleed on a phone.
    DOCK_STYLES,
    SMALL_VIEWPORT_STYLES,
    // The opt-in bottom sheet restates the phone shape above at the same weight.
    SHEET_STYLES,
    SIDEBAR_STYLES,
    LAUNCHER_STYLES,
    EMBEDDED_STYLES,
    FRAME_STYLES,
    COLLAPSE_STYLES,
    // The shared button, ahead of every card, row and view that places one.
    BUTTON_STYLES,
    // What a button looks like while it works: heavier than the button's own box, wherever that is drawn.
    BUSY_STYLES,
    TRANSCRIPT_STYLES,
    GREETING_STYLES,
    WELCOME_STYLES,
    MESSAGE_STYLES,
    THOUGHTS_STYLES,
    TOOL_STEP_STYLES,
    lazy.subagents ?? "",
    RESIZE_STYLES,
    COMPOSER_STYLES,
    PLACE_STYLES,
    ATTACHMENT_STYLES,
    CHART_STYLES,
    RUN_NOTICE_STYLES,
    MCP_APP_VIEW_STYLES,
    ATTACHMENT_CHIP_STYLES,
    CONFIRMATION_STYLES,
    MESSAGE_ACTION_STYLES,
    APPROVAL_STYLES,
    QUESTION_STYLES,
    lazy.skillsMenu ?? "",
    SKILL_STYLES,
    HISTORY_STYLES,
    LOAD_FAILURE_STYLES,
    // New modules with no rule restated elsewhere; ahead of the themes like the rest.
    PANEL_VIEW_STYLES,
    SELECT_STYLES,
    // What only the editors draw of the shared controls, ahead of the editors themselves.
    lazy.controls ?? "",
    lazy.skillEditor ?? "",
    lazy.skillOnly ?? "",
    lazy.routines ?? "",
    lazy.howItWorks ?? "",
    DRAWER_ROUTINE_STYLES,
    ANSWERED_BY_MODEL_STYLES,
    CHILD_SESSION_REPORT_STYLES,
    CITATION_STYLES,
    MODEL_FILE_STYLES,
    // The step group restates, inside a group, card rules the modules above set
    // at rest; it outweighs them rather than relying on order, and sits ahead
    // of the themes so a theme restating a group rule at equal weight wins.
    TOOL_GROUP_STYLES,
    // Each theme's structure comes last: it restates rules the modules above
    // set at rest, at equal weight.
    CLASSIC_STYLES,
    CODE_STYLES,
    MODERN_STYLES,
    QUIET_STYLES,
    SOFT_STYLES,
    LEDGER_STYLES,
    // After the themes: it restates, inside the More menu, the header button ink
    // each theme sets, at the same weight.
    HEADER_MENU_STYLES,
    // Appended after the whole sheet, where the chat added it before it loaded apart.
    lazy.connectors ?? "",
    lazy.namedAgents ?? "",
    CONNECTOR_PROVENANCE_STYLES,
  ].join("");
}
