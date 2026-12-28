import { THEME_HOST } from "./theme_hosts.js";

// The default theme's structure. Applies to every element wearing no other
// built-in theme, so a host's own named theme starts from it.
export const QUIET_STYLES: string = `
/* ── Quiet ───────────────────────────────────────────────────────────────
   The default. Its tokens are the token defaults; this is the little
   structure it adds on top: no bubble for the agent, hairlines, and a
   composer that sits on the panel rather than in a band. */

${THEME_HOST.quiet} .chat {
  font-feature-settings: "cv11", "ss01";
  letter-spacing: -0.003em;
  line-height: var(--_leading);
}

${THEME_HOST.quiet} .header {
  padding: 12px 14px 12px 18px;
}

${THEME_HOST.quiet} .header-title {
  font-size: var(--_text-md);
  font-weight: 600;
  letter-spacing: -0.01em;
}

/* The buttons sit back in the third ink on the panel. Once the host sets the
   header text they draw in it instead, since the header behind them is then
   the host's colour (see the switches in the token defaults). */
${THEME_HOST.quiet} .header-btn {
  color: var(--_header-fg-set, var(--_ink-3));
  border-radius: 8px;
}

/* The glyph takes the header text, which is the full ink when that is unset. */
${THEME_HOST.quiet} .header-btn:hover {
  color: var(--_header-fg);
}

${THEME_HOST.quiet} .message--user {
  border-radius: var(--_msg-radius);
  padding: 8px 12px;
}

${THEME_HOST.quiet} .message--assistant {
  padding: 0;
  max-width: 100%;
}

${THEME_HOST.quiet} .message--assistant a {
  color: inherit;
  text-decoration: underline;
  text-decoration-color: var(--_line-strong);
  text-underline-offset: 3px;
}

/* A child's report's links, in the colour of an answer's. The colours alone:
   the text-decoration shorthand would outweigh their thicker line on hover. */
${THEME_HOST.quiet} :is(.child-report-body a, .child-report-toggle, .child-report-link) {
  color: inherit;
  text-decoration-color: var(--_line-strong);
}

${THEME_HOST.quiet} .thoughts-toggle {
  color: var(--_muted);
  font-size: var(--_text-sm);
}

${THEME_HOST.quiet} .input-row {
  border-top: 0;
  padding-top: 4px;
}

${THEME_HOST.quiet} .composer {
  border-color: var(--_line-strong);
  box-shadow: 0 1px 2px rgb(0 0 0 / 0.04);
}

${THEME_HOST.quiet} .composer:focus-within {
  border-color: var(--_ink-3);
  box-shadow: 0 0 0 3px var(--_wash);
}

${THEME_HOST.quiet} .send {
  border-radius: 9px;
}

${THEME_HOST.quiet} :is(.suggestion-chip, .skill-chip) {
  background: transparent;
  border: 1px solid var(--_line);
  color: var(--_ink-2);
  border-radius: 999px;
}

${THEME_HOST.quiet} :is(.suggestion-chip, .skill-chip):hover {
  background: var(--_hover);
  color: var(--_fg);
}

/* A starter is an outlined choice. A file is a label: a fill with no line, under the
   host's own answer tint. A queued message is dashed in the ink of its own text,
   which a line in the border colour is too faint to be told by. */
${THEME_HOST.quiet} .attachment-chip:not(.attachment-chip--error) {
  border-color: transparent;
  background: linear-gradient(var(--_assistant-bg), var(--_assistant-bg)) var(--_hover);
}

${THEME_HOST.quiet} .queued-chip {
  border-color: currentColor;
}

${THEME_HOST.quiet} .confirm {
  border: 1px solid var(--_line-strong);
  border-radius: var(--_radius);
  padding: 14px;
  gap: 12px;
  box-shadow: 0 1px 2px rgb(0 0 0 / 0.04);
}

/* Beside the main one, which keeps the weight every theme gives it. */
${THEME_HOST.quiet} :is(.approval-btn--deny, .approval-mode, .confirm-btn--cancel) {
  font-weight: 500;
}

${THEME_HOST.quiet} .launcher {
  border: 1px solid var(--_line-strong);
  box-shadow: 0 1px 2px rgb(0 0 0 / 0.06), 0 8px 24px -10px rgb(0 0 0 / 0.25);
}
/* Forced colours give the file's clear line a colour. */
@media (forced-colors: active) {
  ${THEME_HOST.quiet} .attachment-chip:not(.attachment-chip--error) {
    border-color: Canvas;
  }
}
`;
