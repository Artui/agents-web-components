import { FROZEN_PATH } from "../constants.js";
import { fillUiString } from "../ui/fill_ui_string.js";
import type { AgUiWidget } from "./ag_ui_widget.js";
import { CardQuestion } from "./card_question.js";
import type { WidgetAnswer, WidgetRow, WidgetScope, WidgetStrings } from "./types.js";
import { part, write } from "./utils.js";

/** The texts of a move to each scope. */
const WORDS = {
  shared: {
    button: "share",
    prompt: "sharePrompt",
    lines: ["shareWho", "shareCheck"],
    sending: "sharing",
    forbidden: "shareForbidden",
    failed: "shareFailed",
    done: "shared",
  },
  personal: {
    button: "unshare",
    prompt: "unsharePrompt",
    lines: ["unshareWho"],
    sending: "unsharing",
    forbidden: "unshareForbidden",
    failed: "unshareFailed",
    done: "unshared",
  },
} as const satisfies Record<
  WidgetScope,
  Record<string, keyof WidgetStrings | readonly (keyof WidgetStrings)[]>
>;

/** What the list says of the widget, and whether the host wants the control. */
interface Drawn {
  readonly row: WidgetRow;
  readonly strings: WidgetStrings;
  readonly wanted: boolean;
}

/**
 * The Share of one card of the list, or its Stop sharing where the widget is
 * shared: only where the list names that scope among those the viewer may move it to.
 * Where the list says that a frozen path alone keeps it from being shared, a line says so.
 *
 * What is asked and said is of one move. Once a read of the list finds the
 * widget in the other scope the question closes, so that no button a viewer is
 * about to press turns into the other one; while a move is on its way it waits.
 */
export class ShareControl {
  readonly #question: CardQuestion;
  readonly #send: (scope: WidgetScope) => Promise<WidgetAnswer<WidgetScope>>;
  readonly #moved: (scope: WidgetScope) => void;
  readonly #gone: () => void;
  /** Why there is no Share, which stands where the answer to one would. */
  readonly #refused = part("p", "share-refused");
  /** Whether the answer the card shows is that same reason. */
  #answered = false;
  #drawn: Drawn | null = null;
  /** The scope the card's button moves the widget to. */
  #to: WidgetScope = "shared";

  /** `send` asks the server; `moved` is told the scope it kept, and `gone` that it has no such widget. */
  constructor(
    card: AgUiWidget,
    send: (scope: WidgetScope) => Promise<WidgetAnswer<WidgetScope>>,
    moved: (scope: WidgetScope) => void,
    gone: () => void,
  ) {
    const lines = ["who", "check", "snapshot"];
    this.#question = new CardQuestion(card, "share", lines, () => void this.#move());
    card.shadowRoot?.querySelector(".widget")?.append(this.#refused);
    this.#send = send;
    this.#moved = moved;
    this.#gone = gone;
  }

  /** Draw it for what the list says of the widget now; `wanted` is whether the host wants it. */
  draw(row: WidgetRow, strings: WidgetStrings, wanted: boolean): void {
    this.#drawn = { row, strings, wanted };
    this.#draw(this.#drawn);
  }

  #draw({ row, strings, wanted }: Drawn): void {
    const to = row.shared ? "personal" : "shared";
    if (to !== this.#to && !this.#question.sending) {
      this.#to = to;
      this.#question.end();
    }
    const frozen =
      wanted &&
      row.shareRefused === FROZEN_PATH &&
      to === "shared" &&
      !row.scopes.includes("shared");
    write(this.#refused, frozen ? strings.shareFrozenPath : "");
    this.#refused.hidden = !frozen;
    if (frozen && this.#answered) {
      // The line says it from now on: not both.
      this.#answered = false;
      this.#question.end();
    }
    const words = WORDS[this.#to];
    const lines = words.lines.map((key) => strings[key]);
    const text = {
      button: strings[words.button],
      cancel: strings.shareCancel,
      prompt: fillUiString(strings[words.prompt], { title: row.title }),
      lines: this.#to === "shared" && row.snapshot ? [...lines, strings.shareSnapshot] : lines,
    };
    this.#question.draw(text, strings, wanted && row.scopes.includes(this.#to));
  }

  async #move(): Promise<void> {
    const words = WORDS[this.#to];
    this.#answered = false;
    this.#question.send((strings) => strings[words.sending]);
    const answer = await this.#send(this.#to);
    const { row } = this.#drawn as Drawn;
    if (answer.body !== null) {
      const { done } = WORDS[answer.body];
      // The other move now, so that no read takes away what is said of this one.
      this.#to = answer.body === "shared" ? "personal" : "shared";
      this.#moved(answer.body);
      this.#question.end((strings) => fillUiString(strings[done], { title: row.title }));
      return;
    }
    if (answer.status === 404) {
      this.#gone();
      return;
    }
    const { refusal, reason, status } = answer;
    const why = status === 403 ? words.forbidden : words.failed;
    this.#answered = reason === FROZEN_PATH;
    const line = this.#answered
      ? (strings: WidgetStrings) => strings.shareFrozenPath
      : (strings: WidgetStrings) => refusal ?? strings[why];
    this.#question.fail(line, "share", status);
    // A read that landed meanwhile may have found the widget moved after all.
    this.#draw(this.#drawn as Drawn);
  }
}
