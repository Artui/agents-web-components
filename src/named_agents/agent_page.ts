import type { RowWrites } from "../ui/busy/row_writes.js";
import type { WriteButton } from "../ui/busy/write_button.js";
import { fillUiString } from "../ui/fill_ui_string.js";
import { prettifyToolName } from "../ui/progress/prettify_tool_name.js";
import { partElement } from "../ui/routines/part_element.js";
import { editorButton } from "../ui/skill_editor/editor_button.js";
import { footerEnd } from "../ui/skill_editor/footer_end.js";
import { holdFields } from "../ui/skill_editor/hold_fields.js";
import { UnsavedLine } from "../ui/skill_editor/unsaved_line.js";
import { agentMark } from "./agent_mark.js";
import { buildLimitsForm, type LimitsForm } from "./build_limits_form.js";
import { buildTextsForm, type TextsForm } from "./build_texts_form.js";
import { scheduledWork } from "./scheduled_work.js";
import { shownAmount } from "./shown_amount.js";
import { shownName } from "./shown_name.js";
import { stateMark } from "./state_mark.js";
import type {
  NamedAgent,
  NamedAgentDraft,
  NamedAgentLimitsDraft,
  NamedAgentsViewHost,
  NamedAgentTool,
  NamedAgentWrite,
} from "./types.js";

/** What a person does on an agent's page. */
export interface AgentPageActions {
  readonly turn: (enabled: boolean, answerForIt: boolean) => void;
  readonly saveTexts: (draft: NamedAgentDraft) => void;
  readonly saveLimits: (limits: NamedAgentLimitsDraft) => void;
  readonly ask: (agent: NamedAgent) => void;
}

/**
 * One agent's page, as sections, and Ask it under them. Each write draws only the sections it
 * changes, so what is typed in another form and not saved yet stays, and Ask it waits for it.
 */
export class AgentPage {
  readonly element: HTMLElement;
  /** What the page is known by among the writes: the agent's address. */
  readonly row: string;
  #agent: NamedAgent;
  readonly #grantable: readonly NamedAgentTool[];
  readonly #host: NamedAgentsViewHost;
  readonly #writes: RowWrites<NamedAgentWrite>;
  readonly #act: AgentPageActions;
  readonly #head: HTMLElement;
  readonly #limits: HTMLElement;
  readonly #tools: HTMLElement;
  readonly #steward: HTMLElement;
  readonly #ask: HTMLButtonElement;
  readonly #unsaved: UnsavedLine;
  readonly #askFooter: readonly HTMLElement[];
  #texts: TextsForm | null = null;
  #saveTexts: HTMLButtonElement | null = null;
  #limitsForm: LimitsForm | null = null;
  #saveLimits: HTMLButtonElement | null = null;
  /** The buttons of the head, drawn again with it. */
  #headButtons: readonly WriteButton<NamedAgentWrite>[] = [];
  /** Why the question of who answers is open, or `null` while it is not. */
  #asked: string | null = null;

