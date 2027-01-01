import { TOOL_CALL_STATUS, type TOOL_DISPLAY } from "../../constants.js";
import type { ArgumentDisplays } from "../../tools/parse_argument_displays.js";
import type { ResultDisplay } from "../../tools/parse_result_display.js";
import { escapeUnseen } from "../interrupts/escape_unseen.js";
import { nameState } from "../name_state.js";
import { DEFAULT_UI_STRINGS, type UiStrings } from "../ui_strings.js";
import { argumentsNotShown } from "./arguments_not_shown.js";
import { renderConnectorProvenance } from "./connector_provenance.js";
import { describeByNotShown } from "./describe_by_not_shown.js";
import { drawHostPayload } from "./draw_host_payload.js";
import { leaveSubagentStop } from "./leave_subagent_stop.js";
import { markPayload } from "./mark_payload.js";
import { rawPayloadToggle } from "./raw_payload_toggle.js";
import { type PayloadDisplay, renderReadablePayload } from "./readable_payload.js";
import { renderResultRows } from "./result_rows.js";
import { writeJson } from "./write_json.js";

/** Any state a tool-call card can be in. */
export type ToolCallStatus = (typeof TOOL_CALL_STATUS)[keyof typeof TOOL_CALL_STATUS];

/** How much detail a card renders. */
export type ToolDisplayMode = (typeof TOOL_DISPLAY)[keyof typeof TOOL_DISPLAY];

/** The two states a card can sit in before an outcome exists. */
export type UnsettledStatus = typeof TOOL_CALL_STATUS.PENDING | typeof TOOL_CALL_STATUS.DEFERRED;

/** The terminal states a card settles into (everything unsettled excluded). */
export type SettledStatus = Exclude<ToolCallStatus, UnsettledStatus>;

/** Short pill text shown for each status, drawn from the string table. */
function statusLabels(strings: UiStrings): Record<ToolCallStatus, string> {
  return {
    [TOOL_CALL_STATUS.PENDING]: strings.toolRunning,
    [TOOL_CALL_STATUS.DEFERRED]: strings.toolDeferred,
    [TOOL_CALL_STATUS.DONE]: strings.toolDone,
    [TOOL_CALL_STATUS.ERROR]: strings.toolError,
    [TOOL_CALL_STATUS.DECLINED]: strings.toolDeclined,
    [TOOL_CALL_STATUS.INTERRUPTED]: strings.toolInterrupted,
  };
}

/** Section-heading text for each settled outcome's result region. */
function resultLabels(strings: UiStrings): Record<SettledStatus, string> {
  return {
    [TOOL_CALL_STATUS.DONE]: strings.resultLabel,
    [TOOL_CALL_STATUS.ERROR]: strings.errorLabel,
    [TOOL_CALL_STATUS.DECLINED]: strings.declinedLabel,
    [TOOL_CALL_STATUS.INTERRUPTED]: strings.interruptedLabel,
  };
}

/**
 * The words for each `answered_by` prefix the card marks, keyed by the prefix.
 * A prefix not named here draws no mark: the mark is display only, and a value
 * the card cannot put a name to says nothing a person could act on.
 */
function answeredByLabels(strings: UiStrings): ReadonlyMap<string, string> {
  // A Map, so a prefix such as "constructor" finds nothing an object inherits.
  return new Map([
    ["reviewer", strings.answeredByReviewer],
    ["routine", strings.answeredByRoutine],
  ]);
}

/**
 * Pretty-print a JSON payload; fall back to the raw text if it isn't JSON. This
 * is the raw view, the text the card showed before the readable list existed.
 */
function prettyPrint(text: string): string {
  const parsed = parseJson(text);
  return parsed === undefined ? text : writeJson(parsed, 2);
}

/** Parse a result string, or `undefined` when it is not JSON. */
function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/**
 * A key that is equal for equal argument displays. A client tool's own schema
 * is parsed afresh on every ask, so identity would redraw an unchanged region;
 * a display JSON cannot write (a BigInt constant) falls back to identity.
 */
function displaysKey(displays: ArgumentDisplays | undefined): unknown {
  if (displays === undefined) {
    return "";
  }
  try {
    // A nested object's fields are a Map too, which JSON alone would write as {}.
    return JSON.stringify([...displays], (_key, value: unknown) =>
      value instanceof Map ? [...value] : value,
    );
  } catch {
    return displays;
  }
}

