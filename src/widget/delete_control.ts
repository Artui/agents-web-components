import { WIDGET_ERROR_EVENT } from "../constants.js";
import { fillUiString } from "../ui/fill_ui_string.js";
import type { AgUiWidget } from "./ag_ui_widget.js";
import type { WidgetAnswer, WidgetErrorDetail, WidgetRow, WidgetStrings } from "./types.js";
import { button, part, write } from "./utils.js";
import { DEFAULT_WIDGET_STRINGS } from "./widget_strings.js";

/** The line under the question, as the key of its text. */
type Said = "deleting" | "deleteForbidden" | "deleteFailed" | null;

/**
 * The Delete of one card of the list: the button in the card's header, the
 * question under it and the line that says what came of it.
 *
 * It belongs to the list, which alone can take the card away, and stands in the
 * card's own tree to sit beside Pin. So nothing the widget does to itself, a
 * refresh that finds it gone included, closes the question or drops an answer.
 *
 * The question takes focus itself, not its Delete button: a key still held down
 * must not answer it.
 */
export class DeleteControl {
  readonly #card: AgUiWidget;
  readonly #root: ShadowRoot;
  readonly #header: HTMLElement;
  readonly #send: () => Promise<WidgetAnswer<true>>;
  readonly #gone: () => void;
  readonly #button = button("delete");
  readonly #question = part("div", "delete-question");
  readonly #prompt = part("p", "delete-prompt");
  readonly #shared = part("p", "delete-shared");
  readonly #cancel = button("delete-cancel");
  readonly #agree = button("delete-agree");
  readonly #status = part("p", "delete-status");
  #strings: WidgetStrings = DEFAULT_WIDGET_STRINGS;
  #said: Said = null;

  /** `send` asks the server; `gone` is called once it has no such widget. */
  constructor(card: AgUiWidget, send: () => Promise<WidgetAnswer<true>>, gone: () => void) {
    this.#card = card;
    this.#root = card.shadowRoot as ShadowRoot;
    this.#header = this.#root.querySelector(".header") as HTMLElement;
    this.#send = send;
    this.#gone = gone;
    this.#prompt.id = "delete-prompt";
    this.#shared.id = "delete-shared";
    this.#question.classList.add("consent");
    this.#question.setAttribute("role", "group");
    this.#question.setAttribute("aria-labelledby", "delete-prompt");
    this.#question.setAttribute("aria-describedby", "delete-shared");
    this.#question.tabIndex = -1;
    this.#question.hidden = true;
    this.#status.setAttribute("role", "status");
    const buttons = document.createElement("div");
    buttons.className = "consent-buttons";
    buttons.append(this.#cancel, this.#agree);
    this.#question.append(this.#prompt, this.#shared, buttons);
    this.#header.append(this.#button);
    this.#header.after(this.#question, this.#status);
    this.#button.addEventListener("click", () => this.#ask());
    this.#cancel.addEventListener("click", () => this.#leave());
    this.#agree.addEventListener("click", () => void this.#delete());
    this.#question.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        // A dialog the list stands in stays open.
        event.stopPropagation();
        event.preventDefault();
        this.#leave();
      }
    });
  }

  /** Draw it for what the list says of the widget now; `offered` is whether the host wants it. */
  draw(row: WidgetRow, strings: WidgetStrings, offered: boolean): void {
    this.#strings = strings;
    this.#button.textContent = strings.delete;
    this.#agree.textContent = strings.delete;
    this.#cancel.textContent = strings.deleteCancel;
    this.#prompt.textContent = fillUiString(strings.deletePrompt, { title: row.title });
    // Emptied too: a line that is hidden still describes the question.
    this.#shared.textContent = row.shared ? strings.deleteShared : "";
    this.#shared.hidden = !row.shared;
    this.#button.hidden = !offered;
    if (!offered) {
      this.#question.hidden = true;
    }
    // With no widget drawn the header holds this button alone, and no title.
    this.#header.hidden = !offered && this.#header.querySelector(".title[hidden]") !== null;
    this.#say(this.#said);
  }

  #ask(): void {
    if (this.#said !== "deleting") {
      this.#say(null);
    }
    this.#question.hidden = false;
    this.#question.focus();
  }

  /** Close the question, unless it was answered: what was sent cannot be taken back. */
  #leave(): void {
    if (this.#said !== "deleting") {
      this.#close();
    }
  }

  #close(): void {
    const held = this.#question.contains(this.#root.activeElement);
    this.#question.hidden = true;
    if (held) {
      this.#button.focus();
    }
  }

  #say(said: Said): void {
    this.#said = said;
    const sending = said === "deleting";
    for (const each of [this.#cancel, this.#agree]) {
      each.setAttribute("aria-disabled", String(sending));
    }
    write(this.#status, said && this.#strings[said]);
    this.#status.toggleAttribute("data-failed", said !== null && !sending);
  }

  async #delete(): Promise<void> {
    if (this.#said === "deleting") {
      return;
    }
    this.#say("deleting");
    const answer = await this.#send();
    if (answer.body !== null || answer.status === 404) {
      this.#gone();
      return;
    }
    this.#say(answer.status === 403 ? "deleteForbidden" : "deleteFailed");
    this.#close();
    this.#card.dispatchEvent(
      new CustomEvent<WidgetErrorDetail>(WIDGET_ERROR_EVENT, {
        detail: {
          id: this.#card.getAttribute("widget-id") as string,
          during: "delete",
          status: answer.status,
        },
        bubbles: true,
        composed: true,
      }),
    );
  }
}
