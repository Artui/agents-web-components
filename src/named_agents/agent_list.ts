import { fillUiString } from "../ui/fill_ui_string.js";
import { partElement } from "../ui/routines/part_element.js";
import { editorButton } from "../ui/skill_editor/editor_button.js";
import { agentMark } from "./agent_mark.js";
import { shownName } from "./shown_name.js";
import { stateMark } from "./state_mark.js";
import type { NamedAgent, NamedAgentsStrings } from "./types.js";

/** How many agents a list has before it gets a search box. */
const SEARCHED_FROM = 10;

/** What a row of the list does. */
export interface AgentListActions {
  readonly open: (agent: NamedAgent) => void;
  readonly ask: (agent: NamedAgent) => void;
}

/** The rows of the list, and the search box above them, which keeps its words between drawings. */
export class AgentList {
  readonly #act: AgentListActions;
  readonly #search = document.createElement("input");
  #agents: readonly NamedAgent[] = [];
  #rows: HTMLElement | null = null;
  #strings: NamedAgentsStrings | null = null;

  constructor(act: AgentListActions) {
    this.#act = act;
    this.#search.type = "search";
    this.#search.className = "named-agent-search";
    this.#search.setAttribute("part", "named-agent-search");
    this.#search.addEventListener("input", () => this.#fill());
    this.#search.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && this.#search.value !== "") {
        // The first Escape clears the box; the view's own would leave the list.
        event.stopPropagation();
        event.preventDefault();
        this.#search.value = "";
        this.#fill();
      }
    });
  }

  /** The body of the list's screen: the search box from ten agents on, and the rows it leaves. */
  draw(agents: readonly NamedAgent[], strings: NamedAgentsStrings): HTMLElement[] {
    this.#agents = agents;
    this.#strings = strings;
    this.#rows = partElement("div", "skill-rows", "named-agent-rows");
    const isSearched = agents.length >= SEARCHED_FROM;
    if (!isSearched) {
      this.#search.value = "";
    }
    this.#search.placeholder = strings.namedAgentSearch;
    this.#search.setAttribute("aria-label", strings.namedAgentSearch);
    this.#fill();
    return isSearched ? [this.#search, this.#rows] : [this.#rows];
  }

  /** Forget what was searched for. */
  clear(): void {
    this.#search.value = "";
  }

  #fill(): void {
    const strings = this.#strings as NamedAgentsStrings;
    const words = this.#search.value.trim().toLowerCase();
    const found = this.#agents.filter((agent) =>
      `${shownName(agent)}\n${agent.description}`.toLowerCase().includes(words),
    );
    if (found.length === 0) {
      const none = partElement("p", "named-agent-text", "named-agent-no-matches");
      none.setAttribute("role", "status");
      none.textContent = strings.namedAgentNoMatches;
      this.#rows?.replaceChildren(none);
      return;
    }
    this.#rows?.replaceChildren(...found.map((agent) => this.#row(agent, strings)));
  }

  #row(agent: NamedAgent, strings: NamedAgentsStrings): HTMLElement {
    const { state, pausedReason = "" } = agent;
    const isOn = state === "on";
    const row = partElement(
      "div",
      isOn ? "skill-row named-agent-row" : "skill-row skill-row--off named-agent-row",
      `named-agent-row named-agent-row-${state}`,
    );
    row.dataset["row"] = agent.id;
    const open = partElement("button", "skill-row-open", "named-agent-row-button");
    open.type = "button";
    const head = partElement("span", "named-agent-row-head", "named-agent-row-head");
    const name = shownName(agent);
    head.append(
      partElement("span", "skill-row-name named-agent-name", "named-agent-name", name),
      stateMark(agent, strings),
    );
    open.append(head);
    if (agent.description.trim() !== "") {
      const purpose = partElement(
        "span",
        "named-agent-description",
        "named-agent-description",
        agent.description,
      );
      open.append(purpose);
    }
    if (state === "paused" && pausedReason !== "") {
      open.append(partElement("span", "named-agent-reason", "named-agent-reason", pausedReason));
    }
    open.addEventListener("click", () => this.#act.open(agent));
    row.append(agentMark(agent), open);
    if (isOn && agent.canMention === true) {
      const ask = editorButton("named-agent-ask", strings.namedAgentAsk, "ghost");
      ask.setAttribute("aria-label", fillUiString(strings.namedAgentAskNamed, { name }));
      ask.addEventListener("click", () => this.#act.ask(agent));
      row.append(ask);
    }
    return row;
  }
}
