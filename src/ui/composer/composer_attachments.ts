import type { AttachmentRef } from "../../core/attachment.js";
import { LazyFeature } from "../../core/lazy_feature.js";
import type { UploadHandler } from "../../core/upload_attachment.js";
import type { MaybeAsync } from "../../core/when_ready.js";
import type { UiStrings } from "../ui_strings.js";
import type { AttachmentTray } from "./attachment_tray.js";
import type { uploadTray as UploadTray } from "./upload_tray.js";

/** What the composer's attachments need from the element that owns them. */
export interface ComposerAttachmentsHost {
  /** The custom element: its upload attributes, and where the event is dispatched. */
  readonly element: HTMLElement;
  /** The chat shell, which a file can be dropped or pasted anywhere on. */
  readonly chat: HTMLElement;
  /** Where the tray mounts, above the composer. */
  readonly slot: HTMLElement;
  /** The hidden multi-file input the paperclip opens. */
  readonly fileInput: HTMLInputElement;
  /** The paperclip, revealed once uploads are possible. */
  readonly button: HTMLButtonElement;
  /** The resolved string table. */
  readonly strings: () => UiStrings;
  /** The host's `uploadHandler`, read when the tray is wired. */
  readonly uploadHandler: () => UploadHandler | null;
  /** The `data-attachments-url` route, or `null` when unset or undeclared. */
  readonly surfaceUrl: () => string | null;
  /** The headers a request to `url` carries. */
  readonly headersFor: (url: string) => MaybeAsync<Record<string, string>>;
  /** The cookie policy every request carries, when one is configured. */
  readonly credentialsOption: () => { credentials?: RequestCredentials };
}

/**
 * Files handed to the composer: the tray they upload through, and the four
 * ways into it -- the picker, a drop, a paste, and a host's `attachFile`.
 *
 * The tray and those routes are their own chunk, loaded once a connect finds
 * uploads configured; a file a host hands over before it lands waits here.
 *
 * Owned one-to-one by an `<ag-ui-chat>`, and holding no state outside the
 * instance.
 */
export class ComposerAttachments {
  readonly #host: ComposerAttachmentsHost;
  readonly #chunk = new LazyFeature<typeof UploadTray>(
    async () => (await import("./upload_tray.js")).uploadTray,
  );
  /** Upload tray; created once a connect finds uploads configured and its chunk lands. */
  #tray: AttachmentTray | null = null;
  /** Whether the last connect found uploads configured. */
  #configured = false;
  /** Files handed to {@link attach} while the tray's chunk loads, in order. */
  #waiting: File[] = [];
  /** Bumped by every wire and dispose, so a tray that lands late mounts only for its own connect. */
  #generation = 0;

  constructor(host: ComposerAttachmentsHost) {
    this.#host = host;
  }

  /**
   * Enable the composer's file-upload tray when uploads are possible — either a
   * custom `uploadHandler` is set or `data-attachments-url` provides the
   * built-in multipart endpoint: load the tray, which reveals the paperclip and
   * wires drag-and-drop and paste. With neither, the affordance stays hidden
   * and the chat degrades to text-only.
   *
   * Called on every connect, so it starts by taking down the tray the last
   * connection mounted: that one was disposed when the element left, and the
   * attributes that decide whether there is a tray at all may have changed
   * since. The shell outlives a connection, so its listeners go under `signal`.
   */
  wire(signal: AbortSignal): void {
    this.#tray?.element.remove();
    this.#tray = null;
    this.#waiting = [];
    this.#generation += 1;
    this.#host.button.hidden = true;
    const url = this.#host.surfaceUrl();
    const handler = this.#host.uploadHandler();
    this.#configured = handler !== null || url !== null;
    if (this.#configured) {
      this.#mount(handler, url, signal);
    }
  }

  /** Take the tray down for a disconnect: its uploads stop, and a chunk still loading mounts nothing. */
  dispose(): void {
    this.#generation += 1;
    this.#waiting = [];
    this.#tray?.dispose();
  }

  /** The queueing behind `AgUiChat.attachFile`, whose doc is the contract. */
  attach(file: File): boolean {
    if (!this.#configured) {
      return false;
    }
    if (this.#tray === null) {
      this.#waiting.push(file);
    } else {
      this.#tray.add(file);
    }
    return true;
  }

  /** Queue every file from the picker into the tray, then reset the input. */
  onFilesPicked(): void {
    const input = this.#host.fileInput;
    const files = input.files;
    if (files !== null) {
      for (const file of Array.from(files)) {
        this.#tray?.add(file);
      }
    }
    // Reset so re-picking the same file fires `change` again.
    input.value = "";
  }

  /** The settled uploads, as the next message carries them. */
  readyRefs(): readonly AttachmentRef[] {
    return this.#tray?.readyRefs() ?? [];
  }

  /** How many files are not yet uploaded, counting those waiting for the tray. */
  pendingCount(): number {
    return this.#waiting.length + (this.#tray?.pendingCount() ?? 0);
  }

  /** Drop the settled chips once a message carries them. */
  clearReady(): void {
    this.#tray?.clearReady();
  }

  /** Empty the tray, and forget any file still waiting for it. */
  clear(): void {
    this.#waiting = [];
    this.#tray?.clear();
  }

  /**
   * Load the tray and mount it, unless a later wire or a dispose
   * came first; then the files handed over meanwhile go in. A load that fails
   * warns, and the next connect tries again.
   */
  #mount(handler: UploadHandler | null, url: string | null, signal: AbortSignal): void {
    const generation = this.#generation;
    this.#chunk.get().then(
      (uploadTray) => {
        if (generation !== this.#generation) {
          return;
        }
        const tray = uploadTray(this.#host, handler, url, signal);
        this.#tray = tray;
        const waiting = this.#waiting;
        this.#waiting = [];
        for (const file of waiting) {
          tray.add(file);
        }
      },
      (error: unknown) => {
        console.warn("<ag-ui-chat>: loading the upload tray failed", error);
      },
    );
  }
}
