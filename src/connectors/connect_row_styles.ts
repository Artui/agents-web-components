// The row a run leaves in the transcript for a connector it could not connect,
// adopted with the connectors panel's rules. Its text wraps beside a Connect
// that keeps its width, and the pair wraps onto two lines at the narrow end.
export const CONNECT_ROW_STYLES = `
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

.connect-row-button {
  flex: 0 0 auto;
  padding: 3px 10px;
  border: 1px solid var(--_border);
  border-radius: var(--_radius);
  background: var(--_bg);
  color: var(--_accent);
  font: inherit;
  cursor: pointer;
}

.connect-row-button:hover {
  background: var(--_hover);
}
`;
