/** How long the object URL outlives the click: Safari reads it after the click returns. */
const REVOKE_AFTER_MS = 60_000;

/**
 * Save `base64` to the user's disk as `name`.
 *
 * The bytes are the model's, so the blob is typed as opaque: no browser shows
 * `application/octet-stream` as a page, which an object URL would run on the
 * host's own origin. The link is never in the document, so no router or click
 * handler of the host's sees it, and it cannot be opened in a tab by hand.
 */
export function saveModelFile(base64: string, name: string): void {
  const bytes = Uint8Array.from(atob(base64), (character) => character.charCodeAt(0));
  const url = URL.createObjectURL(new Blob([bytes], { type: "application/octet-stream" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), REVOKE_AFTER_MS);
}
