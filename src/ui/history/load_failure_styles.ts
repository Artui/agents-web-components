// What stands at the end of a conversation that could not be loaded, and over the rows of a list.
export const LOAD_FAILURE_STYLES: string = `
/* The button goes under the words where the two do not fit on one line. */
.load-failure {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--_space);
  align-self: stretch;
  padding: var(--_pad);
  border: 1px solid var(--_border);
  border-radius: var(--_radius);
  color: var(--_fg);
  font-size: var(--_text-sm);
  line-height: 1.4;
}

.load-failure-text {
  flex: 1 1 14em;
  min-width: 0;
  overflow-wrap: anywhere;
}

/* The box stays while it says nothing, as a screen reader hears only what comes into a region that
   was there. */
.list-notice {
  flex: none;
}

.list-notice > p {
  margin: 0;
  color: var(--_muted);
  font-size: var(--_text-sm);
}
`;
