import { fillUiString } from "../ui/fill_ui_string.js";
import type { Transcript } from "../ui/transcript/transcript.js";
import type { UiStrings } from "../ui/ui_strings.js";

/** One connector a run left out for want of the viewer's credential, as the event names it. */
interface Unconnected {
  readonly id: string;
  readonly name: string;
  readonly host: string;
  readonly editable: boolean;
  readonly sharedCredential: boolean;
}

/** What the rows need from the chat that draws them. */
export interface ConnectRowHost {
  /** The transcript, whose open answer group a row lands in. */
  readonly transcript: Transcript;
  /** The message list, searched for the rows a sign-in clears. */
  readonly messages: HTMLElement;
  /** The resolved string table. */
  readonly strings: () => UiStrings;
  /** Whether the chat has a connectors panel to open: without one a row draws its text alone. */
  readonly canConnect: () => boolean;
  /** Connect pressed on the row of connector `id`. */
  readonly connect: (id: string) => void;
}

/**
 * The rows `ag_ui.connectors_need_connect` draws in the transcript: one per
 * connector, where the event arrives, each saying the connector's tools were
 * left out of this answer, with Connect when the viewer can connect it.
 *
 * Found by the transcript's own DOM rather than a set of ids, so a row is
 * drawn once per run's answer: a later run whose event names the connector
 * again draws it again beside its own text, and a new or reopened thread
 * starts with none, since the event is never stored with the thread and
 * history replays no CUSTOM.
 */
export class ConnectRow {
  readonly #host: ConnectRowHost;

  constructor(host: ConnectRowHost) {
    this.#host = host;
  }

  /** Draw a row for each connector in the event's `value` that has none yet. */
  draw(value: unknown): void {
    const listed = (value as { connectors?: unknown } | null)?.connectors;
    if (!Array.isArray(listed)) {
      return;
    }
    const answer = this.#host.transcript.ensureGroup();
    let drew = false;
    for (const entry of listed) {
      const connector = unconnected(entry);
      if (connector === null || this.#rows(answer, connector.id).length > 0) {
        continue;
      }
      answer.appendChild(this.#row(connector));
      drew = true;
    }
    if (drew) {
      this.#host.transcript.updateEmptyState();
      this.#host.transcript.follow();
    }
  }

  /** Remove every run's row of connector `id`, which signed in or was changed. */
  clear(id: string): void {
    for (const row of this.#rows(this.#host.messages, id)) {
      row.remove();
    }
  }

  #rows(scope: HTMLElement, id: string): HTMLElement[] {
    return [...scope.querySelectorAll<HTMLElement>('[part~="connector-connect"]')].filter(
      (row) => row.dataset["connectorId"] === id,
    );
  }

  #row(connector: Unconnected): HTMLElement {
    const strings = this.#host.strings();
    const row = document.createElement("div");
    row.className = "connect-row";
    row.setAttribute("part", "connector-connect");
    row.setAttribute("role", "status");
    row.dataset["connectorId"] = connector.id;
    const text = document.createElement("span");
    text.className = "connect-row-text";
    row.append(text);
    // A team's shared credential is connected by an editor, so a viewer who is not one has nothing to press.
    if (connector.sharedCredential && !connector.editable) {
      text.textContent = fillUiString(strings.connectorNeedsEditor, { name: connector.name });
      return row;
    }
    text.textContent = fillUiString(strings.connectorNeedsConnect, {
      name: connector.name,
      host: connector.host,
    });
    if (this.#host.canConnect()) {
      const connect = document.createElement("button");
      connect.type = "button";
      connect.className = "connect-row-button";
      connect.setAttribute("part", "connector-connect-button");
      connect.textContent = strings.connectorConnect;
      connect.addEventListener("click", () => this.#host.connect(connector.id));
      row.append(connect);
    }
    return row;
  }
}

/** An entry of the event, or `null` when it lacks a string id, name or host. */
function unconnected(entry: unknown): Unconnected | null {
  const raw = (entry ?? {}) as Record<string, unknown>;
  const { id, name, host } = raw;
  if (typeof id !== "string" || typeof name !== "string" || typeof host !== "string") {
    return null;
  }
  return {
    id,
    name,
    host,
    editable: raw["editable"] === true,
    sharedCredential: raw["sharedCredential"] === true,
  };
}
