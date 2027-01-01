import type { UiStrings } from "../ui_strings.js";
import { hello } from "./hello.js";
import { type ToldControls, welcomeFacts } from "./welcome_facts.js";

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
export interface WelcomeReader extends ToldControls {
  readonly newcomer: boolean;
  /** The server's own description of the agent. */
  readonly description: string | null;
}

/**
 * The words of `element`'s welcome: `data-welcome-text` and `data-welcome-facts` where the host
 * wrote them, else the server's description and the lines about the controls this chat has.
 */
export function welcomeWords(
  element: Element,
  strings: UiStrings,
  { newcomer, description, ...controls }: WelcomeReader,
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
    facts: newcomer ? welcomeFacts(element, strings, controls) : [],
  };
}
