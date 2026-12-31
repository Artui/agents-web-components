import {
  ATTACHMENT_EVENT,
  DEFAULT_ATTACHMENT_MAX_BYTES,
  PASTE_ATTACH_CHARS,
} from "../../constants.js";
import type { AttachmentsDetail } from "../../core/events/attachments_detail.js";
import { type UploadHandler, uploadAttachment } from "../../core/upload_attachment.js";
import { whenReady } from "../../core/when_ready.js";
import { AttachmentTray } from "./attachment_tray.js";
import type { ComposerAttachmentsHost } from "./composer_attachments.js";

/**
 * The upload tray `<ag-ui-chat>` loads once a connect finds uploads configured:
 * the one module its chunk starts from, so the tray, the built-in multipart
 * handler and the drop and paste routes into it arrive together. It mounts the
 * tray, reveals the paperclip, and wires the shell under `signal`. The caller
 * has checked that `handler` or `url` is set. `changed` redraws what the owner
 * shows, and returns how many files are not yet uploaded.
 */
export function uploadTray(
  host: ComposerAttachmentsHost,
  handler: UploadHandler | null,
  url: string | null,
  signal: AbortSignal,
  changed: () => number,
): AttachmentTray {
  const element = host.element;
  const accept = element.getAttribute("data-attachment-accept") ?? "";
  // Bound to the local: the hook can only fire from a tray that exists.
  const tray: AttachmentTray = new AttachmentTray({
    upload: handler ?? defaultUploadHandler(host, url as string),
    maxBytes: maxBytes(element),
    accept,
    strings: host.strings(),
    // The tray's change hook, surfaced to the host as an event. A host
    // driving its own composer could otherwise not tell a settled upload from
    // one still in flight, which is the state sendMessage() has to be called
    // with knowledge of.
    onChange: () => dispatch(element, tray, changed()),
  });
  // Ahead of the line that speaks of the files in it.
  host.slot.prepend(tray.element);
  host.fileInput.accept = accept;
  host.button.hidden = false;
  enableDragAndDrop(host.chat, tray, signal);
  enablePaste(host.chat, element, tray, signal);
  return tray;
}

/** The built-in multipart upload handler for `data-attachments-url`. */
function defaultUploadHandler(host: ComposerAttachmentsHost, url: string): UploadHandler {
  // Forward the tray's abort signal so removing a chip (or tearing the
  // element down) cancels the XHR.
  return (file, onProgress, signal) =>
    whenReady(host.headersFor(url), (headers) =>
      uploadAttachment(file, {
        url,
        headers,
        ...host.credentialsOption(),
        onProgress,
        signal,
      }),
    );
}

/** The client-side upload size cap from `data-attachment-max-bytes`. */
function maxBytes(element: HTMLElement): number {
  const attr = element.getAttribute("data-attachment-max-bytes");
  if (attr === null) {
    return DEFAULT_ATTACHMENT_MAX_BYTES;
  }
  const parsed = Number.parseInt(attr, 10);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : DEFAULT_ATTACHMENT_MAX_BYTES;
}

/** Accept files dropped anywhere on the chat shell into the tray. */
function enableDragAndDrop(chat: HTMLElement, tray: AttachmentTray, signal: AbortSignal): void {
  chat.addEventListener(
    "dragover",
    (event) => {
      event.preventDefault();
      chat.classList.add("chat--dragover");
    },
    { signal },
  );
  chat.addEventListener(
    "dragleave",
    () => {
      chat.classList.remove("chat--dragover");
    },
    { signal },
  );
  chat.addEventListener(
    "drop",
    (event) => {
      event.preventDefault();
      chat.classList.remove("chat--dragover");
      const files = event.dataTransfer?.files;
      if (files !== undefined) {
        for (const file of Array.from(files)) {
          tray.add(file);
        }
      }
    },
    { signal },
  );
}

/**
 * Turn a very long text paste into an attachment instead of a wall of text.
 *
 * A composer capped at `40vh` is not where forty thousand characters go: the
 * user cannot read what they pasted, cannot edit around it, and sends one
 * enormous turn. As a file it stays whole, the model still receives it, and
 * the box is left for the question about it.
 *
 * Only where the host has configured uploads -- and structurally so, rather
 * than by a check here: the paste listener is wired inside the attachment
 * setup, so with no tray there is no listener at all and an ordinary paste is
 * untouched. Quietly dropping a paste for being long would be far worse than
 * an awkward composer. The tray is passed rather than read off the field for
 * the same reason its `onChange` hook is: it can only be called from one that
 * exists, so taking it as an argument removes a null check no caller can
 * reach.
 *
 * Nothing is lost by removing the chip: the text is still on the clipboard,
 * so pasting again brings it back. That is why this needs no undo of its own.
 */
