import { readJsonAttribute } from "../../core/read_json_attribute.js";
import type { UiStrings } from "../ui_strings.js";
import { hello } from "./hello.js";

/** What a welcome says, in any form. All of it is text. */
export interface WelcomeWords {
  readonly hello: string;
  /** What the agent does, or `null` where neither the page nor the server says. */
  readonly text: string | null;
  /** What a new person is told of the chat; empty for anyone else. */
  readonly facts: readonly string[];
}

/** What the words depend on beside the host's attributes. */
export interface WelcomeReader {
  readonly newcomer: boolean;
  /** The server's own description of the agent. */
  readonly description: string | null;
  /** Whether the chat has the chip that names the page and stops sharing it. */
  readonly place: boolean;
}

/**
 * The words of `element`'s welcome: `data-welcome-text` and `data-welcome-facts` where the host
 * wrote them, else the server's description and the lines about the controls this chat has.
 */
export function welcomeWords(
  element: Element,
  strings: UiStrings,
  { newcomer, description, place }: WelcomeReader,
): WelcomeWords {
  const text = element.getAttribute("data-welcome-text")?.trim() || description?.trim();
  return {
    hello: hello(element, strings),
    text: text || null,
    facts: newcomer ? (hostFacts(element) ?? ownFacts(strings, place)) : [],
  };
}

/** The list in `data-welcome-facts`, or `null` for none and for anything but a JSON list. */
function hostFacts(element: Element): readonly string[] | null {
  const facts = readJsonAttribute(element, "data-welcome-facts");
  return Array.isArray(facts)
    ? facts.filter((fact): fact is string => typeof fact === "string" && fact.trim() !== "")
    : null;
}

/** An approval card and Stop are in every chat. The page is told of only where the chip is. */
function ownFacts(strings: UiStrings, place: boolean): readonly string[] {
  const { welcomePlace, welcomeApproval, welcomeStop } = strings;
  return [...(place ? [welcomePlace] : []), welcomeApproval, welcomeStop];
}