/**
 * One region of a card's body, handed to a host {@link ToolPayloadFormatter}.
 *
 * A discriminated union rather than three positional parameters because the two
 * halves do not carry the same thing: arguments are the parsed record the call
 * was made with, and a result is the raw string the tool returned, which may not
 * be JSON at all. Flattening both into one `payload` parameter would force every
 * formatter to re-derive which it had before it could read it, and the
 * arguments would arrive re-serialised for no reason.
 *
 * `toolName` is the raw tool name, not the card's `x-summary` label -- a
 * formatter dispatches on identity, and the label is a display string a server
 * may change.
 */
export type ToolPayload =
  | {
      readonly kind: "arguments";
      readonly toolName: string;
      readonly args: Record<string, unknown>;
      /**
       * Set where a person is asked to approve this call: on each card that asks, and on the
       * call's own tool card, which asks the formatter again then and stays so once answered.
       * What is rounded or left out here, they may approve without having read it. View raw
       * stays beside what the host draws, with the exact call. `args` is then a copy.
       */
      readonly asked?: true;
      /** Who makes the call. Absent, the agent does; set, `toolName` is not one of the host's own. */
      readonly source?: ToolPayloadSource;
    }
  | {
      readonly kind: "result";
      readonly toolName: string;
      readonly status: SettledStatus;
      readonly text: string;
    };

/**
 * What makes a call that the agent does not, on the card that asks about it: an MCP App's
 * view, a connector's view under its name and the host it is reached at, or the saved
 * widget with this id. Its tool may have the name of one of the host's own.
 */
export type ToolPayloadSource =
  | { readonly kind: "mcp-app" }
  | { readonly kind: "connector"; readonly name: string; readonly host: string }
  | { readonly kind: "widget"; readonly id: string };

/**
 * Renders one region of a tool card's body, or the arguments on a card that asks about a call, for a host that would rather show a
 * table or a summary line than a wall of pretty-printed JSON.
 *
 * Return a `Node` to take the region over, a `string` to replace its text, or
 * `null` to fall through to the built-in rendering -- so a formatter that
 * only cares about one tool, or only about results, declines the rest rather
 * than reimplementing them.
 *
 * **Presentation only.** The model reads the tool result from its own copy of
 * the message, which this never touches, so anything said here is said to the
 * person and not to the agent. Translating a value -- an enum constant into a
 * friendly label, an epoch into a date -- belongs on the server, where it also
 * reaches the model's prose; doing it here would make the card and the answer
 * beside it disagree about what happened.
 *
 * A returned string is set as text, never parsed as markup: this is not a
 * second HTML channel into the transcript, and a host that wants elements
 * builds them itself and returns the node: a new one each time, since a call can be
 * drawn on two cards at once.
 */
export type ToolPayloadFormatter = (payload: ToolPayload) => Node | string | null;

/** One labelled region of a card's body, as {@link ToolCallCard} builds it. */
interface Section {
  readonly root: HTMLDivElement;
  readonly head: HTMLDivElement;
  readonly label: HTMLSpanElement;
  readonly body: HTMLPreElement;
}

/** Optional per-card wiring beyond the name, arguments, label and strings. */
export interface ToolCallCardOptions {
  /** Host presentation hook for both body regions. See {@link ToolPayloadFormatter}. */
  readonly formatPayload?: ToolPayloadFormatter;
  /** How the arguments read: their titles, formats, enum labels and hidden keys. Never the result. */
  readonly display?: PayloadDisplay;
  /**
   * How the result's rows read (the server catalog's `result`), asked when the
   * call settles and again by {@link ToolCallCard.refreshResult}, so a catalog
   * that loaded after the card was drawn, or after it settled, still counts.
   */
  readonly resultDisplay?: () => ResultDisplay | undefined;
  /**
   * How the result draws a nested value, asked each time it is drawn: as a
   * count when absent. The arguments always open theirs, whatever `display` says.
   */
  readonly nestedResult?: () => NonNullable<PayloadDisplay["nested"]>;
  /** The call's `TOOL_CALL_START` metadata: a connector's call shows the connector it came from. */
  readonly metadata?: unknown;
  /** The `Intl` locale both regions draw dates and non-integers in; the browser's own when absent. */
  readonly locale?: string;
  /**
   * Set while the agent still writes the arguments, which {@link ToolCallCard.prepared} brings:
   * nothing is drawn of them until then, and the host's formatter is not asked. `label` is shown
   * in place of the name meanwhile, `null` for the name itself.
   */
  readonly preparing?: { readonly label: string | null };
}

