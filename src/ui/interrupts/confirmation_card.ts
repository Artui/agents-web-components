import { fillUiString } from "../fill_ui_string.js";
import { describeByNotShown } from "../progress/describe_by_not_shown.js";
import type { PayloadDisplay } from "../progress/readable_payload.js";
import type { ToolPayloadFormatter } from "../progress/tool_call_card.js";
import { textButton } from "../shell/text_button.js";
import { DEFAULT_UI_STRINGS, type UiStrings } from "../ui_strings.js";
import { fillAskedArguments } from "./fill_asked_arguments.js";
import { focusWhenFree } from "./focus_when_free.js";
import { notShownRow } from "./not_shown_row.js";
import type { RedrawableCard } from "./redrawable_card.js";

/** What the inline confirmation card displays. */
export interface ConfirmationRequest {
  toolName: string;
  args: Record<string, unknown>;
  /**
   * Human-readable prompt (from the tool's `x-confirm` metadata), e.g.
   * "Activate this project?". Falls back to the generic `confirmRun` template.
   */
  message?: string;
}

/** Build a labelled action button. */
function actionButton(modifier: string, label: string): HTMLButtonElement {
  const primary = modifier === "confirm" ? " skill-editor-btn--primary" : "";
  return textButton(
    `confirm-btn confirm-btn--${modifier}${primary}`,
    `confirm-button confirm-${modifier}`,
    label,
  );
}

/** Options for {@link requestConfirmation}. */
export interface ConfirmationOptions {
  /**
   * Aborting this signal resolves the card as declined and removes it, as
   * Cancel does — how a Stop control dismisses a pending confirmation.
   */
  signal?: AbortSignal;
  /** Localized strings; defaults to the English {@link DEFAULT_UI_STRINGS}. */
  strings?: UiStrings;
  /**
   * How the call's arguments read to a person: their titles, formats and choice
   * labels, and the locale. Without it a key is labelled by its own name. Nested
   * values are opened whatever `nested` says, and View raw shows the exact call.
   */
  display?: PayloadDisplay;
  /**
   * Draws the arguments in place of the built-in list, `null` to decline, as the
   * element's `formatToolPayload` does. It is told `asked: true`, and one that throws
   * is logged and counts as declining. View raw stays above what it draws.
   */
  formatPayload?: ToolPayloadFormatter;
  /**
   * Offer a third button — "always allow, this session" — and call this when
   * the user picks it. The card still resolves `true`: the extra decision is
   * *in addition to* approving this call, not instead of it.
   *
   * Absent means no button, which is deliberate: presence of the handler is
   * what enables it, so the affordance can never be rendered with nothing
   * listening. A caller that cannot honour the waiver simply does not pass one.
   */
  onAlwaysAllow?: () => void;
}

/**
 * A fully custom renderer for the confirmation of a client tool call, set via
 * `AgUiChat.confirmationRenderer`. Receives the {@link ConfirmationRequest} and
 * an `AbortSignal` that fires when the run is stopped, and resolves `true` to run
 * the call; any other value declines it. Replaces the built-in
 * {@link requestConfirmation} card entirely, the host owning the DOM.
 *
 * `onAlwaysAllow` is there only where the built-in card would offer "always
 * allow, this session". Call it before resolving `true`: with any other answer
 * it does nothing.
 */
export type ConfirmationRenderer = (
  request: ConfirmationRequest,
  options: { signal: AbortSignal; onAlwaysAllow?: () => void },
) => Promise<boolean>;

/**
 * Append an inline confirmation card to `host` (the chat message list) and
 * resolve `true` on confirm, `false` on cancel.
 *
 * The card lives in the transcript rather than in a modal overlay, so it reads
 * after the assistant's explanation. Focus stays with whatever on the page holds
 * it. When nothing does, the card itself takes it, never a button, so no key
 * pressed as it is drawn answers it. The card announces nothing and never
 * scrolls itself into view: `<ag-ui-chat>` does both, and a host calling this
 * alone does its own.
 *
 * Answering it removes it: the record of the decision belongs to the tool card
 * this gates, which settles to `done` or `declined` and carries it. A spent
 * form left in place reads as still outstanding.
 *
 * With `onAlwaysAllow` set the card offers a third button. A prompt that is
 * approved nearly every time is not a decision, it is a speed bump — and the
 * reflex it trains is what makes the rare refusal easy to miss. Letting the
 * user say "not this one again, this session" is the affordance that keeps the
 * remaining prompts meaningful.
 */
