import { fillUiString } from "../fill_ui_string.js";
import { renderRunNotice } from "../progress/run_notice.js";
import { formatBytes } from "../transcript/format_bytes.js";
import { iconFor } from "../transcript/icon_for.js";
import type { UiStrings } from "../ui_strings.js";
import { modelFileData } from "./model_file_data.js";
import { saveModelFile } from "./save_model_file.js";

/**
 * The types drawn, with the extension each is saved under: raster images alone.
 * SVG is left out because it is a document that can carry script.
 */
const DRAWN: ReadonlyMap<string, string> = new Map([
  ["image/png", "png"],
  ["image/jpeg", "jpg"],
  ["image/jpg", "jpg"],
  ["image/gif", "gif"],
  ["image/webp", "webp"],
  ["image/avif", "avif"],
]);

/** The other types saved under an extension of their own; the rest are saved as `.bin`. */
const SAVED: ReadonlyMap<string, string> = new Map([
  ["image/svg+xml", "svg"],
  ["text/html", "html"],
  ["text/plain", "txt"],
  ["text/csv", "csv"],
  ["text/markdown", "md"],
  ["application/json", "json"],
  ["application/pdf", "pdf"],
  ["application/zip", "zip"],
  ["application/vnd.openxmlformats-officedocument.wordprocessingml.document", "docx"],
  ["application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "xlsx"],
  ["application/vnd.openxmlformats-officedocument.presentationml.presentation", "pptx"],
  ["audio/mpeg", "mp3"],
  ["audio/wav", "wav"],
  ["video/mp4", "mp4"],
]);

/**
 * Draw a file the model made: the picture when it is a raster image, and for
 * every file its name, size and a button that saves it.
 *
 * The content is the model's, which may have read hostile text. So a picture
 * goes through an `<img>`, which runs no script, from a URL rebuilt out of the
 * parts that were checked; nothing is linked, framed or opened; and the name is
 * this element's own, from the type. A picture the browser cannot decode goes,
 * leaving the row to save it from.
 */
export function renderModelFile(
  content: unknown,
  strings: Pick<
    UiStrings,
    "modelFileImage" | "modelFileDownload" | "modelFileDownloadLabel" | "modelFileUnreadable"
  >,
): HTMLElement {
  const file = modelFileData(content);
  if (file === null) {
    return renderRunNotice("\u{1F4CE}", strings.modelFileUnreadable, "model-file");
  }
  const type = file.mediaType ?? "";
  const drawn = DRAWN.get(type);
  const name = drawn === undefined ? `file.${SAVED.get(type) ?? "bin"}` : `image.${drawn}`;

  const wrapper = document.createElement("div");
  wrapper.className = "model-file";
  wrapper.setAttribute("part", "model-file");
  if (drawn !== undefined) {
    wrapper.append(picture(`data:${type};base64,${file.base64}`, strings.modelFileImage));
  }

  const row = document.createElement("div");
  row.className = "model-file-row";
  row.setAttribute("part", "model-file-row");
  const icon = document.createElement("span");
  icon.className = "model-file-icon";
  icon.innerHTML = iconFor(type);
  icon.setAttribute("aria-hidden", "true");
  const label = document.createElement("span");
  label.className = "model-file-name";
  label.setAttribute("part", "model-file-name");
  label.textContent = name;
  const size = document.createElement("span");
  size.className = "model-file-size";
  size.setAttribute("part", "model-file-size");
  size.textContent = formatBytes(file.size);
  // A file name and a number with its unit read left to right in any language.
  label.dir = "ltr";
  size.dir = "ltr";
  const save = document.createElement("button");
  save.type = "button";
  save.className = "model-file-download";
  save.setAttribute("part", "model-file-download");
  save.textContent = strings.modelFileDownload;
  save.setAttribute("aria-label", fillUiString(strings.modelFileDownloadLabel, { name }));
  save.addEventListener("click", () => saveModelFile(file.base64, name));
  row.append(icon, label, size, save);
  wrapper.append(row);
  return wrapper;
}

function picture(src: string, alt: string): HTMLImageElement {
  const image = document.createElement("img");
  image.className = "model-file-image";
  image.setAttribute("part", "model-file-image");
  image.alt = alt;
  // The sheet holds a square open until the size is known, so a transcript at
  // its foot stays there; a picture smaller than that is then not enlarged.
  image.addEventListener("load", () => {
    image.style.maxWidth = `min(100%, ${image.naturalWidth}px)`;
  });
  image.addEventListener("error", () => image.remove());
  image.src = src;
  return image;
}
