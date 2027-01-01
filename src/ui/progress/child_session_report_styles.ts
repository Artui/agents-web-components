// A child session's report or question in its parent's transcript: an incoming card, not a user bubble.
// The body's markdown rules are the assistant bubble's, in message_styles.ts, restated for it.
export const CHILD_SESSION_REPORT_STYLES: string = `
.child-report {
  display: flex;
  flex-direction: column;
  gap: 4px;
  align-self: flex-start;
  box-sizing: border-box;
  max-width: 100%;
  min-width: 0;
  padding: 8px 12px;
  border: 1px solid var(--_border);
  border-inline-start: 3px solid var(--_accent);
  border-radius: 8px;
  /* Not anywhere: that takes a table column down to one letter. See .message. */
  overflow-wrap: break-word;
}

.child-report[hidden],
.child-report-toggle[hidden] {
  display: none !important;
}

.child-report[data-outcome="failed"] {
  border-inline-start-color: var(--_danger);
}

.child-report-title {
  color: var(--_muted);
  font-size: 0.85em;
}

.child-report-view,
.child-report-body {
  line-height: 1.4;
}

/* The cut. Hidden rather than clip, so the browser can scroll to a match past
   it, which opens the report. */
.child-report-view[data-cut] {
  max-height: 8lh;
  overflow: hidden;
}

/* Faded only when something is cut, which is when the button shows. The fade is
   as tall as FADE_PX in cut_report.ts. */
.child-report-view[data-cut]:has(+ .child-report-toggle:not([hidden])) {
  mask-image: linear-gradient(#000 calc(100% - 32px), transparent);
}

.child-report-body > :first-child {
  margin-top: 0;
}

.child-report-body > :last-child {
  margin-bottom: 0;
}

.child-report-body :is(p, ul, ol, blockquote, pre) {
  margin-block: 0.5em;
}

.child-report-body :is(ul, ol) {
  padding-inline-start: 1.3em;
}

.child-report-body a {
  color: var(--_accent-text);
}

.child-report-body code {
  font-family: ui-monospace, "SF Mono", Menlo, monospace;
  font-size: 0.92em;
  background: rgba(127, 127, 127, 0.16);
  padding: 1px 4px;
  border-radius: 4px;
}

.child-report-body pre {
  position: relative;
  padding: 8px 10px;
  overflow: auto;
  background: var(--_bg);
  border: 1px solid var(--_border);
  border-radius: 6px;
}

.child-report-body pre code {
  background: none;
  padding: 0;
}

.child-report-body pre:hover .code-copy {
  opacity: 1;
}

/* As in an answer: code reads from the left, below Copy on a right-to-left page. */
.child-report-body :is(pre, code) {
  direction: ltr;
  unicode-bidi: isolate;
}

.child-report-body pre.has-copy:dir(rtl) {
  padding-top: calc(1.2em + 12px);
}

@media (hover: none) {
  .child-report-body pre.has-copy:dir(rtl) {
    padding-top: calc(var(--_control-size-md) + 6px);
  }
}

.child-report-body blockquote {
  margin-inline: 0;
  padding-inline-start: 10px;
  border-inline-start: 3px solid var(--_border);
  color: var(--_muted);
}

/* A wide table scrolls in its own box, as in an answer. */
.child-report-body table {
  display: block;
  width: fit-content;
  max-width: 100%;
  overflow-x: auto;
  border-collapse: collapse;
  font-size: 0.95em;
}

.child-report-body :is(th, td) {
  padding: 6px 10px;
  border: 1px solid var(--_border);
  text-align: start;
  vertical-align: top;
}

.child-report-body th {
  background: var(--_hover);
  font-weight: 600;
}

.child-report-toggle,
.child-report-link {
  align-self: flex-start;
  max-width: 100%;
  padding: 2px 0;
  border: none;
  background: none;
  font: inherit;
  text-align: start;
  color: var(--_accent-text);
  text-decoration: underline;
  text-underline-offset: 2px;
  cursor: pointer;
  overflow-wrap: anywhere;
}

.child-report-toggle:hover,
.child-report-link:hover {
  text-decoration-thickness: 2px;
}
`;
