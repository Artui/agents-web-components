import { LUMINANCE } from "./luminance.js";

/** 0.625 where the panel's text is light, so the panel is dark, and 0 where it is dark. */
const IS_DARK = `clamp(0, (${LUMINANCE} - 0.25) * 1e5, 0.625)`;
/** That as 1 or 0, read back from the mix below, which holds a fifth of the colour and a half or 0. */
const BIT = "clamp(0, (r - 0.375) * 1e5, 1)";
const own = (channel: string): string => `5 * (${channel} - 0.5 * ${BIT})`;
// A shade is moved to a luminance of 0.135 on a light panel and of 0.33 on a dark one: 4.5:1 on every
// surface of it, not only its own background. The row under the pointer has the least to spare.
/** How much white a dark panel's shade takes. */
const WHITE = `clamp(0, (0.33 - ${own(LUMINANCE)}) / (1 - ${own(LUMINANCE)}), ${BIT})`;
const shade = (channel: string): string =>
  `calc(${own(channel)} * (min(1, ${BIT} + 0.135 / max(${own(LUMINANCE)}, 0.001)) - ${WHITE}) + ${WHITE})`;

/**
 * The CSS colour that draws `colour` as text on the panel: the colour itself where it reads there,
 * and otherwise a darker or a lighter shade of it. For a rule behind the `@supports` test of
 * `readableOn`.
 *
 * A relative colour reads one colour, so the two are first mixed into one. The panel is told from
 * its text rather than from the scheme, which a host that sets only colours leaves at light, or from
 * its background, which can be a gradient or clear.
 */
export function inkOf(colour: string): string {
  return `color(from color-mix(in srgb-linear, color(from ${colour} srgb-linear r g b / 1) 20%, color(from var(--_fg) srgb-linear ${IS_DARK} ${IS_DARK} ${IS_DARK} / 1)) srgb-linear ${shade("r")} ${shade("g")} ${shade("b")})`;
}
