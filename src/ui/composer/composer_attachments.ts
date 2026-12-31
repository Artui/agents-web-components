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
  /** Where the tray and its line mount, above the composer. */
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
  /** Whether anything is in flight, so that a turn sent now waits and takes no file with it. */
  readonly busy: () => boolean;
  /** Say one short thing to a screen reader. */
  readonly announce: (message: string) => void;
}

/**
 * Files handed to the composer: the tray they upload through, and the four
 * ways into it -- the picker, a drop, a paste, and a host's `attachFile`.
 *
 * The tray and those routes are their own chunk, loaded once a connect finds
 * uploads configured; a file a host hands over before it lands waits here.
 *
 * What the tray holds is part of the turn being written, as the text is: it stays
 * through a new chat, another thread and a move of the element, and goes with the
 * person ({@link clear}). One line under it says why a file in it is not being sent.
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
  /** Files to upload once the tray's chunk lands, in order. */
  #waiting: File[] = [];
  /** Uploaded files to lay in the tray once its chunk lands. */
  #kept: AttachmentRef[] = [];
  /** Whether the tray's chunk did not load, so that what waits for it does not upload. */
  #unloaded = false;
  /** Whether files were forgotten with no tray to tell the host, which the next one does. */
  #unreported = false;
  /** Whether what is going into the tray is the chat's own return of it, which is not said. */
  #quiet = false;
  /** Why the last press of Send, with no text, sent nothing; `null` once it is answered. */
  #refused: "uploading" | "failed" | null = null;
  /** The line under the tray. */
  readonly #note: HTMLDivElement = document.createElement("div");
  /** Bumped by every wire and dispose, so a tray that lands late mounts only for its own connect. */
  #generation = 0;

  constructor(host: ComposerAttachmentsHost) {
    this.#host = host;
    this.#note.className = "attachment-note";
    this.#note.setAttribute("part", "attachment-note");
    this.#note.hidden = true;
    host.slot.append(this.#note);
  }

  /**
   * Enable the composer's file-upload tray when uploads are possible — either a
   * custom `uploadHandler` is set or `data-attachments-url` provides the
   * built-in multipart endpoint: load the tray, which reveals the paperclip and
   * wires drag-and-drop and paste. With neither, the affordance stays hidden
   * and the chat degrades to text-only.
   *
   * Called on every connect: the attributes that decide whether there is a tray
   * at all may have changed since the last one. The shell outlives a connection,
   * so its listeners go under `signal`.
   */
  wire(signal: AbortSignal): void {
    this.#generation += 1;
    this.#unloaded = false;
    this.#host.button.hidden = true;
    const url = this.#host.surfaceUrl();
    const handler = this.#host.uploadHandler();
    this.#configured = handler !== null || url !== null;
    if (this.#configured) {
      this.#mount(handler, url, signal);
    } else {
      this.clear();
    }
  }

  /**
   * Take the tray down for a disconnect: its uploads stop, and a chunk still loading mounts
   * nothing. Its files wait for the tray of the next connect, which uploads again those that
   * were not done.
   */
  dispose(): void {
    this.#generation += 1;
    if (this.#tray !== null) {
      this.#kept.push(...this.#tray.readyRefs());
      // Ahead of any still to go in: these were handed over first.
      this.#waiting.unshift(...this.#tray.unsettled());
      this.#tray.dispose();
      this.#tray.element.remove();
      this.#tray = null;
    }
  }

  /** The queueing behind `AgUiChat.attachFile`, whose doc is the contract. */
  attach(file: File): boolean {
    if (!this.#configured) {
      return false;
    }
    if (this.#tray !== null) {
      this.#tray.add(file);
      return true;
    }
    this.#waiting.push(file);
    if (this.#unloaded) {
      this.refuse();
    } else {
      this.#changed();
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
    return this.#tray?.readyRefs() ?? this.#kept;
  }

  /** How many files are not yet uploaded, counting those still to go into the tray. */
  pendingCount(): number {
    return (this.#tray?.pendingCount() ?? 0) + (this.#unloaded ? 0 : this.#waiting.length);
  }

  /** Drop the settled chips once a message carries them. */
  clearReady(): void {
    this.#kept = [];
    this.#tray?.clearReady();
  }

  /**
   * Put the files of a turn that was not sent back in the tray, each once. With no uploads
   * there is no tray to show them, so they are dropped rather than sent unseen. `quiet` when
   * the chat returns them itself, so that the line they bring up is not announced.
   */
  putBack(refs: readonly AttachmentRef[], quiet = false): void {
    if (!this.#configured) {
      return;
    }
    this.#quiet = quiet;
    for (const ref of refs) {
      if (this.#tray !== null) {
        this.#tray.restore(ref);
      } else if (!this.#kept.some(({ id }) => id === ref.id)) {
        this.#kept.push(ref);
      }
    }
    this.#quiet = false;
  }

  /** Forget every file, for the next person, who did not choose them. */
  clear(): void {
    // Files wait outside the tray only while there is none to report that they went.
    this.#unreported ||= this.#waiting.length + this.#kept.length > 0;
    this.#waiting = [];
    this.#kept = [];
    this.#tray?.clear();
    this.sync();
  }

  /**
   * Answer a press of Send that has no text and sends nothing, by the line that says why. With
   * no file in the tray there is nothing to say: an empty composer sends nothing.
   */
  refuse(): void {
    this.#refused = this.#blocked();
    const line = this.sync();
    if (line !== null) {
      this.#host.announce(line);
    }
  }

  /** Take down the answer to a press, since the person is typing: text can be sent alone. */
  typed(): void {
    this.#refused = null;
    this.sync();
  }

  /**
   * Draw the line under the tray for what is true now, and return it: `null` when every file in
   * the tray goes with the next message, or nobody has asked why one does not.
   */
  sync(): string | null {
    const blocked = this.#blocked();
    if (this.#refused !== blocked) {
      this.#refused = null;
    }
    const line = this.#line();
    this.#note.textContent = line;
    this.#note.hidden = line === null;
    return line;
  }

  #line(): string | null {
    const strings = this.#host.strings();
    if (this.#host.busy() && this.readyRefs().length + this.pendingCount() > 0) {
      return strings.filesWaitForRun;
    }
    switch (this.#refused) {
      case "uploading":
        return strings.filesStillUploading;
      case "failed":
        return strings.filesNotUploaded;
      default:
        return null;
    }
  }

  /** What keeps the tray's files from being sent on their own, if anything does. */
  #blocked(): "uploading" | "failed" | null {
    if (this.readyRefs().length > 0) {
      return null;
    }
    if (this.pendingCount() > 0) {
      return "uploading";
    }
    return (this.#tray?.failedCount() ?? this.#waiting.length) > 0 ? "failed" : null;
  }

  /** Redraw the line once the files changed, and say it when that is what brought it up. */
  #changed(): void {
    const before = this.#note.textContent;
    const line = this.sync();
    if (!this.#quiet && line !== null && line !== before) {
      this.#host.announce(line);
    }
  }

  /**
   * Load the tray and mount it, unless a later wire or a dispose
   * came first; then the files handed over meanwhile go in. A load that fails
   * warns, and says that those files did not upload; the next connect tries again.
   */
  #mount(handler: UploadHandler | null, url: string | null, signal: AbortSignal): void {
    const generation = this.#generation;
    this.#chunk.get().then(
      (uploadTray) => {
        if (generation !== this.#generation) {
          return;
        }
        const tray = uploadTray(this.#host, handler, url, signal, () => {
          this.#changed();
          return this.pendingCount();
        });
        this.#tray = tray;
        this.putBack(this.#kept.splice(0));
        // One at a time, so that the rest still counts as pending in what the host is told.
        // A listener told of one can take the element down, which ends this tray's filling.
        while (generation === this.#generation && this.#waiting.length > 0) {
          tray.add(this.#waiting.shift() as File);
        }
        if (this.#unreported) {
          this.#unreported = false;
          tray.report();
        }
      },
      (error: unknown) => {
        console.warn("<ag-ui-chat>: loading the upload tray failed", error);
        if (generation === this.#generation) {
          this.#unloaded = true;
          this.refuse();
        }
      },
    );
  }
}
