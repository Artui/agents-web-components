// A page's own look for the states the elements name as parts. ::part() takes no
// attribute selector, so each state is a second name on its element, and one rule per
// name is the whole of the page's side. Each checkbox of the class "state-parts" puts
// the sheet on the page and takes it off again.
const MARK = {
  "subagent-running": "#2563eb",
  "subagent-waiting": "#d97706",
  "subagent-finished": "#059669",
  "subagent-failed": "#dc2626",
  "subagent-cancelled": "#7c3aed",
  "subagent-unfinished": "#6b7280",
  "a2ui-text-field-input-invalid": "#dc2626",
  "a2ui-button-control-primary": "#7c3aed",
  "a2ui-choice-picker-option-selected": "#059669",
  "child-session-link-waiting": "#d97706",
  "child-report-question": "#2563eb",
  "child-report-failed": "#dc2626",
  "tool-card-field-kind-moment": "#7c3aed",
  "place-withheld": "#7c3aed",
  "bar-place-withheld": "#7c3aed",
  "skill-item-active": "#2563eb",
  "skill-scope-personal": "#059669",
  "skill-scope-shared": "#2563eb",
  "routine-delete-status-failed": "#dc2626",
  "routine-last-failed": "#dc2626",
  "routine-input-invalid": "#dc2626",
  "connector-status-connected": "#059669",
  "connector-status-attention": "#d97706",
  "connector-status-refused": "#dc2626",
  "connector-status-unreachable": "#dc2626",
  "connector-status-team-missing": "#7c3aed",
  "connector-tag-new": "#059669",
  "connector-tag-changed": "#dc2626",
  "connector-tag-view-changed": "#d97706",
  "a2ui-save-status-failed": "#dc2626",
  "status-failed": "#dc2626",
  "widgets-status-failed": "#dc2626",
  "export-status-failed": "#dc2626",
  "delete-status-failed": "#dc2626",
  "share-status-failed": "#dc2626",
  "voice-button-recording": "#2563eb",
  "voice-button-transcribing": "#d97706",
  "composer-counter-over": "#dc2626",
  "code-copy-copied": "#059669",
  "code-copy-failed": "#dc2626",
  "approval-field-kind-checkbox": "#7c3aed",
  "approval-field-kind-date": "#2563eb",
  "approval-field-input-invalid": "#dc2626",
};
const TAGS = ["ag-ui-chat", "ag-ui-widget", "ag-ui-widgets"];

const sheet = document.createElement("style");
sheet.textContent = [
  ...Object.entries(MARK).map(
    ([name, color]) =>
      `:is(${TAGS.join(", ")})::part(${name}) { outline: 2px solid ${color}; outline-offset: ${name.startsWith("connector-") ? 2 : -2}px; }`,
  ),
  // Stop needs no part of its own: the element says that a run is in flight.
  "ag-ui-chat[data-running]::part(send) { background: #dc2626; color: #fff; }",
].join("\n");

export function bindStateStyles(signal) {
  for (const box of document.querySelectorAll("input.state-parts")) {
    box.addEventListener("change", () => {
      if (box.checked) {
        document.head.append(sheet);
      } else {
        sheet.remove();
      }
    }, { signal });
  }
  signal?.addEventListener("abort", () => sheet.remove(), { once: true });
}
