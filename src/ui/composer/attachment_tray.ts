import { ATTACHMENT_STATUS, ICON_CLOSE, ICON_RETRY } from "../../constants.js";
import type { AttachmentRef } from "../../core/attachment.js";
import type { UploadHandler } from "../../core/upload_attachment.js";
import { UploadRefused } from "../../core/upload_refused.js";
import { commaTokens } from "../../core/utils.js";
import { fillUiString } from "../fill_ui_string.js";
import { nameState } from "../name_state.js";
import { formatBytes } from "../transcript/format_bytes.js";
import { iconFor } from "../transcript/icon_for.js";
import { DEFAULT_UI_STRINGS, type UiStrings } from "../ui_strings.js";

/** Status of a pending tray chip. */
type AttachmentStatus = (typeof ATTACHMENT_STATUS)[keyof typeof ATTACHMENT_STATUS];

/** Config the host ({@link AgUiChat}) hands the tray. */
export interface AttachmentTrayConfig {
  /** Upload one file, reporting `0..1` progress; resolves to a durable ref. */
  readonly upload: UploadHandler;
  /** Client-side size cap in bytes (`0` = no cap). The server stays authoritative. */
  readonly maxBytes: number;
  /** Client-side accept list (`<input accept>` syntax; `""` = any). */
  readonly accept: string;
  /** Fired when the set of attachments changes (add / settle / remove / retry). */
  readonly onChange?: () => void;
  /** Localized strings; defaults to the English {@link DEFAULT_UI_STRINGS}. */
  readonly strings?: UiStrings;
}

/** What a chip names of its file, picked here or uploaded before. */
interface TrayFile {
  readonly name: string;
  readonly mime: string;
  readonly size: number;
}

/** One pending file in the tray, from pick to ready/error. */
interface TrayItem {
  readonly shown: TrayFile;
  /** The bar's fill, kept across renders so that its width moves instead of being drawn anew. */
  readonly fill: HTMLDivElement;
  status: AttachmentStatus;
  ref: AttachmentRef | null;
  error: string;
  /** The picked file, while it still has to be uploaded or could be. */
  file: File | null;
  /** Upload again, for a failure that can pass; `null` for a file that is refused. */
  retry: (() => void) | null;
  /** Aborts the in-flight upload when the chip is removed / the tray cleared. */
  controller: AbortController | null;
}

/**
 * The composer's pending-attachments tray: a chip per picked file with a
 * progress bar while it uploads, settling to a ready chip holding the durable
 * ref or an error chip, with retry unless the file is refused. A stateful view like {@link ThreadDrawer}:
 * the host appends {@link element}, calls {@link add} on pick or drop, reads
 * {@link readyRefs} on send, and clears it.
 *
 * Client-side size and type guards reject a bad file into an error chip without
 * uploading, for instant feedback, but the server stays the authority.
 */
export class AttachmentTray {
  /** The tray root; append above the input row. Hidden while empty. */
  readonly element: HTMLDivElement;

  readonly #config: AttachmentTrayConfig;
  readonly #strings: UiStrings;
  #items: TrayItem[] = [];

  constructor(config: AttachmentTrayConfig) {
    this.#config = config;
    this.#strings = config.strings ?? DEFAULT_UI_STRINGS;
    this.element = document.createElement("div");
    this.element.className = "attachment-tray";
    this.element.setAttribute("part", "attachment-tray");
    this.element.hidden = true;
  }

  /** Queue a file: reject oversize/disallowed into an error chip, else upload. */
  add(file: File): void {
    const item = trayItem({ name: file.name, mime: file.type, size: file.size });
    item.file = file;
    this.#items.push(item);
    const rejection = this.#reject(file);
    if (rejection !== null) {
      item.status = ATTACHMENT_STATUS.ERROR;
      item.error = rejection;
      this.#render();
      this.#config.onChange?.();
      return;
    }
    this.#render();
    this.#config.onChange?.();
    // A listener can take the element down, whose next tray gets the file instead.
    if (this.#items.includes(item)) {
      this.#upload(item, file);
    }
  }

