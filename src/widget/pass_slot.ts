/** The slot of a card that says who manages its widget, and that line's style hook. */
export const MANAGED_MARK = "managed-mark";

/**
 * Hand a card's slot `name` what the page gives the list for it: a child of the list in the slot
 * `<name>-<widget id>`. It stays there and is only shown in the card, so no read of the list builds
 * or moves it. What this returns is a child of the card, which stands in the card's slot while the
 * page gives something: a slot takes the place of the card's own words even when it is empty.
 */
export function passSlot(card: HTMLElement, name: string, id: string): HTMLSlotElement {
  const given = document.createElement("slot");
  given.name = `${name}-${id}`;
  given.addEventListener("slotchange", () => {
    given.slot = given.assignedElements().length > 0 ? name : "";
  });
  card.append(given);
  return given;
}