/**
 * A live tool-call card for the chat transcript.
 *
 * Construction renders a status icon, the tool name, a status pill, and a body
 * of two separately-headed regions — arguments and result — each with its own
 * `part`. {@link settle} fills in the result and flips the pill. Both payloads
 * drawn apart and never concatenated into one block: a record as a readable
 * label/value list with a View raw control, anything else pretty-printed.
 *
 * The card renders one DOM shape in every display mode and lets CSS decide what
 * shows, selecting visibility from the host attribute rather than a value
 * copied onto the card at construction. That is what lets `data-tool-display`
 * be flipped on the host and re-read by every card already on screen; building
 * a different structure per mode would leave existing cards stale.
 *
 * The leading icon carries no text: the shadow CSS draws its glyph or spinner
 * from the card's `data-status`, so a host themes it through the
 * `--ag-ui-tool-icon-*` custom properties or the `tool-card-icon` part without
 * the card reaching into the host stylesheet.
 *
 * Either region may be drawn by the host instead: `options.formatPayload` is
 * asked about each one and the built-in rendering runs whenever it declines. The
 * arguments are offered from the constructor and the result from {@link settle},
 * because that is when each exists -- so a formatter is asked at least twice per
 * card, potentially long apart, and again when a region it declined is redrawn.
 *
 * Pure DOM. The host appends {@link element} into its shadow root; all visible
 * text comes from {@link UiStrings}.
 */
export class ToolCallCard {
  /** The card's root element; append this into the message list. */
  readonly element: HTMLDivElement;

  /**
   * Where a question about *this* call renders — the approval prompt for a
   * server-side tool the run deferred.
   *
   * It belongs to the card rather than to the transcript because a run can defer
   * several calls at once, and a prompt written per *tool* ("Add this event to
   * the board?") is identical for every one of them. Rendered into the answer
   * group they were three anonymous copies of one question, below the three
   * cards they gated; rendered here, position identifies them and the arguments
   * are already on screen above the question.
   *
   * Empty until used, and hidden while empty by the shadow CSS.
   */
  readonly approvalSlot: HTMLDivElement;

  /**
   * Where a *nested* run's progress renders — the sub-agent this call delegated
   * to, narrating itself while the card waits.
   *
   * A slot rather than a rendered thing, on the same reasoning as
   * {@link approvalSlot}: the card owns the position and something else owns the
   * content. What makes the position right is that the wire keys a delegation on
   * this card's own `toolCallId`, so the run being narrated is the one this card
   * already stands for.
   *
   * Placed above the Details toggle rather than inside the body, because the
   * body is what the display modes hide — and a progress line that only appears
   * in `full` mode would leave exactly the stall it exists to end. Empty on every
   * card that delegated nothing, and hidden while empty by the shadow CSS.
   */
  readonly subagentSlot: HTMLDivElement;

  readonly #icon: HTMLSpanElement;
  readonly #status: HTMLSpanElement;
  readonly #nameLabel: HTMLSpanElement;
  readonly #argsSection: Section;
  readonly #decision: HTMLSpanElement;
  readonly #toggle: HTMLButtonElement;
  readonly #resultSection: Section;
  readonly #resultLabel: HTMLSpanElement;
  readonly #strings: UiStrings;
  #args: Record<string, unknown>;
  /**
   * The arguments this call was made with, none while it is {@link preparing}.
   *
   * Retained rather than only rendered, because an approval interrupt names a
   * `toolCallId` and nothing else -- so this card is the only place the args
   * still exist when the user is asked to approve, edit or deny the call.
   */
  get args(): Record<string, unknown> {
    return this.#args;
  }

  /** What the person approved in place of {@link args}; only the approval that edits them knows it. */
  approvedArgs: Record<string, unknown> | undefined;
  /** The raw tool name, kept for the payloads handed to {@link ToolPayloadFormatter}. */
  readonly #name: string;
  readonly #formatPayload: ToolPayloadFormatter | null;
  readonly #resultDisplay: () => ResultDisplay | undefined;
  readonly #nestedResult: () => NonNullable<PayloadDisplay["nested"]>;
  readonly #locale: PayloadDisplay;
  /** The call's name or label, which the one {@link #preparing} has may stand in for. */
  #label: string;
  /** Set until the arguments are there. */
  #preparing: { readonly label: string | null } | null;
  #settled = false;
  #unwritten = false;
  #state: ToolCallStatus = TOOL_CALL_STATUS.PENDING;
  /** The argument displays the region was last drawn with, as a key; null once the host's formatter drew it. */
  #argumentsKey: unknown;
  /** The argument displays last asked for, so {@link showExactArguments} can redraw under them. */
  #argumentDisplays: ArgumentDisplays | undefined;
  #exactArguments = false;
  /** Redraw the line naming the call's connector with its unseen characters as escapes. */
  readonly #escapeProvenance: () => void;
  /**
   * The settled result as last drawn, kept so a late catalog can redraw it:
   * null until a non-blank result settles, and once the host's formatter drew it.
   */
  #result: { status: SettledStatus; text: string; rows: ResultDisplay | undefined } | null = null;

