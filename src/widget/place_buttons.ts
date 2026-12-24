/** The attribute that names the buttons that stay beside the title, by their parts. */
const HEADER_BUTTONS = "data-header-buttons";

/** The buttons beside the title of a card whose host names none. */
const BY_DEFAULT = "pin";

/** What stands between the title and the buttons, on a card of a list. */
const MARK = "mark-slot";

/** Every button of a card, in the order each row shows them. */
const ORDER = ["pin", "refresh", "print", "export", "chat-about", "share", "delete"] as const;

/**
 * Put each button of a card in its row, the one beside the title or the one under
 * the surface, as the card's `data-header-buttons` says, and hide a row that shows
 * nothing. A question, the line that answers it and the one that says why there is no
 * button stand right after the row their button is in.
 *
 * They are moved in the document and not by a style, so that Tab follows what is
 * seen; only what is out of place is moved, and the focus stays where it was. The mark
 * of a shared widget goes with its title, and the focus in a page's own one to the card.
 */
export function placeButtons(root: ShadowRoot): void {
  // By the frame's own children: a host's component in the surface may have any class.
  const frame = root.querySelector(".widget") as HTMLElement;
  const header = childOf(frame, "header") as HTMLElement;
  const footer = childOf(frame, "footer") as HTMLElement;
  const named = (root.host.getAttribute(HEADER_BUTTONS) ?? BY_DEFAULT).split(/\s+/);
  let held = null as HTMLElement | null;
  const title = childOf(header, "title") as HTMLElement;
  const mark = childOf(header, MARK) as HTMLElement | null;
  if (mark !== null) {
    mark.style.display = title.hidden ? "none" : "";
    if ((title.hidden || mark.hidden) && mark.matches(":focus-within")) {
      frame.focus({ preventScroll: true });
    }
  }
  /** Put `next` right after `before`, or first in `row`, unless it is there. */
  const put = (row: Element, before: Element | null, next: Element): void => {
    if (next !== (before === null ? row.firstElementChild : before.nextElementSibling)) {
      // What is moved loses the focus.
      held ??= root.activeElement as HTMLElement | null;
      if (before === null) {
        row.prepend(next);
      } else {
        before.after(next);
      }
    }
  };
  for (const row of [header, footer]) {
    let last = childOf(row, MARK) ?? childOf(row, "title");
    let under: Element = row;
    for (const name of ORDER) {
      const button = childOf(header, name) ?? childOf(footer, name);
      if (button === null || named.includes(name) !== (row === header)) {
        continue;
      }
      put(row, last, button);
      last = button;
      for (const part of [`${name}-question`, `${name}-status`, `${name}-refused`]) {
        const line = childOf(frame, part);
        if (line !== null) {
          put(frame, under, line);
          under = line;
        }
      }
    }
  }
  for (const row of [header, footer]) {
    // The mark is about the title, so it is nothing to show by itself.
    row.hidden = [...row.children].every(
      (each) => (each as HTMLElement).hidden || each.classList.contains(MARK),
    );
  }
  held?.focus({ preventScroll: true });
}

function childOf(parent: Element, name: string): Element | null {
  return [...parent.children].find((each) => each.classList.contains(name)) ?? null;
}
