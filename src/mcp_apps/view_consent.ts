import { fillUiString } from "../ui/fill_ui_string.js";
import { escapeUnseen } from "../ui/interrupts/escape_unseen.js";
import { fillAskedArguments } from "../ui/interrupts/fill_asked_arguments.js";
import type { ToolPayloadFormatter, ToolPayloadSource } from "../ui/progress/tool_call_card.js";
import { textButton } from "../ui/shell/text_button.js";
import type { UiStrings } from "../ui/ui_strings.js";

/** The connector a view came from, as its consent card names it. */
type ConsentConnector = { readonly name: string; readonly host: string };

/**
 * What a live view asks the user to allow: a message sent as theirs, a tool
 * run (from a connector's view, one of that connector's tools, naming it), or,
 * from a connector's view, a link opened (an `http(s)` URL).
 */
export type McpAppConsentRequest =
  | { readonly method: "ui/message"; readonly text: string }
  | {
      readonly method: "ui/open-link";
      readonly url: string;
      readonly connector: ConsentConnector;
    }
  | {
      readonly method: "tools/call";
      readonly name: string;
      readonly arguments: Readonly<Record<string, unknown>>;
      readonly connector?: ConsentConnector;
    };

/** What asks the user, beside one view, whether it may act: see {@link viewConsent}. */
export interface McpAppViewConsent {
  /**
   * Resolves `true` once the user allows `request`, `false` once they decline or the view goes.
   * Rejects where no card can be drawn of it, as for arguments that hold themselves.
   */
  ask(request: McpAppConsentRequest): Promise<boolean>;
  /** Declines every request still waiting and removes its card, and still takes new ones. */
  reset(): void;
  /** Like {@link reset}, and declines every request after: the view is going. */
  dispose(): void;
}

type ToolRequest = Extract<McpAppConsentRequest, { method: "tools/call" }>;

interface Pending {
  readonly request: McpAppConsentRequest;
  readonly resolve: (allowed: boolean) => void;
  readonly reject: (error: unknown) => void;
}

function button(
  classes: string,
  part: string,
  label: string,
  onClick: () => void,
): HTMLButtonElement {
  const control = textButton(classes, part, label);
  control.addEventListener("click", onClick);
  return control;
}

function card(
  request: McpAppConsentRequest,
  strings: UiStrings,
  locale: string,
  format: ToolPayloadFormatter,
  answer: (allowed: boolean) => void,
): HTMLElement {
  const node = document.createElement("div");
  node.className = "confirm mcp-app-consent";
  node.setAttribute("part", "confirm mcp-app-consent");
  node.setAttribute("role", "group");
  node.setAttribute("aria-label", strings.confirmAction);
  node.dataset["mcpAppRequest"] = request.method;
  const body = document.createElement("div");
  body.className = "confirm-body";
  body.setAttribute("part", "confirm-body");
  const detail = document.createElement("div");
  detail.className = "confirm-args";
  detail.setAttribute("part", "confirm-args");
  const list = (call: ToolRequest, source: ToolPayloadSource): HTMLButtonElement | null =>
    fillAskedArguments(detail, strings, {
      toolName: call.name,
      args: call.arguments,
      source,
      rawPart: "confirm-raw-toggle",
      display: { locale },
      format,
    });
  let raw: HTMLButtonElement | null = null;
  if (request.method === "ui/message") {
    body.textContent = strings.mcpAppConfirmMessage;
    detail.textContent = escapeUnseen(request.text);
  } else if (request.method === "ui/open-link") {
    const { name, host } = request.connector;
    const linkHost = new URL(request.url).host;
    body.textContent = fillUiString(strings.connectorViewConfirmLink, {
      name: escapeUnseen(name),
      host,
      linkHost,
    });
    detail.textContent = escapeUnseen(request.url);
  } else if (request.connector !== undefined) {
    const { name, host } = request.connector;
    body.textContent = fillUiString(strings.connectorViewConfirmTool, {
      name: escapeUnseen(name),
      host,
      tool: escapeUnseen(request.name),
    });
    raw = list(request, { kind: "connector", name, host });
  } else {
    body.textContent = fillUiString(strings.mcpAppConfirmTool, {
      tool: escapeUnseen(request.name),
    });
    raw = list(request, { kind: "mcp-app" });
    detail.hidden = Object.keys(request.arguments).length === 0;
  }
  const actions = document.createElement("div");
  actions.className = "confirm-actions";
  actions.setAttribute("part", "confirm-actions");
  const cancel = button(
    "confirm-btn confirm-btn--cancel",
    "confirm-button confirm-cancel",
    strings.cancel,
    () => answer(false),
  );
  const confirm = button(
    "confirm-btn confirm-btn--confirm skill-editor-btn--primary",
    "confirm-button confirm-confirm",
    strings.confirm,
    () => answer(true),
  );
  actions.append(cancel, confirm);
  node.append(body, ...(raw === null ? [] : [raw]), detail, actions);
  return node;
}

/**
 * Asks the user, in a confirmation card appended to `stage` (the box that holds
 * the view's frame, so it shows inline and fullscreen alike), whether the view
 * may act. One card at a time, in the order the view asked; nothing is focused,
 * so a keystroke meant for the composer cannot answer it. A tool's arguments are
 * what the host's `format` draws, or a labelled list in `locale`, with View raw for
 * the exact call. Each character a person cannot see in what the view or its server wrote is
 * its escape on the card; what `request` sends is unchanged.
 */
export function viewConsent(
  stage: HTMLElement,
  strings: () => UiStrings,
  locale: () => string,
  format: ToolPayloadFormatter = () => null,
): McpAppViewConsent {
  const queue: Pending[] = [];
  let shown: HTMLElement | null = null;
  let disposed = false;

  const next = (): void => {
    for (let head = queue[0]; head !== undefined; head = queue[0]) {
      const { resolve, reject, request } = head;
      try {
        const node = card(request, strings(), locale(), format, (allowed) => {
          if (shown !== node) {
            return;
          }
          node.remove();
          shown = null;
          queue.shift();
          resolve(allowed);
          next();
        });
        shown = node;
        stage.append(node);
        return;
      } catch (error) {
        // Left in the queue it would hold back every request after it.
        queue.shift();
        reject(error);
      }
    }
  };

  const reset = (): void => {
    shown?.remove();
    shown = null;
    for (const pending of queue.splice(0)) {
      pending.resolve(false);
    }
  };

  return {
    ask(request) {
      return new Promise((resolve, reject) => {
        if (disposed) {
          resolve(false);
          return;
        }
        queue.push({ request, resolve, reject });
        if (shown === null) {
          next();
        }
      });
    },
    reset,
    dispose() {
      disposed = true;
      reset();
    },
  };
}
