/**
 * The README's parts list, checked against the parts the component sets.
 *
 * Part names are declared public API there ("additions are non-breaking; renames
 * are breaking"), and a host cannot style what it cannot know exists — a name
 * guessed wrong fails silently, so an undocumented part is not a part. The list
 * was thorough and still missed an entire feature: all twelve checkpoint-panel
 * parts, plus five strays from other features. It drifted because nothing read
 * it.
 *
 * Literal part names are collected from the source, so a new one that never
 * reaches the README fails here. The runtime-assembled names cannot be read that
 * way, so they are listed below with the call site that supplies each modifier —
 * and the *number* of such call sites is asserted, so adding one without
 * extending this list fails too.
 */

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/** Parts assembled at runtime, by the call site that builds them. */
const DYNAMIC: Record<string, readonly string[]> = {
  // unsaved_line, over the name its caller gives: beside Share and Turn off, and beside Ask it.
  unsaved_line: ["skill-share-unsaved", "named-agent-ask-unsaved"],
  // connectors_view #asksFirst(kind, …) — what a connector's Sign out and Remove ask.
  connectors_view: [
    "connector-sign-out-question",
    "connector-sign-out-prompt",
    "connector-sign-out-note",
    "connector-sign-out-agree",
    "connector-remove-question",
    "connector-remove-prompt",
    "connector-remove-note",
    "connector-remove-agree",
  ],
  // skill_move line(name, …) and button(name, …) — the question about a skill's scope.
  skill_move: [
    "skill-share",
    "skill-share-prompt",
    "skill-share-who",
    "skill-share-check",
    "skill-share-agent",
    "skill-share-agree",
    "skill-share-cancel",
  ],
  // ag_ui_chat #iconElement(slotName, part, …) — the header mark and the launcher's.
  "#iconElement": ["icon", "launcher-icon"],
  // ag_ui_chat #headerButton(modifier, …) — history / checkpoints / new / collapse.
  "#headerButton": [
    "header-button",
    "history-button",
    "checkpoints-button",
    "new-button",
    "collapse-button",
    "more-button",
  ],
  // mcp_apps viewPart(tag, name) — the boxes of an MCP App's stage.
  view_part: [
    "mcp-app-stage",
    "mcp-app-exit",
    "mcp-app-loading",
    "mcp-app-provenance",
    "mcp-app-refused",
  ],
  // welcome_lines line(name, …) — what the welcome says, in either form.
  welcome_lines: ["welcome-hello", "welcome-text"],
  // how_it_works_view box(tag, name) — a row of How this works.
  how_it_works_view: ["how-rows", "how-row", "how-words", "how-name", "how-text"],
  // panel_view fail({ part }) — each view and element names the line that says what did not come.
  panel_view: [
    "skill-unavailable",
    "routine-unavailable",
    "connector-unavailable",
    "editor-unavailable",
  ],
  // waiting_mark waitingMark(control, name, …) — a collapsed chat that waits for the person.
  waiting_mark: [
    "launcher-waiting",
    "launcher-waiting-mark",
    "sheet-strip-waiting",
    "sheet-strip-waiting-mark",
  ],
  // mark_payload markPayload(body, formatted) — a region's own part, then its state.
  mark_payload: [
    "tool-card-args-formatted",
    "tool-card-args-raw",
    "tool-card-result-formatted",
    "tool-card-result-raw",
    "confirm-args-formatted",
    "confirm-args-raw",
    "consent-arguments-formatted",
    "consent-arguments-raw",
  ],
  // raw_payload_toggle rawPayloadToggle(…, part) — the card that asks names its own.
  raw_payload_toggle: ["confirm-raw-toggle", "consent-raw-toggle"],
  // readable_payload fillCell — the kind of a value that is not plain text.
  readable_payload: [
    "tool-card-field-value-empty",
    "tool-card-field-value-count",
    "tool-card-field-value-json",
    "tool-card-field-value-boolean",
    "tool-card-field-item-empty",
    "tool-card-field-item-count",
    "tool-card-field-item-boolean",
  ],
  // result_rows renderRow — the catalog's kind of a row's field; any other word of a server's is its own.
  result_rows: ["tool-card-field-kind-moment", "tool-card-field-kind-duration"],
  // approval_fields buildApprovalFields: the kind of control an argument is edited in.
  approval_fields: [
    "approval-field-kind-text",
    "approval-field-kind-number",
    "approval-field-kind-checkbox",
    "approval-field-kind-select",
    "approval-field-kind-date",
  ],
  // ag_ui_chat #appendNotice(icon, text, kind).
  run_notice: [
    "run-notice",
    "run-notice-interrupted",
    "run-notice-attachment-pending",
    "run-notice-compaction",
    "run-notice-skill",
    "run-notice-guide",
    "run-notice-history-replaced",
    "run-notice-chart-undrawable",
    "run-notice-surface",
    "run-notice-not-connected",
    "run-notice-round-limit",
    // The one control a notice may carry, by what it does.
    "run-notice-undo",
    "run-notice-continue",
  ],
  // The buttons under a failed run, one helper's parameter.
  "#offer part": ["run-error-offer", "run-error-continue"],
  // a2ui Surface #decorate: `a2ui-<kebab-case type>` on each component it draws.
  a2ui_component: [
    "a2ui-text",
    "a2ui-image",
    "a2ui-icon",
    "a2ui-row",
    "a2ui-column",
    "a2ui-list",
    "a2ui-card",
    "a2ui-divider",
    "a2ui-button",
    "a2ui-text-field",
    "a2ui-check-box",
    "a2ui-choice-picker",
  ],
  // ag_ui_chat message bubbles, by role.
  bubble: ["message", "message-user", "message-assistant"],
  // message_avatar's wrapper, by role.
  message_avatar: ["avatar", "avatar-user", "avatar-assistant"],
  approval_card: [
    "approval-button",
    "approval-approve",
    "approval-deny",
    "approval-mode",
    "approval-mode-json",
    "approval-mode-fields",
  ],
  // thread_drawer iconButton(name, …) — the drawer's marks.
  thread_drawer: ["drawer-close", "drawer-row-rename", "drawer-row-delete"],
  confirmation_card: ["confirm-button", "confirm-confirm", "confirm-cancel", "confirm-always"],
  // message_action_button messageActionButton(modifier, …) — retry / copy / thumbs — and
  // host_action_button hostActionButton (message-action-<id>, its label holder when it has no icon),
  // and the icon holder inside each, which a host restyles to swap the mark.
  message_actions: [
    "message-action",
    "message-action-retry",
    "message-action-copy",
    "message-action-up",
    "message-action-down",
    "message-action-icon",
    "message-action-icon-retry",
    "message-action-icon-copy",
    "message-action-icon-up",
    "message-action-icon-down",
    "message-action-label",
  ],
  // tool_step_group #refresh -- the group's state, beside its base part.
  tool_step_group: [
    "tool-group",
    ...["waiting", "held", "running", "done", "error", "interrupted", "declined"].flatMap(
      (state) => [`tool-group-${state}`, `tool-group-icon-${state}`],
    ),
  ],
  // subagent_panel #nameStates and #recordStep -- what the panel, its line and a step are drawn as.
  subagent_panel: ["subagent", "subagent-status"]
    .flatMap((own) =>
      ["running", "waiting", "finished", "failed", "cancelled", "unfinished"].map(
        (state) => `${own}-${state}`,
      ),
    )
    .concat("subagent-step-done", "subagent-step-failed"),
  // inputs/utils bindChecks(…, part) -- a message's severity, and the control it makes invalid.
  a2ui_checks: [
    ...["text-field", "check-box", "choice-picker"].flatMap((type) => [
      `a2ui-${type}-message-error`,
      `a2ui-${type}-message-warning`,
    ]),
    "a2ui-text-field-input-invalid",
    "a2ui-check-box-input-invalid",
    "a2ui-choice-picker-invalid",
  ],
  checkpoint_menu: ["checkpoint-action", "checkpoint-resume", "checkpoint-fork"],
  // resize_handle createResizeHandle(grip, …) — one per edge and corner.
  resize_handle: [
    "resize-handle",
    "resize-handle-top",
    "resize-handle-bottom",
    "resize-handle-left",
    "resize-handle-right",
    "resize-handle-top-left",
    "resize-handle-top-right",
    "resize-handle-bottom-left",
    "resize-handle-bottom-right",
  ],
  // tool_call_card #section(kind, …) — the arguments and result regions.
  tool_call_card: [
    ...["pending", "deferred", "held", "done", "error", "declined", "interrupted"].map(
      (status) => `tool-card-icon-${status}`,
    ),
    "tool-card",
    "tool-card-pending",
    "tool-card-deferred",
    "tool-card-held",
    "tool-card-done",
    "tool-card-error",
    "tool-card-declined",
    "tool-card-interrupted",
    "tool-card-status",
    "tool-card-status-pending",
    "tool-card-status-deferred",
    "tool-card-status-held",
    "tool-card-status-done",
    "tool-card-status-error",
    "tool-card-status-declined",
    "tool-card-status-interrupted",
    "tool-card-args",
    "tool-card-result",
    "tool-card-section",
    "tool-card-args-section",
    "tool-card-result-section",
    "tool-card-section-label",
    "tool-card-args-label",
    "tool-card-result-label",
  ],
  // build_skill_view add(to, tag, text, part): a skill the person may only read.
  build_skill_view: [
    "skill-view-notice",
    "managed-reason",
    "managed-link",
    "skill-view",
    "skill-view-text",
  ],
  // The editors and render_citations: a part that takes a second name with its state.
  "parts with a state": [
    "skill-row",
    "skill-row-off",
    "skill-row-read-only",
    "skill-input-invalid",
    "routine-row",
    "routine-row-paused",
    "routine-input-invalid",
    "connector-seg-button",
    "connector-seg-button-pressed",
    "connector-input-invalid",
    "connector-status-attention",
    "connector-status-refused",
    "connector-status-unreachable",
    "connector-status-connected",
    "connector-status-team-missing",
    "connector-tag",
    "connector-tag-new",
    "connector-tag-changed",
    "connector-tag-view-changed",
    "connector-tag-removed",
    "citation-quote",
    "citation-quote-content",
    "citation-quote-marker",
    "child-report",
    "child-report-question",
    "child-report-failed",
    "skill-item-active",
    "skill-scope",
    "skill-scope-personal",
    "skill-scope-shared",
  ],
  // widget/utils markFailed(line, name, failed) -- the line that says what came of it.
  "widget markFailed()": [
    "status-failed",
    "widgets-status-failed",
    "export-status-failed",
    "delete-status-failed",
    "share-status-failed",
  ],
  // ag_ui_threads #row: mark mark-<status>, one per row the store marks.
  "#row mark": ["mark", "mark-running", "mark-waiting", "mark-failed", "mark-unread"],
  // ag_ui_threads #row: the row, the open one, and one nested under another.
  "#row state": ["row", "row-active", "row-child"],
  // refusable_fields add(key, …): each text and amount of a named agent's forms.
  "named agent field": [
    "named-agent-input",
    "named-agent-name-input",
    "named-agent-description-input",
    "named-agent-instructions-input",
    "named-agent-run-usd-input",
    "named-agent-day-usd-input",
  ],
  // ag_ui_inbox #action(name, …): the two answers to an approval.
  "inbox #action": ["approve-button", "deny-button"],
  // ag_ui_inbox slotted(name) and #actions: a line named by what it says.
  "inbox lines": ["empty", "loading", "failed", "decision", "answer-error"],
  // widget/utils part(): the frame of the widget and of the list of them, one name per call.
  "widget part()": [
    "widget",
    "delete",
    "delete-question",
    "delete-prompt",
    "delete-shared",
    "delete-cancel",
    "delete-agree",
    "delete-status",
    "share",
    "share-question",
    "share-prompt",
    "share-who",
    "share-check",
    "share-snapshot",
    "share-cancel",
    "share-agree",
    "share-status",
    "header",
    "title",
    "pin",
    "refresh",
    "saved",
    "surface",
    "messages",
    "withheld",
    "unread",
    "status",
    "retry",
    "frozen",
    "widgets",
    "widgets-messages",
    "widgets-status",
    "widgets-empty",
    "widgets-retry",
    "consent",
    "consent-prompt",
    "consent-tool",
    "consent-arguments",
    "consent-decline",
    "consent-agree",
  ],
};