  /** Hold a file that is uploaded already, unless a chip does: one of a turn that was not sent. */
  restore(ref: AttachmentRef): void {
    if (this.#items.some((held) => held.ref?.id === ref.id)) {
      return;
    }
    const item = trayItem(ref);
    item.status = ATTACHMENT_STATUS.READY;
    item.ref = ref;
    this.#items.push(item);
    this.#render();
    this.#config.onChange?.();
  }

  /** The durable refs of every chip that finished uploading. */
  readyRefs(): readonly AttachmentRef[] {
    const refs: AttachmentRef[] = [];
    for (const item of this.#items) {
      if (item.ref !== null) {
        refs.push(item.ref);
      }
    }
    return refs;
  }

  /** Whether any chip is still uploading (a send would drop nothing if false). */
  hasPending(): boolean {
    return this.#items.some((item) => item.status === ATTACHMENT_STATUS.UPLOADING);
  }

  /** How many chips are still uploading — the count a send-time notice names. */
  pendingCount(): number {
    return this.#items.filter((item) => item.status === ATTACHMENT_STATUS.UPLOADING).length;
  }

  /** How many chips hold a file that did not upload, refused ones included. */
  failedCount(): number {
    return this.#items.filter((item) => item.status === ATTACHMENT_STATUS.ERROR).length;
  }

  /** The files that are not uploaded: on their way, failed or refused. */
  unsettled(): readonly File[] {
    return this.#items.flatMap(({ file }) => file ?? []);
  }

  /** Whether the tray holds no chips. */
  isEmpty(): boolean {
    return this.#items.length === 0;
  }

  /** Drop the ready chips once a message carries them, leaving what it did not carry. */
  clearReady(): void {
    this.#items = this.#items.filter((item) => item.status !== ATTACHMENT_STATUS.READY);
    this.#render();
  }

  /** Drop every chip, aborting any in-flight upload. */
  clear(): void {
    const held = !this.isEmpty();
    this.dispose();
    this.#render();
    if (held) {
      this.report();
    }
  }

  /** Fire `onChange` for what the tray holds now. */
  report(): void {
    this.#config.onChange?.();
  }

  /**
   * Let go of every file, aborting its upload, without touching the rendered chips: the
   * teardown path when the host element is removed mid-upload, so a cancelled
   * transfer doesn't orphan a server-side file.
   */
  dispose(): void {
    for (const item of this.#items.splice(0)) {
      item.controller?.abort();
    }
  }

  /** The size/type rejection reason for a file, or `null` when accepted. */
  #reject(file: File): string | null {
    if (this.#config.maxBytes > 0 && file.size > this.#config.maxBytes) {
      return fillUiString(this.#strings.tooLarge, { size: formatBytes(this.#config.maxBytes) });
    }
    if (!accepts(this.#config.accept, file)) {
      return this.#strings.fileTypeNotAllowed;
    }
    return null;
  }

  #upload(item: TrayItem, file: File): void {
    item.status = ATTACHMENT_STATUS.UPLOADING;
    item.fill.style.width = "0%";
    item.error = "";
    const controller = new AbortController();
    item.controller = controller;
    this.#render();
    this.#config
      .upload(
        file,
        (fraction) => {
          item.fill.style.width = `${Math.round(fraction * 100)}%`;
        },
        controller.signal,
      )
      .then((ref) => {
        item.status = ATTACHMENT_STATUS.READY;
        item.ref = ref;
        item.file = null;
      })
      .catch((error: unknown) => {
        item.status = ATTACHMENT_STATUS.ERROR;
        item.error = error instanceof Error ? error.message : this.#strings.uploadFailed;
        item.retry =
          error instanceof UploadRefused
            ? null
            : () => {
                this.#upload(item, file);
                this.#config.onChange?.();
              };
      })
      .finally(() => {
        item.controller = null;
        // Not for a file let go of meanwhile, whose abort is what ended it.
        if (this.#items.includes(item)) {
          this.#render();
          this.#config.onChange?.();
        }
      });
  }

