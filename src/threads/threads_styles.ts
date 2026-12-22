// The list's shadow stylesheet. Public --ag-ui-* tokens are read into --_*
// aliases on :host only, as the chat's token styles do, so a theme set on an
// ancestor reaches the list too. It sets no color-scheme: it sits in the host's
// own chrome, so it inherits the page's, and light-dark picks that half.
export const THREADS_STYLES: string = `
:host {
  --_fg: var(--ag-ui-fg, light-dark(#1b1b1d, #ececee));
  --_bg: var(--ag-ui-bg, light-dark(#ffffff, #161618));
  --_accent: var(--ag-ui-accent, light-dark(#232326, #f0f0f2));
  --_ink-3: var(--ag-ui-ink-3, color-mix(in oklch, var(--_fg) 64%, var(--_bg)));
  --_line: var(--ag-ui-line, color-mix(in oklch, var(--_fg) 11%, var(--_bg)));
  --_hover: var(--ag-ui-hover, color-mix(in oklch, var(--_fg) 6%, var(--_bg)));
  --_ring: var(--ag-ui-ring, color-mix(in oklch, var(--_accent) 40%, var(--_fg)));
  --_danger: var(--ag-ui-danger, light-dark(#b42318, #f97066));
  --_waiting: var(--ag-ui-waiting, light-dark(#b54708, #fdb022));
  --_radius: var(--ag-ui-radius, 8px);
  --_font: var(--ag-ui-font, inherit);
  display: block;
  box-sizing: border-box;
  min-width: 0;
  color: var(--_fg);
  /* Longhands: an inherit fallback inside the font shorthand drops the whole of it. */
  font-family: var(--_font);
  font-size: 14px;
  line-height: 1.35;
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
.list[hidden],
.empty[hidden],
.confirm[hidden],
.row-main[hidden],
.rename[hidden],
.delete[hidden] {
  display: none;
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
  border: 0;
  border-radius: inherit;
  background: none;
  color: inherit;
  font: inherit;
  text-align: start;
  cursor: pointer;
}
.row-main:focus-visible,
.rename:focus-visible,
.delete:focus-visible,
.confirm button:focus-visible {
  outline: 2px solid var(--_ring);
  outline-offset: -2px;
}
.title {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.row[data-active] .title {
  font-weight: 600;
}
.mark {
  position: relative;
  flex: none;
  width: 8px;
  height: 8px;
  overflow: hidden;
  border-radius: 50%;
  color: transparent;
  font-size: 0;
}
.mark::before {
  content: "";
  position: absolute;
  inset: 0;
  border-radius: inherit;
  box-shadow: inset 0 0 0 2px currentColor;
}
.mark[part~="mark-running"] {
  color: var(--_accent);
}
.mark[part~="mark-waiting"] {
  color: var(--_waiting);
}
.mark[part~="mark-failed"],
.mark[part~="mark-unread"] {
  background: currentColor;
}
.mark[part~="mark-failed"] {
  color: var(--_danger);
}
.mark[part~="mark-unread"] {
  color: var(--_accent);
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
.preview {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.unread {
  flex: none;
  width: 8px;
  height: 8px;
  overflow: hidden;
  border-radius: 50%;
  background: var(--_accent);
  color: transparent;
  font-size: 0;
}
.rename,
.delete {
  flex: none;
  display: inline-grid;
  place-items: center;
  width: 28px;
  height: 28px;
  padding: 0;
  border: 0;
  border-radius: 6px;
  background: none;
  color: var(--_ink-3);
  font: inherit;
  cursor: pointer;
  opacity: 0;
}
/* No outer margin: flush with the row, the delete's centre falls on the marks' centre.
   At rest they hold no width, so every row's mark ends at the same edge; they stay
   focusable, and the negative margin takes back the row's gap. */
.row:not(:hover, :focus-within) :is(.rename, .delete) {
  width: 0;
  margin-inline: -4px 0;
  overflow: hidden;
}
.row:hover .rename,
.row:focus-within .rename,
.row:hover .delete,
.row:focus-within .delete {
  opacity: 1;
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
  color: var(--_danger);
}
.confirm {
  display: flex;
  flex: 1 1 auto;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  min-width: 0;
  padding: 6px 10px;
}
.confirm span {
  flex: 1 1 auto;
}
.confirm button {
  padding: 3px 10px;
  border: 1px solid var(--_line);
  border-radius: 6px;
  background: var(--_bg);
  color: inherit;
  font: inherit;
  cursor: pointer;
}
.confirm .yes {
  border-color: var(--_danger);
  color: var(--_danger);
}
.empty {
  display: block;
  padding: 8px 10px;
  color: var(--_ink-3);
}
:host([variant="pills"]) .list {
  flex-direction: row;
  gap: 6px;
  overflow-x: auto;
  scrollbar-width: thin;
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
  padding: 4px 12px;
}
:host([variant="pills"]) .rename,
:host([variant="pills"]) .delete {
  width: 22px;
  height: 22px;
  margin-inline: -6px 4px;
  border-radius: 50%;
}
:host([variant="pills"]) .rename {
  margin-inline-end: 0;
}
:host([variant="pills"]) .rename + .delete {
  margin-inline-start: 0;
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
  padding: 3px 4px 3px 12px;
  white-space: nowrap;
}
:host([variant="pills"]) .confirm button {
  padding: 1px 8px;
  border-radius: 999px;
}
`;
