/**
 * An amount as people write one: "0.5000" is "0.50" and "5.0000" is "5". Worked on as text, since a
 * number could lose a digit.
 */
export function shownAmount(amount: string): string {
  const [whole = "", part = ""] = amount.split(".");
  const kept = part.replace(/0+$/, "");
  return kept === "" ? whole : `${whole}.${kept.padEnd(2, "0")}`;
}