/**
 * How many `setAttribute("part", …)` calls build their value rather than stating
 * it. Every one is accounted for in {@link DYNAMIC}; a new one moves this number,
 * which is the point. `helper` counts the templates that reach one through the
 * inbox's `made()` or the thread list's `make()`.
 */
const RUNTIME_ASSEMBLED = { template: 40, variable: 15, helper: 3 };

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      return sources(path);
    }
    return entry.name.endsWith(".ts") ? [readFileSync(path, "utf8")] : [];
  });
}

const SOURCE = sources("src").join("\n");
/** The README and each page of the docs site, read as one. */
const README = [
  "README.md",
  ...readdirSync("docs")
    .filter((name) => name.endsWith(".md"))
    .map((name) => join("docs", name)),
]
  .map((path) => readFileSync(path, "utf8"))
  .join("\n\n");

/** Every part name stated outright, one per token (a value may hold two). */
function literalParts(): string[] {
  const found = new Set<string>();
  for (const match of SOURCE.matchAll(/setAttribute\("part", "([^"]+)"\)/g)) {
    for (const token of (match[1] ?? "").split(" ")) {
      found.add(token);
    }
  }
  for (const match of SOURCE.matchAll(/textButton\(\s*"[^"]+",\s*"([^"]+)"/g)) {
    found.add(match[1] ?? "");
  }
  for (const match of SOURCE.matchAll(/\bma(?:k|d)e\(\s*"[^"]*",\s*"[^"]*",\s*"([^"]+)"/g)) {
    found.add(match[1] ?? "");
  }
  for (const match of SOURCE.matchAll(/nameState\([^"`]+"([^"]+)"/g)) {
    found.add(match[1] ?? "");
  }
  return [...found];
}

function count(pattern: RegExp): number {
  return [...SOURCE.matchAll(pattern)].length;
}

describe("the README's parts list", () => {
  it("names every part the component sets", () => {
    const documented = new Set(
      [...README.matchAll(/`([a-z][a-z0-9-]*)`/g)].map((match) => match[1] ?? ""),
    );
    const missing = [...literalParts(), ...Object.values(DYNAMIC).flat()]
      .filter((part) => !documented.has(part))
      .sort();

    expect(missing).toEqual([]);
  });

  it("accounts for every part it cannot read from the source", () => {
    // The literal scan above cannot see a value built from a modifier. These
    // counts are the tripwire: add a template or variable form and this fails,
    // pointing at the list that has to grow with it.
    expect({
      template: count(/setAttribute\("part", `/g),
      variable: count(/setAttribute\("part", [a-z][A-Za-z]*\)/g),
      helper: count(/\bma(?:k|d)e\(\s*"[^"]*",\s*[^,]+,\s*`/g),
    }).toEqual(RUNTIME_ASSEMBLED);
  });
});
