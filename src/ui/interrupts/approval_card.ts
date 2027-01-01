import type { AlwaysAllowOutcome } from "../../connectors/types.js";
import type { ArgumentDisplays } from "../../tools/parse_argument_displays.js";
import { fillUiString } from "../fill_ui_string.js";
import { renderConnectorProvenance } from "../progress/connector_provenance.js";
import { describeByNotShown } from "../progress/describe_by_not_shown.js";
import { drawHostPayload } from "../progress/draw_host_payload.js";
import { isDeeper } from "../progress/is_deeper.js";
import { markPayload } from "../progress/mark_payload.js";
import { rawPayloadToggle } from "../progress/raw_payload_toggle.js";
import { rawToggle } from "../progress/raw_toggle.js";
import { type PayloadDisplay, renderReadablePayload } from "../progress/readable_payload.js";
import type { ToolPayloadFormatter } from "../progress/tool_call_card.js";
import { writeJson } from "../progress/write_json.js";
import { textButton } from "../shell/text_button.js";
import { DEFAULT_UI_STRINGS, type UiStrings } from "../ui_strings.js";
import { type ApprovalFields, buildApprovalFields } from "./approval_fields.js";
import { escapeUnseen } from "./escape_unseen.js";
import { focusWhenFree } from "./focus_when_free.js";
import { notShownRow } from "./not_shown_row.js";
import type { RedrawableCard } from "./redrawable_card.js";

/**
 * The deepest arguments a card offers to edit. The client copies what is sent with
 * `structuredClone`, which runs out of stack a few thousand levels down.
 */
const MAX_EDITABLE_DEPTH = 500;

/** What the inline approval card displays for one server-side-tool interrupt. */
export interface ApprovalRequest {
  /**
   * Human-readable prompt from the AG-UI interrupt (e.g.
   * `Approve delete_thing({…})?`). Falls back to the generic
   * {@link UiStrings.approvalPrompt} when the interrupt carries no message.
   */
  message?: string;
  /** Tool name, surfaced as a `data-tool-name` attribute for styling/tests. */
  toolName?: string;
  /**
   * The call's arguments, shown for editing when {@link ApprovalOptions.onEdit}
   * is set. Omitted when the interrupt names no call whose arguments are known.
   */
  args?: Record<string, unknown>;
}

/** Build a labelled action button. */
function actionButton(modifier: string, label: string): HTMLButtonElement {
  const primary = modifier === "approve" ? " skill-editor-btn--primary" : "";
  return textButton(
    `approval-btn approval-btn--${modifier}${primary}`,
    `approval-button approval-${modifier}`,
    label,
  );
}

/** Options for {@link requestApproval}. */
export interface ApprovalOptions {
  /**
   * Aborting this signal resolves the card as denied, with buttons disabled and
   * `data-resolved="denied"` — how a Stop control dismisses a pending approval.
   */
  signal?: AbortSignal;
  /** Localized strings; defaults to the English {@link DEFAULT_UI_STRINGS}. */
  strings?: UiStrings;
  /**
   * Offer the call's arguments for editing, and receive what the user approved.
   *
   * Called **only** on approval, and only when the text parses and differs from
   * what was proposed -- an untouched call resolves as a plain approval, so a
   * server sees `editedArgs` exactly when something was actually edited.
   *
   * Absent means no editor, which is deliberate: AG-UI gates this on the
   * agent's own `approveWithEdits` capability, and a card that let a user
   * rewrite arguments a server will discard is worse than one that does not
   * offer to.
   *
   * A call nested more than 500 levels is listed but not offered for editing, and an edit that
   * deep is refused: it could not be sent.
   */
  onEdit?: (args: Record<string, unknown>) => void;
  /**
   * How the call's arguments read to a person, the tool card's own `display`.
   * With {@link onEdit} the call reads as a labelled list with Edit as JSON,
   * and with `arguments` a flat call has Edit (a field per argument) too.
   * Nested values are opened whatever `nested` says.
   */
  display?: PayloadDisplay;
  /**
   * The interrupt's `metadata`. A `connector` in it (a WC contract key) puts a line naming the connector and its host under the prompt.
   */
  metadata?: unknown;
  /**
   * Offer "Always allow `tool`" on a connector's call, beside that line; not
   * drawn without one, nor for a connector whose `editable` or `canAlwaysAllow`
   * is `false`, whose card says instead that each such call asks.
   * Approving with the box ticked calls `save` with the connector's id, and the
   * card resolves at once rather than waiting on it: a write that is refused or
   * fails shows a line in the box's place, never holds or loses the approval.
   */
  alwaysAllow?: {
    readonly tool: string;
    readonly save: (connectorId: string) => Promise<AlwaysAllowOutcome>;
  };
}

