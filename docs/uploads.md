# File uploads

Set **`data-attachments-url`** (the server's upload endpoint) to let the user attach files
to a message. A button, drag-and-drop, and **paste** appear on the composer; each picked file uploads
out-of-band (multipart, with the element's `headers`) and shows a chip in a pending tray —
`uploading` (with a progress bar) → `ready`, or `error`. On send, the ready files'
**refs** ride on the user bubble as read-only chips and the agent reads their contents
server-side via the `read_attachment` tool. The wire stays vanilla AG-UI: only lightweight refs
(`{ id, name, mime, size }`) travel, never the bytes, in the user message's `metadata` under
`attachments` — the one place on a message `@ag-ui/client` 1.0 does not strip an unknown key from.
A server reads them from there; an older one reads only the top-level key 1.0
removes, so against it the agent is never told a file was attached.

## Files that are not sent

A file leaves the tray when a message carries it or the user removes it, and stays there otherwise:
when its upload failed, when it is still uploading, and through a new chat, another thread, a retry
or a move of the element, as the text in the composer does. The tray is emptied when `user-key`
changes from one user to another or to none, and by a connect that finds no uploads configured. A
first `user-key` on an anonymous chat keeps the files.

The files of a message the composer let go of come back to the tray if no run starts for it: an
`ag-ui-submit` listener stopped it, or there is no `endpoint` to send it to. A tray of many files is
at most 30% of the panel's height, and scrolls: `::part(attachment-tray)` takes another `max-height`.

A file that failed offers **Retry** and **Remove**. One that is refused offers only Remove, since the
same file cannot pass: it is over `data-attachment-max-bytes`, not in `data-attachment-accept`, or
the server answered `400`, `410`, `413`, `415` or `422`. Any other failure, a custom `uploadHandler`'s
included, can be retried. Style a failed file through `::part(attachment-chip-error)`, and its reason
through `::part(attachment-chip-size-error)`.

One line under the tray (`::part(attachment-note)`) says why a file is not being sent, and goes away
when it is no longer true. It is announced to a screen reader when a file or a press of Send brings it
up. A run that starts with a file already in the tray brings it up without a word.

| When | The line |
| --- | --- |
| The chat is busy, or waits for the user, and the tray holds a file that is uploaded or on its way | `filesWaitForRun` |
| Send with no text, and no file has finished uploading | `filesStillUploading` |
| Send with no text, and no file in the tray uploaded | `filesNotUploaded` |

A message written while the chat is busy waits without files: only its text is queued. A message
sent while a file was still uploading has a note under it that says so (`attachmentsStillUploading`).
[Their words](i18n.md) can be changed.

`sendMessage()` does not read the tray: what you pass is what is sent, and it returns `false` while
the chat is busy, so the files you passed stay with you. A turn of yours can still wait in the row,
when the server answers that its thread already has a run. If that wait is ended, by Stop, a press on
the message, New chat or a thread switch, the turn's files come to the tray, each once, also where
`attachFile()` had put one there already. With no uploads configured there is no tray, and they are
dropped.

## Pasting

A paste carrying files puts them on the tray, the same way the picker and a drop
do — a screenshot straight from the clipboard, or a file copied in the file
manager.

Two rules keep it from stealing a paste that was never about files. Text pastes
carry no files at all, so ordinary pasting is untouched. And the default is
prevented **only when the clipboard carries no text**: copying a rich selection
that happens to contain an image puts both on the clipboard, and swallowing the
words someone meant to paste in order to attach a picture they did not is the
worse of the two failures.

A pasted blob that arrives with no filename — some engines hand one over that
way — is given one, rather than reaching the server as an empty `filename` and
showing in the tray as a chip with no label.

```html
<ag-ui-chat
  endpoint="/agent/"
  data-attachments-url="/agent/attachments/"
  data-attachment-accept="image/*,application/pdf,text/plain"
  data-attachment-max-bytes="10485760"
></ag-ui-chat>
```

Client-side `accept` / size checks are an instant-feedback nicety — **the server is
authoritative**. Refs persist on the message, so a restored conversation re-renders its chips.
Without the attribute the affordance stays hidden and the chat is text-only.

The built-in handler sends the element's `headers` / `getHeaders` with every upload, and honours
`credentials="include"` — with the caveat that it is an `XMLHttpRequest` (for real progress
events), whose cookie switch is two-state: `include` turns it on, every other value leaves it off.
See [Authenticating requests](authentication.md#authenticating-requests).

**Swapping the upload transport.** The built-in multipart `POST` is just the default
`uploadHandler`. Set your own to use a different transport — a resumable
[`tus-js-client`](https://github.com/tus/tus-js-client) adapter, direct-to-S3 multipart, etc.
— without touching the tray, the chips, or the AG-UI wire (refs are transport-agnostic). The
handler is `(file, onProgress) => Promise<AttachmentRef>`; when set, the affordance appears
even with no `data-attachments-url`, and your handler owns its own endpoint and headers:

```js
import { Upload } from "tus-js-client";

chat.uploadHandler = (file, onProgress) =>
  new Promise((resolve, reject) => {
    const up = new Upload(file, {
      endpoint: "/tus/",
      headers: chat.headers,
      onProgress: (sent, total) => onProgress(sent / total),
      onError: reject,
      onSuccess: () =>
        resolve({ id: up.url.split("/").pop(), name: file.name, mime: file.type, size: file.size }),
    });
    up.start();
  });
```

The server side is the matching half: the agent reads bytes by ref id, so point the
`read_attachment` store at wherever your transport persisted them (the server's
`AttachmentStore` is the seam). The refs themselves never change shape.
