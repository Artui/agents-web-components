// The code theme: a dark terminal palette and small corners, over classic's
// structure. What it draws its own way is in code_styles.ts.
export const CODE_TOKENS: string = `
/* ── Code ─────────────────────────────────────────────────────────────────
   Dark only, monospace, green accent. Restates the colours classic sets,
   after it, so code wins wherever the two would both apply. */
:host([theme~="code"]) {
  --_bg: var(--ag-ui-bg, #0d1117);
  --_fg: var(--ag-ui-fg, #c9d1d9);
  --_accent: var(--ag-ui-accent, #3fb950);
  --_user-bg: var(--ag-ui-user-bg, #238636);
  --_assistant-bg: var(--ag-ui-assistant-bg, #161b22);
  --_hover: var(--ag-ui-hover, #21262d);
  --_header-bg: var(--ag-ui-header-bg, #010409);
  --_header-fg: var(--ag-ui-header-fg, #c9d1d9);
  --_border: var(--ag-ui-border, #30363d);
  --_muted: var(--ag-ui-muted, #8b949e);
  /* One red, as text and as a fill, so the text on it is dark. It stays white
     on a red the host sets, as it is under every theme. */
  --_danger: var(--ag-ui-danger, #ff7b72);
  --_on-danger: var(--ag-ui-on-danger, var(--_on-danger-auto, #0d1117));
  --_badge-fg: var(--ag-ui-badge-fg, var(--_badge-fg-auto, #0d1117));
  --_success: var(--_success-made, var(--ag-ui-success, #7ee787));
  --_control-radius: var(--ag-ui-control-radius, 3px);
  --_composer-radius: var(--ag-ui-composer-radius, 3px);
  --_font: var(--ag-ui-font, var(--_code-font));
  --_frame-shadow: var(--ag-ui-frame-shadow, 0 12px 32px rgba(0, 0, 0, 0.6));
}
`;
