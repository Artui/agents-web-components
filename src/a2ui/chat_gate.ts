import type { A2uiHost } from "./a2ui_host.js";
import { ActionGate } from "./core/action_gate.js";

/** What the chat reflects of its `running` and `asking`: it has no event for either. */
const BUSY_ATTRIBUTES = ["data-running", "data-asking"];

/**
 * The gate of a chat's surfaces: closed while the chat runs, while it waits for
 * the person, and from a press until its run settles or its last surface leaves.
 *
 * It watches the chat only while a surface follows it. A chat that is no
 * element cannot be watched, so there only a press closes it.
 */
export class ChatGate extends ActionGate {
  readonly #chat: A2uiHost;
  readonly #element: Element | null;
  /** Made at the first subscribe: registering has to work where there is no DOM. */
  #observer: MutationObserver | null = null;
  #followers = 0;
  /** The press whose send holds the gate. */
  #sending: object | null = null;
  /** The control that had the focus when the gate closed, which disabled it. */
  #left: HTMLElement | null = null;

  constructor(chat: A2uiHost) {
    super();
    this.#chat = chat;
    this.#element = typeof Element !== "undefined" && chat instanceof Element ? chat : null;
  }

  override subscribe(listener: () => void): () => void {
    const leave = super.subscribe(listener);
    this.#followers += 1;
    if (this.#followers === 1 && this.#element !== null) {
      this.#observer ??= new MutationObserver(() => this.#read());
      this.#observer.observe(this.#element, { attributeFilter: BUSY_ATTRIBUTES });
    }
    this.#read();
    return () => {
      leave();
      this.#followers -= 1;
      if (this.#followers === 0) {
        this.#observer?.disconnect();
        // What was pressed is gone, and its send may never settle.
        this.#sending = null;
      }
    };
  }

  /** Send what a press asks for, closed until `send` settles, and return its answer. */
  async press(send: () => Promise<boolean>): Promise<boolean> {
    const press = {};
    this.#sending = press;
    this.#read();
    try {
      return await send();
    } finally {
      // An old press that settles late must not release a newer one.
      if (this.#sending === press) {
        this.#sending = null;
        this.#read();
      }
    }
  }

  #read(): void {
    const busy = this.#element !== null && Boolean(this.#chat.running || this.#chat.asking);
    const closed = this.#sending !== null || busy;
    if (closed === this.held) {
      return;
    }
    const root = this.#element?.shadowRoot;
    const focused = root?.activeElement;
    this.hold(closed);
    if (closed) {
      // The browser takes the focus off a control as it is disabled, and gives it to nothing.
      this.#left = focused?.matches(":disabled") ? (focused as HTMLElement) : null;
    } else if (document.activeElement === document.body) {
      this.#left?.focus({ preventScroll: true });
    }
  }
}
