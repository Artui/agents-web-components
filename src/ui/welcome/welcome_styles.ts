// The welcome: its card in the empty conversation, the ready-made message ahead
// of one, and the empty state while either is being decided.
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

/* A link by its looks. Sized to its words, with the height a finger needs taken
   from the space around it. */
.welcome-how {
  align-self: flex-start;
  min-height: 24px;
  padding: 0;
  border: none;
  background: none;
  color: var(--_accent-text);
  font: inherit;
  font-size: var(--_text-sm);
  text-align: start;
  text-decoration: underline;
  cursor: pointer;
}

.welcome-how[hidden] {
  display: none !important;
}

@media (pointer: coarse) {
  .welcome-how {
    min-height: 44px;
    margin-block: -10px;
  }
}

/* Under the greeting, which on a phone keeps no space of its own below it. */
:host([placement="page"]:not([data-greeting="off"])) .welcome,
:host([placement="embedded"][data-greeting]:not([data-greeting="off"])) .welcome {
  margin-block-start: var(--_space);
}

/* Hello is said once. These are the two selectors that show the greeting, in
   the greeting styles, which the message turns off: where it is on view the card leaves hello out, and a
   card with nothing else to say is not drawn. */
:host([placement="page"]:not([data-greeting="off"], [data-welcome="message"])) .welcome-hello,
:host([placement="embedded"][data-greeting]:not([data-greeting="off"], [data-welcome="message"])) .welcome-hello,
:host([placement="page"]:not([data-greeting="off"])) .welcome[data-hello-only]:not([data-filled]),
:host([placement="embedded"][data-greeting]:not([data-greeting="off"])) .welcome[data-hello-only]:not([data-filled]) {
  display: none;
}

/* The ready-made message is an answer's bubble, so that a theme that draws
   those draws this. What tells it apart is the mark over its words. */
.welcome-message {
  display: flex;
  flex-direction: column;
  gap: calc(var(--_space) / 2);
  text-wrap: pretty;
}

.welcome-mark {
  color: var(--_muted);
  font-size: var(--_text-sm);
  line-height: 1.2;
}

/* Said, rather than a heading over the card's sheet. */
.welcome-message .welcome-hello {
  font-size: inherit;
}

.welcome-message .welcome-facts {
  margin: 0;
}
`;