export function requestConfirmation(
  host: Node & ParentNode,
  request: ConfirmationRequest,
  options: ConfirmationOptions & RedrawableCard = {},
): Promise<boolean> {
  const strings = options.strings ?? DEFAULT_UI_STRINGS;
  return new Promise<boolean>((resolve) => {
    const card = document.createElement("div");
    card.className = "confirm";
    card.setAttribute("part", "confirm");
    card.setAttribute("data-tool-name", request.toolName);
    card.setAttribute("role", "group");
    card.setAttribute("aria-label", strings.confirmAction);
    card.tabIndex = -1;

    const body = document.createElement("div");
    body.className = "confirm-body";
    body.setAttribute("part", "confirm-body");
    body.textContent =
      request.message ?? fillUiString(strings.confirmRun, { tool: request.toolName });

    const args = document.createElement("div");
    args.className = "confirm-args";
    args.setAttribute("part", "confirm-args");
    const asked = {
      toolName: request.toolName,
      args: request.args,
      rawPart: "confirm-raw-toggle",
    };
    const tally = { notShown: 0 };
    let raw = fillAskedArguments(
      args,
      strings,
      { ...asked, display: options.display, format: options.formatPayload },
      tally,
    );
    // The View raw control, in a row with the line about what the list leaves out, if anything.
    let above = raw === null ? null : notShownRow(raw, tally.notShown, strings);
    // A call with no arguments rendered the string "{}" in a box of its own.
    args.hidden = Object.keys(request.args).length === 0;

    const actions = document.createElement("div");
    actions.className = "confirm-actions";
    actions.setAttribute("part", "confirm-actions");

    const cancel = actionButton("cancel", strings.cancel);
    const always =
      options.onAlwaysAllow === undefined
        ? null
        : actionButton("always", fillUiString(strings.confirmAlways, { tool: request.toolName }));
    const confirm = actionButton("confirm", strings.confirm);

    let settled = false;
    const close = (accepted: boolean): void => {
      if (settled) {
        return;
      }
      settled = true;
      // The prompt leaves once it has been answered. What stays is the tool
      // card next to it, which settles to the outcome and scrolls with the rest
      // of the transcript -- a record of the action rather than a spent form
      // sitting there as a standing reminder of one.
      card.remove();
      resolve(accepted);
    };

    cancel.addEventListener("click", () => close(false));
    confirm.addEventListener("click", () => close(true));
    always?.addEventListener("click", () => {
      // Recorded before resolving, so a caller that reads its own allowlist
      // synchronously on the next call already sees this one.
      options.onAlwaysAllow?.();
      close(true);
    });
    options.signal?.addEventListener("abort", () => close(false), { once: true });

    // Confirm stays last, and rightmost: the waiver is the wider decision, and
    // putting it where the eye lands for "yes" is how it gets taken by accident.
    actions.append(cancel, ...(always === null ? [] : [always]), confirm);
    card.append(body, ...(above === null ? [] : [above]), args, actions);
    describeByNotShown(confirm, card);
    host.appendChild(card);
    // Only the built-in list reads a projection; what the host's formatter drew stays.
    if (args.querySelector(":scope > .tool-call-fields") !== null) {
      let drawn = args.innerHTML;
      options.onDrawn?.((display) => {
        const next = document.createElement("div");
        fillAskedArguments(next, strings, { ...asked, display });
        if (next.innerHTML === drawn) {
          return;
        }
        drawn = next.innerHTML;
        const toggle = raw as HTMLButtonElement;
        const viewingRaw = toggle.getAttribute("aria-pressed") === "true";
        const focused = (card.getRootNode() as ShadowRoot).activeElement === toggle;
        raw = fillAskedArguments(args, strings, { ...asked, display }, tally);
        const shown = above as HTMLElement;
        above = raw === null ? null : notShownRow(raw, tally.notShown, strings);
        if (above === null) {
          shown.remove();
        } else {
          shown.replaceWith(above);
        }
        if (viewingRaw) {
          raw?.click();
        }
        describeByNotShown(confirm, card);
        if (focused) {
          (raw ?? card).focus({ preventScroll: true });
        }
      });
    }
    if (options.signal?.aborted === true) {
      // The run was cancelled before the card could ask; record the decline.
      close(false);
      return;
    }
    focusWhenFree(card);
  });
}
