/**
 * Prettify a raw tool name or key for display: separators and camelCase
 * boundaries become spaces and the first letter is capitalised —
 * `list_projects` → "List projects", `totalPages` → "Total pages",
 * `invoices.retrieve` → "Invoices retrieve". An acronym keeps its capitals
 * (`invoiceID` → "Invoice ID", `parseURLPath` → "Parse URL path").
 *
 * Final fallback of the tool-card label chain (`x-summary` →
 * `toolSummaries` → fetched catalog → this). Purely cosmetic: the original
 * name still rides on the card's dataset for debugging.
 */
export function prettifyToolName(name: string): string {
  const spaced = name
    .replace(/[._-]+/g, " ")
    // A capitalised word starting mid-name, after a lowercase letter, a digit or an acronym.
    .replace(
      /(?<=[\p{Ll}\p{Nd}])\p{Lu}(?=\p{Ll})|(?<=\p{Lu}{2})\p{Lu}(?=\p{Ll}{2})/gu,
      (initial) => ` ${initial.toLowerCase()}`,
    )
    // What is left uppercase after a lowercase letter or digit starts an acronym.
    .replace(/(?<=[\p{Ll}\p{Nd}])(?=\p{Lu})/gu, " ")
    .trim();
  if (spaced === "") {
    return name;
  }
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}
