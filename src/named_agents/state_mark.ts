import { partElement } from "../ui/routines/part_element.js";
import type { NamedAgent, NamedAgentsStrings } from "./types.js";

/** Whether an agent is on, paused or off, in a word. */
export function stateMark({ state }: NamedAgent, strings: NamedAgentsStrings): HTMLElement {
  const words = {
    on: strings.namedAgentOn,
    paused: strings.namedAgentPaused,
    off: strings.namedAgentOff,
  };
  const part = `named-agent-state named-agent-state-${state}`;
  const mark = partElement("span", "named-agent-state", part, words[state]);
  mark.dataset["state"] = state;
  return mark;
}
