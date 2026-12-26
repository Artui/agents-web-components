import type { EditorSkill } from "../../skills/editor_skill.js";
import { fillUiString } from "../fill_ui_string.js";
import type { SkillEditorStrings } from "./skill_editor_strings.js";
import { skillScopeBadge } from "./skill_scope_badge.js";
import type { SkillScopePart } from "./skill_scope_part.js";

/** One of the two moves: where it takes the skill, and the keys of its texts. */
export interface SkillMoveKind {
  readonly to: "personal" | "shared";
  readonly button: "skillShare" | "skillUnshare";
  readonly prompt: "skillSharePrompt" | "skillUnsharePrompt";
  readonly who: "skillShareWho" | "skillUnshareWho";
  readonly sending: "skillSharing" | "skillUnsharing";
  readonly done: "skillShared" | "skillUnshared";
  readonly failed: "skillShareFailed" | "skillUnshareFailed";
}

/** The two moves, each by the scope it starts from: where it takes the skill, and its texts. */
export const SKILL_MOVES: Readonly<Record<"personal" | "shared", SkillMoveKind>> = {
  personal: {
    to: "shared",
    button: "skillShare",
    prompt: "skillSharePrompt",
    who: "skillShareWho",
    sending: "skillSharing",
    done: "skillShared",
    failed: "skillShareFailed",
  },
  shared: {
    to: "personal",
    button: "skillUnshare",
    prompt: "skillUnsharePrompt",
    who: "skillUnshareWho",
    sending: "skillUnsharing",
    done: "skillUnshared",
    failed: "skillUnshareFailed",
  },
};

function line(name: string, text: string): HTMLParagraphElement {
  const element = document.createElement("p");
  element.id = `skill-share-${name}`;
  element.setAttribute("part", `skill-share-${name}`);
  element.textContent = text;
  return element;
}

function button(name: string, look: string, text: string): HTMLButtonElement {
  const element = document.createElement("button");
  element.type = "button";
  element.className = `skill-editor-btn${look}`;
  element.setAttribute("part", `editor-button ${name}`);
  element.textContent = text;
  return element;
}

/**
 * Whose a stored skill is, and Share or Stop sharing where the server lets the
 * caller move it. It asks first, and moves the text as it is saved: while the
 * form holds changes the button is off, and a line says to save them.
 *
 * The question takes focus itself, not its button that agrees: a key still held
 * down must not answer it.
 */
export class SkillMove implements SkillScopePart {
  readonly element: HTMLElement = document.createElement("div");
  readonly #button: HTMLButtonElement;
  readonly #unsaved: HTMLElement;
  readonly #question: HTMLElement;
  readonly #answers: readonly HTMLButtonElement[];
  readonly #status: HTMLElement;
  readonly #sendingText: string;
  #sending = false;

  /** `agreed` sends the move, once the person agreed to it. */
  constructor(
    skill: EditorSkill,
    move: SkillMoveKind,
    strings: SkillEditorStrings,
    agreed: () => void,
  ) {
    this.#sendingText = strings[move.sending];
    this.#button = button("skill-share", "", strings[move.button]);
    this.#unsaved = line("unsaved", strings.skillMoveUnsaved);
    this.#unsaved.setAttribute("part", "editor-hint skill-share-unsaved");
    this.#unsaved.className = "skill-field-hint skill-share-unsaved";
    this.#unsaved.hidden = true;
    const row = document.createElement("div");
    row.className = "skill-share-row";
    row.append(...skillScopeBadge(skill, strings), this.#button);

    const prompt = line("prompt", fillUiString(strings[move.prompt], { name: skill.name }));
    const lines = [line("who", strings[move.who])];
    if (move.to === "shared") {
      lines.push(line("check", strings.skillShareCheck));
      if (skill.modelInvocable) {
        lines.push(line("agent", strings.skillShareAgent));
      }
    }
    const agree = button("skill-share-agree", "", strings[move.button]);
    const cancel = button("skill-share-cancel", " skill-editor-btn--ghost", strings.cancel);
    this.#answers = [agree, cancel];
    this.#status = line("status", "");
    this.#status.setAttribute("role", "status");
    this.#question = document.createElement("div");
    this.#question.className = "skill-share-question";
    this.#question.setAttribute("part", "skill-share-question");
    this.#question.setAttribute("role", "group");
    this.#question.setAttribute("aria-labelledby", prompt.id);
    this.#question.setAttribute("aria-describedby", lines.map(({ id }) => id).join(" "));
    this.#question.tabIndex = -1;
    this.#question.hidden = true;
    this.#question.append(prompt, ...lines, agree, cancel, this.#status);
    this.element.className = "skill-share";
    this.element.append(row, this.#unsaved, this.#question);

    this.#button.addEventListener("click", () => {
      this.#question.hidden = false;
      this.#question.focus();
    });
    agree.addEventListener("click", () => {
      if (!this.#sending) {
        this.#send(true);
        agreed();
      }
    });
    cancel.addEventListener("click", () => this.#leave());
    this.#question.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        // The view's own Escape would step back out of the form.
        event.stopPropagation();
        event.preventDefault();
        this.#leave();
      }
    });
  }

  edited(unsaved: boolean): void {
    this.#button.disabled = unsaved;
    this.#unsaved.hidden = !unsaved;
    if (unsaved) {
      this.#button.setAttribute("aria-describedby", this.#unsaved.id);
      this.#leave();
    } else {
      // A hidden line would still describe the button.
      this.#button.removeAttribute("aria-describedby");
    }
  }

  focus(): void {
    this.#button.focus();
  }

  /** The server refused: close the question. */
  refused(): void {
    this.#send(false);
    this.#leave();
  }

  /**
   * Close the question, back to its button, unless it was answered: what was
   * sent cannot be taken back. A button that is off takes no focus, so a field
   * that is being changed keeps it.
   */
  #leave(): void {
    if (this.#sending) {
      return;
    }
    this.#question.hidden = true;
    this.#button.focus();
  }

  #send(sending: boolean): void {
    this.#sending = sending;
    for (const each of this.#answers) {
      each.setAttribute("aria-disabled", String(sending));
    }
    this.#status.textContent = sending ? this.#sendingText : "";
  }
}
