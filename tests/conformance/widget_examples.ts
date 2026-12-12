import { readFileSync } from "node:fs";

const PAGE = new URL("../../docs/contract/widgets.md", import.meta.url);

/** Each JSON example on the widgets page, under the `$defs` key its marker names. */
export function pageExamples(): { def: string; body: unknown }[] {
  const text = readFileSync(PAGE, "utf8");
  return [...text.matchAll(/<!-- def: (\w+) -->\n```json\n([\s\S]*?)\n```/g)].map((match) => ({
    def: match[1] as string,
    body: JSON.parse(match[2] as string),
  }));
}
