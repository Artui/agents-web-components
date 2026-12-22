import { fillUiString } from "../ui/fill_ui_string.js";
import type { AgUiWidget } from "./ag_ui_widget.js";
import { CardQuestion } from "./card_question.js";
import type { WidgetAnswer, WidgetRow, WidgetStrings } from "./types.js";

/** The Delete of one card of the list, which alone can take the card away. */
export class DeleteControl {
  readonly #question: CardQuestion;
  readonly #send: () => Promise<WidgetAnswer<true>>;
  readonly #gone: () => void;

  /** `send` asks the server; `gone` is called once it has no such widget. */
  constructor(card: AgUiWidget, send: () => Promise<WidgetAnswer<true>>, gone: () => void) {
    this.#question = new CardQuestion(card, "delete", ["shared"], () => void this.#delete());
    this.#send = send;
    this.#gone = gone;
  }

  /** Draw it for what the list says of the widget now; `offered` is whether the host wants it. */
  draw(row: WidgetRow, strings: WidgetStrings, offered: boolean): void {
    const text = {
      button: strings.delete,
      cancel: strings.deleteCancel,
      prompt: fillUiString(strings.deletePrompt, { title: row.title }),
      lines: row.shared ? [strings.deleteShared] : [],
    };
    this.#question.draw(text, strings, offered);
  }

  async #delete(): Promise<void> {
    this.#question.send((strings) => strings.deleting);
    const answer = await this.#send();
    if (answer.body !== null || answer.status === 404) {
      this.#gone();
      return;
    }
    const why = answer.status === 403 ? "deleteForbidden" : "deleteFailed";
    this.#question.fail((strings) => strings[why], "delete", answer.status);
  }
}