  #remove(item: TrayItem): void {
    // Abort an in-flight upload so removing its chip doesn't orphan the file.
    item.controller?.abort();
    this.#items = this.#items.filter((other) => other !== item);
    this.#render();
    this.#config.onChange?.();
  }

  #render(): void {
    this.element.replaceChildren();
    this.element.hidden = this.#items.length === 0;
    for (const item of this.#items) {
      this.element.appendChild(this.#renderChip(item));
    }
  }

  #renderChip(item: TrayItem): HTMLDivElement {
    const chip = document.createElement("div");
    chip.className = `attachment-chip attachment-chip--${item.status}`;
    chip.setAttribute("part", "attachment-chip");
    const failed = item.status === ATTACHMENT_STATUS.ERROR;
    nameState(chip, "attachment-chip-error", failed);

    const icon = document.createElement("span");
    icon.className = "attachment-chip-icon";
    icon.setAttribute("part", "attachment-chip-icon");
    // Author-written glyph markup, selected by MIME family — see iconFor.
    icon.innerHTML = iconFor(item.shown.mime);
    icon.setAttribute("aria-hidden", "true");

    const name = document.createElement("span");
    name.className = "attachment-chip-name";
    name.setAttribute("part", "attachment-chip-name");
    name.textContent = item.shown.name;
    name.title = item.shown.name;

    const meta = document.createElement("span");
    meta.className = "attachment-chip-size";
    meta.setAttribute("part", "attachment-chip-size");
    nameState(meta, "attachment-chip-size-error", failed);
    meta.textContent =
      item.status === ATTACHMENT_STATUS.ERROR ? item.error : formatBytes(item.shown.size);

    chip.append(icon, name, meta);

    if (item.status === ATTACHMENT_STATUS.UPLOADING) {
      const bar = document.createElement("div");
      bar.className = "attachment-chip-bar";
      bar.setAttribute("part", "attachment-chip-bar");
      bar.appendChild(item.fill);
      chip.appendChild(bar);
    }

    if (item.status === ATTACHMENT_STATUS.ERROR && item.retry !== null) {
      const retry = document.createElement("button");
      retry.type = "button";
      retry.className = "attachment-chip-retry";
      retry.setAttribute("part", "attachment-chip-retry");
      retry.title = this.#strings.retry;
      retry.setAttribute("aria-label", this.#strings.retryUpload);
      retry.innerHTML = ICON_RETRY;
      retry.addEventListener("click", item.retry);
      chip.appendChild(retry);
    }

    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "attachment-chip-remove";
    remove.setAttribute("part", "attachment-chip-remove");
    remove.title = this.#strings.remove;
    remove.setAttribute("aria-label", this.#strings.removeAttachment);
    remove.innerHTML = ICON_CLOSE;
    remove.addEventListener("click", () => this.#remove(item));
    chip.appendChild(remove);

    return chip;
  }
}

/** An item for `shown`, uploading until it is said to be anything else. */
function trayItem(shown: TrayFile): TrayItem {
  const fill = document.createElement("div");
  fill.className = "attachment-chip-bar-fill";
  fill.setAttribute("part", "attachment-chip-bar-fill");
  return {
    shown,
    fill,
    status: ATTACHMENT_STATUS.UPLOADING,
    ref: null,
    error: "",
    file: null,
    retry: null,
    controller: null,
  };
}

/** Whether `file` matches an `<input accept>` list (`""` accepts anything). */
function accepts(accept: string, file: File): boolean {
  // Lower-cased after the shared split rather than before the filter: no
  // non-empty token lower-cases to an empty one, so the order cannot matter.
  const tokens = commaTokens(accept).map((token) => token.toLowerCase());
  if (tokens.length === 0) {
    return true;
  }
  const mime = file.type.toLowerCase();
  const name = file.name.toLowerCase();
  return tokens.some((token) => {
    if (token.startsWith(".")) {
      return name.endsWith(token);
    }
    if (token.endsWith("/*")) {
      return mime.startsWith(token.slice(0, -1));
    }
    return mime === token;
  });
}