function pasteLongTextAsFile(
  element: HTMLElement,
  tray: AttachmentTray,
  event: ClipboardEvent,
  clipboard: DataTransfer,
): void {
  const threshold = pasteAttachThreshold(element);
  const text = clipboard.getData("text/plain");
  if (threshold === null || text.length < threshold) {
    return;
  }
  event.preventDefault();
  tray.add(new File([text], `pasted-${pasteStamp()}.txt`, { type: "text/plain" }));
}

/**
 * How long a pasted string has to be before it becomes a file, or `null` to
 * leave every paste in the composer.
 *
 * One attribute with three answers rather than three attributes: absent is
 * the default, `off` refuses, and a number states the threshold. A value that
 * is neither says so, because a typo silently meaning "off" is the failure
 * this whole release keeps finding.
 */
function pasteAttachThreshold(element: HTMLElement): number | null {
  const raw = element.getAttribute("data-paste-attach");
  if (raw === null) {
    return PASTE_ATTACH_CHARS;
  }
  if (raw === "off") {
    return null;
  }
  const stated = Number.parseInt(raw, 10);
  if (Number.isNaN(stated) || stated <= 0) {
    console.warn(
      `<ag-ui-chat>: data-paste-attach="${raw}" is neither "off" nor a positive ` +
        `number of characters, so the default of ${PASTE_ATTACH_CHARS} is used.`,
    );
    return PASTE_ATTACH_CHARS;
  }
  return stated;
}

/**
 * Accept files pasted into the composer.
 *
 * The whole tray already exists behind this: a paste is one more way to hand
 * it a `File`, alongside the picker and a drop.
 *
 * Two rules keep it from stealing a paste that was never about files.
 * `clipboardData.files` is empty for text, so ordinary pasting is untouched.
 * And the default is only prevented when the clipboard carries **no text**:
 * copying a rich selection that happens to contain an image puts both on the
 * clipboard, and swallowing the words someone meant to paste in order to
 * attach a picture they did not is the worse of the two failures.
 */
function enablePaste(
  chat: HTMLElement,
  element: HTMLElement,
  tray: AttachmentTray,
  signal: AbortSignal,
): void {
  chat.addEventListener(
    "paste",
    (event: ClipboardEvent) => {
      // Nullish rather than a null check: the property is typed as nullable,
      // and an engine that fires a plain Event for a paste leaves it absent
      // instead, which is not the same value and is the same situation.
      const clipboard = event.clipboardData ?? null;
      if (clipboard === null) {
        return;
      }
      const files = Array.from(clipboard.files);
      if (files.length === 0) {
        pasteLongTextAsFile(element, tray, event, clipboard);
        return;
      }
      if (clipboard.getData("text/plain") === "") {
        event.preventDefault();
      }
      for (const file of files) {
        tray.add(named(file));
      }
    },
    { signal },
  );
}

/** Tell the host what the tray now holds — see {@link ATTACHMENT_EVENT}. */
function dispatch(element: HTMLElement, tray: AttachmentTray, pending: number): void {
  element.dispatchEvent(
    new CustomEvent<AttachmentsDetail>(ATTACHMENT_EVENT, {
      detail: { attachments: tray.readyRefs(), pending },
      bubbles: true,
      composed: true,
    }),
  );
}

/**
 * The moment of a paste, as a string a filename can carry.
 *
 * ISO 8601 with its colons and the decimal point replaced, because both are
 * reserved in a filename on at least one platform a download lands on. Shared
 * by the two paste paths, so a pasted image and a long text pasted as a file
 * are named the same way.
 */
function pasteStamp(): string {
  return new Date().toISOString().replace(/[:.]/g, "-");
}

/**
 * A pasted file, guaranteed to have a name.
 *
 * A file dropped or picked always carries one; a pasted one need not. Some
 * engines hand over a blob with an empty name, which travels all the way to
 * the upload as an empty `filename` and lands on the server as a file nobody
 * can identify -- while the chip in the tray shows an empty label. A file that
 * already has a name keeps it, including the generic one Chrome gives a pasted
 * screenshot: it is at least what the file is, and the chip shows the size
 * beside it.
 */
function named(file: File): File {
  if (file.name !== "") {
    return file;
  }
  // The subtype is the extension for every clipboard image type worth naming.
  // A type with no slash in it falls back to the whole string, and an absent
  // one leaves a bare stamp rather than a name ending in a dot.
  const subtype = file.type.split("/")[1] ?? file.type;
  const stamp = pasteStamp();
  return new File([file], subtype === "" ? `pasted-${stamp}` : `pasted-${stamp}.${subtype}`, {
    type: file.type,
  });
}
