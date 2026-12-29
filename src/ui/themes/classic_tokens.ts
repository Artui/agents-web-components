// The classic theme: the look before the revamp, kept so a host can pin it.
// Tokens only; classic draws its own corners and cards in classic_styles.ts.
export const CLASSIC_TOKENS: string = `
/* ── Classic ──────────────────────────────────────────────────────────────
   Today's indigo header, accent user bubble, round launcher and heavy
   shadow, in both schemes. The code theme starts from these as well, since
   it was always this structure in a terminal palette. */
:host([theme~="classic"]),
:host([theme~="code"]) {
  --_bg: var(--ag-ui-bg, light-dark(#ffffff, #15151f));
  --_fg: var(--ag-ui-fg, light-dark(#1a1a2e, #e8e8f2));
  --_accent: var(--ag-ui-accent, #4f46e5);
  --_user-bg: var(--ag-ui-user-bg, #4f46e5);
  --_user-fg: var(--ag-ui-user-fg, #ffffff);
  --_assistant-bg: var(--ag-ui-assistant-bg, light-dark(#f1f1f6, #25253a));
  --_hover: var(--ag-ui-hover, light-dark(#e7e7ee, #303049));
  --_tool-bg: var(--ag-ui-tool-bg, var(--_assistant-bg));
  --_tool-fg: var(--ag-ui-tool-fg, var(--_accent-text));
  --_header-bg: var(--ag-ui-header-bg, light-dark(var(--_accent), #1f1f30));
  --_header-fg: var(--ag-ui-header-fg, light-dark(#ffffff, #e8e8f2));
  --_header-btn-hover: var(--ag-ui-header-btn-hover, var(--_header-btn-hover-auto, rgba(255, 255, 255, 0.18)));
  --_border: var(--ag-ui-border, light-dark(#e2e2ec, #33334a));
  --_danger: var(--ag-ui-danger, #b91c1c);
  --_on-danger: var(--ag-ui-on-danger, #ffffff);
  --_badge-fg: var(--ag-ui-badge-fg, #ffffff);
  --_tooltip-bg: var(--ag-ui-tooltip-bg, #1f2430);
  --_tooltip-fg: var(--ag-ui-tooltip-fg, #f5f6fa);
  --_font: var(--ag-ui-font, inherit);
  --_frame-radius: var(--ag-ui-frame-radius, var(--_radius));
  --_frame-shadow: var(--ag-ui-frame-shadow, 0 12px 32px light-dark(rgba(20, 20, 50, 0.18), rgba(0, 0, 0, 0.5)));
  --_composer-radius: var(--ag-ui-composer-radius, 14px);
  --_msg-radius: var(--ag-ui-msg-radius, 14px);
  --_launcher-size: var(--ag-ui-launcher-size, 56px);
  --_launcher-bg: var(--ag-ui-launcher-bg, var(--_header-bg));
  --_launcher-fg: var(--ag-ui-launcher-fg, var(--_header-fg));
  --_launcher-radius: var(--ag-ui-launcher-radius, 50%);
  --_launcher-icon-size: var(--ag-ui-launcher-icon-size, 26px);
  --_chart-1: var(--ag-ui-chart-1, #4f7cff);
  --_chart-2: var(--ag-ui-chart-2, #21b573);
}

/* What code does not share: one corner, and the dark scheme's own colours. The
   indigo is 2.4:1 as text on the dark card, so dark writes in a lighter one. Its
   red is a lighter one too, as text and as a fill, with near-black on the fill. */
:host([theme~="classic"]) {
  --_accent-text: var(--_accent-made, var(--ag-ui-accent, light-dark(#4f46e5, #a5a0ff)));
  --_danger-text: var(--_danger-made, var(--ag-ui-danger, light-dark(#b91c1c, #f87171)));
  --_danger: var(--ag-ui-danger, light-dark(#b91c1c, #f87171));
  --_on-danger: var(--ag-ui-on-danger, var(--_on-danger-auto, light-dark(#ffffff, #111111)));
  --_badge-fg: var(--ag-ui-badge-fg, var(--_badge-fg-auto, light-dark(#ffffff, #111111)));
  --_muted: var(--ag-ui-muted, light-dark(#5f6675, #9aa0b4));
  --_control-radius: var(--ag-ui-control-radius, 8px);
}
`;
