import type { WelcomeWords } from "./welcome_words.js";

/** What a welcome says, drawn: a line for each thing, every one as text, and a list for the facts. */
export function welcomeLines({ hello, text, facts }: WelcomeWords): readonly HTMLElement[] {
  return [
    line("div", "welcome-hello", hello),
    ...(text === null ? [] : [line("div", "welcome-text", text)]),
    ...list(facts),
  ];
}

function line(tag: string, name: string, text: string): HTMLElement {
  const el = document.createElement(tag);
  el.className = name;
  el.setAttribute("part", name);
  el.textContent = text;
  return el;
}

function list(facts: readonly string[]): HTMLElement[] {
  if (facts.length === 0) {
    return [];
  }
  const el = line("ul", "welcome-facts", "");
  el.append(...facts.map((fact) => line("li", "welcome-fact", fact)));
  return [el];
}
