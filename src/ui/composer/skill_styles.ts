// Suggestions and the skill hint over the composer; the skills menu's own rules
// load with it, from skills_menu_styles.ts.
export const SKILL_STYLES: string = `
/* Follow-up suggestion chips. Deliberately the skill chips' shape rather than a
   second chip vocabulary -- both are "a question you could ask", and the only
   difference is who chose it. Inside the transcript, so they scroll with the
   answer they follow instead of hovering above the composer. */
.suggestions {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  align-self: stretch;
}

.suggestion-chip,
.skill-chip {
  min-height: var(--_control-size-md);
  border: 1px solid var(--_border);
  border-radius: 999px;
  padding: 4px 12px;
  font: inherit;
  font-size: var(--_text-sm);
  line-height: 1.4;
  text-align: start;
  cursor: pointer;
  background: var(--_assistant-bg);
  color: var(--_fg);
}

:is(.suggestion-chip, .skill-chip):hover,
.suggestion-chip:focus-visible {
  border-color: var(--_accent);
}

/* The hint sits directly above the composer's top border, so a zero bottom
   margin left the text touching the divider. */
.skill-hint {
  margin: 8px 12px;
  font-size: 0.85em;
  line-height: 1.4;
  color: var(--_danger-text);
}
.skill-hint[hidden] {
  display: none !important;
}
`;
