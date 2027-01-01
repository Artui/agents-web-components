// The answer's shadow stylesheet. Public --ag-ui-* tokens are read into --_*
// aliases on :host only, as the inbox does, so a theme set on an ancestor
// reaches it too. It sets no color-scheme: it sits in the host's own page.
import { BUSY_STYLES } from "../ui/busy/busy_styles.js";
import { BUTTON_BOX, HOVER_LOOK } from "../ui/shell/button_parts.js";
import { FORCED_CHOSEN, FORCED_HOVER } from "../ui/shell/forced_styles.js";
import { inkOf } from "../ui/shell/ink_of.js";
import { readableOn } from "../ui/shell/readable_on.js";

const HOST_STYLES = `
:host {
  --_fg: var(--ag-ui-fg, light-dark(#1b1b1d, #ececee));
  --_bg: var(--ag-ui-bg, light-dark(#ffffff, #161618));
  --_accent: var(--ag-ui-accent, light-dark(#232326, #f0f0f2));
  --_ink-3: var(--ag-ui-ink-3, color-mix(in oklch, var(--_fg) 64%, var(--_bg)));
  --_line: var(--ag-ui-line, color-mix(in oklch, var(--_fg) 11%, var(--_bg)));
  --_hover: var(--ag-ui-hover, color-mix(in oklch, var(--_fg) 6%, var(--_bg)));
  --_ring: var(--ag-ui-ring, color-mix(in oklch, var(--_accent) 40%, var(--_fg)));
  --_danger: var(--ag-ui-danger, light-dark(#b91c1c, #f87171));
  --_accent-text: var(--_accent);
  --_danger-text: var(--_danger);
  --_radius: var(--ag-ui-radius, 8px);
  --_font: var(--ag-ui-font, inherit);
  --_border: var(--ag-ui-border, var(--_line));
  --_text-sm: var(--ag-ui-text-sm, 12.5px);
  --_control-size-md: var(--ag-ui-control-size-md, 30px);
  --_control-radius: var(--ag-ui-control-radius, calc(var(--ag-ui-radius, 12px) * 2 / 3));
  --_avatar-size: var(--ag-ui-avatar-size, 28px);
  --_avatar-radius: var(--ag-ui-avatar-radius, 50%);
  --_action-size: var(--ag-ui-action-size, 28px);
  --_action-icon-size: var(--ag-ui-action-icon-size, 16px);
  --_tool-spin-duration: var(--ag-ui-tool-spin-duration, 0.7s);
  --_spinner-size-set: var(--ag-ui-spinner-size);
  display: inline-block;
  box-sizing: border-box;
  min-width: 0;
  max-width: 100%;
  color: var(--_fg);
  /* Longhands: an inherit fallback inside the font shorthand drops the whole of it. */
  font-family: var(--_font);
  font-size: 14px;
  line-height: 1.45;
}
/* The shades that read on the panel, as the chat makes them. */
@supports (color: ${readableOn("red")}) {
  :host {
    --_accent-text: ${inkOf("var(--_accent)")};
    --_danger-text: ${inkOf("var(--_danger)")};
  }
}
:host([hidden]) {
  display: none;
}
*,
*::before,
*::after {
  box-sizing: border-box;
}
button {
  font: inherit;
  color: inherit;
  cursor: pointer;
}
:is(.trigger, .regenerate, .generate, .stop, .retry) {${BUTTON_BOX}
  border-radius: var(--_control-radius);
}
:is(.trigger, .regenerate, .generate, .stop, .retry):hover {${HOVER_LOOK}
}
.panel:focus {
  outline: none;
}
:is(button, .panel):focus-visible {
  outline: 2px solid var(--_ring);
  outline-offset: 2px;
}
.panel {
  margin-top: 6px;
  padding: 10px 12px;
  border: 1px solid var(--_line);
  border-radius: var(--_radius);
  background: var(--_bg);
  overflow-wrap: anywhere;
}
.body > :first-child {
  margin-top: 0;
}
.body > :last-child {
  margin-bottom: 0;
}
.body pre {
  overflow-x: auto;
}
/* Code reads from the left on any page. An inline piece needs the isolation too. */
.body :is(pre, code) {
  direction: ltr;
  unicode-bidi: isolate;
}
.status {
  margin: 0;
  color: var(--_ink-3);
}
/* The room of the line that comes late, so that the panel does not grow for it. */
.waiting {
  min-height: 1lh;
}
.waiting > p {
  margin: 0;
}
.panel[data-state="failed"] .status:not(.waiting) {
  color: var(--_danger-text);
}
.regenerate,
.generate,
.stop,
.retry {
  margin-top: 8px;
}
.subtitle {
  margin: 0 0 6px;
  font-size: 0.9em;
  color: var(--_ink-3);
  overflow-wrap: anywhere;
}
/* The avatar row lays out as nothing without an avatar, so the body stays the
   panel's own block, exactly as before. */
.answer-row {
  display: contents;
}
.answer-row[data-avatar] {
  display: flex;
  align-items: flex-start;
  gap: 8px;
}
.answer-row[data-avatar] > .body {
  flex: 1;
  min-width: 0;
}
.message-avatar {
  display: flex;
  align-items: center;
  justify-content: center;
  flex: none;
  width: var(--_avatar-size);
  height: var(--_avatar-size);
  overflow: hidden;
  border-radius: var(--_avatar-radius);
}
.message-avatar > * {
  max-width: 100%;
  max-height: 100%;
}
.message-avatar > img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.message-footer {
  margin-top: 8px;
  min-width: 0;
}
.answer-row[data-avatar] ~ .regenerate,
.answer-row[data-avatar] ~ .stop,
.answer-row[data-avatar] ~ .message-actions,
.answer-row[data-avatar] ~ .message-footer {
  margin-inline-start: calc(var(--_avatar-size) + 8px);
}
.answer-note {
  margin: 0;
  font-size: 0.8em;
  color: var(--_ink-3);
  overflow-wrap: anywhere;
}
/* The chat's action row, icon-only, under a done or stopped answer. */
.message-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  margin-top: 6px;
}
.message-action {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: var(--_action-size);
  min-height: var(--_action-size);
  padding: 4px;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: var(--_ink-3);
  position: relative;
}
.message-action:hover {
  background: var(--_hover);
  color: var(--_fg);
}
.message-action-icon {
  display: inline-flex;
  width: var(--_action-icon-size);
  height: var(--_action-icon-size);
}
.message-action-icon .glyph {
  width: 100%;
  height: 100%;
  fill: none;
  stroke: currentColor;
  stroke-width: var(--ag-ui-glyph-stroke, 1.75);
  stroke-linecap: round;
  stroke-linejoin: round;
}
.message-action[aria-pressed="true"],
.message-action--confirmed {
  color: var(--_accent-text);
}
.message-action::after {
  content: attr(data-tooltip);
  position: absolute;
  bottom: calc(100% + 4px);
  inset-inline-start: 0;
  z-index: 1;
  padding: 3px 6px;
  border-radius: 4px;
  background: var(--_fg);
  color: var(--_bg);
  font-size: 11px;
  line-height: 1.4;
  white-space: nowrap;
  pointer-events: none;
  opacity: 0;
}
.message-action:hover::after,
.message-action:focus-visible::after {
  opacity: 1;
}
@media (hover: none) {
  .message-action::after {
    content: none;
  }
}
@media (pointer: coarse) {
  :host {
    --_action-size: var(--ag-ui-action-size, 44px);
    --_control-size-md: var(--ag-ui-control-size-md, 44px);
  }
}
[hidden] {
  display: none !important;
}
/* A control and a turning ring are nothing to read where the page is printed. */
@media print {
  .retry,
  span.busy-spinner {
    display: none;
  }
}
/* A pressed thumb keeps its fill under the pointer, which is still on it after the press. */
@media (forced-colors: active) {
  button:is(.message-action, .trigger, .regenerate, .generate, .stop, .retry):hover {${FORCED_HOVER}
  }
  button.message-action[aria-pressed="true"] {${FORCED_CHOSEN}
  }
  .message-action::after {
    forced-color-adjust: auto;
  }
}
`;

export const ANSWER_STYLES: string = [HOST_STYLES, BUSY_STYLES].join("\n");
