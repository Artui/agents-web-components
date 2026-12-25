/** A family emoji, its three faces held together by zero-width joiners. */
const FAMILY = "\u{1f468}\u200d\u{1f469}\u200d\u{1f467}";
/** A Hebrew word and an exclamation mark, with a right-to-left mark between them. */
const HEBREW = "\u05e9\u05dc\u05d5\u05dd\u200f!";

/**
 * The arguments of a call a person could not read as sent: blank strings, characters that do
 * not show or turn text around, and a key of one. `labels` and `listed` are what a card that
 * asks about the call writes for them.
 */
export const UNSEEN_VALUES = {
  args: {
    space: " ",
    breaks: "\n\n",
    flipped: "invoice\u202etxt.exe",
    gap: "pay\u200b100",
    family: FAMILY,
    hebrew: HEBREW,
    "\u200b": "a key nobody sees",
  },
  labels: ["Space", "Breaks", "Flipped", "Gap", "Family", "Hebrew", String.raw`\u200b`],
  listed: [
    '" "',
    String.raw`"\n\n"`,
    String.raw`invoice\u202etxt.exe`,
    String.raw`pay\u200b100`,
    "\u{1f468}\\u200d\u{1f469}\\u200d\u{1f467}",
    "\u05e9\u05dc\u05d5\u05dd\\u200f!",
    "a key nobody sees",
  ],
};
