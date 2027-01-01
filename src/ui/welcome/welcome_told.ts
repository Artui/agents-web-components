import type { UiStrings } from "../ui_strings.js";
import type { WelcomeWords } from "./welcome_words.js";

/**
 * What the model is told that the ready-made message says: what the person sees of the host's own
 * words in `slot="welcome"`, else the chat's, line by line.
 *
 * The chat's hello is given without the person's name, since `user-name` is never sent.
 */
export function welcomeTold(element: HTMLElement, strings: UiStrings, words: WelcomeWords): string {
  const own = [...element.children].filter((child) => child.slot === "welcome");
  const lines = own.length > 0 ? own.map(seen) : said(element, strings, words);
  return lines
    .map((line) => line.trim())
    .filter((line) => line !== "")
    .join("\n");
}

/** The text of `child` as it is laid out, and none of one the page hides. */
function seen(child: Element): string {
  return child instanceof HTMLElement && getComputedStyle(child).display !== "none"
    ? // biome-ignore lint/performance/useDomNodeTextContent: the text as the person sees it, without what CSS hides
      child.innerText
    : "";
}

function said(
  element: Element,
  strings: UiStrings,
  { hello, text, facts }: WelcomeWords,
): string[] {
  const name = element.getAttribute("user-name")?.trim() ?? "";
  const named = name !== "" && hello.includes(name);
  return [named ? strings.greetingNoName : hello, text ?? "", ...facts.map((fact) => `- ${fact}`)];
}
