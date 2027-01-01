// An MCP App view drawn by the mcp-apps entry: its stage, and the stage shown
// fullscreen. The entry restyles the stage and never moves the frame, which
// would reload it, so fullscreen is the stage as a popover in the top layer,
// sized to the viewport here, or a fixed box where popover is not supported.
export const MCP_APP_VIEW_STYLES: string = `
.mcp-app-view-stage[data-display-mode="fullscreen"] {
  position: fixed;
  inset: 0;
  width: auto;
  height: auto;
  max-width: none;
  max-height: none;
  margin: 0;
  padding: 0;
  border: 0;
  overflow: hidden;
  color: var(--_fg);
  z-index: var(--_z-index);
  display: flex;
  flex-direction: column;
  background: var(--_bg);
}

/* The bridge keeps the view's own height inline for the return; the sheet
   outweighs it only while fullscreen. */
.mcp-app-view-stage[data-display-mode="fullscreen"] > .mcp-app-view-frame {
  flex: 1 1 0;
  min-height: 0;
  height: auto !important;
}

.mcp-app-view-frame {
  display: block;
  width: 100%;
  border: 0;
}

/* In the frame's place, as high as the entry makes the frame at first, then over the frame placed
   after it while its app boots, and never in the way of a click. The line has a ground of its own,
   as the page under it may be light in a dark chat. */
.mcp-app-view-loading {
  display: grid;
  place-items: center;
  position: relative;
  height: 320px;
  pointer-events: none;
}

.mcp-app-view-loading:not(:last-child) {
  margin-bottom: -320px;
}

.mcp-app-view-loading > p {
  margin: 0;
  padding: 4px 12px;
  border-radius: var(--_radius);
  background: var(--_bg);
  color: var(--_muted);
}

.mcp-app-view-exit {
  display: block;
  flex: none;
  align-self: flex-end;
  margin: 8px;
  padding: 4px 12px;
  border: 1px solid var(--_border);
  border-radius: var(--_radius);
  background: var(--_bg);
  color: var(--_fg);
  font: inherit;
  font-size: 0.9em;
  cursor: pointer;
}

.mcp-app-view-exit[hidden] {
  display: none;
}

.mcp-app-view-exit:hover {
  background: var(--_hover);
}

.mcp-app-view-exit:focus-visible {
  outline: 2px solid var(--_ring);
  outline-offset: 2px;
}

/* Whose view a connector's view is, and the domains it was refused: above the
   frame, in the host's styling and outside the frame, inline and fullscreen. */
.mcp-app-view-provenance {
  flex: none;
  margin: 0 0 6px;
  color: var(--_muted);
  font-size: 0.85em;
  line-height: 1.4;
  overflow-wrap: anywhere;
}

.mcp-app-view-stage[data-display-mode="fullscreen"] > .mcp-app-view-provenance {
  margin: 0 8px 6px;
}

.mcp-app-view-refused {
  margin-top: 2px;
}

/* The card that asks whether a view may send a message or run a tool: under
   the frame inline, and pinned under it in the fullscreen sheet. Its look is
   the confirmation card's own. */
.mcp-app-view-stage > .mcp-app-consent {
  margin-top: 8px;
}

.mcp-app-view-stage[data-display-mode="fullscreen"] > .mcp-app-consent {
  flex: none;
  margin: 8px;
}
`;
