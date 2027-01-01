import { readJsonAttribute } from "../../core/read_json_attribute.js";
import type { UiStrings } from "../ui_strings.js";
import { hello } from "./hello.js";

/** What a welcome says, in any form. All of it is text. */
export interface WelcomeWords {
  readonly hello: string;
  /** The hello a run may be told: the one for nobody where `user-name` was filled in. */
  readonly unnamedHello: string;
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
  /** Whether the chat asks for an OK in cards of its own. */
  readonly approvals: boolean;
}

/**
 * The words of `element`'s welcome: `data-welcome-text` and `data-welcome-facts` where the host
 * wrote them, else the server's description and the lines about the controls this chat has.
 */
export function welcomeWords(
  element: Element,
  strings: UiStrings,
  { newcomer, description, place, approvals }: WelcomeReader,
): WelcomeWords {
  const text = element.getAttribute("data-welcome-text")?.trim() || description?.trim();
  const greeting = hello(element, strings);
  // Settled with the greeting: `user-name` may have changed by the time a run is told of it.
  const name = element.getAttribute("user-name")?.trim() ?? "";
  const named = name !== "" && greeting.includes(name);
  return {
    hello: greeting,
    unnamedHello: named ? strings.greetingNoName : greeting,
    text: text || null,
    facts: newcomer ? (hostFacts(element) ?? ownFacts(strings, { place, approvals })) : [],
  };
}

/** The list in `data-welcome-facts`, or `null` for none and for anything but a JSON list. */
function hostFacts(element: Element): readonly string[] | null {
  const facts = readJsonAttribute(element, "data-welcome-facts");
  return Array.isArray(facts)
    ? facts.filter((fact): fact is string => typeof fact === "string" && fact.trim() !== "")
    : null;
}

/** A line for each control this chat has. Every chat has Stop, which is its Send button. */
function ownFacts(
  { welcomePlace, welcomeApproval, welcomeStop }: UiStrings,
  { place, approvals }: Pick<WelcomeReader, "place" | "approvals">,
): readonly string[] {
  return [...(place ? [welcomePlace] : []), ...(approvals ? [welcomeApproval] : []), welcomeStop];
}
