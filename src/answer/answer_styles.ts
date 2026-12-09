// The answer's shadow stylesheet. Public --ag-ui-* tokens are read into --_*
// aliases on :host only, as the inbox does, so a theme set on an ancestor
// reaches it too. It sets no color-scheme: it sits in the host's own page.
export const ANSWER_STYLES: string = `
:host {
  --_fg: var(--ag-ui-fg, light-dark(#1b1b1d, #ececee));
  --_bg: var(--ag-ui-bg, light-dark(#ffffff, #161618));
  --_accent: var(--ag-ui-accent, light-dark(#232326, #f0f0f2));
  --_ink-3: var(--ag-ui-ink-3, color-mix(in oklch, var(--_fg) 64%, var(--_bg)));
  --_line: var(--ag-ui-line, color-mix(in oklch, var(--_fg) 11%, var(--_bg)));
  --_hover: var(--ag-ui-hover, color-mix(in oklch, var(--_fg) 6%, var(--_bg)));
  --_ring: var(--ag-ui-ring, color-mix(in oklch, var(--_accent) 40%, var(--_fg)));
  --_danger: var(--ag-ui-danger, light-dark(#b42318, #f97066));
  --_radius: var(--ag-ui-radius, 8px);
  --_font: var(--ag-ui-font, inherit);
  display: inline-block;
  box-sizing: border-box;
  min-width: 0;
  max-width: 100%;
  color: var(--_fg);
  font: 14px/1.45 var(--_font);
}
:host([hidden]) {
  display: none;
}
*,
*::before,
*::after {
  box-sizing: border-box;
}
.panel[hidden],
.regenerate[hidden],
.generate[hidden],
.status[hidden] {
  display: none;
}
button {
  font: inherit;
  color: inherit;
  cursor: pointer;
}
.trigger {
  padding: 4px 10px;
  border: 1px solid var(--_line);
  border-radius: var(--_radius);
  background: var(--_bg);
}
.trigger:hover,
.regenerate:hover,
.generate:hover {
  background: var(--_hover);
}
.trigger:focus-visible,
.regenerate:focus-visible,
.generate:focus-visible {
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
.status {
  margin: 0;
  color: var(--_ink-3);
}
.panel[data-state="failed"] .status {
  color: var(--_danger);
}
.regenerate,
.generate {
  margin-top: 8px;
  padding: 2px 8px;
  border: 1px solid var(--_line);
  border-radius: var(--_radius);
  background: transparent;
  color: var(--_ink-3);
}
`;
