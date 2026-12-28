/** One channel, the same for all three: 1 on a fill under WCAG relative luminance 0.179, 0 on a lighter one. */
const CHANNEL = "clamp(0, (0.179 - 0.2126 * r - 0.7152 * g - 0.0722 * b) * 100000, 1)";

/** The CSS colour that reads better on `fill`, white or black, for a rule behind an `@supports` test of it. */
export function readableOn(fill: string): string {
  return `color(from ${fill} srgb-linear ${CHANNEL} ${CHANNEL} ${CHANNEL})`;
}
