import { ICON_FILE, ICON_FILE_IMAGE, ICON_FILE_PDF, ICON_FILE_TEXT } from "../../constants.js";

/**
 * A coarse type mark for a chip — image, PDF, text document, or generic file —
 * as inline SVG markup rather than a character, so it matches the composer's
 * SVG buttons in weight and takes the glyph size and `currentColor`, which
 * emoji do not.
 *
 * The MIME string only selects among author-written constants and is never
 * interpolated into one, so the result is safe to assign as markup.
 */
export function iconFor(mime: string): string {
  if (mime.startsWith("image/")) {
    return ICON_FILE_IMAGE;
  }
  if (mime === "application/pdf") {
    return ICON_FILE_PDF;
  }
  if (mime.startsWith("text/")) {
    return ICON_FILE_TEXT;
  }
  return ICON_FILE;
}
