// The connectors panel's own rules, adopted after the chat's stylesheet and after
// an editor element's, never inside them. The panel draws its rows, fields,
// buttons and switches with the skill editor's classes, so this holds only what
// is new: statuses, the tool rows with their Ask or Always allow, and the
// waiting screen. Every class here that sets a display has a hidden rule too.
export const CONNECTORS_STYLES = `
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
  color: var(--_danger);
}

.skill-row[data-status="unreachable"] .connector-status,
.skill-row[data-status="off"] .connector-status {
  color: var(--_muted);
}

.connector-reason {
  display: block;
  font-size: var(--_text-xs);
}

.connector-url {
  margin: 0;
  color: var(--_muted);
  font: var(--_text-xs) / 1.4 var(--_code-font);
  overflow-wrap: anywhere;
}

.connector-notice {
  margin: 0;
  padding: 8px 10px;
  border-radius: 6px;
  background: var(--_wash);
  font-size: var(--_text-sm);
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

.connector-form select {
  width: 100%;
  padding: 6px 8px;
  border: 1px solid var(--_border);
  border-radius: 6px;
  background: var(--_input-bg);
  color: inherit;
  font: inherit;
}

.connector-form input[type="url"],
.connector-form input[type="password"] {
  box-sizing: border-box;
  width: 100%;
  padding: 6px 8px;
  border: 1px solid var(--_border);
  border-radius: 6px;
  background: var(--_input-bg);
  color: inherit;
  font: inherit;
}

.connector-form input[readonly] {
  color: var(--_muted);
}

.connector-form .skill-field--bad input {
  border-color: var(--_danger);
}

/* The skill field sets a flex display, so a field the form hides needs this. */
.connector-form .skill-field[hidden] {
  display: none;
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
  padding: 0 6px;
  border: 1px solid var(--_line);
  border-radius: 999px;
  font-size: var(--_text-xs);
}

.connector-tool[data-status="changed"] .connector-tag,
.connector-tool--removed .connector-tag {
  border-color: var(--_danger);
  color: var(--_danger);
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
  padding: 2px 8px;
  border: none;
  background: transparent;
  color: var(--_fg);
  font: inherit;
  line-height: 1.5;
  cursor: pointer;
}

.connector-seg-btn[aria-pressed="true"] {
  background: var(--_accent);
  color: var(--_on-accent);
}

.connector-locked {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

/* The question an editor's Sign out asks, last in the body, over the footer. */
.connector-question {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 8px;
  margin-top: 12px;
  padding: 8px 10px;
  border-radius: 6px;
  background: var(--_wash);
  font-size: var(--_text-sm);
}

.connector-question p {
  flex-basis: 100%;
  margin: 0;
  overflow-wrap: anywhere;
}

.connector-sign-out[aria-disabled="true"],
.connector-write[aria-disabled="true"],
.connector-question .skill-editor-btn[aria-disabled="true"] {
  opacity: 0.5;
  cursor: default;
}

.connector-question[hidden],
.connector-wait[hidden],
.connector-wait-actions[hidden],
.connector-detail-status[hidden],
.connector-tools-head[hidden],
.connector-tools[hidden],
.connector-app-tools[hidden],
.connector-tool[hidden],
.connector-ask[hidden],
.connector-seg[hidden],
.connector-locked[hidden],
.connector-reason[hidden] {
  display: none;
}
`;
