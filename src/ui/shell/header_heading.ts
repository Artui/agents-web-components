/**
 * The title with the host's `subtitle` slot under it.
 *
 * The wrapper lays out as nothing (`display: contents`) until a node is
 * assigned to the slot, so a host that slots none keeps the title as the
 * header's own flex item, exactly as before. Read on every assignment rather
 * than once, so a subtitle a framework adds after connect still shows.
 */
export function headerHeading(
  host: HTMLElement,
  title: HTMLElement,
  signal: AbortSignal,
): HTMLElement {
  const heading = document.createElement("div");
  heading.className = "header-heading";
  heading.setAttribute("part", "heading");
  const subtitle = document.createElement("div");
  subtitle.className = "header-subtitle";
  subtitle.setAttribute("part", "subtitle");
  const slot = document.createElement("slot");
  slot.name = "subtitle";
  subtitle.append(slot);
  heading.append(title, subtitle);
  const stamp = (): void => {
    const slotted = host.querySelector(':scope > [slot="subtitle"]') !== null;
    heading.toggleAttribute("data-subtitle", slotted);
  };
  slot.addEventListener("slotchange", stamp, { signal });
  stamp();
  return heading;
}