/** How `<ag-ui-chat>` hands the card its `formatToolPayload`. Not part of the public options. */
interface FormattedCard {
  /**
   * Asked with {@link ApprovalOptions.onEdit} to draw the arguments in place of the labelled
   * list, with View raw above them. Edit and Edit as JSON stay the card's own. Not asked about
   * a call with no arguments, or one whose request has no `toolName`.
   */
  readonly formatPayload?: ToolPayloadFormatter;
}

/**
 * A fully custom renderer for a server-side-tool approval, set via
 * `AgUiChat.approvalRenderer`. Receives the {@link ApprovalRequest} and an
 * `AbortSignal` that fires when the run is stopped, and resolves `true` to
 * approve or `false` to deny. Replaces the built-in {@link requestApproval}
 * card entirely, the host owning the DOM; to restyle the built-in card instead,
 * use the `strings` and `::part()` seams.
 */
export type ApprovalRenderer = (
  request: ApprovalRequest,
  options: { signal: AbortSignal },
) => Promise<boolean>;

/**
 * Append an inline approval card to `host` and resolve `true` to run a gated
 * server-side tool or `false` to deny it.
 *
 * Distinct from the client-tool confirmation card
 * ({@link requestConfirmation}): a gated server tool defers instead of
 * executing, so the run finishes on an AG-UI interrupt the client answers with
 * `resume[]`, and this is the browser half of that loop. Unlike the
 * confirmation card, this one stays in the transcript as a resolved record,
 * `data-resolved` set and the decision in words where its buttons were.
 *
 * Focus stays with whatever on the page holds it. When nothing does, the card
 * itself takes it, never a button, so no key pressed as it is drawn answers it.
 * Answered from the keyboard, the card keeps the focus its button had.
 * The card announces nothing and never scrolls itself into view: `<ag-ui-chat>`
 * does both, and a host calling this alone does its own.
 */
export function requestApproval(
  host: Node & ParentNode,
  request: ApprovalRequest,
  options: ApprovalOptions & RedrawableCard & FormattedCard = {},
): Promise<boolean> {
  const strings = options.strings ?? DEFAULT_UI_STRINGS;
  return new Promise<boolean>((resolve) => {
    const card = document.createElement("div");
    card.className = "approval";
    card.setAttribute("part", "approval");
    if (request.toolName !== undefined) {
      card.setAttribute("data-tool-name", request.toolName);
    }
    card.setAttribute("role", "group");
    card.setAttribute("aria-label", strings.approveAction);
    card.tabIndex = -1;

    const body = document.createElement("div");
    body.className = "approval-body";
    body.setAttribute("part", "approval-body");
    // A server writes the call's raw arguments into its prompt.
    body.textContent =
      typeof request.message === "string" ? escapeUnseen(request.message) : strings.approvalPrompt;

    const provenance = renderConnectorProvenance(options.metadata, strings, escapeUnseen);
    const asks = buildAsksLine(provenance, options, strings);
    const always = asks === null ? buildAlwaysAllow(provenance, options, strings) : null;
    const deny = actionButton("deny", strings.deny);
    const approve = actionButton("approve", strings.approve);
    const editor = buildEditor(request, options, strings, approve);

    const actions = document.createElement("div");
    actions.className = "approval-actions";
    actions.setAttribute("part", "approval-actions");

    let settled = false;
    const close = (approved: boolean): void => {
      if (settled) {
        return;
      }
      settled = true;
      const { activeElement } = card.getRootNode() as Document | ShadowRoot;
      const held = card.contains(activeElement);
      card.setAttribute("data-resolved", approved ? "approved" : "denied");
      const decision = document.createElement("div");
      decision.className = "approval-decision";
      decision.setAttribute("part", "approval-decision");
      decision.textContent = approved ? strings.decisionApproved : strings.decisionDeclined;
      actions.replaceWith(decision);
      closeEditor(card);
      always?.settle(approved);
      if (held) {
        // What had it is gone or disabled. The next card may take it from here.
        card.focus({ preventScroll: true });
      }
      resolve(approved);
    };

    deny.addEventListener("click", () => close(false));
    approve.addEventListener("click", () => {
      if (editor !== null && !editor.commit()) {
        // Unparseable JSON: say so on the card and stay open. Approving what
        // the user did not write -- the original arguments -- would be the one
        // outcome they cannot see coming.
        return;
      }
      close(true);
    });
    options.signal?.addEventListener("abort", () => close(false), { once: true });

    actions.append(deny, approve);
    card.append(
      body,
      ...[provenance, editor?.root, always?.root, asks].filter((part) => part != null),
      actions,
    );
    host.appendChild(card);
    const redraw = editor?.redraw;
    if (redraw !== undefined) {
      options.onDrawn?.((display) => {
        // An answered card is the record of what was answered.
        if (!settled) {
          redraw(display);
        }
      });
    }
    if (options.signal?.aborted === true) {
      // The run was cancelled before the card could ask; record the denial.
      close(false);
      return;
    }
    focusWhenFree(card);
  });
}

