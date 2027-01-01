import { A2UI_STYLES } from "../a2ui/a2ui_styles.js";
import { BUSY_STYLES } from "../ui/busy/busy_styles.js";
import { CHART_STYLES } from "../ui/charts/chart_styles.js";
import {
  NOT_SHOWN_LINE_STYLES,
  NOT_SHOWN_ROW_STYLES,
} from "../ui/progress/arguments_not_shown_styles.js";
import { BUTTON_BOX, DECISION_BOX, HOVER_LOOK, PRIMARY_LOOK } from "../ui/shell/button_parts.js";
import { FORCED_CHOSEN, FORCED_HOVER } from "../ui/shell/forced_styles.js";
import { inkOf } from "../ui/shell/ink_of.js";
import { readableOn } from "../ui/shell/readable_on.js";

// The widget's shadow stylesheet and the spinner's rules, then the a2ui rules its surface is drawn
// with and the rules inside a chart, which a chat has in its own sheet. Public
// --ag-ui-* tokens are read into --_* aliases on :host only, as the answer
// does, so a theme set on an ancestor reaches it too; every alias those rules
// use, and each colour a chart names itself, is declared here (a test holds
// that), since no chat is around to declare it. It sets no color-scheme: it
// sits in the host's page.
const HOST_STYLES = `
:host {
  --_fg: var(--ag-ui-fg, light-dark(#1b1b1d, #ececee));
  --_bg: var(--ag-ui-bg, light-dark(#ffffff, #161618));
  --_accent: var(--ag-ui-accent, light-dark(#232326, #f0f0f2));
  --_on-accent: var(--ag-ui-on-accent, light-dark(#ffffff, #111111));
  --_ink-2: var(--ag-ui-ink-2, color-mix(in oklch, var(--_fg) 78%, var(--_bg)));
  --_ink-3: var(--ag-ui-ink-3, color-mix(in oklch, var(--_fg) 64%, var(--_bg)));
  --_line: var(--ag-ui-line, color-mix(in oklch, var(--_fg) 11%, var(--_bg)));
  --_line-strong: var(--ag-ui-line-strong, color-mix(in oklch, var(--_fg) 20%, var(--_bg)));
  --_border: var(--ag-ui-border, var(--_line));
  --_wash: var(--ag-ui-wash, color-mix(in oklch, var(--_fg) 4.5%, var(--_bg)));
  --_hover: var(--ag-ui-hover, color-mix(in oklch, var(--_fg) 6%, var(--_bg)));
  --_input-bg: var(--ag-ui-input-bg, var(--_bg));
  --_ring: var(--ag-ui-ring, color-mix(in oklch, var(--_accent) 40%, var(--_fg)));
  --_danger: var(--ag-ui-danger, light-dark(#b91c1c, #f87171));
  --_accent-text: var(--_accent);
  --_danger-text: var(--_danger);
  --_on-danger: var(--ag-ui-on-danger, color-mix(in srgb, #ffffff, var(--ag-ui-danger) 0%));
  --_radius: var(--ag-ui-radius, 8px);
  --_font: var(--ag-ui-font, inherit);
  --_code-font: var(--ag-ui-code-font, ui-monospace, "SF Mono", Menlo, monospace);
  --_text-xs: var(--ag-ui-text-xs, 11.5px);
  --_text-sm: var(--ag-ui-text-sm, 12.5px);
  --_control-size-md: var(--ag-ui-control-size-md, 30px);
  --_disabled-opacity: var(--ag-ui-disabled-opacity, 0.5);
  --_control-size-lg: var(--ag-ui-control-size-lg, 36px);
  --_control-radius: var(--ag-ui-control-radius, calc(var(--ag-ui-radius, 12px) * 2 / 3));
  --_leading: var(--ag-ui-leading, 1.55);
  --_space: var(--ag-ui-space, 10px);
  --_pad: var(--ag-ui-pad, 16px);
  --_chart-max-width: var(--ag-ui-chart-max-width, 480px);
  --_chart-1: var(--ag-ui-chart-1, var(--_fg));
  --_chart-2: var(--ag-ui-chart-2, color-mix(in oklch, var(--_fg) 32%, var(--_bg)));
  --_chart-3: var(--ag-ui-chart-3, #e0803c);
  --_chart-4: var(--ag-ui-chart-4, #b563d8);
  --_chart-5: var(--ag-ui-chart-5, #d84f6e);
  --_chart-6: var(--ag-ui-chart-6, #3ba7c4);
  --_tool-spin-duration: var(--ag-ui-tool-spin-duration, 0.7s);
  --_spinner-size-set: var(--ag-ui-spinner-size);
  display: block;
  box-sizing: border-box;
  min-width: 0;
  max-width: 100%;
  color: var(--_fg);
  /* Not the shorthand: with no font token the alias is empty, and would take the size with it. */
  font-family: var(--_font);
  font-size: 14px;
  line-height: 1.45;
}
/* The colour that reads on the accent, and the shades of a host's colours that read on the
   panel, as the chat makes them. */
@supports (color: ${readableOn("red")}) {
  :host {
    --_on-accent: var(--ag-ui-on-accent, ${readableOn("var(--_accent)")});
    --_accent-made: ${inkOf("var(--ag-ui-accent)")};
    --_accent-text: var(--_accent-made, var(--_accent));
    --_danger-made: ${inkOf("var(--ag-ui-danger)")};
    --_danger-text: var(--_danger-made, var(--_danger));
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
.widget {
  display: flex;
  flex-direction: column;
  gap: var(--_space);
  min-width: 0;
  padding: var(--_pad);
  border: 1px solid var(--_line);
  border-radius: var(--_radius);
  background: var(--_bg);
  overflow-wrap: anywhere;
}
/* While the height is kept, what is in the card moves and the card does not, so the browser may keep the page
   in place by the card alone. By a line in it, the page went down with that line once the widget was drawn. */
.widget[data-held] > * {
  overflow-anchor: none;
}
.widget:focus,
.consent:focus {
  outline: none;
}
.widget:focus-visible,
.consent:focus-visible,
.frame-button:focus-visible,
.export-item:focus-visible,
.tool-call-raw-toggle:focus-visible,
.frozen summary:focus-visible {
  outline: 2px solid var(--_ring);
  outline-offset: 2px;
}
.header,
.footer {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  min-width: 0;
}
.title {
  flex: 1 1 8em;
  min-width: 0;
  margin: 0;
  font-size: 1em;
  font-weight: 600;
}
/* A word and not a control: no border, and rounder than the buttons beside it. */
.shared-mark {
  flex: none;
  max-width: 100%;
  padding: 0 8px;
  border-radius: 999px;
  background: var(--_hover);
  color: var(--_ink-2);
  font-size: var(--_text-xs);
  line-height: 20px;
}
.frame-button {${BUTTON_BOX}
  max-width: 100%;
  border-radius: var(--_control-radius);
}
.frame-button:hover:not([aria-disabled="true"]) {${HOVER_LOOK}
}
/* A wash while its question is open, and solid once chosen: an outline is the focus ring's alone. */
.frame-button[aria-expanded="true"] {
  background: var(--_hover);
}
.frame-button:is([aria-pressed="true"], .consent-agree, .share-agree) {${PRIMARY_LOOK}
}
.consent-buttons .frame-button {${DECISION_BOX}
  font-weight: 500;
}
.consent-buttons [part$="agree"] {
  font-weight: 600;
}
/* The icon and the label centre on each other in a row of their own, and wrap with the label if a host gives a long one. */
.frame-button[part~="pin"] {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
}
/* Pinned or not shows in the pin's shape, a tilted outline or solid and upright, so not by colour alone. */
/* The holder is the part a page styles. It carries the pin's size, fill and stroke, and the drawing
   takes them from it, so a page's rule on the part can leave the built-in pin undrawn. */
.pin-icon {
  flex: none;
  width: 0.642em;
  height: 1.1em;
  fill: none;
  stroke: currentColor;
}
.pin-icon > svg {
  display: block;
  overflow: visible;
  width: 100%;
  height: 100%;
  stroke-width: 2;
  stroke-linecap: round;
  stroke-linejoin: round;
  rotate: 45deg;
  translate: -0.064em 0.064em;
}
[aria-pressed="true"] > .pin-icon {
  fill: currentColor;
}
[aria-pressed="true"] > .pin-icon > svg {
  rotate: none;
  translate: none;
}
.retry {
  align-self: flex-start;
}
/* Normal, not the card's anywhere: that lowers a table column's least width to one character. */
.surface {
  min-width: 0;
  overflow-x: auto;
  overflow-wrap: normal;
}
.managed-mark,
.saved,
.frozen,
.question-status,
.share-refused,
.messages,
.messages p {
  margin: 0;
  color: var(--_ink-3);
  font-size: var(--_text-sm);
}
/* Nearer the title, whose line the buttons beside it make taller. */
.managed-mark {
  margin-top: calc(var(--_space) / -2);
}
.surface:empty,
.asking:empty {
  display: none;
}
/* The live region is always laid out, or its first line may not be read out. Empty, it takes
   back the gap before it; its first line that shows puts that gap in again. */
.messages {
  margin-top: calc(-1 * var(--_space));
}
.messages p:not([hidden]) {
  margin-top: var(--_space);
}
.messages p:not([hidden]) ~ p:not([hidden]) {
  margin-top: 0;
}
/* The room of the line that comes late, so that what is under the card moves once and not twice. */
.waiting {
  min-height: 1lh;
}
/* A late line stands inside the one it is for, and looks as that one does. */
.messages .waiting > p,
.question-status > p {
  margin: 0;
  color: inherit;
  font-size: inherit;
}
.frozen ul {
  margin: 4px 0 0;
  padding-inline-start: 1.4em;
}
.frozen summary {
  cursor: pointer;
}
.messages[data-failed] .status {
  color: var(--_danger-text);
}
/* Its buttons lie on a wash, where the lighter line is lost. */
.consent {
  --_border: var(--ag-ui-border, var(--ag-ui-line, var(--_line-strong)));
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
  padding: var(--_space);
  border: 1px solid var(--_line-strong);
  border-radius: var(--_radius);
  background: var(--_wash);
}
.consent p {
  margin: 0;
}
.consent-prompt,
.question-prompt {
  font-weight: 600;
}
.consent-arguments {
  margin: 0;
  padding: 6px 8px;
  border: 1px solid var(--_line);
  border-radius: 6px;
  background: var(--_bg);
  font: var(--_text-sm) / 1.45 var(--_code-font);
  white-space: pre-wrap;
}
/* The labelled list, in the card's own face: only the exact text is code. */
.consent-arguments[data-formatted] {
  font-family: inherit;
  white-space: normal;
}
/* The exact JSON reads from the left. */
.consent-arguments:not([data-formatted]) {
  direction: ltr;
}
/* Past the right edge of a page that reads from the right, nothing scrolls. */
.consent-arguments:dir(rtl) {
  overflow-wrap: anywhere;
}
${NOT_SHOWN_LINE_STYLES}${NOT_SHOWN_ROW_STYLES}.consent .tool-call-raw-toggle {
  align-self: flex-end;
  padding: 0;
  border: 0;
  background: none;
  color: var(--_accent-text);
  font: inherit;
  font-size: var(--_text-sm);
  text-decoration: underline;
  cursor: pointer;
}
/* The list as the chat's tool card lays it out, whose stylesheet is not here:
   the value column keeps a floor, so a long key cannot starve it. */
.consent .tool-call-fields {
  display: grid;
  grid-template-columns: fit-content(20ch) minmax(8ch, 1fr);
  gap: 2px 10px;
  margin: 0;
}
/* Many levels in a narrow card scroll sideways inside it, rather than run past its edge. */
.consent-arguments > .tool-call-fields {
  overflow-x: auto;
}
.consent .tool-call-field {
  display: contents;
}
.consent .tool-call-fields[data-many] {
  display: block;
}
.consent .tool-call-fields[data-many] > .tool-call-field {
  display: grid;
  grid-template-columns: minmax(0, 2fr) minmax(8ch, 3fr);
  gap: 2px 10px;
  margin-block-end: 2px;
}
.consent .tool-call-field-label,
.consent .tool-call-field-item-label {
  color: var(--_ink-3);
  overflow-wrap: anywhere;
}
.consent .tool-call-field-value {
  margin: 0;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.consent [data-kind="empty"],
.consent [data-kind="count"] {
  color: var(--_ink-3);
  font-style: italic;
}
.consent [data-kind="json"] {
  direction: ltr;
  font-family: var(--_code-font);
}
.consent .tool-call-field--nested > * {
  grid-column: 1 / -1;
}
.consent .tool-call-field--nested > .tool-call-field-label {
  font-weight: 600;
}
.consent .tool-call-field--nested > .tool-call-field-value {
  padding-inline-start: 8px;
  border-inline-start: 1px solid var(--_line);
}
.consent .tool-call-field-items {
  margin: 0;
  padding: 0;
  list-style: none;
}
/* A list in a list is set in, or its "1 of 2" reads as one more of the outer list. */
.consent .tool-call-field-item > .tool-call-field-value[data-kind="list"] {
  padding-inline-start: 8px;
  border-inline-start: 1px solid var(--_line);
}
.consent ul.tool-call-field-items {
  padding-inline-start: 1.4em;
  list-style: disc;
}
.consent .tool-call-field-items[data-many] > .tool-call-field-item {
  display: block;
}
.consent ul.tool-call-field-items[data-many] > .tool-call-field-item::before {
  content: "\\2022";
  display: inline-block;
  width: 1.4em;
  margin-inline-start: -1.4em;
  text-align: center;
}
.consent-buttons {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 6px;
}
/* On a line of its own where its row wraps, away from the buttons that undo. */
.delete {
  margin-inline-start: auto;
}
.frame-button.delete {
  border-color: currentColor;
  color: var(--_danger-text);
}
/* Filled, since it answers the question. */
.frame-button.delete-agree {
  border-color: var(--_danger);
  background: var(--_danger);
  color: var(--_on-danger, light-dark(#ffffff, #111111));
}
.export-formats {
  display: contents;
}
.export-choice {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 8px;
  min-width: 0;
}
.export-item {
  flex: 1 1 12em;
  min-width: 0;
  max-width: 100%;
  min-height: var(--_control-size-md);
  padding: 3px 6px;
  border: 1px solid var(--_line-strong);
  border-radius: var(--_radius);
  background: var(--_input-bg);
  color: var(--_fg);
  font: inherit;
  font-size: var(--_text-sm);
}
.frame-button[aria-disabled="true"]:not([aria-busy="true"]) {
  opacity: var(--_disabled-opacity);
  cursor: default;
}
.question-status[data-failed] {
  color: var(--_danger-text);
}
/* Laid out, so that its first line is read out, but out of the flow, or it would leave a gap. */
.question-status:empty {
  position: absolute;
}
[hidden] {
  display: none !important;
}
/* What only says to wait is nothing to read on paper, where the page itself is printed. */
@media print {
  .print-wait,
  span.busy-spinner {
    display: none;
  }
  /* The height kept for a widget on its way keeps the page from scrolling, and paper does not. */
  .widget[data-held] {
    min-height: 0 !important;
  }
}
@media (pointer: coarse) {
  :host {
    --_control-size-md: var(--ag-ui-control-size-md, 44px);
    --_control-size-lg: var(--ag-ui-control-size-lg, 44px);
  }
  .consent .tool-call-raw-toggle {
    min-height: var(--_control-size-md);
  }
}
@media (forced-colors: active) {
  .frame-button:is([aria-pressed="true"], .consent-agree, .share-agree) {${FORCED_CHOSEN}
  }
  .frame-button:hover:not([aria-disabled="true"]) {${FORCED_HOVER}
  }
}
`;

export const WIDGET_STYLES: string = [HOST_STYLES, BUSY_STYLES, A2UI_STYLES, CHART_STYLES].join(
  "\n",
);
