/** How long the browser has to take the file before its address goes. */
const TAKEN_MS = 60_000;

/** Have the browser save `text` as a file. A sandboxed frame may block it, and the page is not told. */
export function saveFile(name: string, type: string, text: string): void {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([text], { type: `${type};charset=utf-8` }));
  link.download = name;
  // Not in the document, where a router that listens for clicks on links would take it.
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), TAKEN_MS);
}