/**
 * The Always allow box, or `null` without a connector line or an `alwaysAllow`
 * option. `settle` runs the write when the call is approved with the box
 * ticked, which then stays as the record of it; a box that saved nothing goes.
 */
function buildAlwaysAllow(
  provenance: HTMLElement | null,
  options: ApprovalOptions,
  strings: UiStrings,
): { root: HTMLElement; settle: (approved: boolean) => void } | null {
  const { alwaysAllow } = options;
  if (provenance === null || alwaysAllow === undefined) {
    return null;
  }
  const id = provenance.dataset["connectorId"] as string;
  const root = document.createElement("label");
  root.className = "approval-always";
  root.setAttribute("part", "approval-always");
  const box = document.createElement("input");
  box.type = "checkbox";
  const text = document.createElement("span");
  const tool = escapeUnseen(alwaysAllow.tool);
  text.textContent = fillUiString(strings.approvalAlwaysAllow, { tool });
  root.append(box, text);

  const failed = fillUiString(strings.approvalAlwaysAllowFailed, { tool });
  const show = (outcome: AlwaysAllowOutcome): void => {
    if (outcome.kind === "saved") {
      return;
    }
    const note = document.createElement("div");
    note.className = "approval-always-note";
    note.setAttribute("part", "approval-always-note");
    // Polite: it arrives after the approval, which a screen reader has already heard.
    note.setAttribute("role", "status");
    note.textContent =
      outcome.kind === "forbidden" ? (outcome.rule ?? strings.approvalToolAsks) : failed;
    root.replaceWith(note);
  };
  const settle = (approved: boolean): void => {
    if (!approved || !box.checked) {
      root.remove();
    } else {
      box.disabled = true;
      // Through a promise, so a save that throws before it starts fails like one that rejects.
      void new Promise<AlwaysAllowOutcome>((done) => done(alwaysAllow.save(id))).then(show, () =>
        show({ kind: "failed" }),
      );
    }
  };
  return { root, settle };
}

/**
 * The line in the box's place, or `null` where the box may be offered: a
 * connector the caller may not edit (`editable: false`), or a tool the caller
 * may not always allow (`canAlwaysAllow: false`). Only a literal `false` counts,
 * so an older server, which sends neither key, keeps the box.
 */
function buildAsksLine(
  provenance: HTMLElement | null,
  options: ApprovalOptions,
  strings: UiStrings,
): HTMLElement | null {
  if (provenance === null) {
    return null;
  }
  const { connector } = options.metadata as {
    readonly connector: { readonly editable?: unknown; readonly canAlwaysAllow?: unknown };
  };
  const shared = connector.editable === false;
  if (!shared && connector.canAlwaysAllow !== false) {
    return null;
  }
  const line = document.createElement("div");
  line.className = "approval-always-asks";
  line.setAttribute("part", "approval-always-asks");
  line.textContent = shared ? strings.approvalSharedAsks : strings.approvalToolAsks;
  return line;
}

/** Leave of an answered card's editor what it shows: the list, or the fields as they were sent. */
function closeEditor(card: HTMLElement): void {
  for (const spent of card.querySelectorAll(".approval-modes, .approval-error")) {
    spent.remove();
  }
  for (const field of card.querySelectorAll(".approval-args, .approval-field-input")) {
    field.toggleAttribute("disabled", true);
  }
}

/** A button on the approval card that opens one way of editing the call. */
function modeButton(mode: "fields" | "json", label: string): HTMLButtonElement {
  return textButton(
    `approval-mode approval-mode--${mode}`,
    `approval-mode approval-mode-${mode}`,
    label,
  );
}

