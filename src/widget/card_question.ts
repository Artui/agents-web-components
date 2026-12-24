import { WIDGET_ERROR_EVENT } from "../constants.js";
import type { AgUiWidget } from "./ag_ui_widget.js";
import { placeButtons } from "./place_buttons.js";
import type { CardQuestionText, WidgetErrorDetail, WidgetStrings } from "./types.js";
import { button, markFailed, part, write } from "./utils.js";
import { DEFAULT_WIDGET_STRINGS } from "./widget_strings.js";

/** What the line under a question says, in whatever words the list has by then. */
type Line = (strings: WidgetStrings) => string;

const NOTHING: Line = () => "";

/**
 * What one card of the list asks before its widget is changed: the button in a
 * row of the card's, the question under it and the line that says what came of it.
 *
 * It belongs to the list and stands in the card's own tree, beside its other buttons.
 * So nothing the widget does to itself, a refresh that finds it gone included,
 * closes the question or drops an answer.
 *
 * The question takes focus itself, not its button that agrees: a key still held
 * down must not answer it.
 */
export class CardQuestion {
  readonly #card: AgUiWidget;
  readonly #root: ShadowRoot;
  readonly #frame: HTMLElement;
  readonly #button: HTMLButtonElement;
  readonly #question: HTMLElement;
  readonly #name: string;
  readonly #prompt: HTMLElement;
  readonly #lines: readonly HTMLElement[];
  readonly #cancel: HTMLButtonElement;
  readonly #agree: HTMLButtonElement;
  readonly #status: HTMLElement;
  #strings: WidgetStrings = DEFAULT_WIDGET_STRINGS;
  #said: Line = NOTHING;
  #sending = false;

  /** `name` begins each part's name, `lines` ends those under the prompt; `agreed` sends what was asked. */
  constructor(card: AgUiWidget, name: string, lines: readonly string[], agreed: () => void) {
    this.#card = card;
    this.#root = card.shadowRoot as ShadowRoot;
    this.#frame = this.#root.querySelector(".widget") as HTMLElement;
    this.#name = name;
    this.#button = button(name);
    this.#question = part("div", `${name}-question`);
    this.#prompt = part("p", `${name}-prompt`);
    this.#lines = lines.map((line) => part("p", `${name}-${line}`));
    this.#cancel = button(`${name}-cancel`);
    this.#agree = button(`${name}-agree`);
    this.#status = part("p", `${name}-status`);
    for (const each of [this.#prompt, ...this.#lines]) {
      each.id = each.className;
    }
    this.#button.classList.add("of-list");
    this.#question.classList.add("of-list", "consent");
    this.#question.setAttribute("role", "group");
    this.#question.setAttribute("aria-labelledby", this.#prompt.id);
    this.#question.setAttribute("aria-describedby", this.#lines.map(({ id }) => id).join(" "));
    this.#question.tabIndex = -1;
    this.#question.hidden = true;
    this.#prompt.classList.add("question-prompt");
    this.#status.classList.add("question-status");
    this.#status.setAttribute("role", "status");
    const buttons = document.createElement("div");
    buttons.className = "consent-buttons";
    buttons.append(this.#cancel, this.#agree);
    this.#question.append(this.#prompt, ...this.#lines, buttons);
    // Under the surface until it is first drawn, which puts them in their place.
    this.#frame.append(this.#question, this.#status);
    // Any class may be on a host's component in the surface, and the row is after it.
    this.#frame.querySelector(":scope > .footer")?.append(this.#button);
    this.#button.addEventListener("click", () => this.#ask());
    this.#cancel.addEventListener("click", () => this.#leave());
    this.#agree.addEventListener("click", () => {
      if (!this.#sending) {
        agreed();
      }
    });
    this.#question.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        // A dialog the list stands in stays open.
        event.stopPropagation();
        event.preventDefault();
        this.#leave();
      }
    });
  }

  /** Whether what was asked is on its way. */
  get sending(): boolean {
    return this.#sending;
  }

  /**
   * Draw it in the list's words now; `offered` is whether the card has the button.
   * Without it a question that is open closes, or once it is answered if it was sent,
   * and a button that had focus leaves it to the card.
   */
  draw(text: CardQuestionText, strings: WidgetStrings, offered: boolean): void {
    this.#strings = strings;
    this.#button.textContent = text.button;
    this.#agree.textContent = text.button;
    this.#cancel.textContent = text.cancel;
    this.#prompt.textContent = text.prompt;
    this.#lines.forEach((line, at) => {
      // Emptied too: a line that is hidden still describes the question.
      line.textContent = text.lines[at] ?? "";
      line.hidden = line.textContent === "";
    });
    const held = !offered && this.#button.matches(":focus");
    this.#button.hidden = !offered;
    if (!offered && !this.#question.hidden) {
      this.#leave();
    }
    placeButtons(this.#root);
    if (held) {
      this.#frame.focus();
    }
    this.#write();
  }

  /** Say that what was asked is on its way: until then it can be neither cancelled nor sent again. */
  send(line: Line): void {
    this.#say(line, true, false);
  }

  /** Close the question, if it is open, and say what came of it, or nothing. */
  end(line: Line = NOTHING): void {
    this.#say(line, false, false);
    this.#close();
  }

  /** The same for what the server did not do, and tell the page: `status` is the answer's. */
  fail(line: Line, during: WidgetErrorDetail["during"], status: number | null): void {
    this.#say(line, false, true);
    this.#close();
    const id = this.#card.getAttribute("widget-id") as string;
    this.#card.dispatchEvent(
      new CustomEvent<WidgetErrorDetail>(WIDGET_ERROR_EVENT, {
        detail: { id, during, status },
        bubbles: true,
        composed: true,
      }),
    );
  }

  #ask(): void {
    if (!this.#sending) {
      this.#say(NOTHING, false, false);
    }
    this.#question.hidden = false;
    this.#question.focus();
  }

  /** Close the question, unless it was answered: what was sent cannot be taken back. */
  #leave(): void {
    if (!this.#sending) {
      this.#close();
    }
  }

  #close(): void {
    // A card the list let go meanwhile has no focus to give back.
    if (this.#question.hidden || !this.#card.isConnected) {
      return;
    }
    const held = this.#question.contains(this.#root.activeElement);
    this.#question.hidden = true;
    if (held) {
      // The frame, where the button went while it was asked.
      (this.#button.hidden ? this.#frame : this.#button).focus();
    }
  }

  #say(line: Line, sending: boolean, failed: boolean): void {
    this.#said = line;
    this.#sending = sending;
    for (const each of [this.#cancel, this.#agree]) {
      each.setAttribute("aria-disabled", String(sending));
    }
    this.#status.toggleAttribute("data-failed", failed);
    markFailed(this.#status, `${this.#name}-status`, failed);
    this.#write();
  }

  #write(): void {
    write(this.#status, this.#said(this.#strings));
  }
}
