import type { AlwaysAllowOutcome } from "../../connectors/types.js";
import { fillUiString } from "../fill_ui_string.js";
import { renderConnectorProvenance } from "../progress/connector_provenance.js";
import { type PayloadDisplay, renderReadablePayload } from "../progress/readable_payload.js";
import { DEFAULT_UI_STRINGS, type UiStrings } from "../ui_strings.js";
import { buildApprovalFields } from "./approval_fields.js";
import { escapeControls } from "./escape_controls.js";
import { focusWhenFree } from "./focus_when_free.js";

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
  const button = document.createElement("button");
  button.type = "button";
  button.className = `approval-btn approval-btn--${modifier}`;
  button.setAttribute("part", `approval-button approval-${modifier}`);
  button.textContent = label;
  return button;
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
   * drawn without one, nor for a connector whose `editable` is `false`, whose
   * card says instead that each of its calls asks.
   * Approving with the box ticked calls `save` with the connector's id, and the
   * card resolves at once rather than waiting on it: a write that is refused or
   * fails shows a line in the box's place, never holds or loses the approval.
   */
  alwaysAllow?: {
    readonly tool: string;
    readonly save: (connectorId: string) => Promise<AlwaysAllowOutcome>;
  };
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
 * buttons disabled and `data-resolved` set.
 *
 * Focus stays with whatever on the page holds it. When nothing does, the card
 * itself takes it, never a button, so no key pressed as it is drawn answers it.
 * The card announces nothing and never scrolls itself into view: `<ag-ui-chat>`
 * does both, and a host calling this alone does its own.
 */
export function requestApproval(
  host: Node & ParentNode,
  request: ApprovalRequest,
  options: ApprovalOptions = {},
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
    body.textContent = request.message ?? strings.approvalPrompt;

    const provenance = renderConnectorProvenance(options.metadata, strings);
    const always = buildAlwaysAllow(provenance, options, strings);
    const asks = readOnlyConnector(provenance, options) ? asksLine(strings) : null;
    const editor = buildEditor(request, options, strings);

    const actions = document.createElement("div");
    actions.className = "approval-actions";
    actions.setAttribute("part", "approval-actions");

    const deny = actionButton("deny", strings.deny);
    const approve = actionButton("approve", strings.approve);

    let settled = false;
    const close = (approved: boolean): void => {
      if (settled) {
        return;
      }
      settled = true;
      for (const control of [deny, approve]) {
        // A disabled control holds focus until the next frame, so a card drawn
        // before then would take focus to be held and leave it there.
        control.blur();
        control.disabled = true;
      }
      card.setAttribute("data-resolved", approved ? "approved" : "denied");
      resolve(approved);
      always?.settle(approved);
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
    if (options.signal?.aborted === true) {
      // The run was cancelled before the card could ask; record the denial.
      close(false);
      return;
    }
    focusWhenFree(card);
  });
}

/**
 * The Always allow box, or `null` without a connector line, an `alwaysAllow`
 * option, or with a connector the caller may not edit. `settle` runs the write
 * when the call is approved with the box ticked, and disables the box.
 */
function buildAlwaysAllow(
  provenance: HTMLElement | null,
  options: ApprovalOptions,
  strings: UiStrings,
): { root: HTMLElement; settle: (approved: boolean) => void } | null {
  const { alwaysAllow } = options;
  if (provenance === null || alwaysAllow === undefined || readOnlyConnector(provenance, options)) {
    return null;
  }
  const id = provenance.dataset["connectorId"] as string;
  const root = document.createElement("label");
  root.className = "approval-always";
  root.setAttribute("part", "approval-always");
  const box = document.createElement("input");
  box.type = "checkbox";
  const text = document.createElement("span");
  text.textContent = fillUiString(strings.approvalAlwaysAllow, { tool: alwaysAllow.tool });
  root.append(box, text);

  const failed = fillUiString(strings.approvalAlwaysAllowFailed, { tool: alwaysAllow.tool });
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
      outcome.kind === "forbidden" ? (outcome.rule ?? strings.connectorAlwaysForbidden) : failed;
    root.replaceWith(note);
  };
  const settle = (approved: boolean): void => {
    box.blur();
    box.disabled = true;
    if (approved && box.checked) {
      // Through a promise, so a save that throws before it starts fails like one that rejects.
      void new Promise<AlwaysAllowOutcome>((done) => done(alwaysAllow.save(id))).then(show, () =>
        show({ kind: "failed" }),
      );
    }
  };
  return { root, settle };
}

