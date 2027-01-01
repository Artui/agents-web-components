// Tool steps: the per-call card in each display mode, its status glyphs, and
// the sub-agent progress a delegating card holds. The skill palette's token
// mark sits among them only because no rule moved in the split.
import { THEME_HOST } from "../themes/theme_hosts.js";
import { UNFINISHED_MARK } from "./unfinished_mark.js";

export const TOOL_STEP_STYLES: string = `
.tool-call {
  align-self: flex-start;
  max-width: 80%;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  gap: 6px;
  font-size: 12px;
  font-family: ui-monospace, "SF Mono", Menlo, monospace;
  padding: 8px 10px;
  border-radius: 8px;
  background: var(--_tool-bg);
  border: 1px solid var(--_border);
  color: var(--_tool-fg);
}

/* Wraps, because the name is the only flexible child and every badge the row
   gains is taken out of it. An approved call adds a third fixed badge, which in
   a sidebar-width panel left the name 37px and broke it mid-word. Badges drop to
   their own row instead. */
.tool-call-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.tool-call-name {
  /* An auto basis, and a min-width floor rather than zero: the name may shrink,
     but not below something readable, so wrapping moves a badge instead of
     shredding a word. Breaking anywhere still applies to a name that cannot fit
     on a line of its own, which is what keeps a long unbroken tool name inside
     the card. */
  flex: 1 1 auto;
  min-width: 6ch;
  font-weight: 600;
  overflow-wrap: anywhere;
}

/* Leading status icon. Empty in the DOM — the glyph/spinner is drawn
   here from the card's data-status, so it stays themeable. */
.tool-call-icon {
  flex: none;
  box-sizing: border-box;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 14px;
  height: 14px;
  font-size: 12px;
  line-height: 1;
}

/* Pending: a real spinning ring. Speed is tunable; reduced motion stops it. */
.tool-call[data-status="pending"] .tool-call-icon {
  border: 2px solid var(--_muted);
  border-top-color: transparent;
  border-radius: 50%;
  animation: ag-ui-tool-spin var(--_tool-spin-duration) linear infinite;
}

@keyframes ag-ui-tool-spin {
  to { transform: rotate(360deg); }
}

/* Deferred: no spinner, because nothing is spinning. A steady accent dot, since
   the state is waiting-on-you rather than an outcome. A call with a question or
   a confirmation open keeps the pending status and waits just the same. */
.tool-call[data-status="deferred"] .tool-call-icon,
.tool-call[data-status="pending"][data-asking] .tool-call-icon {
  border: 0;
  border-radius: 50%;
  animation: none;
  background: var(--_accent-text);
}

/* Approved, and held until the run's other approvals are answered: the ring
   closed and still. */
.tool-call[data-status="pending"][data-held] .tool-call-icon {
  border-top-color: var(--_muted);
  animation: none;
}

/* Settled: a themeable glyph coloured by outcome. */
.tool-call[data-status="done"] .tool-call-icon::before {
  content: var(--_tool-icon-done);
  color: var(--_success);
}

.tool-call[data-status="error"] .tool-call-icon::before {
  content: var(--_tool-icon-error);
  color: var(--_danger-text);
}

.tool-call[data-status="declined"] .tool-call-icon::before {
  content: var(--_tool-icon-declined);
  color: var(--_muted);
}

/* Not finished: muted like declined, since nothing failed, but its own glyph,
   since nobody refused it either. */
.tool-call[data-status="interrupted"] .tool-call-icon::before {${UNFINISHED_MARK}
  color: var(--_muted);
}

@media (prefers-reduced-motion: reduce) {
  .tool-call[data-status="pending"] .tool-call-icon {
    animation: none;
  }
}

/* Inline display mode: the lightest card. Drop the box chrome so the status row
   reads as one line of the answer; the result toggle still expands below it. */
:host([data-tool-display="inline"]) .tool-call {
  max-width: 100%;
  background: transparent;
  border: none;
  padding: 2px 0;
  gap: 2px;
}

.tool-call-status {
  flex: none;
  padding: 1px 8px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 600;
  background: rgba(127, 127, 127, 0.16);
  color: var(--_muted);
}

.tool-call[data-status="deferred"] .tool-call-status,
.tool-call[data-status="pending"][data-asking] .tool-call-status {
  color: var(--_accent-text);
}

/* The classic theme's ink for a deferred pill, which the rule above outweighs. */
:host([theme~="classic"]) .tool-call[data-status="pending"][data-asking] .tool-call-status {
  color: color-mix(in oklch, var(--_accent-text) 50%, var(--_fg));
}

.tool-call[data-status="done"] .tool-call-status {
  color: var(--_success);
}

.tool-call[data-status="error"] .tool-call-status {
  color: var(--_danger-text);
}

.tool-call[data-status="declined"] .tool-call-status,
.tool-call[data-status="interrupted"] .tool-call-status {
  color: var(--_muted);
}

.tool-call-body {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.tool-call-section {
  display: flex;
  flex-direction: column;
  gap: 3px;
}

/* A call with no arguments drops the region rather than framing an empty
   object, and a settled card drops the result region until it has one -- both
   by setting the hidden property, and an author display beats the user-agent
   rule for that attribute. Without this the region kept laying out: 42px of
   card holding the ARGUMENTS heading over nothing, on every call the agent
   made with no arguments, in the display mode that shows arguments by
   default. */
.tool-call-section[hidden] {
  display: none !important;
}

/* The heading that tells the two payloads apart. Without it the arguments and
   the result were one run of text and a reader had to guess the boundary. */
.tool-call-section-label {
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--_muted);
}

.skill-item-token {
  font-family: ui-monospace, "SF Mono", Menlo, monospace;
  font-size: 0.92em;
  color: var(--_accent-text);
  margin-inline-end: 6px;
}

/* Its own direction keeps the slash before the name, and its margin on the
   page's side. */
.skill-item-token:dir(rtl) {
  unicode-bidi: plaintext;
}

/* The lasting record of a human decision on a gated call — without it an
   approved call looks exactly like one that was never gated. The answered-by
   mark is the same record for a call a reviewer model or a routine approved
   with no person asked, so it wears the same note. Neither declares a display,
   so the hidden attribute on the decision still hides it. */
.tool-call-decision,
.tool-call-answered-by {
  flex: none;
  font-size: 11px;
  font-style: italic;
  color: var(--_muted);
}

/* Beside the head rather than in it, so a one-step group, which hides the
   head, and every card mode still show it. */
.tool-call-stopping {
  color: var(--_muted);
}

.tool-call-args,
.tool-call-result {
  margin: 0;
  padding: 6px 8px;
  max-height: 160px;
  overflow: auto;
  background: var(--_bg);
  border: 1px solid var(--_border);
  border-radius: 6px;
  white-space: pre-wrap;
  word-break: break-word;
  color: var(--_fg);
}

/* A region drawn as something other than raw text (a host formatter's node or
   string, or the readable list), marked by the card. Preformatted
   whitespace is what makes the built-in block read as written, and it is the one
   thing a host cannot want: a table inherits it as mangled cell spacing, and a
   sentence as line breaks nobody typed.

   Whitespace only. The card's own face, frame, padding and scroll cap stay,
   because the card is one visual object -- the head row and the status pill are
   monospaced too -- and a region that dropped the family would be the only part
   of it wearing a different one. A host that wants that restyles the
   tool-card-result part, which does not need the formatter at all. */
.tool-call-args[data-formatted],
.tool-call-result[data-formatted] {
  white-space: normal;
}

/* While there is more below the edge, a shade lies on it: some systems draw no
   scrollbar, and a person must know that they have not seen the whole call. The
   plain strip scrolls with the text and covers the shade at the end. */
.tool-call[data-status="deferred"] .tool-call-args {
  background:
    linear-gradient(var(--_bg), var(--_bg)) bottom / 100% 14px no-repeat local,
    linear-gradient(to top, color-mix(in srgb, var(--_fg) 30%, transparent), transparent) bottom /
      100% 12px no-repeat scroll,
    var(--_bg);
}

/* Arguments as they were sent are JSON, which reads from the left. A result as
   it came may be a sentence, so only one the card marked as JSON turns. */
.tool-call-args:not([data-formatted]),
.tool-call-result[data-json]:not([data-formatted]) {
  direction: ltr;
}

/* The heading row of a region: its label, and the View raw control when the
   region drew a readable list. Wraps, so the control drops under the label in a
   narrow panel rather than pushing past the card's edge. */
.tool-call-section-head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 2px 8px;
}

/* Plain text, like the Details control: it swaps what the region shows and
   needs no frame of its own. Declares no display, so hidden still hides it. */
.tool-call-raw-toggle {
  border: none;
  padding: 0;
  background: none;
  font: inherit;
  font-size: 10px;
  color: var(--_accent-text);
  cursor: pointer;
}

/* On a card that asks: how many arguments its list leaves out, before View raw. In
   the card's full colour, as a person must not pass it over. Empty while the raw
   text shows, and then no part rule of a page gives it a box. */
.arguments-not-shown {
  color: var(--_fg);
  font-size: 12px;
  overflow-wrap: anywhere;
}

/* Beside the control that shows them, and not midway between it and the heading. */
.tool-call-section-head > .arguments-not-shown {
  margin-inline-start: auto;
}

.arguments-not-shown:empty {
  display: none !important;
}

/* A record drawn as a label/value list. The label column is as wide as its
   widest label up to twenty characters, so a short key sits on one line and the
   card grows to fit the list (up to its own max width); a longer key wraps in
   that column. The value column keeps a floor of eight characters, so a long
   key in a narrow card cannot starve it. The caps are lengths, not percentages:
   a percentage here resolves against the card's own shrink-to-fit width and
   squeezed every label. A value keeps the line breaks it was written with, since
   the region around it relaxed them. */
.tool-call-fields {
  display: grid;
  grid-template-columns: fit-content(20ch) minmax(8ch, 1fr);
  gap: 2px 10px;
  margin: 0;
}

.tool-call-field {
  display: contents;
}

/* A list of a thousand rows or more: each row is a grid of its own, with columns that
   line up because neither depends on what the row holds. */
.tool-call-fields[data-many]:not([hidden]) {
  display: block;
}

.tool-call-fields[data-many] > .tool-call-field {
  display: grid;
  grid-template-columns: minmax(0, 2fr) minmax(8ch, 3fr);
  gap: 2px 10px;
  margin-block-end: 2px;
}

.tool-call-field-label {
  color: var(--_muted);
  overflow-wrap: anywhere;
}

.tool-call-field-value {
  margin: 0;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

/* Words the card chose rather than the tool sent: an empty value and the count
   a nested value collapses to. A yes or no is an answer, so it keeps full colour. */
.tool-call-field-value[data-kind="empty"],
.tool-call-field-value[data-kind="count"],
.tool-call-field-item[data-kind="empty"],
.tool-call-field-item[data-kind="count"] {
  color: var(--_muted);
  font-style: italic;
}

/* What a card that asks wrote out as JSON, past the levels it opens. */
.tool-call-fields [data-kind="json"] {
  direction: ltr;
  font-family: ui-monospace, "SF Mono", Menlo, monospace;
}

/* A nested object, or a list of them, under its label rather than beside it: a
   column inside a column leaves the third level no room in a narrow panel. A
   rule on the reading edge says which rows belong to it. */
.tool-call-field--nested > .tool-call-field-label,
.tool-call-field--nested > .tool-call-field-value {
  grid-column: 1 / -1;
}

.tool-call-field--nested > .tool-call-field-label {
  font-weight: 600;
}

.tool-call-field--nested > .tool-call-field-value {
  padding-inline-start: 8px;
  border-inline-start: 1px solid var(--_border);
}

.tool-call-field-items {
  margin: 0;
  padding: 0;
  list-style: none;
}

/* A list in a list is set in, or its "1 of 2" reads as one more of the outer list. */
.tool-call-field-item > .tool-call-field-value[data-kind="list"] {
  padding-inline-start: 8px;
  border-inline-start: 1px solid var(--_border);
}

/* Bullets, so a value that wraps does not read as two. */
ul.tool-call-field-items {
  padding-inline-start: 1.4em;
  list-style: disc;
}

ol.tool-call-field-items > .tool-call-field-item + .tool-call-field-item {
  margin-top: 6px;
}

.tool-call-field-items[data-many] > .tool-call-field-item {
  display: block;
}

ul.tool-call-field-items[data-many] > .tool-call-field-item::before {
  content: "\\2022";
  display: inline-block;
  width: 1.4em;
  margin-inline-start: -1.4em;
  text-align: center;
}

.tool-call-field-item-label {
  color: var(--_muted);
  overflow-wrap: anywhere;
}

/* A list result drawn as titled rows (the catalog's result roles): one block per
   row, its label as the title over the readable list, rules between rows. */
.tool-call-rows {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.tool-call-row + .tool-call-row {
  padding-top: 6px;
  border-top: 1px solid var(--_border);
}

.tool-call-row-title {
  font-weight: 600;
  overflow-wrap: anywhere;
}

/* Each class above that declares a display keeps the hidden attribute working. */
.tool-call-section-head[hidden],
.tool-call-rows[hidden],
.tool-call-fields[hidden],
.tool-call-field[hidden],
.tool-call-decision[hidden] {
  display: none !important;
}

/* Display modes are pure visibility over one DOM shape, selected from the host
   attribute rather than a value stamped on the card at build time, so flipping
   data-tool-display re-styles cards already on screen. See ToolCallCard.

   Default (no attribute) is the full mode: arguments always visible, result
   behind the toggle. */
.tool-call[data-expanded="false"] .tool-call-section--result {
  display: none;
}

/* Compact: one toggle over both regions, so a settled card is a single line
   until asked. */
:host([data-tool-display="compact"]) .tool-call[data-expanded="false"] .tool-call-section {
  display: none;
}

/* Inline: the result only; the call's arguments are noise at this density. */
:host([data-tool-display="inline"]) .tool-call .tool-call-section--args {
  display: none;
}

/* Minimal: the status row and nothing else, so there is no toggle to press. */
:host([data-tool-display="minimal"]) .tool-call .tool-call-toggle,
:host([data-tool-display="minimal"]) .tool-call .tool-call-body {
  display: none;
}

/* A pending card has no result yet, and in the modes where the arguments are
   hidden too there is nothing behind the toggle. Hide the control rather than
   offer one that expands onto nothing. A deferred card is the same, and its
   arguments are shown unconditionally by the rules below. */
.tool-call[data-status="pending"] .tool-call-toggle,
.tool-call[data-status="deferred"] .tool-call-toggle,
:host([data-tool-display="inline"]) .tool-call[data-status="pending"] .tool-call-toggle {
  display: none;
}

/* A settled card offers the toggle only over something. The card marks
   non-empty arguments with data-has-args and a non-blank result with
   data-has-result, and a call with neither has nothing behind it in any
   mode. Full shows the arguments without the toggle and inline never shows
   them, so there only a result is worth opening; compact folds both. A
   step group restates the full and inline half for the calls inside it. */
.tool-call:not([data-has-args]):not([data-has-result]) .tool-call-toggle,
:host([data-tool-display="full"]) .tool-call:not([data-has-result]) .tool-call-toggle,
:host([data-tool-display="inline"]) .tool-call:not([data-has-result]) .tool-call-toggle {
  display: none;
}

/* The approval prompt for a gated call, rendered inside that call's own card.
   Empty on every card nobody is being asked about, so it collapses instead of
   adding a gap to each one. */
.tool-call-approval:empty {
  display: none;
}

.tool-call-approval {
  margin-top: 8px;
}

/* A card that is asking a question shows what it is asking about, in every
   display mode. Three gated calls of one tool ask the same words, so the
   arguments are the only thing telling them apart, and a density setting must
   not be able to hide the answer to "which one is this". */
:host([data-tool-display="minimal"]) .tool-call[data-status="deferred"] .tool-call-body {
  display: flex;
}

/* The arguments region only, never every section: the result region carries the
   hidden attribute until a result exists, and a display value here overrides it,
   framing an empty RESULT heading under the question. The arguments region is
   hidden too when the call has none, and is left alone then, or it would frame
   an empty ARGUMENTS heading. */
:host([data-tool-display="compact"]) .tool-call[data-status="deferred"] .tool-call-section--args:not([hidden]),
:host([data-tool-display="inline"]) .tool-call[data-status="deferred"] .tool-call-section--args:not([hidden]) {
  display: flex;
}

/* A delegated sub-agent's progress, inside the card that delegated. Empty on
   every card that delegated nothing, so it collapses rather than adding a gap
   to each one -- the same shape the approval slot uses. */
.tool-call-subagent:empty {
  display: none;
}

.tool-call-subagent {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.subagent {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

/* The collapsed row is the status and the expander at once, which is what keeps
   a ten-step child one row until somebody opens it. Full width, its text at the start,
   because it is a line of the card rather than a button on it. */
.child-session-link {
  display: flex;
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

.child-session-link[hidden] {
  display: none !important;
}

/* Underlined at rest, because the default theme draws it in the body colour
   and the line is what says it is a link; hover thickens the line. */
.child-session-link:hover {
  text-decoration-thickness: 2px;
}

/* The colours a theme gives a link in an answer. Classic and code give one the
   accent, as above. The waiting state is left out, so these cannot outweigh it. */
${THEME_HOST.quiet} .child-session-link:not([data-status="waiting"]) {
  color: var(--_fg);
  text-decoration-color: var(--_line-strong);
}

:host(:is([theme~="soft"], [theme~="ledger"])) .child-session-link:not([data-status="waiting"]) {
  color: var(--_accent-ink);
}

/* A child parked on a person: worded so, and drawn in the danger colour so it
   is seen. Still only a link; the answer is given in the child's thread. */
.child-session-link[data-status="waiting"] {
  color: var(--_danger-text);
  font-weight: 600;
}

.subagent-row {
  display: flex;
  align-items: center;
  gap: 6px;
  width: 100%;
  box-sizing: border-box;
  padding: 2px 0;
  border: none;
  background: none;
  font: inherit;
  text-align: start;
  color: var(--_muted);
  cursor: pointer;
}

/* Nothing behind the row yet -- a delegation that failed before calling
   anything. Drop the affordances rather than offer a control that expands onto
   an empty region, which is the refusal the card's own toggle already makes. */
.subagent-row:disabled {
  cursor: default;
}

.subagent-row::after {
  content: var(--_disclosure-collapsed);
  flex: none;
  margin-inline-start: auto;
  color: var(--_accent-text);
}

.subagent-row[aria-expanded="true"]::after {
  content: var(--_disclosure-expanded);
}

.subagent-row:disabled::after {
  display: none;
}

/* Empty in the DOM; the glyph is drawn here from the panel's data-phase, so a
   host re-themes it through the same tool-icon custom properties the card uses. */
.subagent-icon {
  flex: none;
  box-sizing: border-box;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 10px;
  height: 10px;
  font-size: 10px;
  line-height: 1;
}

/* Anything that is not a terminal phase is the child still working. Selected by
   what it is not, so a phase this client has not heard of still spins rather
   than rendering as a blank. A task waiting on an answer is not working, so it
   is left out too and drawn below. */
.subagent[data-phase]:not([data-phase="finished"]):not([data-phase="failed"]):not(
    [data-phase="cancelled"]
  ):not([data-phase="unfinished"]):not([data-awaiting-answer])
  .subagent-icon {
  border: 2px solid var(--_muted);
  border-top-color: transparent;
  border-radius: 50%;
  animation: ag-ui-tool-spin var(--_tool-spin-duration) linear infinite;
}

.subagent[data-phase="finished"] .subagent-icon::before {
  content: var(--_tool-icon-done);
  color: var(--_success);
}

.subagent[data-phase="failed"] .subagent-icon::before {
  content: var(--_tool-icon-error);
  color: var(--_danger-text);
}

/* A task the parent cancelled, or one still open when the run ended: nothing
   failed, so muted, on the card's own declined and interrupted glyphs. */
.subagent[data-phase="cancelled"] .subagent-icon::before {
  content: var(--_tool-icon-declined);
  color: var(--_muted);
}

.subagent[data-phase="unfinished"] .subagent-icon::before {${UNFINISHED_MARK}
  color: var(--_muted);
}

/* An open question: the task waits on the parent, so a still ring in the accent
   colour instead of the spinner. Cleared on the answer or the close. */
.subagent[data-awaiting-answer] .subagent-icon {
  border: 2px solid var(--_accent-text);
  border-radius: 50%;
}

@media (prefers-reduced-motion: reduce) {
  .subagent .subagent-icon {
    animation: none;
  }
}

/* The server's own pre-rendered line. Shrinks and wraps rather than pushing the
   chevron out of the card, which is what a fixed-width sibling in a flex row
   does to a panel at sidebar width. */
.subagent-status {
  flex: 1 1 auto;
  min-width: 0;
  overflow-wrap: anywhere;
}

/* The child's own calls. Indented and ruled, so the nesting is visible without
   a second card frame around it. */
.subagent-steps {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin-inline-start: 4px;
  padding-inline-start: 10px;
  border-inline-start: 1px solid var(--_border);
}

.subagent-steps[hidden] {
  display: none !important;
}

.subagent-step {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  color: var(--_muted);
}

.subagent-step-icon {
  flex: none;
  box-sizing: border-box;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 8px;
  height: 8px;
  font-size: 9px;
  line-height: 1;
}

/* No outcome yet: the wire says null while the call is in flight, and the
   absence of the attribute is how that arrives here. A hollow ring, not a
   spinner -- several can be on screen at once and the row above already spins. */
.subagent-step:not([data-ok]) .subagent-step-icon {
  border: 1px solid var(--_muted);
  border-radius: 50%;
}

.subagent-step[data-ok="true"] .subagent-step-icon::before {
  content: var(--_tool-icon-done);
  color: var(--_success);
}

.subagent-step[data-ok="false"] .subagent-step-icon::before {
  content: var(--_tool-icon-error);
  color: var(--_danger-text);
}

.subagent-step-name {
  flex: 1 1 auto;
  min-width: 0;
  overflow-wrap: anywhere;
}

.tool-call-toggle {
  align-self: flex-start;
  border: none;
  padding: 0;
  background: none;
  font: inherit;
  font-weight: 600;
  color: var(--_accent-text);
  cursor: pointer;
}

.tool-call-toggle::before {
  content: var(--_disclosure-collapsed) " ";
}

.tool-call-toggle[aria-expanded="true"]::before {
  content: var(--_disclosure-expanded) " ";
}
/* Forced colours take the waiting dot's fill, and close the gap that tells a spinner from the
   ring of an open question. The id, which nothing has, is there for weight. */
@media (forced-colors: active) {
  .tool-call[data-status="interrupted"] .tool-call-icon::before,
  .subagent[data-phase="unfinished"] .subagent-icon::before {
    background: var(--_tool-icon-interrupted, CanvasText);
  }

  .tool-call[data-status="deferred"] .tool-call-icon,
  .tool-call[data-status="pending"][data-asking] .tool-call-icon {
    background: CanvasText;
  }

  .tool-call[data-status="pending"]:not([data-held]) .tool-call-icon,
  .subagent:not([data-awaiting-answer], #_) .subagent-icon {
    border-top-color: Canvas;
  }
}
`;