/** Show an approval card's refusal and put the cursor where it is fixed. */
function refuse(error: HTMLElement, message: string, control: HTMLElement): false {
  error.textContent = message;
  error.hidden = false;
  control.focus();
  return false;
}

/** The editable-arguments region of an approval card. */
interface Editor {
  readonly root: HTMLElement;
  /** Send what was edited; false when it cannot be read, and the card stays open. */
  readonly commit: () => boolean;
  /** Draw the list, and the fields if any, under another `display`; absent with no list. */
  readonly redraw?: (display: PayloadDisplay) => void;
}

/**
 * The arguments as the host's formatter draws them, under a View raw control, or `null` when
 * it is not asked or declines. In the tool card's own region, so that its styles apply.
 */
function drawByHost(
  { toolName, args }: ApprovalRequest,
  original: string,
  format: ToolPayloadFormatter | undefined,
  strings: UiStrings,
): HTMLElement | null {
  if (format === undefined || toolName === undefined || original === "{}") {
    return null;
  }
  const body = document.createElement("div");
  body.className = "tool-call-args";
  body.setAttribute("part", "tool-card-args");
  // A copy, so that a formatter which changes it does not change the call.
  const copy: NonNullable<typeof args> = JSON.parse(original);
  const payload = { kind: "arguments" as const, toolName, args: copy, asked: true as const };
  if (!drawHostPayload(body, format, payload, escapeUnseen)) {
    return null;
  }
  // No class: a display of its own would keep it on screen when a mode hides it.
  const root = document.createElement("div");
  root.append(rawPayloadToggle(body, escapeUnseen(original), strings), body);
  return root;
}

/** Which of `among` has focus, or `undefined`. */
function focusedOf<T extends Element>(among: Iterable<T>): T | undefined {
  return [...among].find((node) => (node.getRootNode() as ShadowRoot).activeElement === node);
}

/** Put focus on the card, never a button, when a redraw took what held it. */
function holdFocus(root: HTMLElement): void {
  (root.parentElement as HTMLElement).focus({ preventScroll: true });
}

/** The row of `key` in a field form, whatever characters the key holds. */
function fieldRow(form: ApprovalFields, key: string | undefined): HTMLElement | undefined {
  return [...form.root.querySelectorAll<HTMLElement>(".approval-field")].find(
    (row) => row.dataset["key"] === key,
  );
}

/**
 * Put what `build` returns where `shown` is, with the caret or focus in the same
 * argument's field. A field that is gone leaves focus on the card.
 */
function replaceFields(
  root: HTMLElement,
  shown: ApprovalFields,
  build: () => ApprovalFields,
): ApprovalFields {
  const held = focusedOf(shown.root.querySelectorAll<HTMLInputElement>(".approval-field-input"));
  const key = held?.closest<HTMLElement>(".approval-field")?.dataset["key"];
  // Null on a control with no caret, and undefined on a select.
  const start = held?.selectionStart;
  const end = held?.selectionEnd;
  const direction = held?.selectionDirection;
  // Built only now: a control it takes over loses focus as it moves.
  const next = build();
  shown.root.replaceWith(next.root);
  if (held === undefined) {
    return next;
  }
  const control = fieldRow(next, key)?.querySelector<HTMLInputElement>(".approval-field-input");
  if (control === null || control === undefined) {
    holdFocus(root);
    return next;
  }
  control.focus({ preventScroll: true });
  if (typeof start === "number" && typeof control.selectionStart === "number") {
    control.setSelectionRange(start, end as number, direction as "none");
  }
  return next;
}

/**
 * The editable-arguments region, or `null` when this card does not offer one.
 *
 * The arguments read as a labelled list, nested values opened and numbers and
 * empty values exact, and Edit as JSON opens the JSON field. With an argument
 * projection (`options.display.arguments`) and a flat call, Edit opens a field per
 * argument too. With nothing to list (no argument, or every one hidden) the JSON
 * field shows at once. The list and the fields' labels spell out characters a person cannot
 * see; the fields and the JSON field hold the real text, which is what an edit sends.
 *
 * Under a list or fields that leave a hidden argument out, a line says how many, which also
 * describes `approve`, with a View raw control that shows the call as Approve would send it. The
 * JSON field leaves nothing out, so the line goes when it opens.
 *
 * The host's formatter may draw the call in the list's place, never an editing control.
 *
 * A redraw under another projection keeps what the person typed: the JSON field is
 * not touched, and an edited field moves under its new label. A field now hidden is
 * dropped, edit and all, and its argument goes back as it came.
 *
 * Arguments past {@link MAX_EDITABLE_DEPTH} get neither way of editing, and a JSON field shown
 * at once is read-only.
 */
