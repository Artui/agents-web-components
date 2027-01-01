// The inbox's shadow stylesheet. Public --ag-ui-* tokens are read into --_*
// aliases on :host only, as the thread list does, so a theme set on an ancestor
// reaches it too. It sets no color-scheme: it sits in the host's own chrome.
import { BUTTON_BOX, DECISION_BOX, HOVER_LOOK, PRIMARY_LOOK } from "../ui/shell/button_parts.js";
import { FORCED_CHOSEN, FORCED_HOVER } from "../ui/shell/forced_styles.js";
import { inkOf } from "../ui/shell/ink_of.js";
import { readableOn } from "../ui/shell/readable_on.js";

export const INBOX_STYLES: string = `
:host {
  --_disabled-opacity: var(--ag-ui-disabled-opacity, 0.5);
  --_fg: var(--ag-ui-fg, light-dark(#1b1b1d, #ececee));
  --_bg: var(--ag-ui-bg, light-dark(#ffffff, #161618));
  --_accent: var(--ag-ui-accent, light-dark(#232326, #f0f0f2));
  --_ink-3: var(--ag-ui-ink-3, color-mix(in oklch, var(--_fg) 64%, var(--_bg)));
  --_line: var(--ag-ui-line, color-mix(in oklch, var(--_fg) 11%, var(--_bg)));
  --_hover: var(--ag-ui-hover, color-mix(in oklch, var(--_fg) 6%, var(--_bg)));
  --_ring: var(--ag-ui-ring, color-mix(in oklch, var(--_accent) 40%, var(--_fg)));
  --_danger: var(--ag-ui-danger, light-dark(#b91c1c, #f87171));
  --_danger-text: var(--_danger);
  --_waiting: var(--ag-ui-waiting, light-dark(#b54708, #fdb022));
  --_radius: var(--ag-ui-radius, 8px);
  --_font: var(--ag-ui-font, inherit);
  --_border: var(--ag-ui-border, var(--_line));
  --_on-accent: var(--ag-ui-on-accent, light-dark(#ffffff, #111111));
  --_control-size-lg: var(--ag-ui-control-size-lg, 36px);
  --_control-radius: var(--ag-ui-control-radius, calc(var(--ag-ui-radius, 12px) * 2 / 3));
  position: relative;
  display: inline-block;
  box-sizing: border-box;
  min-width: 0;
  color: var(--_fg);
  /* Longhands: an inherit fallback inside the font shorthand drops the whole of it. */
  font-family: var(--_font);
  font-size: 14px;
  line-height: 1.35;
}
/* The colour that reads on the accent, and the shade of a host's danger that reads on the
   panel, as the chat makes them. */
@supports (color: ${readableOn("red")}) {
  :host {
    --_on-accent: var(--ag-ui-on-accent, ${readableOn("var(--_accent)")});
    --_danger-made: ${inkOf("var(--ag-ui-danger)")};
    --_danger-text: var(--_danger-made, var(--_danger));
  }
}
@media (pointer: coarse) {
  :host {
    --_control-size-lg: var(--ag-ui-control-size-lg, 44px);
  }
}
:host([variant="list"]) {
  display: block;
}
:host([hidden]) {
  display: none;
}
*,
*::before,
*::after {
  box-sizing: border-box;
}
/* Each button's own rule follows, so this one only clears the browser's. */
button {
  padding: 0;
  border: 0;
  background: none;
  color: inherit;
  font: inherit;
  cursor: pointer;
}
.badge {
  position: relative;
  display: inline-grid;
  place-items: center;
  width: 36px;
  height: 36px;
  border-radius: var(--_radius);
}
/* The badge sits in the host's bar, whose colour only its text tells: tint from that,
   not from the popover's own surface, or the icon is lost on a dark bar. */
.badge:hover {
  background: color-mix(in srgb, currentColor 12%, transparent);
}
.badge[aria-expanded="true"] {
  background: color-mix(in srgb, currentColor 20%, transparent);
}
.badge svg,
.badge ::slotted(:is(svg, img)) {
  width: 20px;
  height: 20px;
}
.count {
  position: absolute;
  inset-block-start: 2px;
  inset-inline-end: 2px;
  min-width: 18px;
  height: 18px;
  padding: 0 5px;
  border-radius: 999px;
  background: var(--_waiting);
  color: var(--_bg);
  font-size: 11px;
  font-weight: 600;
  line-height: 18px;
  text-align: center;
}
.panel {
  position: absolute;
  z-index: calc(var(--ag-ui-z-index, 2147483000) + 1);
  inset-block-start: calc(100% + 6px);
  inset-inline-end: 0;
  width: min(22rem, calc(100vw - 16px));
  transform: translateX(var(--_shift, 0px));
  max-height: min(28rem, 70vh);
  overflow-y: auto;
  padding: 6px;
  border: 1px solid var(--_line);
  border-radius: calc(var(--_radius) + 2px);
  background: var(--_bg);
  color: var(--_fg);
  box-shadow: 0 8px 24px color-mix(in oklch, var(--_fg) 18%, transparent);
}
:host([variant="list"]) .panel {
  position: static;
  transform: none;
  width: auto;
  max-height: none;
  overflow: visible;
  padding: 0;
  border: 0;
  border-radius: 0;
  background: none;
  color: inherit;
  box-shadow: none;
}
.heading {
  margin: 0;
  padding: 6px 10px 4px;
  color: var(--_ink-3);
  font-size: 12px;
  font-weight: 600;
}
.list {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.row {
  min-width: 0;
  border-radius: var(--_radius);
}
.row:hover {
  background: var(--_hover);
}
.row-main {
  display: grid;
  grid-template-columns: 8px minmax(0, 1fr);
  column-gap: 10px;
  row-gap: 2px;
  align-items: center;
  width: 100%;
  padding: 8px 10px;
  border-radius: inherit;
  text-align: start;
}
.row-main[data-detail] {
  grid-template-columns: 8px minmax(0, 1fr) auto;
}
.row-main[data-custom] {
  display: block;
}
.time {
  color: var(--_ink-3);
  font-size: 12px;
  white-space: nowrap;
}
.actions {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  padding-block: 0 8px;
  padding-inline: 28px 10px;
}
.action {${BUTTON_BOX}${DECISION_BOX}
  border-radius: var(--_control-radius);
  font-weight: 500;
  overflow-wrap: anywhere;
}
.approve {${PRIMARY_LOOK}
  font-weight: 600;
}
.action:hover:enabled:not([aria-disabled="true"]) {${HOVER_LOOK}
}
.action:is(:disabled, [aria-disabled="true"]) {
  opacity: var(--_disabled-opacity);
  cursor: default;
}
.retry {
  display: block;
  margin: 0 10px 8px;
}
.decision {
  align-self: center;
  margin: 0;
  font-size: 13px;
  font-weight: 600;
}
.answer-error {
  flex-basis: 100%;
  margin: 0;
  color: var(--_danger-text);
  font-size: 13px;
}
button:focus-visible,
.wording:focus-visible,
.panel:focus-visible {
  outline: 2px solid var(--_ring);
  outline-offset: -2px;
}
/* Around a filled answer, where a ring inside its fill is not seen. */
.action:focus-visible {
  outline-offset: 1px;
}
.mark {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  box-shadow: inset 0 0 0 2px var(--_waiting);
}
.title,
.summary {
  min-width: 0;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.title {
  font-weight: 600;
}
.agent {
  color: var(--_ink-3);
  font-weight: 400;
}
.summary {
  grid-column: 2 / -1;
  color: var(--_ink-3);
  font-size: 13px;
}
/* What Approve and Deny answer, whole: its lines kept, a long word broken. The half
   line at the limit is a first sign that a long one goes on. */
.wording {
  max-height: 9.5lh;
  margin-block: 0 8px;
  margin-inline: 28px 10px;
  overflow-y: auto;
  color: var(--_fg);
  font-size: 13px;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
/* A platform may hide the scrollbar until it moves, so a box and a shade at the edge
   with more past it say that this one scrolls. The first two layers move with the text
   and cover the shade at the end they reach. */
.wording[data-scrolls] {
  max-height: calc(9.5lh + 8px);
  padding: 6px 8px;
  border: 1px solid var(--_line);
  border-radius: calc(var(--_radius) - 2px);
  background:
    linear-gradient(var(--_bg) 40%, transparent) top / 100% 28px no-repeat local,
    linear-gradient(transparent, var(--_bg) 60%) bottom / 100% 28px no-repeat local,
    linear-gradient(color-mix(in oklch, var(--_fg) 16%, transparent), transparent) top / 100% 10px no-repeat scroll,
    linear-gradient(transparent, color-mix(in oklch, var(--_fg) 16%, transparent)) bottom / 100% 10px no-repeat scroll,
    var(--_bg);
}
.wording ol {
  margin: 0;
  padding-inline-start: 20px;
}
.wording li + li {
  margin-block-start: 6px;
}
.kind {
  color: var(--_waiting);
  font-weight: 600;
}
.destructive {
  color: var(--_danger-text);
  font-weight: 600;
}
.empty,
.loading,
.failed,
.stale {
  margin: 0;
  padding: 8px 10px;
  color: var(--_ink-3);
}
/* A host's footer gets a rule above it and the rows' inset; its own styles win. */
.footer ::slotted(*) {
  display: block;
  margin-block-start: 4px;
  padding: 8px 10px;
  border-block-start: 1px solid var(--_line);
}
.footer ::slotted(a) {
  color: var(--_fg);
  font-size: 13px;
  font-weight: 600;
  text-decoration: none;
}
.footer ::slotted(a:hover) {
  text-decoration: underline;
}
.footer ::slotted(a:focus-visible) {
  outline: 2px solid var(--_ring);
  outline-offset: -2px;
}
[hidden] {
  display: none !important;
}
.footer ::slotted([hidden]) {
  display: none;
}
@media (forced-colors: active) {
  .badge {
    border: 1px solid ButtonText;
  }
  .approve:enabled,
  .count {${FORCED_CHOSEN}
  }
  .badge:hover,
  .action:hover:enabled:not([aria-disabled="true"]) {${FORCED_HOVER}
  }
  .mark {
    border: 2px solid CanvasText;
  }
}
`;
