/**
 * The rules of the paper a widget is printed on, adopted after the widget's own
 * sheet in the shadow root of an element that stands in the page's body for as
 * long as it is printed.
 *
 * On the host everything says important: it is an element of the page, whose own
 * rules would win otherwise. On screen it is laid out, out of sight, at about the
 * width of a page, so that a component that measures itself has something to measure.
 */
export const PAPER_STYLES = `
:host {
  /* The colours of ink and paper are the widget's own light ones, whatever the page made them.
     The ones that say something, the accent and a chart's, stay. */
  --ag-ui-fg: #1b1b1d !important;
  --ag-ui-bg: #ffffff !important;
  --ag-ui-danger: #b91c1c !important;
  --ag-ui-ink-2: initial !important;
  --ag-ui-ink-3: initial !important;
  --ag-ui-line: initial !important;
  --ag-ui-line-strong: initial !important;
  --ag-ui-border: initial !important;
  --ag-ui-wash: initial !important;
  --ag-ui-hover: initial !important;
  --ag-ui-input-bg: initial !important;
  --ag-ui-ring: initial !important;
  all: initial !important;
  display: block !important;
  position: fixed !important;
  inset: 0 auto auto 0 !important;
  width: 180mm !important;
  opacity: 0 !important;
  visibility: hidden !important;
  pointer-events: none !important;
  color-scheme: light !important;
  /* A bar, a legend's swatch and a selected chip are backgrounds, which browsers leave out. */
  -webkit-print-color-adjust: exact !important;
  print-color-adjust: exact !important;
  color: var(--_fg) !important;
  font-family: var(--_font) !important;
  font-size: 14px !important;
  line-height: 1.45 !important;
}
@media print {
  :host {
    position: static !important;
    width: auto !important;
    opacity: 1 !important;
    visibility: visible !important;
    /* Set by the page's own sheet on what comes after another on the paper. */
    margin-top: var(--_gap, 0) !important;
  }
}
.report,
.title {
  margin: 0 0 4px;
  font-size: 1.4em;
}
.report {
  font-size: 1.9em;
}
.saved,
.failed,
.withheld,
.unread,
.frozen {
  display: block;
  margin: 0 0 4px;
  color: var(--_ink-2);
  font-size: var(--_text-sm);
}
.failed {
  color: var(--_danger-text);
}
.surface {
  margin-top: 14px;
  overflow: visible;
}
.surface:first-child {
  margin-top: 0;
}
.surface [part~="a2ui-list"] {
  overflow: visible;
}
/* The fields stay for what they hold: a text is written out whole, a hidden one stays as dots. */
.surface [part~="a2ui-button"],
.surface [part~="a2ui-choice-picker-filter"],
.surface [part~="a2ui-text-field-input"]:not([type="password"]) {
  display: none !important;
}
.surface [part~="a2ui-choice-picker-option"][hidden] {
  display: inline-flex !important;
}
.written {
  min-height: 2.4em;
  padding: 6px 10px;
  border: 1px solid var(--_border);
  border-radius: 6px;
  overflow-wrap: anywhere;
  white-space: pre-wrap;
}
.surface :disabled,
.surface :disabled [part~="a2ui-choice-picker-option"] {
  opacity: 1;
}
tr,
img,
svg,
[part~="a2ui-row"],
[part~="a2ui-text-field"],
[part~="a2ui-chart"] {
  break-inside: avoid;
}
/* What stands above a surface stays with it, and a report's heading with its first widget. */
.report,
.title,
.saved,
.failed:not(:last-child),
.withheld:not(:last-child),
.unread:not(:last-child),
.frozen:not(:last-child) {
  break-after: avoid;
}
`;