/**
 * Whether the card names a connector the caller may not edit (`editable: false`,
 * a conforming server): its stored always-allow is never honoured for the
 * caller, so the card offers none. An older server's connector, with no
 * `editable`, keeps the box.
 */
function readOnlyConnector(provenance: HTMLElement | null, options: ApprovalOptions): boolean {
  const connector = (options.metadata as { connector?: { editable?: unknown } } | undefined)
    ?.connector;
  return provenance !== null && connector?.editable === false;
}

/** The line in a read-only connector's card where the Always allow box would be. */
function asksLine(strings: UiStrings): HTMLElement {
  const line = document.createElement("div");
  line.className = "approval-always-asks";
  line.setAttribute("part", "approval-always-asks");
  line.textContent = strings.approvalSharedAsks;
  return line;
}

/** A button on the approval card that opens one way of editing the call. */
function modeButton(mode: "fields" | "json", label: string): HTMLButtonElement {
  const button = document.createElement("button");
  button.type = "button";
  button.className = `approval-mode approval-mode--${mode}`;
  button.textContent = label;
  return button;
}

/** Show an approval card's refusal and put the cursor where it is fixed. */
function refuse(error: HTMLElement, message: string, control: HTMLElement): false {
  error.textContent = message;
  error.hidden = false;
  control.focus();
  return false;
}

/**
 * The editable-arguments region, or `null` when this card does not offer one.
 *
 * The arguments read as a labelled list, nested values opened and numbers and
 * empty values exact, and Edit as JSON opens the JSON field. With an argument
 * projection (`options.display.arguments`) and a flat call, Edit opens a field per
 * argument too. With nothing to list (no argument, or every one hidden) the JSON
 * field shows at once. The list spells out control characters; the fields and the
 * JSON field hold the real text, which is what an edit sends.
 */
function buildEditor(
  request: ApprovalRequest,
  options: ApprovalOptions,
  strings: UiStrings,
): { root: HTMLElement; commit: () => boolean } | null {
  const { onEdit, display } = options;
  const args = request.args;
  if (onEdit === undefined || args === undefined) {
    return null;
  }
  const original = JSON.stringify(args, null, 2);
  const root = document.createElement("div");
  root.className = "approval-edit";
  root.setAttribute("part", "approval-edit");

  const field = document.createElement("textarea");
  field.className = "approval-args";
  field.setAttribute("part", "approval-args");
  field.setAttribute("aria-label", strings.approvalEditArgs);
  field.rows = Math.min(10, original.split("\n").length);
  field.value = original;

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
    error.hidden = true;
    onEdit(parsed as Record<string, unknown>);
    return true;
  };

  const asked: PayloadDisplay = { ...display, nested: "expand", exact: true };
  const list = renderReadablePayload(args, strings, asked, escapeControls);
  const form = buildApprovalFields(args, display?.arguments, strings);
  if (list === null || list.childElementCount === 0) {
    root.append(field, error);
    return { root, commit: commitJson };
  }

  const modes = document.createElement("div");
  modes.className = "approval-modes";
  modes.setAttribute("part", "approval-modes");
  const editJson = modeButton("json", strings.approvalEditJson);
  editJson.setAttribute("part", "approval-mode approval-mode-json");
  modes.append(editJson);
  field.hidden = true;

  // Approving from the list sends the call as proposed; a mode, once opened, stays.
  let commit = (): boolean => true;
  const open = (shown: HTMLElement, focus: () => void, next: () => boolean): void => {
    list.hidden = true;
    modes.hidden = true;
    shown.hidden = false;
    commit = next;
    focus();
  };
  editJson.addEventListener("click", () => open(field, () => field.focus(), commitJson));
  root.append(list, modes, field, error);

  if (form !== null) {
    const editFields = modeButton("fields", strings.approvalEditFields);
    editFields.setAttribute("part", "approval-mode approval-mode-fields");
    form.root.hidden = true;
    editFields.addEventListener("click", () =>
      open(form.root, form.focus, () => {
        const read = form.read();
        if ("invalid" in read) {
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
      }),
    );
    modes.prepend(editFields);
    modes.after(form.root);
  }
  return { root, commit: () => commit() };
}
