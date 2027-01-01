// The welcome in the empty conversation: its card, and the empty state while
// it is being decided.
export const WELCOME_STYLES: string = `
/* Out of sight while the welcome waits for what it depends on, with the
   greeting and the starters around it, so that none of them moves when it is
   drawn. They keep their place, as they do while a conversation loads. */
.empty[data-waiting] {
  visibility: hidden;
}

/* Part of the page rather than something that was said: a quiet sheet, read
   from the start edge, as wide as a line that reads well. */
.welcome {
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  gap: calc(var(--_space) / 2);
  width: 100%;
  max-width: 34rem;
  margin-inline: auto;
  margin-block-end: var(--_space);
  padding: var(--_pad);
  border: 1px solid var(--_border);
  border-radius: var(--_radius);
  background: var(--_wash);
  color: var(--_fg);
  text-align: start;
  overflow-wrap: anywhere;
  text-wrap: pretty;
}

.welcome-hello {
  font-size: var(--_text-lg);
  font-weight: 600;
}

.welcome-facts {
  display: flex;
  flex-direction: column;
  gap: calc(var(--_space) / 4);
  margin: 0;
  padding-inline-start: 1.2em;
  color: var(--_ink-2);
  font-size: var(--_text-sm);
}

/* Under the greeting, which on a phone keeps no space of its own below it. */
:host([placement="page"]:not([data-greeting="off"])) .welcome,
:host([placement="embedded"][data-greeting]:not([data-greeting="off"])) .welcome {
  margin-block-start: var(--_space);
}

/* Hello is said once. These are the two selectors that show the greeting, in
   the greeting styles: where it is on view the card leaves hello out, and a
   card with nothing else to say is not drawn. */
:host([placement="page"]:not([data-greeting="off"])) .welcome-hello,
:host([placement="embedded"][data-greeting]:not([data-greeting="off"])) .welcome-hello,
:host([placement="page"]:not([data-greeting="off"])) .welcome[data-hello-only]:not([data-filled]),
:host([placement="embedded"][data-greeting]:not([data-greeting="off"])) .welcome[data-hello-only]:not([data-filled]) {
  display: none;
}
`;
