// The list's shadow stylesheet. Public --ag-ui-* tokens are read into --_*
// aliases on :host only, as the chat's token styles do, so a theme set on an
// ancestor reaches the list too. It sets no color-scheme: it sits in the host's
// own chrome, so it inherits the page's, and light-dark picks that half.
import { BUSY_STYLES } from "../ui/busy/busy_styles.js";
import { LOAD_FAILURE_STYLES } from "../ui/history/load_failure_styles.js";
import { BUTTON_BOX, HOVER_LOOK } from "../ui/shell/button_parts.js";
import { FORCED_HOVER } from "../ui/shell/forced_styles.js";
import { inkOf } from "../ui/shell/ink_of.js";
import { readableOn } from "../ui/shell/readable_on.js";

export const THREADS_STYLES: string = `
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
  --_waiting: var(--ag-ui-waiting, light-dark(#b54708, #fdb022));
  --_radius: var(--ag-ui-radius, 8px);
  --_font: var(--ag-ui-font, inherit);
  --_border: var(--ag-ui-border, var(--ag-ui-line, color-mix(in oklch, var(--_fg) 20%, var(--_bg))));
  --_on-danger: var(--ag-ui-on-danger, color-mix(in srgb, #ffffff, var(--ag-ui-danger) 0%));
  --_text-sm: var(--ag-ui-text-sm, 12.5px);
  --_muted: var(--_ink-3);
  --_space: var(--ag-ui-space, 10px);
  --_pad: 10px;
  --_control-size-md: var(--ag-ui-control-size-md, 30px);
  --_control-radius: var(--ag-ui-control-radius, calc(var(--ag-ui-radius, 12px) * 2 / 3));
  --_control-size-sm: var(--ag-ui-control-size-sm, 24px);
  --_spinner-size-set: var(--ag-ui-spinner-size);
  --_tool-spin-duration: var(--ag-ui-tool-spin-duration, 0.7s);
  display: block;
  box-sizing: border-box;
  min-width: 0;
  color: var(--_fg);
  /* Longhands: an inherit fallback inside the font shorthand drops the whole of it. */
  font-family: var(--_font);
  font-size: 14px;
  line-height: 1.35;
}
/* The shades of a host's colours that read on the panel, as the chat makes them. */
@supports (color: ${readableOn("red")}) {
  :host {
    --_accent-made: ${inkOf("var(--ag-ui-accent)")};
    --_accent-text: var(--_accent-made, var(--_accent));
    --_danger-made: ${inkOf("var(--ag-ui-danger)")};
    --_danger-text: var(--_danger-made, var(--_danger));
  }
}
@media (pointer: coarse) {
  :host {
    --_control-size-sm: var(--ag-ui-control-size-sm, 44px);
    --_control-size-md: var(--ag-ui-control-size-md, 44px);
  }
  .row-main {
    min-height: var(--_control-size-md);
  }
  :host([variant="pills"]) .row-main {
    min-height: var(--_control-size-sm);
  }
}
:host([hidden]) {
  display: none;
}
.list,
.children {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.children {
  padding-inline-start: 14px;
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
button:focus-visible,
.empty:focus-visible {
  outline: 2px solid var(--_ring);
  outline-offset: -2px;
}
/* Takes the focus where a strip has no pill to give it to, and has no size to draw it round. */
.list-notice:focus {
  outline: none;
}
.row {
  display: flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
  border-radius: var(--_radius);
}
.row:hover,
.row[data-active] {
  background: var(--_hover);
}
.row-main {
  display: flex;
  flex: 1 1 auto;
  align-items: center;
  gap: 8px;
  min-width: 0;
  padding: 8px 10px;
  padding-inline-end: 11px;
  border-radius: inherit;
  text-align: start;
}
.title,
.preview {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.row[data-active] .title {
  font-weight: 600;
}
.mark,
.unread {
  flex: none;
  width: 8px;
  height: 8px;
  overflow: hidden;
  border-radius: 50%;
  box-shadow: inset 0 0 0 2px currentColor;
  color: var(--_accent-text);
  font-size: 0;
}
.mark[part~="mark-waiting"] {
  color: var(--_waiting);
}
.mark[part~="mark-failed"] {
  color: var(--_danger-text);
}
/* Filled where it reports a thing done, a ring while one goes on. A dot's fill is all of it, so a
   page's colour on the part is not ringed in another. */
.mark[part~="mark-failed"],
.mark[part~="mark-unread"],
.unread {
  background: currentColor;
  box-shadow: none;
}
${BUSY_STYLES}
/* Its word is for a screen reader, as a mark's is, so the ring has a size of its own. */
.opening {
  flex: none;
  margin-inline-end: 10px;
  color: var(--_ink-3);
  font-size: 0;
}
.opening:empty {
  display: none;
}
.opening > p {
  margin: 0;
}
.opening .busy-spinner {
  margin: 0;
  font-size: var(--_spinner-size-set, 12px);
  vertical-align: middle;
}
.row-main[data-detail] {
  flex-direction: column;
  align-items: stretch;
  gap: 2px;
}
.head,
.sub {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}
.sub {
  color: var(--_ink-3);
  font-size: 12px;
}
.time {
  flex: none;
}
.rename,
.delete {
  flex: none;
  display: inline-grid;
  place-items: center;
  width: var(--_control-size-md);
  height: var(--_control-size-md);
  border-radius: 6px;
  color: var(--_ink-3);
}
/* Flush with the row, whose own padding puts the marks' centre under the delete's. At rest
   they hold no width, so every row's mark ends at the same edge; they stay focusable, and
   their negative margin takes back the row's gap. */
.row:not(:hover, :focus-within) :is(.rename, .delete) {
  width: 0;
  margin-inline: -4px 0;
  overflow: hidden;
  opacity: 0;
}
.glyph {
  width: 16px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.75;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.rename:hover {
  color: var(--_fg);
}
.rename-input {
  flex: 1 1 auto;
  min-width: 0;
  margin: 3px 4px;
  padding: 4px 8px;
  border: 1px solid var(--_ring);
  border-radius: 6px;
  background: var(--_bg);
  color: inherit;
  font: inherit;
}
.delete:hover {
  color: var(--_danger-text);
}
.confirm {
  display: flex;
  flex: 1 1 auto;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  min-width: 0;
  padding: 6px 10px;
  overflow-wrap: anywhere;
}
.confirm span {
  flex: 1 1 auto;
}
.confirm button,
.load-failure-retry {${BUTTON_BOX}
  border-radius: var(--_control-radius);
  /* Around the fill, not in it; a pill's scrolling row cuts off more than this. */
  outline-offset: 1px;
}
.confirm .yes {
  border-color: var(--_danger);
  background: var(--_danger);
  color: var(--_on-danger, light-dark(#ffffff, #111111));
}
.confirm button:hover,
.load-failure-retry:hover {${HOVER_LOOK}
}
.empty {
  padding: 8px 10px;
  color: var(--_ink-3);
}
${LOAD_FAILURE_STYLES}
.list-notice > p {
  padding: 8px 10px;
}
.list-notice > .load-failure {
  margin-block-end: 6px;
}
/* An item of its own after the row's, so that a strip of pills keeps its one line. */
.refused {
  margin: 0;
  padding: 0 10px 8px;
  color: var(--_danger-text);
  font-size: var(--_text-sm);
  overflow-wrap: anywhere;
}
/* What the strip says stands before it. The attribute is named again for weight over the display. */
:host([variant="pills"]:not([hidden])) {
  display: flex;
  align-items: center;
}
:host([variant="pills"]) .list {
  flex-direction: row;
  /* What is said before it has the rest at most, so that a pill is always in reach. */
  flex: 1 0 40%;
  gap: 6px;
  min-width: 0;
  overflow-x: auto;
  scrollbar-width: thin;
}
:host([variant="pills"]) .list-notice:not(:empty) {
  flex: 0 1 auto;
  min-width: 0;
  margin-inline-end: 6px;
}
/* Where the bar is too narrow for both, the words are cut short and not the button. */
:host([variant="pills"]) :is(.list-notice > p, .load-failure-text) {
  overflow: hidden;
  padding: 0;
  white-space: nowrap;
  text-overflow: ellipsis;
}
:host([variant="pills"]) .load-failure {
  flex-wrap: nowrap;
  margin: 0;
  padding: 0;
  border: 0;
}
:host([variant="pills"]) .load-failure-text {
  flex: 0 1 auto;
}
:host([variant="pills"]) .load-failure-retry {
  flex: none;
  min-height: var(--_control-size-sm);
  padding-block: 1px;
}
:host([variant="pills"]) .refusal {
  align-self: center;
}
:host([variant="pills"]) .refused {
  padding: 0;
  white-space: nowrap;
}
/* One line still: a child's pill follows its parent's, told apart by its dashed edge. */
:host([variant="pills"]) .children {
  flex-direction: row;
  gap: 6px;
  padding: 0;
}
:host([variant="pills"]) .children .row {
  border-style: dashed;
}
:host([variant="pills"]) li {
  flex: none;
}
:host([variant="pills"]) .row {
  max-width: 14rem;
  border: 1px solid var(--_line);
  border-radius: 999px;
}
:host([variant="pills"]) .row[data-active] {
  border-color: var(--_accent);
}
:host([variant="pills"]) .row-main {
  gap: 6px;
  margin-inline-end: -6px;
  padding: 4px 12px;
}
:host([variant="pills"]) .rename,
:host([variant="pills"]) .delete {
  width: var(--_control-size-sm);
  height: var(--_control-size-sm);
  margin-inline: 0;
}
:host([variant="pills"]) .delete {
  margin-inline-end: 4px;
}
:host([variant="pills"]) .rename-input {
  width: 10rem;
  margin: 2px;
  padding: 2px 10px;
  border-radius: 999px;
}
:host([variant="pills"]) .row[data-confirming] {
  max-width: none;
}
:host([variant="pills"]) .confirm {
  flex-wrap: nowrap;
  padding-block: 2px;
  padding-inline: 12px 4px;
  white-space: nowrap;
}
:host([variant="pills"]) .confirm button {
  min-height: var(--_control-size-sm);
  padding: 1px 8px;
}
/* Important, or a ::part() rule of the host's that sets display brings a hidden row back. */
[hidden] {
  display: none !important;
}
/* The marks keep their shapes, filled or a ring, and two colours in place of three: the
   highlight for a run that goes on or an answer not read yet, the text's for the others. */
@media (forced-colors: active) {
  .confirm button:hover,
  .load-failure-retry:hover {${FORCED_HOVER}
  }
  .mark,
  .unread {
    border: 2px solid Highlight;
  }
  .mark[part~="mark-unread"],
  .unread {
    background: Highlight;
  }
  .mark:is([part~="mark-waiting"], [part~="mark-failed"]) {
    border-color: CanvasText;
  }
  .mark[part~="mark-failed"] {
    background: CanvasText;
  }
}
`;
