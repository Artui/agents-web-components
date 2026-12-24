/**
 * The arguments of a call whose values a readable list could blur: small and near-whole
 * fractions, and each empty value, at the top and nested. `drawn` reads the list's leaf
 * values back in order, as a card that asks about the call writes them in English and
 * with a decimal comma.
 */
export const ASKED_VALUES = {
  args: {
    rate: 0.004,
    ceiling: 99.999,
    owner: null,
    note: "",
    tags: [],
    meta: {},
    nested: { step: -0.004, items: ["", null, [], {}] },
  },
  english: [
    "0.004",
    "99.999",
    "None",
    "Empty text",
    "Empty list",
    "Empty object",
    "-0.004",
    "Empty text",
    "None",
    "Empty list",
    "Empty object",
  ],
  comma: [
    "0,004",
    "99,999",
    "None",
    "Empty text",
    "Empty list",
    "Empty object",
    "-0,004",
    "Empty text",
    "None",
    "Empty list",
    "Empty object",
  ],
  drawn(card: ParentNode): (string | null)[] {
    const values = card.querySelectorAll(".tool-call-fields [data-kind]");
    return [...values]
      .filter((value) => !["group", "list"].includes(value.getAttribute("data-kind") ?? ""))
      .map((value) => value.textContent);
  },
} as const;