  constructor(
    name: string,
    args: Record<string, unknown>,
    summary?: string,
    strings: UiStrings = DEFAULT_UI_STRINGS,
    options: ToolCallCardOptions = {},
  ) {
    this.#strings = strings;
    this.#args = args;
    // A server-provided `x-summary` label reads better than the raw tool name.
    this.#label = summary ?? name;
    this.#preparing = options.preparing ?? null;
    this.#name = name;
    this.#formatPayload = options.formatPayload ?? null;
    this.#resultDisplay = options.resultDisplay ?? (() => undefined);
    this.#nestedResult = options.nestedResult ?? (() => "count");
    this.#locale = options.locale === undefined ? {} : { locale: options.locale };

    this.element = document.createElement("div");
    this.element.className = "tool-call";
    this.element.setAttribute("data-tool-name", name);
    this.element.setAttribute("data-expanded", "false");

    const head = document.createElement("div");
    head.className = "tool-call-head";
    head.setAttribute("part", "tool-card-head");

    // Left empty in the DOM on purpose: the shadow CSS draws the spinner or
    // settled mark from `data-status`, keeping the glyphs themeable.
    this.#icon = document.createElement("span");
    this.#icon.className = "tool-call-icon";
    this.#icon.setAttribute("aria-hidden", "true");

    const label = document.createElement("span");
    label.className = "tool-call-name";
    label.setAttribute("part", "tool-card-name");
    this.#nameLabel = label;
    this.#drawLabel();

    this.#status = document.createElement("span");
    this.#status.className = "tool-call-status";
    this.#setStatus(TOOL_CALL_STATUS.PENDING);

    this.#decision = document.createElement("span");
    this.#decision.className = "tool-call-decision";
    this.#decision.setAttribute("part", "tool-card-decision");
    this.#decision.hidden = true;

    head.append(this.#icon, label, this.#status, this.#decision);

    const argsSection = this.#section("args", strings.argumentsLabel);
    this.#argsSection = argsSection;
    this.#argumentDisplays = options.display?.arguments;
    argsSection.root.hidden = true;
    if (this.#preparing === null) {
      this.#drawArguments(options.display);
    }

    const resultSection = this.#section("result", strings.resultLabel);
    this.#resultSection = resultSection;
    this.#resultLabel = resultSection.label;
    // Nothing to show until `settle` supplies it, or a pending card expands
    // onto an empty region.
    resultSection.root.hidden = true;

    this.#toggle = document.createElement("button");
    this.#toggle.type = "button";
    this.#toggle.className = "tool-call-toggle";
    this.#toggle.setAttribute("part", "tool-card-toggle");
    this.#toggle.setAttribute("aria-expanded", "false");
    this.#toggle.textContent = strings.details;
    this.#toggle.addEventListener("click", () => this.#setExpanded(!this.#expanded()));

    const body = document.createElement("div");
    body.className = "tool-call-body";
    body.setAttribute("part", "tool-card-body");
    body.append(argsSection.root, resultSection.root);

    this.approvalSlot = document.createElement("div");
    this.approvalSlot.className = "tool-call-approval";
    this.approvalSlot.setAttribute("part", "tool-card-approval");

    this.subagentSlot = document.createElement("div");
    this.subagentSlot.className = "tool-call-subagent";
    this.subagentSlot.setAttribute("part", "tool-card-subagent");

    // Beside the head rather than in the body, so every display mode shows whose tool this is.
    const provenance = renderConnectorProvenance(options.metadata, strings);
    this.#escapeProvenance = () => {
      provenance?.replaceWith(
        renderConnectorProvenance(options.metadata, strings, escapeUnseen) as HTMLElement,
      );
    };
    this.element.append(
      head,
      ...(provenance === null ? [] : [provenance]),
      this.subagentSlot,
      this.#toggle,
      body,
      this.approvalSlot,
    );
  }

  /** Whether the agent is still writing this call's arguments. */
  get preparing(): boolean {
    return this.#preparing !== null;
  }

  /** Whether {@link settle} ran on a {@link preparing} call, whose arguments never came. */
  get unwritten(): boolean {
    return this.#unwritten;
  }

