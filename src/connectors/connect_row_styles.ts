import { THEME_HOST } from "../ui/themes/theme_hosts.js";

// The row a run leaves in the transcript for a connector it could not connect,
// adopted with the connectors panel's rules. Its text wraps beside a Connect
// that keeps its width, and the pair wraps onto two lines at the narrow end.
export const CONNECT_ROW_STYLES: string = `
.connect-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 10px;
  max-width: 100%;
  margin: 4px 0;
  padding: 6px 10px;
  border: 1px dashed var(--_border);
  border-radius: var(--_radius);
  color: var(--_muted);
  font-size: 0.85em;
  line-height: 1.4;
}

.connect-row[hidden] {
  display: none;
}

.connect-row-text {
  flex: 1 1 12em;
  min-width: 0;
  overflow-wrap: anywhere;
}

/* The other themes write it in the accent; the default one draws it as a connector's row does. */
.connect-row-button {
  border-radius: var(--_radius);
  color: var(--_accent-text);
}

.connect-row-button:hover {
  background: var(--_hover);
}

${THEME_HOST.quiet} .connect-row-button {
  background: none;
  color: var(--_fg);
}
`;
