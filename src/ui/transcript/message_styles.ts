// Messages: the answer well, incoming-text animations, rendered markdown,
// code blocks and their copy button, tables, the pending dots, the avatars and
// the footer under an answer. Guest: the header's subtitle, which the frame's
// module would hold had it been written with it.
export const MESSAGE_STYLES: string = `
/* ── Answer group / well ─────────────────────────────────────────
   One .answer per assistant turn wraps the streamed text, its tool cards,
   and the pending indicator so a whole answer reads (and can be boxed) as one
   unit. A flex column on the message-list gap, stretched to the list width so
   its children keep their own left/right alignment. data-answer-well opts into
   the bordered "well"; without it the turn renders as a flat stack. */
.answer {
  display: flex;
  flex-direction: column;
  gap: var(--_space);
  align-self: stretch;
  min-width: 0;
}

:host([data-answer-well]) .answer {
  padding: var(--_pad);
  background: var(--_well-bg);
  border: 1px solid var(--_well-border);
  border-radius: var(--_well-radius);
}

.message {
  max-width: 80%;
  padding: var(--_msg-pad);
  border-radius: var(--_msg-radius);
  line-height: 1.4;
  white-space: pre-wrap;
  /* overflow-wrap, not word-break, and the difference is the whole reason a
     markdown table used to be unreadable.

     Both stop one long unbroken token blowing out the bubble, which is all this
     is for. But word-break: break-word is the legacy spelling of "break
     anywhere", and breaking anywhere drops the *min-content* width of every
     descendant to one character. A table's column algorithm takes min-content
     as an input, so the table always fitted max-width: 100%, the overflow-x:
     auto below it never had anything to scroll, and the columns absorbed the
     pressure by rendering one letter per line instead. A seven-column header
     came out 162px tall.

     overflow-wrap: break-word breaks a word only when it would otherwise
     overflow its line, and leaves min-content alone -- so the bubble is still
     protected and the table is free to be wider than the panel and scroll. */
  overflow-wrap: break-word;
}

/* ── Incoming-text animations (data-text-animation) ─────────────────────── */
/* .message--restored (rehydrated history) is excluded: entrance animations are
   for freshly-arriving messages, not the whole transcript replaying on reload.
   Word mode is excluded implicitly — restored bubbles aren't wrapped. */
:host([data-text-animation="fade"]) .message--assistant:not(.message--restored) {
  animation: ag-ui-msg-fade 0.25s ease both;
}

@keyframes ag-ui-msg-fade {
  from { opacity: 0; transform: translateY(4px); }
  to { opacity: 1; transform: none; }
}

.message--assistant .word {
  animation: ag-ui-word-in 0.3s ease both;
  animation-delay: calc(var(--ag-ui-word-index, 0) * 35ms);
}

@keyframes ag-ui-word-in {
  from { opacity: 0; }
  to { opacity: 1; }
}

@media (prefers-reduced-motion: reduce) {
  :host([data-text-animation="fade"]) .message--assistant,
  .message--assistant .word {
    animation: none;
  }
}

.message--user {
  align-self: flex-end;
  background: var(--_user-bg);
  color: var(--_user-fg);
  border-end-end-radius: 4px;
}

/* A mention in a sent message. Weight alone: a tint over the user bubble would
   take contrast from its text in a theme this sheet does not know. */
.mention {
  font-weight: 600;
}

/* User messages a run took in while it was working, drawn inside the answer
   group they were delivered into. A column of its own, stretched to the group,
   because the user bubble right-aligns by align-self, which only a flex
   container honours. */
.enqueued-messages {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  align-self: stretch;
  gap: calc(var(--_space) / 2);
  min-width: 0;
}

.enqueued-messages[hidden] {
  display: none !important;
}

.enqueued-messages-note {
  color: var(--_muted);
  font-size: 0.8em;
}

.message--assistant {
  align-self: flex-start;
  background: var(--_assistant-bg);
  border-end-start-radius: 4px;
  /* Assistant bubbles hold rendered markdown/HTML, so collapse the source
     whitespace the renderer leaves between block tags. */
  white-space: normal;
}

/* Rendered-markdown elements inside an assistant bubble. */
.message--assistant > :first-child {
  margin-top: 0;
}

.message--assistant > :last-child {
  margin-bottom: 0;
}

.message--assistant p,
.message--assistant ul,
.message--assistant ol,
.message--assistant blockquote,
.message--assistant pre {
  margin: 0.5em 0;
}

.message--assistant ul,
.message--assistant ol {
  padding-inline-start: 1.3em;
}

.message--assistant a {
  color: var(--_accent-text);
  text-decoration: underline;
}

.message--assistant code {
  font-family: ui-monospace, "SF Mono", Menlo, monospace;
  font-size: 0.92em;
  background: rgba(127, 127, 127, 0.16);
  padding: 1px 4px;
  border-radius: 4px;
}

.message--assistant pre {
  padding: 8px 10px;
  overflow: auto;
  background: var(--_bg);
  border: 1px solid var(--_border);
  border-radius: 6px;
}

.message--assistant pre code {
  background: none;
  padding: 0;
}

/* Code reads from the left on any page. An inline piece needs the isolation too. */
.message--assistant :is(pre, code) {
  direction: ltr;
  unicode-bidi: isolate;
}

/* The copy button sits inside the block, so it scrolls with wide code rather
   than floating over the bubble. Positioning is on the pre; the button only
   appears once one has been attached. */
.message--assistant pre.has-copy {
  position: relative;
}

/* Copy keeps the direction of the page, so it stays at the far end. On a
   right-to-left page the code starts there, so it begins below the button. */
.code-copy:dir(rtl) {
  direction: rtl;
}

.message--assistant pre.has-copy:dir(rtl) {
  padding-top: calc(1.2em + 12px);
}

/* The only reader of --ag-ui-surface and --ag-ui-text. Their defaults are
   transparent and the body foreground, which is what this button rendered as
   before either token existed; changing them repaints only this control. */
.code-copy {
  position: absolute;
  top: 4px;
  inset-inline-end: 4px;
  padding: 2px 8px;
  font: inherit;
  font-size: 0.75em;
  line-height: 1.6;
  color: var(--_muted);
  background: var(--_surface);
  border: 1px solid var(--_border);
  border-radius: 4px;
  cursor: pointer;
  opacity: 0;
  transition: opacity 0.12s ease;
}

/* Revealed on hover or keyboard focus. Focus matters as much as hover here:
   hidden-until-hover is invisible to a keyboard user otherwise. */
.message--assistant pre.has-copy:hover .code-copy,
.code-copy:focus-visible {
  opacity: 1;
}

.code-copy:hover {
  color: var(--_text);
  background: var(--_hover);
}

/* A finger has nothing to hover with, so there it always shows, over the
   block's own fill: a long line runs on under it. */
@media (hover: none) {
  .code-copy,
  .code-copy:hover {
    background: linear-gradient(var(--_surface), var(--_surface)) var(--_bg);
    opacity: 1;
  }
}

.code-copy[data-state="copied"] {
  opacity: 1;
  color: var(--_text);
}

.code-copy[data-state="failed"] {
  opacity: 1;
  color: var(--_danger-text);
}

.message--assistant blockquote {
  padding-inline-start: 10px;
  border-inline-start: 3px solid var(--_border);
  color: var(--_muted);
}

/* Markdown tables. table/thead/tbody/tr/th/td are all in the sanitizer's
   ALLOWED_TAGS, so an agent can emit one. A wide table must scroll inside its
   own box rather than stretch the message: the bubble is width-constrained, so
   without this the columns either crush or push the layout sideways. */
.message--assistant table {
  display: block;
  width: fit-content;
  max-width: 100%;
  overflow-x: auto;
  border-collapse: collapse;
  font-size: 0.95em;
}

.message--assistant th,
.message--assistant td {
  padding: 6px 10px;
  border: 1px solid var(--_border);
  text-align: start;
  vertical-align: top;
}

.message--assistant th {
  background: var(--_hover);
  font-weight: 600;
}

.pending {
  align-self: flex-start;
  display: inline-flex;
  gap: 4px;
  align-items: center;
  padding: 12px 14px;
  background: var(--_assistant-bg);
  border-radius: 14px;
  border-end-start-radius: 4px;
}

.pending-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--_muted);
  animation: ag-ui-pending 1.2s infinite ease-in-out both;
}

/* Beside the dots once a run has been quiet for a while. */
.pending-quiet {
  margin-inline-start: 6px;
  color: var(--_muted);
  font-size: var(--_text-sm);
}

.pending-dot:nth-child(2) {
  animation-delay: 0.16s;
}

.pending-dot:nth-child(3) {
  animation-delay: 0.32s;
}

@keyframes ag-ui-pending {
  0%, 80%, 100% { opacity: 0.3; transform: translateY(0); }
  40% { opacity: 1; transform: translateY(-3px); }
}

@media (prefers-reduced-motion: reduce) {
  .pending-dot {
    animation: none;
    opacity: 0.6;
  }
}

/* -- Avatars (user-avatar / assistant-avatar slots) ------------------------
   A copy of the host's node stands before each bubble as its sibling. The
   bubble is pulled up beside it by a negative top margin of the avatar plus
   the column gap, and in by the same, so no wrapper changes the list's
   structure; its min-height keeps the next row clear of the avatar. With no
   avatar slotted none of this matches. */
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

.message-avatar--assistant {
  align-self: flex-start;
}

.message-avatar--user {
  align-self: flex-end;
}

.message-avatar + .message {
  margin-top: calc(-1 * (var(--_avatar-size) + var(--_space)));
  min-height: var(--_avatar-size);
  box-sizing: border-box;
}

.message-avatar--assistant + .message--assistant {
  margin-inline-start: calc(var(--_avatar-size) + var(--_space));
}

.message-avatar--user + .message--user {
  margin-inline-end: calc(var(--_avatar-size) + var(--_space));
}

/* The answer's own row and footer line up under its text, not its avatar. */
.message-avatar--assistant + .message--assistant + :is(.message-actions, .message-footer),
.message-avatar--assistant + .message--assistant + .message-actions + .message-footer {
  margin-inline-start: calc(var(--_avatar-size) + var(--_space));
}

/* -- A failed run's bubble: its icon, then its words, side by side. The icon
   is centred on the first line of the words and keeps its size when they wrap. */
.message--failed {
  display: flex;
  align-items: flex-start;
  gap: 0.5em;
}

.message--failed[hidden] {
  display: none !important;
}

/* Aligned on the first baseline, which counts the top margin of whatever the
   words start with, so the words stay where that margin puts them. */
.message-failed-icon,
.message-failed-text {
  align-self: baseline;
}

.message-failed-icon {
  display: inline-flex;
  align-items: center;
  flex: none;
  color: var(--_danger-text);
}

/* An empty line in the words' font and line height: it gives the icon's box
   their baseline and centres the drawing on that line, at any size of either. */
.message-failed-icon::before {
  content: "\\200b";
}

.message-failed-icon[hidden] {
  display: none !important;
}

.message-failed-text {
  flex: 1;
  min-width: 0;
}

/* -- The footer under a finished answer: data-answer-note, then the host's
   renderMessageFooter node. */
.message-footer {
  align-self: flex-start;
  max-width: 80%;
  min-width: 0;
}

.answer-note {
  margin: 0;
  font-size: 0.8em;
  color: var(--_muted);
  overflow-wrap: anywhere;
}

/* -- Guest: the header subtitle. The heading lays out as nothing until a
   node is slotted, so the title stays the header's own flex item; with one,
   it is a column that takes the title's place and keeps its shrink rules. */
.header-heading {
  display: contents;
}

.header-subtitle {
  display: none;
}

.header-heading[data-subtitle] {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-width: 0;
}

.header-heading[data-subtitle] .header-subtitle {
  display: block;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: var(--_text-sm);
  font-weight: 400;
  opacity: 0.8;
}

/* The dots are fills alone, which forced colours paint in the ground's colour. */
@media (forced-colors: active) {
  .pending-dot {
    background: CanvasText;
  }
}
`;