  /** A {@link preparing} call is complete: draw its arguments under ``displays``, and ``label``. */
  prepared(
    args: Record<string, unknown>,
    label: string,
    displays: ArgumentDisplays | undefined,
  ): void {
    this.#args = args;
    this.#label = label;
    this.#argumentDisplays = displays;
    this.#drawArguments(displays === undefined ? undefined : { arguments: displays });
    this.#endPreparing();
  }

  /** Draw the arguments for the first time. */
  #drawArguments(display: PayloadDisplay | undefined): void {
    const args = this.#args;
    const hostDrawn = this.#renderPayload(
      this.#argsSection,
      { kind: "arguments", toolName: this.#name, args },
      args,
      writeJson(args, 2),
      { ...display, ...this.#locale, nested: "expand" },
    );
    this.#argumentsKey = hostDrawn ? null : displaysKey(this.#argumentDisplays);
    // Drop the region rather than frame an empty object. The marker is what
    // the shadow CSS reads to tell whether the toggle has anything to open:
    // in compact the arguments are behind it too.
    const hasArgs = Object.keys(args).length > 0;
    this.#argsSection.root.hidden = !hasArgs;
    this.element.toggleAttribute("data-has-args", hasArgs);
  }

  #endPreparing(): void {
    this.#preparing = null;
    this.#drawLabel();
    this.#drawStatus();
  }

  /**
   * Write the head's label and `data-preparing`: absent once the call is complete, `said` while
   * the label itself says that it is prepared, so a step's row adds no note of it.
   */
  #drawLabel(): void {
    const instead = this.#preparing?.label ?? null;
    this.#nameLabel.textContent = instead ?? this.#label;
    if (this.#preparing === null) {
      this.element.removeAttribute("data-preparing");
    } else {
      this.element.setAttribute("data-preparing", instead === null ? "" : "said");
    }
  }

  /**
   * Move between the two states that are not an outcome — `pending` (running)
   * and `deferred` (gated, waiting on a person).
   *
   * Ignored once {@link settle} has run: a card that was declined must not be
   * talked back into looking live by a late event.
   */
  mark(status: UnsettledStatus): void {
    if (this.#settled) {
      return;
    }
    this.#setStatus(status);
  }

  /**
   * Say whether a prompt is open on this call, a question it asked or a
   * confirmation it needs. A flag of its own beside the status, which stays
   * `pending`: its prompt is drawn beside the card and its arguments stay as
   * the display mode has them, unlike a deferred call's. The icon, the pill and
   * the parts read as a deferred call's do, and the step group reads the flag.
   */
  setAsking(asking: boolean): void {
    this.element.toggleAttribute("data-asking", asking);
    this.#drawStatus();
  }

  /**
   * Say whether this approved call is held until the run's other approvals are
   * answered: one resume carries every answer, so until then nothing runs. A
   * flag beside the `pending` status, as {@link setAsking}'s is.
   */
  setHeld(held: boolean): void {
    this.element.toggleAttribute("data-held", held);
    this.#drawStatus();
  }

  /**
   * Record that a human approved or declined this call, as a line in the card.
   * The prompt disappears once answered, so this is the only lasting trace that
   * the call was gated at all.
   */
  recordDecision(kind: "approved" | "declined"): void {
    this.element.setAttribute("data-decision", kind);
    this.#decision.textContent =
      kind === "approved" ? this.#strings.decisionApproved : this.#strings.decisionDeclined;
    this.#decision.hidden = false;
  }

  /**
   * Mark who approved this call when no person was asked: a reviewer model or
   * a routine, read off the `answered_by` the server stamped on the result
   * (`reviewer:<model>`, `routine:<id>`). No interrupt was raised for such a
   * call, so this card is the only place it can show. Sets `data-answered-by`
   * to the prefix and appends the `tool-card-answered-by` line; an absent,
   * malformed or unknown value adds nothing, so the card is byte-for-byte the
   * one it was before the mark existed.
   */
  #markAnsweredBy(answeredBy: unknown): void {
    if (typeof answeredBy !== "string") {
      return;
    }
    const colon = answeredBy.indexOf(":");
    const prefix = answeredBy.slice(0, colon);
    const words = colon < 0 ? undefined : answeredByLabels(this.#strings).get(prefix);
    if (words === undefined) {
      return;
    }
    this.element.setAttribute("data-answered-by", prefix);
    const mark = document.createElement("span");
    mark.className = "tool-call-answered-by";
    mark.setAttribute("part", "tool-card-answered-by");
    mark.textContent = words;
    this.#decision.after(mark);
  }

  /**
   * Say that a stopped run is waiting for this call's handler, until the call
   * settles. `data-stopping` is what the folded step row reads.
   */
  sayStopping(): void {
    if (this.#settled) {
      return;
    }
    const line = document.createElement("div");
    line.className = "tool-call-stopping";
    line.setAttribute("part", "tool-card-stopping");
    line.textContent = this.#strings.toolStopping;
    this.subagentSlot.before(line);
    this.element.setAttribute("data-stopping", "");
  }

  /** Whether {@link settle} has already run (so a terminal sweep can skip it). */
  get settled(): boolean {
    return this.#settled;
  }

  /**
   * Flip the status pill to `status` and fill in the result region, whose
   * heading names the outcome (result / error / declined).
   *
   * A blank `text` leaves the region out, as the constructor does for empty
   * arguments: the call settled with nothing to show, so the card stays a
   * status row and its toggle is not offered. The formatter is not asked about
   * a result that is not there.
   *
   * `answeredBy` is the result's raw `answered_by` metadata, marked on the card
   * when it names a reviewer model or a routine.
   */
  settle(status: SettledStatus, text: string, answeredBy?: unknown): void {
    // Idempotent: a duplicate `TOOL_CALL_RESULT`, or a replayed tool message
    // for an already-settled card, must not overwrite the first outcome.
    if (this.#settled) {
      return;
    }
    this.#settled = true;
    this.#unwritten = this.#preparing !== null;
    // The run ended before the arguments did: the card takes the name a reload shows.
    this.#endPreparing();
    this.#setStatus(status);
    this.element.querySelector(":scope > .tool-call-stopping")?.remove();
    this.element.removeAttribute("data-stopping");
    this.#markAnsweredBy(answeredBy);
    if (text.trim() === "") {
      return;
    }
    this.#resultLabel.textContent = resultLabels(this.#strings)[status];
    this.#drawResult(status, text);
    this.#resultSection.root.hidden = false;
    // Read by the shadow CSS, which offers the toggle only over something, and
    // by a step group, which offers its row on the same terms.
    this.element.setAttribute("data-has-result", "");
  }

  /**
   * Redraw the settled result if the catalog now describes it differently, as
   * when it loaded after the call settled (a restored thread, a fast tool).
   *
   * A no-op before a result settles, when the description is unchanged, and
   * over a region the host's formatter drew, which stays the host's. A reader
   * viewing the raw text keeps it, with the toggle now returning to the rows.
   *
   * Never throws: the transcript refreshes every card in one pass, so a built-in
   * drawing that fails under the new description is logged and the next card still redraws.
   */
  refreshResult(): void {
    const result = this.#result;
    if (result === null || this.#resultDisplay() === result.rows) {
      return;
    }
    try {
      this.#redrawResult(result.status, result.text);
    } catch (error) {
      console.error("ag-ui-chat: a tool card's result could not be redrawn", error);
    }
  }

  /**
   * Put a new label in the card's head, as when the catalog that names the tool
   * landed after the card was drawn. A step group's repeat ordinal sits beside
   * the label rather than in it, so it stays; the group recounts it. ``preparing`` is what a
   * card still {@link preparing} shows in place of it.
   */
  relabel(label: string, preparing: string | null = null): void {
    this.#label = label;
    if (this.#preparing !== null) {
      this.#preparing = { label: preparing };
    }
    this.#drawLabel();
  }

  /**
   * Redraw the arguments under ``displays`` (titles, formats, enum labels and
   * hidden keys) when they differ from what the region was drawn with, as when
   * the catalog landed after the card was drawn.
   *
   * A no-op for a call with no arguments, for unchanged displays, and over a
   * region the host's formatter drew. Never throws, as {@link refreshResult}.
   */
  refreshArguments(displays: ArgumentDisplays | undefined): void {
    this.#argumentDisplays = displays;
    if (this.#argumentsKey !== null && displaysKey(displays) !== this.#argumentsKey) {
      this.#redrawArguments();
    }
  }

  /**
   * Draw the arguments unrounded, empty and blank values written out and each character a person
   * cannot see as its escape, the connector's line included, from now on: a person is asked to
   * approve this call, and may read only this.
   * The host's formatter is asked again, told so, even over a region it drew. Never throws, as {@link refreshArguments}.
   */
  showExactArguments(): void {
    if (!this.#exactArguments) {
      this.#exactArguments = true;
      this.#escapeProvenance();
      this.#redrawArguments();
    }
  }

  /**
   * Describe the Approve button in {@link approvalSlot} by this card's line about arguments that
   * are not shown. An approval card that lists the arguments itself has a line of its own.
   */
  describeApproval(): void {
    const approve = this.approvalSlot.querySelector(".approval-btn--approve");
    if (approve !== null && this.approvalSlot.querySelector(".approval-edit") === null) {
      describeByNotShown(approve, this.#argsSection.head);
    }
  }

  /** Redraw the arguments, unless there are none. */
  #redrawArguments(): void {
    if (this.#argsSection.root.hidden) {
      return;
    }
    const displays = this.#argumentDisplays;
    try {
      const raw = writeJson(this.args, 2);
      this.#redraw(this.#argsSection, () => {
        const hostDrawn = this.#renderPayload(
          this.#argsSection,
          {
            kind: "arguments",
            toolName: this.#name,
            // A copy once asked: a formatter that changes it must not change the call being approved.
            ...(this.#exactArguments
              ? { args: JSON.parse(raw) as Record<string, unknown>, asked: true }
              : { args: this.args }),
          },
          this.args,
          raw,
          {
            ...(displays === undefined ? {} : { arguments: displays }),
            ...this.#locale,
            nested: "expand",
            exact: this.#exactArguments,
          },
        );
        this.#argumentsKey = hostDrawn ? null : displaysKey(displays);
      });
      this.describeApproval();
    } catch (error) {
      console.error("ag-ui-chat: a tool card's arguments could not be redrawn", error);
    }
  }

  /** Redraw the result region, pressing View raw again when the reader was viewing it. */
  #redrawResult(status: SettledStatus, text: string): void {
    this.#redraw(this.#resultSection, () => this.#drawResult(status, text));
  }

  /**
   * Redraw one region through ``draw``, with View raw as the reader left it: pressed, focused or neither.
   * Focus inside what a host drew stays there if that node is drawn again, else goes to View raw.
   */
  #redraw(section: Section, draw: () => void): void {
    const { head, body } = section;
    const toggle = head.querySelector(".tool-call-raw-toggle");
    const notShown = head.querySelector(".arguments-not-shown");
    const viewingRaw = toggle?.getAttribute("aria-pressed") === "true";
    const focused = toggle?.matches(":focus") === true;
    const held = body.querySelector<HTMLElement>(":focus");
    const formatted = body.dataset["formatted"] !== undefined;
    // A redraw that falls back to raw text sets no marker, so the old one goes first.
    markPayload(body, false);
    try {
      draw();
    } catch (error) {
      markPayload(body, formatted);
      throw error;
    }
    // Only now: a redraw that failed has left the old rows, which keep their View raw.
    toggle?.remove();
    notShown?.remove();
    // A formatter that has started drawing leaves no toggle to press.
    const redrawn = head.querySelector<HTMLButtonElement>(".tool-call-raw-toggle");
    if (viewingRaw) {
      redrawn?.click();
    }
    if (focused || held !== null) {
      (held !== null && body.contains(held) ? held : redrawn)?.focus({ preventScroll: true });
    }
  }

  /** Fill the result region from the outcome and text, and remember what drew it. */
  #drawResult(status: SettledStatus, text: string): void {
    const rows = this.#resultDisplay();
    const value = parseJson(text);
    // Marked where the text is data, which the shadow CSS reads from the left; a sentence is not.
    this.#resultSection.body.toggleAttribute(
      "data-json",
      typeof value === "object" && value !== null,
    );
    const hostDrawn = this.#renderPayload(
      this.#resultSection,
      { kind: "result", toolName: this.#name, status, text },
      value,
      prettyPrint(text),
      { ...this.#locale, nested: this.#nestedResult() },
      rows,
    );
    this.#result = hostDrawn ? null : { status, text, rows };
  }

  /**
   * Write the status everywhere it is read from, in one place so they cannot
   * disagree: `data-status` for the shadow CSS, the pill's text, and the part
   * lists. `::part()` takes no attribute selector, so the card and its pill also
   * name the status as a part (`tool-card-error`, `tool-card-status-error`), the
   * modifier convention a run notice uses, and a host styles failures alone.
   * Setting the whole list replaces the previous modifier.
   */
  #setStatus(status: ToolCallStatus): void {
    this.#state = status;
    // The CSS hides a delegation's Stop on an interrupted card.
    const panel =
      status === TOOL_CALL_STATUS.INTERRUPTED ? this.subagentSlot.firstElementChild : null;
    if (panel !== null) {
      leaveSubagentStop(panel);
    }
    this.element.setAttribute("data-status", status);
    this.#drawStatus();
  }

  /** Write the pill and the parts from the status and, while it is `pending`, the flags beside it. */
  #drawStatus(): void {
    const pending = this.#state === TOOL_CALL_STATUS.PENDING;
    const held = pending && this.element.hasAttribute("data-held");
    const asking = pending && this.element.hasAttribute("data-asking");
    const status = asking ? TOOL_CALL_STATUS.DEFERRED : this.#state;
    const preparing = this.#preparing !== null;
    const part = held ? "held" : status;
    this.element.setAttribute("part", `tool-card tool-card-${part}`);
    this.#status.setAttribute("part", `tool-card-status tool-card-status-${part}`);
    this.#icon.setAttribute("part", `tool-card-icon tool-card-icon-${part}`);
    // Beside `pending` rather than in its place, so a host's rule for a running call still applies.
    nameState(this.element, "tool-card-preparing", preparing);
    nameState(this.#status, "tool-card-status-preparing", preparing);
    nameState(this.#icon, "tool-card-icon-preparing", preparing);
    const words = preparing ? this.#strings.toolPreparing : statusLabels(this.#strings)[status];
    this.#status.textContent = held ? this.#strings.toolHeld : words;
  }

  /**
   * Fill one body region, `true` when the host drew it: the host formatter
   * first, then titled rows when `rows`, the catalog's result display, fits the
   * payload, then the built-in readable list, then `raw`, the pretty-printed text.
   *
   * The caller parses and prints because the two regions differ -- arguments are
   * already a record, a result is a string that may or may not be JSON. `value`
   * is the parsed payload, `undefined` for a result that is not JSON.
   *
   * The `data-formatted` marker is what the shadow CSS reads to relax the
   * preformatted whitespace on a region drawn as something other than raw text --
   * a table inherits it as mangled cell spacing, a sentence as line breaks nobody
   * typed. Marked for a returned string too: one rule, and a summary line wants
   * ordinary wrapping as much as a table does.
   *
   * The readable list gets the View raw control, and before it, once a person is asked, the
   * line about arguments it leaves out. A region a host owns is the
   * host's to draw, so it has none until a person is asked about the call. A
   * region already showing raw text has nothing else to show.
   */
  #renderPayload(
    section: Section,
    payload: ToolPayload,
    value: unknown,
    raw: string,
    display: PayloadDisplay = {},
    rows?: ResultDisplay,
  ): boolean {
    const { body } = section;
    const tally = { notShown: 0 };
    const asked = payload.kind === "arguments" && payload.asked === true;
    // Absent, each of the two that draws leaves the text as it came.
    const written = asked ? escapeUnseen : undefined;
    const exact = asked ? escapeUnseen(raw) : raw;
    if (
      this.#formatPayload !== null &&
      drawHostPayload(body, this.#formatPayload, payload, written)
    ) {
      markPayload(body, true);
      if (asked) {
        section.head.append(rawPayloadToggle(body, exact, this.#strings));
      }
      return true;
    }
    const list =
      (rows === undefined
        ? null
        : renderResultRows(value, rows, this.#strings, display.locale, display.nested)) ??
      renderReadablePayload(value, this.#strings, display, written, tally);
    if (list === null) {
      body.textContent = exact;
      markPayload(body, false);
      return false;
    }
    body.replaceChildren(list);
    const toggle = rawPayloadToggle(body, exact, this.#strings);
    const line = asked ? argumentsNotShown(tally.notShown, toggle, this.#strings) : null;
    section.head.append(...(line === null ? [] : [line]), toggle);
    return false;
  }

  /**
   * Build one labelled region of the body: a heading row, which holds the label
   * and any View raw control, over a payload block.
   */
  #section(kind: string, labelText: string): Section {
    const root = document.createElement("div");
    root.className = `tool-call-section tool-call-section--${kind}`;
    root.setAttribute("part", `tool-card-section tool-card-${kind}-section`);

    const head = document.createElement("div");
    head.className = "tool-call-section-head";
    head.setAttribute("part", "tool-card-section-head");

    const label = document.createElement("span");
    label.className = "tool-call-section-label";
    label.setAttribute("part", `tool-card-section-label tool-card-${kind}-label`);
    label.textContent = labelText;
    head.append(label);

    const body = document.createElement("pre");
    body.className = `tool-call-${kind}`;
    body.setAttribute("part", `tool-card-${kind}`);

    root.append(head, body);
    return { root, head, label, body };
  }

  #expanded(): boolean {
    return this.element.getAttribute("data-expanded") === "true";
  }

  #setExpanded(expand: boolean): void {
    this.element.setAttribute("data-expanded", String(expand));
    this.#toggle.setAttribute("aria-expanded", String(expand));
  }
}
