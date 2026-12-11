// The routine badge on a thread row. Drawn by the history drawer, which never
// loads the routines view, so it sits in the built-in sheet right after the
// routines' slot, where it was that module's last rule.
export const DRAWER_ROUTINE_STYLES: string = `
.drawer-row-routine {
  align-self: flex-start;
  max-width: 100%;
  padding: 0 6px;
  border-radius: 999px;
  background: var(--_wash);
  color: var(--_muted);
  font-size: 0.72em;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}
`;