  constructor(
    agent: NamedAgent,
    grantable: readonly NamedAgentTool[],
    row: string,
    host: NamedAgentsViewHost,
    writes: RowWrites<NamedAgentWrite>,
    act: AgentPageActions,
  ) {
    this.#agent = agent;
    this.#grantable = grantable;
    this.row = row;
    this.#host = host;
    this.#writes = writes;
    this.#act = act;
    const strings = host.strings();
    this.element = partElement("div", "named-agent-page", "named-agent-page");
    this.#head = partElement("div", "named-agent-head", "named-agent-head");
    // Where focus goes once the question that had it is answered: the switch, the first button here.
    this.#head.dataset["row"] = row;
    this.#limits = section("named-agent-limits-section");
    this.#tools = section("named-agent-tools-section");
    this.#steward = section("named-agent-steward-section");
    this.#ask = editorButton("named-agent-ask", strings.namedAgentAsk, "primary");
    this.#ask.addEventListener("click", () => act.ask(this.#agent));
    this.#unsaved = new UnsavedLine("named-agent-ask-unsaved", strings.namedAgentAskUnsaved);
    this.#askFooter = [this.#unsaved.element, footerEnd(this.#ask)];
    this.element.addEventListener("input", () => this.#markAsk());
    const work = scheduledWork(agent, host);
    const workSection = section("named-agent-work-section");
    workSection.append(heading(strings.namedAgentWork), ...(work === null ? [] : [work]));
    workSection.hidden = work === null;
    const handle = partElement("p", "named-agent-handle", "named-agent-handle");
    handle.append(
      `${strings.namedAgentHandle}: `,
      partElement("code", "", "named-agent-handle-name", agent.handle),
    );
    this.element.append(
      this.#head,
      agent.canWrite === true ? this.#buildForm() : this.#readTexts(),
      workSection,
      this.#tools,
      this.#limits,
      this.#steward,
      handle,
    );
    this.#drawHead();
    this.#drawLimits();
    this.#drawFacts();
    this.#showWrites();
  }

  get agent(): NamedAgent {
    return this.#agent;
  }

  /** Ask it, and the line that says why it waits; nothing for an agent that cannot be asked. */
  get footer(): readonly HTMLElement[] {
    const { state, canMention } = this.#agent;
    return state === "on" && canMention === true ? this.#askFooter : [];
  }

  /** Take the server's answer to `write`: the sections it is about are drawn again. */
  take(agent: NamedAgent, write: NamedAgentWrite): void {
    this.#agent = agent;
    if (write === "texts") {
      this.#texts?.write(agent);
    }
    if (write === "limits") {
      this.#drawLimits();
    }
    // A saved form leaves the question of who answers unanswered.
    const asked = write === "texts" || write === "limits" ? this.#asked : null;
    this.#drawHead();
    if (asked !== null) {
      this.#drawQuestion(asked);
    }
    this.#drawFacts();
    this.#showWrites();
    this.#markAsk();
  }

  /** Ask whether the person will answer for the agent, under the server's own words for why. */
  askSteward(why: string): void {
    this.#drawHead();
    const question = this.#drawQuestion(why);
    this.#showWrites();
    question.focus();
  }

  /** Put the question under the head, which was just drawn. */
  #drawQuestion(why: string): HTMLElement {
    const strings = this.#host.strings();
    const question = partElement(
      "div",
      "routine-confirm named-agent-question",
      "named-agent-question",
    );
    question.setAttribute("role", "group");
    question.tabIndex = -1;
    const name = shownName(this.#agent);
    const asked = fillUiString(strings.namedAgentAnswerPrompt, { name });
    question.setAttribute("aria-label", `${why} ${asked}`);
    const agree = editorButton(
      "named-agent-answer-agree",
      strings.namedAgentAnswerAgree,
      "primary",
    );
    const cancel = editorButton("named-agent-answer-cancel", strings.namedAgentCancel, "ghost");
    const leave = (): void => {
      if (this.#writes.now(this.row) === undefined) {
        this.#drawHead();
        this.#showWrites();
        this.#head.querySelector<HTMLElement>('[role="switch"]')?.focus();
      }
    };
    agree.addEventListener("click", () => this.#act.turn(true, true));
    cancel.addEventListener("click", leave);
    question.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        // The view's own Escape would leave the page.
        event.stopPropagation();
        event.preventDefault();
        leave();
      }
    });
    question.append(
      partElement("p", "", "named-agent-question-why", why),
      partElement("p", "", "named-agent-question-prompt", asked),
      agree,
      cancel,
    );
    this.#asked = why;
    this.#head.append(question);
    this.#headButtons = [
      ...this.#headButtons,
      { button: agree, sends: "answer" },
      { button: cancel, sends: null },
    ];
    return question;
  }

  /** Say why `write` was refused: in its form, or under the switch. */
  refuse(write: NamedAgentWrite, message: string, field: string | null): void {
    if (write === "texts") {
      this.#texts?.refuse(message, field);
    } else if (write === "limits") {
      this.#limitsForm?.refuse(message, field);
    } else {
      const error = this.#drawHead();
      this.#showWrites();
      error.textContent = message;
      error.hidden = false;
      this.#head.querySelector<HTMLElement>('[role="switch"]')?.focus();
    }
  }

  /** Every button that writes, on the one write at a time the agent takes. */
  #showWrites(): void {
    const buttons: WriteButton<NamedAgentWrite>[] = [...this.#headButtons];
    if (this.#saveTexts !== null) {
      buttons.push({ button: this.#saveTexts, sends: "texts" });
    }
    if (this.#saveLimits !== null) {
      buttons.push({ button: this.#saveLimits, sends: "limits" });
    }
    this.#writes.show(this.row, buttons, (now) => {
      for (const [fields, write] of [
        [this.#texts?.held, "texts"],
        [this.#limitsForm?.held, "limits"],
      ] as const) {
        if (fields !== undefined) {
          holdFields(fields, now === write);
        }
      }
    });
  }

  /** Hold Ask it while a form holds what is not saved: it closes the page, and would drop that. */
  #markAsk(): void {
    const unsaved = this.#texts?.changed() === true || this.#limitsForm?.changed() === true;
    this.#unsaved.mark(this.#ask, unsaved);
  }

  /**
   * The page's mark of the agent, its state with the reason, and the switch for an editor. It
   * returns the line under them that says why the switch was refused.
   */
  #drawHead(): HTMLElement {
    const agent = this.#agent;
    const strings = this.#host.strings();
    const line = partElement("div", "named-agent-head-line", "named-agent-head-line");
    line.append(agentMark(agent), stateMark(agent, strings));
    this.#headButtons = [];
    if (agent.canWrite === true) {
      const isOn = agent.state === "on";
      const toggle = partElement("button", "named-agent-switch", "named-agent-switch");
      toggle.type = "button";
      toggle.setAttribute("role", "switch");
      toggle.setAttribute("aria-checked", String(isOn));
      const label = fillUiString(strings.namedAgentSwitch, { name: shownName(agent) });
      toggle.setAttribute("aria-label", label);
      toggle.addEventListener("click", () => this.#act.turn(!isOn, false));
      line.append(toggle);
      this.#headButtons = [{ button: toggle, sends: "toggle" }];
    }
    const why = partElement(
      "p",
      "named-agent-reason",
      "named-agent-reason",
      agent.pausedReason ?? "",
    );
    why.hidden = agent.state !== "paused" || why.textContent === "";
    const error = partElement("p", "skill-form-error named-agent-error", "editor-error");
    error.setAttribute("role", "alert");
    error.hidden = true;
    this.#head.replaceChildren(line, why, error);
    this.#asked = null;
    return error;
  }

  #buildForm(): HTMLElement {
    const strings = this.#host.strings();
    const save = editorButton("named-agent-save", strings.namedAgentSave, "primary");
    const texts = buildTextsForm(this.#agent, strings, () => save.click());
    save.addEventListener("click", () => {
      const draft = texts.read();
      if (draft !== null) {
        this.#act.saveTexts(draft);
      }
    });
    const end = partElement("div", "named-agent-form-end", "named-agent-form-end");
    end.append(save);
    texts.form.append(end);
    this.#texts = texts;
    this.#saveTexts = save;
    return texts.form;
  }

  /** The texts for a person who may not write them. */
  #readTexts(): HTMLElement {
    const { description, instructions } = this.#agent;
    const strings = this.#host.strings();
    const texts = partElement("div", "named-agent-texts", "named-agent-texts");
    if (description.trim() !== "") {
      const purpose = section("named-agent-description-section");
      purpose.append(heading(strings.namedAgentDescription), paragraph(description));
      texts.append(purpose);
    }
    const how = section("named-agent-instructions-section");
    how.append(
      heading(strings.namedAgentInstructions),
      paragraph(instructions.trim() === "" ? strings.namedAgentEmpty : instructions),
    );
    texts.append(how);
    return texts;
  }

  /** The limits: a form for a person who may set them, text for one who only sees them. */
  #drawLimits(): void {
    const { canSetLimits, limits, ownTools } = this.#agent;
    const strings = this.#host.strings();
    this.#limits.hidden = limits === undefined;
    this.#limitsForm = null;
    this.#saveLimits = null;
    if (limits === undefined) {
      this.#limits.replaceChildren();
      return;
    }
    if (canSetLimits === true && ownTools !== undefined) {
      const save = editorButton("named-agent-limits-save", strings.namedAgentLimitsSave);
      const form = buildLimitsForm(limits, ownTools, this.#grantable, strings, save);
      save.addEventListener("click", () => this.#act.saveLimits(form.read()));
      this.#limitsForm = form;
      this.#saveLimits = save;
      this.#limits.replaceChildren(heading(strings.namedAgentLimits), form.form);
      return;
    }
    const amount = (value: string | null): string =>
      value === null
        ? strings.namedAgentNoLimit
        : fillUiString(strings.namedAgentAmount, { amount: shownAmount(value) });
    const list = partElement("dl", "named-agent-amount-list", "named-agent-amount-list");
    for (const [label, value] of [
      [strings.namedAgentRunLimit, limits.runUsd],
      [strings.namedAgentDayLimit, limits.dayUsd],
    ] as const) {
      const term = document.createElement("dt");
      term.textContent = label;
      const said = document.createElement("dd");
      said.textContent = amount(value);
      list.append(term, said);
    }
    this.#limits.replaceChildren(heading(strings.namedAgentLimits), list);
  }

  /** The tools it may use on its own, where the limits do not list them, and who answers for it. */
  #drawFacts(): void {
    const { ownTools, steward } = this.#agent;
    const strings = this.#host.strings();
    this.#tools.hidden = ownTools === undefined || this.#limitsForm !== null;
    const names = (ownTools ?? []).map(prettifyToolName);
    this.#tools.replaceChildren(
      heading(strings.namedAgentOwnTools),
      partElement("p", "skill-field-hint", "editor-hint", strings.namedAgentOwnToolsHint),
      paragraph(names.length === 0 ? strings.namedAgentOwnToolsNone : names.join(", ")),
    );
    this.#steward.replaceChildren(
      heading(strings.namedAgentSteward),
      paragraph(steward || strings.namedAgentStewardNone),
    );
  }
}

function section(part: string): HTMLElement {
  return partElement("section", "named-agent-section", `named-agent-section ${part}`);
}

function heading(text: string): HTMLElement {
  return partElement("h3", "named-agent-heading", "named-agent-heading", text);
}

function paragraph(text: string): HTMLElement {
  return partElement("p", "named-agent-text", "named-agent-text", text);
}
