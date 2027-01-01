import { factList } from "./fact_list.js";
import type { WelcomeWords } from "./welcome_words.js";

/** What a welcome says, drawn: a line for each thing, every one as text, and a list for the facts. */
export function welcomeLines({ hello, text, facts }: WelcomeWords): readonly HTMLElement[] {
  const list = factList(facts);
  return [
    line("welcome-hello", hello),
    ...(text === null ? [] : [line("welcome-text", text)]),
    ...(list === null ? [] : [list]),
  ];
}

function line(name: string, text: string): HTMLElement {
  const el = document.createElement("div");
  el.className = name;
  el.setAttribute("part", name);
  el.textContent = text;
  return el;
}