function buildEditor(
  request: ApprovalRequest,
  options: ApprovalOptions & FormattedCard,
  strings: UiStrings,
  approve: HTMLButtonElement,
): Editor | null {
  const { onEdit, display } = options;
  const args = request.args;
  if (onEdit === undefined || args === undefined) {
    return null;
  }
  const original = writeJson(args, 2);
  const tooDeep = isDeeper(args, MAX_EDITABLE_DEPTH);
  const root = document.createElement("div");
  root.className = "approval-edit";
  root.setAttribute("part", "approval-edit");

  const field = document.createElement("textarea");
  field.className = "approval-args";
  field.setAttribute("part", "approval-args");
  field.setAttribute("aria-label", strings.approvalEditArgs);
  field.rows = Math.min(10, original.split("\n").length);
  field.value = original;
  field.readOnly = tooDeep;

  const error = document.createElement("div");
  error.className = "approval-error";
  error.setAttribute("part", "approval-error");
  // A live region: it appears in response to pressing Approve, and a message
  // that only exists visually leaves a screen-reader user with a button that
  // silently did nothing.
  error.setAttribute("role", "alert");
  error.hidden = true;

  const commitJson = (): boolean => {
    if (field.value === original) {
      return true;
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(field.value);
    } catch {
      return refuse(error, strings.approvalArgsInvalid, field);
    }
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      return refuse(error, strings.approvalArgsNotAnObject, field);
    }
    if (isDeeper(parsed, MAX_EDITABLE_DEPTH)) {
      return refuse(error, strings.approvalArgsInvalid, field);
    }
    error.hidden = true;
    onEdit(parsed as Record<string, unknown>);
    return true;
  };

  const tally = { notShown: 0 };
  const drawList = (shown: PayloadDisplay | undefined): HTMLElement | null => {
    const asked: PayloadDisplay = { ...shown, nested: "expand", exact: true };
    tally.notShown = 0;
    return renderReadablePayload(args, strings, asked, escapeUnseen, tally);
  };
  // The rows rather than their containers, which opening a mode hides.
  const markup = (shown: HTMLElement, fields: ApprovalFields | null): string =>
    (hostDrawn === null ? shown.innerHTML : "") + (fields?.root.innerHTML ?? "");
  const hostDrawn = drawByHost(request, original, options.formatPayload, strings);
  const first = hostDrawn ?? drawList(display);
  if (first === null || first.childElementCount === 0) {
    root.append(field, error);
    return { root, commit: commitJson };
  }

  let list = first;
  const modes = document.createElement("div");
  modes.className = "approval-modes";
  modes.setAttribute("part", "approval-modes");
  const editJson = modeButton("json", strings.approvalEditJson);
  modes.append(editJson);
  field.hidden = true;
  const editFields = modeButton("fields", strings.approvalEditFields);

  // Approving from the list sends the call as proposed; a mode, once opened, stays.
  let commit = (): boolean => true;
  // The fields once open, which are then what the person reads.
  const openForm = (): ApprovalFields | null => (commit === commitFields ? form : null);

  // In the tool card's own region, so that its styles apply; on the card only while it shows.
  const exact = document.createElement("pre");
  exact.className = "tool-call-args";
  exact.setAttribute("part", "tool-card-args");
  markPayload(exact, false);
  let row: HTMLElement | null = null;
  const rawControl = (): HTMLButtonElement | null => row?.querySelector("button") ?? null;
  const viewingRaw = (): boolean => rawControl()?.getAttribute("aria-pressed") === "true";
  // Before the card changes what the raw text stands in for, or puts the cursor in it.
  const closeRaw = (): void => {
    if (viewingRaw()) {
      rawControl()?.click();
    }
  };
  const showRaw = (raw: boolean): void => {
    const open = openForm();
    const read = open?.root ?? list;
    read.hidden = raw;
    if (raw) {
      exact.textContent = escapeUnseen(open === null ? original : writeJson(open.now(), 2));
      read.after(exact);
    } else {
      exact.remove();
    }
  };
  /** Say how many arguments what is on the card leaves out, under it. */
  const sayNotShown = (): void => {
    row?.remove();
    row = null;
    const open = openForm();
    const listed = hostDrawn === null ? tally.notShown : 0;
    const notShown = open?.notShown ?? listed;
    if (field.hidden && notShown > 0) {
      row = notShownRow(rawToggle(strings, "approval-raw-toggle", showRaw), notShown, strings);
      (open?.root ?? list).after(row);
    }
    describeByNotShown(approve, root);
  };
  const open = (shown: HTMLElement, focus: () => void, next: () => boolean): void => {
    closeRaw();
    list.hidden = true;
    modes.hidden = true;
    shown.hidden = false;
    commit = next;
    sayNotShown();
    focus();
  };
  editJson.addEventListener("click", () => open(field, () => field.focus(), commitJson));
  root.append(list, ...(tooDeep ? [] : [modes]), field, error);

  let form: ApprovalFields | null = null;
  const offerFields = (next: ApprovalFields | null): void => {
    form?.root.remove();
    form = next;
    if (next === null) {
      editFields.remove();
      return;
    }
    next.root.hidden = true;
    // Only when absent: moving the button would take focus from it.
    if (editFields.parentElement === null) {
      modes.prepend(editFields);
    }
    modes.after(next.root);
  };
  const commitFields = (): boolean => {
    const read = (form as ApprovalFields).read();
    if ("invalid" in read) {
      closeRaw();
      return refuse(
        error,
        fillUiString(strings.approvalFieldInvalid, { field: read.invalid }),
        read.control,
      );
    }
    error.hidden = true;
    if (JSON.stringify(read.args) !== JSON.stringify(args)) {
      onEdit(read.args);
    }
    return true;
  };
  editFields.addEventListener("click", () => {
    const offered = form as ApprovalFields;
    open(offered.root, offered.focus, commitFields);
  });
  // A hidden argument gets no field, so a form can be built over a call that is too deep.
  const fieldsFor = (displays: ArgumentDisplays | undefined): ApprovalFields | null =>
    tooDeep ? null : buildApprovalFields(args, displays, strings);
  offerFields(fieldsFor(display?.arguments));
  sayNotShown();
  let drawn = markup(list, form);

  /** Move what was typed in the open form `shown` into one built under `displays`. */
  const redrawOpenFields = (shown: ApprovalFields, displays: PayloadDisplay): void => {
    const next = replaceFields(
      root,
      shown,
      () => buildApprovalFields(args, displays.arguments, strings, shown) as ApprovalFields,
    );
    form = next;
    if (!error.hidden) {
      const read = next.read();
      if ("invalid" in read) {
        error.textContent = fillUiString(strings.approvalFieldInvalid, { field: read.invalid });
      } else {
        error.hidden = true;
      }
    }
  };
  const redrawRead = (next: PayloadDisplay): void => {
    // Only the built-in list reads a projection, so what the host drew stays. Arguments that
    // listed once list again, if only as an empty list.
    const nextList = hostDrawn ?? (drawList(next) as HTMLElement);
    const fresh = fieldsFor(next.arguments);
    const nextDrawn = markup(nextList, fresh);
    if (nextDrawn === drawn) {
      return;
    }
    drawn = nextDrawn;
    if (nextList !== list) {
      nextList.hidden = list.hidden;
      list.replaceWith(nextList);
      list = nextList;
    }
    // The JSON field holds the real arguments, which no projection changes.
    if (!field.hidden) {
      return;
    }
    if (form !== null && !form.root.hidden) {
      // With no form to build, the open one stays: it holds what the person typed.
      if (fresh !== null) {
        redrawOpenFields(form, next);
      }
      return;
    }
    const held = focusedOf(modes.children);
    offerFields(fresh);
    if (nextList.childElementCount === 0) {
      nextList.hidden = true;
      modes.hidden = true;
      field.hidden = false;
      commit = commitJson;
    }
    if (held !== undefined && (modes.hidden || !held.isConnected)) {
      holdFocus(root);
    }
  };
  const redraw = (next: PayloadDisplay): void => {
    const toggle = rawControl();
    const raw = viewingRaw();
    const focused = focusedOf(toggle === null ? [] : [toggle]) !== undefined;
    closeRaw();
    redrawRead(next);
    sayNotShown();
    if (raw) {
      rawControl()?.click();
    }
    if (focused) {
      (rawControl() ?? (root.parentElement as HTMLElement)).focus({ preventScroll: true });
    }
  };
  return { root, commit: () => commit(), redraw };
}
