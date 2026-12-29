import { ICON_COPY, ICON_THUMB_DOWN, ICON_THUMB_UP } from "../../constants.js";
import type { UiStrings } from "../ui_strings.js";
import { messageActionBar } from "./message_action_bar.js";
import { messageActionButton } from "./message_action_button.js";
import { existingBar, setLabel } from "./utils.js";

/** How long a button shows its confirmation before reverting. */
const CONFIRM_MS = 1500;

/** What an action bar can do, beyond copying. */
export interface MessageActionsOptions {
  /** Localized strings. */
  strings: UiStrings;
  /**
   * The text Copy puts on the clipboard. Absent means no copy button.
   *
   * A function rather than a string because a bubble's content is rewritten
   * while it streams. Each button's option is also the statement that the
   * button belongs, so no second flag can disagree with it.
   */
  text?: () => string;
  /**
   * The rich flavour to copy alongside `text`, as an HTML fragment. Absent
   * means plain text only.
   *
   * It is what makes a copied table paste as a table: a spreadsheet or a chat
   * client reads `text/html` when offered and falls back to the plain flavour.
   */
  html?: () => string;
  /**
   * Report a rating for this message. Absent means no feedback buttons.
   *
   * Called once per press. `withdrawn` is `true` when the press took `rating`
   * back, and `false` when it gave it, which also releases the other button:
   * the new rating replaces the old one, and the release is not reported.
   *
   * The component stores nothing: a rating is the host's to keep, and a
   * write-only table nobody reads is not worth a schema.
   */
  onFeedback?: (rating: "up" | "down", withdrawn: boolean) => void;
}

/**
 * Give one finished message bubble its row of actions.
 *
 * **Finished** is load-bearing. A streaming bubble reassigns its `innerHTML` on
 * every delta, so anything attached mid-stream is discarded and rebuilt for
 * each one -- the same constraint `attachCopyButtons` records, one level up.
 *
 * Retry is deliberately **not** here: it belongs to the last turn only, so the
 * element owns it and moves it as the transcript grows. Everything on this bar
 * is safe to offer on any message, however old.
 *
 * Idempotent -- a bubble already given a bar is skipped, so a re-render or a
 * second call cannot stack rows.
 *
 * Passing neither `text` nor `onFeedback` builds an empty row; the element
 * skips the call when a host has turned both off.
 */
export function attachMessageActions(bubble: HTMLElement, options: MessageActionsOptions): void {
  if (existingBar(bubble) !== null) {
    return;
  }
  const bar = messageActionBar(bubble, options.strings);
  const text = options.text;
  if (text !== undefined) {
    bar.appendChild(copyButton(options.strings, text, options.html));
  }
  if (options.onFeedback !== undefined) {
    bar.append(...feedbackPair(options.strings, options.onFeedback));
  }
}

function copyButton(
  strings: UiStrings,
  text: () => string,
  html: (() => string) | undefined,
): HTMLButtonElement {
  const button = messageActionButton("copy", strings.copyMessage, ICON_COPY);
  button.addEventListener("click", () => {
    void write(text(), html?.()).then((ok) => {
      // A denied clipboard permission is the common case, not an exception:
      // say so on the button rather than throwing into an unhandled rejection.
      flash(button, ok ? strings.copied : strings.copyFailed, strings.copyMessage);
    });
  });
  return button;
}

/**
 * Put the message on the clipboard, richest flavour first.
 *
 * Writing both flavours needs `ClipboardItem`, which not every engine that has
 * `writeText` also has -- and even where the constructor exists the write can
 * be refused. Neither is a failure worth reporting as one while the plain text
 * would still have landed, so both fall through to `writeText` and only that
 * decides what the button says.
 */
async function write(text: string, html: string | undefined): Promise<boolean> {
  const clipboard = navigator.clipboard;
  if (clipboard === undefined) {
    return false;
  }
  if (html !== undefined && typeof ClipboardItem === "function") {
    try {
      await clipboard.write([
        new ClipboardItem({
          "text/plain": new Blob([text], { type: "text/plain" }),
          "text/html": new Blob([html], { type: "text/html" }),
        }),
      ]);
      return true;
    } catch {
      // Fall through to the plain flavour.
    }
  }
  try {
    await clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/** The good and poor buttons, of which at most one is pressed. */
function feedbackPair(
  strings: UiStrings,
  report: (rating: "up" | "down", withdrawn: boolean) => void,
): readonly HTMLButtonElement[] {
  const up = messageActionButton("up", strings.feedbackUp, ICON_THUMB_UP);
  const down = messageActionButton("down", strings.feedbackDown, ICON_THUMB_DOWN);
  const wire = (button: HTMLButtonElement, other: HTMLButtonElement, rating: "up" | "down") => {
    button.setAttribute("aria-pressed", "false");
    button.addEventListener("click", () => {
      // Pressed rather than removed: the rating is a standing statement about the
      // message, and a button that vanishes leaves no record of what was said.
      const withdrawn = button.getAttribute("aria-pressed") === "true";
      button.setAttribute("aria-pressed", withdrawn ? "false" : "true");
      other.setAttribute("aria-pressed", "false");
      report(rating, withdrawn);
    });
  };
  wire(up, down, "up");
  wire(down, up, "down");
  return [up, down];
}

/**
 * Flash `message` on the button, then restore `label`.
 *
 * The label to restore is passed rather than read back off the element: the
 * caller is the one that set it, and reading it would introduce a null arm that
 * cannot happen and cannot be covered.
 */
function flash(button: HTMLButtonElement, message: string, label: string): void {
  setLabel(button, message);
  button.classList.add("message-action--confirmed");
  setTimeout(() => {
    setLabel(button, label);
    button.classList.remove("message-action--confirmed");
  }, CONFIRM_MS);
}
