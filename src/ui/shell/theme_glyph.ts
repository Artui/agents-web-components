import { ICON_MOON, ICON_SUN } from "../../constants.js";

/**
 * The theme toggle's mark for the scheme the panel is drawn in: the scheme's
 * own slot (`icon-theme-light` or `icon-theme-dark`) around the shared `theme`
 * slot, around the built-in glyph, which shows the scheme a click goes to.
 *
 * Nested, so a host fills either scheme alone, both, or one mark for both
 * through `theme`, and the more specific slot wins. The toggle rebuilds this on
 * every flip, so only the drawn scheme's slot exists and the other scheme's
 * child is never rendered.
 */
export function themeGlyph(scheme: "light" | "dark"): HTMLSpanElement {
  const holder = document.createElement("span");
  holder.className = "icon-holder";
  holder.setAttribute("part", "theme-icon");
  const outer = document.createElement("slot");
  outer.name = `icon-theme-${scheme}`;
  const shared = document.createElement("slot");
  shared.name = "theme";
  shared.innerHTML = scheme === "dark" ? ICON_SUN : ICON_MOON;
  outer.append(shared);
  holder.append(outer);
  return holder;
}
