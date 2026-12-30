import { HOVER_LOOK } from "../ui/shell/button_parts.js";
import { FORCED_CHOSEN } from "../ui/shell/forced_styles.js";

// The connectors panel's own rules, adopted after the chat's stylesheet and after
// an editor element's, never inside them. The panel draws its rows, fields,
// buttons and switches with the skill editor's classes, so this holds only what
// is new: statuses, the tool rows with their Ask or Always allow, and the
// waiting screen. The panel view hides what is hidden, whatever its display.
export const CONNECTORS_STYLES: string = `
/* The action a row waits for has the secondary button's hairline. */
.skill-row:is([data-status="auth"], [data-status="sign-in"], [data-status="changed"], [data-status="view-changed"]) > .skill-editor-btn {
  border-color: var(--_border);
}

/* A long name wraps rather than widening the row. */
.skill-row-line {
  display: flex;
  overflow-wrap: anywhere;
}

.connector-status,
.connector-state {
  font-weight: 500;
}

.skill-row[data-status="auth"] .connector-status,
.skill-row[data-status="changed"] .connector-status,
.skill-row[data-status="sign-in"] .connector-status,
.skill-row[data-status="view-changed"] .connector-status,
.connector-detail-status[data-status="auth"] .connector-status {
  color: var(--_fg);
  font-weight: 600;
}

.skill-row[data-status="refused"] .connector-status,
.connector-reason {
  color: var(--_danger-text);
}

.skill-row[data-status="unreachable"] .connector-status,
.skill-row[data-status="unavailable"] .connector-status,
.skill-row[data-status="off"] .connector-status {
  color: var(--_muted);
}

.connector-reason {
  display: block;
  font-size: var(--_text-xs);
  overflow-wrap: anywhere;
}

.connector-url {
  margin: 0;
  color: var(--_muted);
  font: var(--_text-xs) / 1.4 var(--_code-font);
  overflow-wrap: anywhere;
}

.connector-notice {
  margin: 0;
}

.panel-view-body > .connector-notice:not(:first-child) {
  margin-top: 8px;
}

.panel-view-body > .connector-notice + .connector-tools-head {
  margin-top: 12px;
}

.connector-detail-status {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin: 4px 0 0;
  color: var(--_muted);
  font-size: var(--_text-xs);
}

.connector-form input[readonly] {
  color: var(--_muted);
}

.connector-form .skill-field--bad input {
  border-color: var(--_danger);
}

.connector-wait {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: 24px 8px;
  text-align: center;
}

.connector-wait h3,
.connector-wait p {
  margin: 0;
}

.connector-wait-actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 8px;
}

.connector-spinner {
  width: 24px;
  height: 24px;
  border: 2px solid var(--_line);
  border-top-color: var(--_fg);
  border-radius: 50%;
  animation: ag-ui-connector-spin var(--_tool-spin-duration) linear infinite;
}

@keyframes ag-ui-connector-spin {
  to {
    transform: rotate(360deg);
  }
}

@media (prefers-reduced-motion: reduce) {
  .connector-spinner {
    animation: none;
  }
}

.connector-tools-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-top: 4px;
}

.connector-count {
  color: var(--_muted);
  font-size: var(--_text-sm);
}

.connector-tools {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.connector-app-tools {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin-top: 8px;
}

.connector-app-tools-title {
  font-weight: 600;
}

.connector-app-tools-note {
  color: var(--_muted);
  font-size: var(--_text-sm);
}

.connector-tool {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
  padding: 4px 0 8px;
  border-bottom: 1px solid var(--_line);
}

.connector-tool .skill-switch {
  min-width: 0;
}

.connector-tool .skill-switch span {
  min-width: 0;
  overflow-wrap: anywhere;
}

.connector-tool-name {
  font-family: var(--_code-font);
}

.connector-tool--off .connector-tool-name,
.connector-tool--removed {
  color: var(--_muted);
}

.connector-tool--removed .connector-tool-desc {
  font-size: var(--_text-xs);
}

.connector-tag {
  align-self: flex-start;
}

.connector-tool[data-status="changed"] .connector-tag,
.connector-tool--removed .connector-tag {
  color: var(--_danger-text);
}

.connector-ask {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  color: var(--_muted);
  font-size: var(--_text-xs);
}

.connector-seg {
  display: inline-flex;
  border: 1px solid var(--_border);
  border-radius: 6px;
  overflow: hidden;
}

.connector-seg-btn {
  box-sizing: border-box;
  min-height: calc(var(--_control-size-sm) - 2px);
  padding: 2px 8px;
  border: none;
  background: transparent;
  color: var(--_fg);
  font: inherit;
  line-height: 1.4;
  cursor: pointer;
}

.connector-seg-btn[aria-pressed="true"] {
  background: var(--_accent);
  color: var(--_on-accent);
}

.connector-seg-btn:hover:enabled {${HOVER_LOOK}
}

/* The control has a line around the two buttons, which are to be 44px themselves. */
@media (pointer: coarse) {
  .connector-seg {
    --_control-size-sm: var(--ag-ui-control-size-sm, 46px);
  }
}

.connector-locked {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

/* Test again and the primary action take a second line together. Where that line
   cannot hold the two, the pair dissolves and the buttons fill the lines in turn. */
.panel-view-footer {
  container-type: inline-size;
}

@container (width < 230px) {
  .connector-end {
    display: contents;
  }
}

/* The question an editor's Sign out or Remove asks, last in the body, over the footer. */
.connector-question {
  margin-top: 12px;
}

.connector-sign-out[aria-disabled="true"],
.connector-write[aria-disabled="true"],
.connector-question .skill-editor-btn[aria-disabled="true"] {
  opacity: 0.5;
  cursor: default;
}
/* The control clips what is outside it, so the focus ring is drawn on the fill. */
@media (forced-colors: active) {
  .connector-seg-btn[aria-pressed="true"] {${FORCED_CHOSEN}
    outline-color: HighlightText !important;
    outline-offset: -3px;
  }
}
`;
