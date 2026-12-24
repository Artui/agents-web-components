import type { AttachmentRef } from "../../core/attachment.js";
import { formatBytes } from "./format_bytes.js";
import { iconFor } from "./icon_for.js";

/**
 * Render the read-only attachment chips on a sent user message bubble and on
 * restored history — one chip per ref with a type icon, filename, and human
 * size. Static: no progress and no remove, both of which live in the composer
 * tray.
 */
export function renderAttachmentChips(refs: readonly AttachmentRef[]): HTMLDivElement {
  const list = document.createElement("div");
  list.className = "attachment-chips";
  list.setAttribute("part", "attachment-chips");
  for (const ref of refs) {
    list.appendChild(renderChip(ref));
  }
  return list;
}

function renderChip(ref: AttachmentRef): HTMLDivElement {
  const chip = document.createElement("div");
  chip.className = "attachment-chip attachment-chip--ready";
  chip.setAttribute("part", "attachment-chip");

  const icon = document.createElement("span");
  icon.className = "attachment-chip-icon";
  icon.setAttribute("part", "attachment-chip-icon");
  icon.innerHTML = iconFor(ref.mime);
  icon.setAttribute("aria-hidden", "true");

  const name = document.createElement("span");
  name.className = "attachment-chip-name";
  name.setAttribute("part", "attachment-chip-name");
  name.textContent = ref.name;
  name.title = ref.name;

  const size = document.createElement("span");
  size.className = "attachment-chip-size";
  size.setAttribute("part", "attachment-chip-size");
  size.textContent = formatBytes(ref.size);

  chip.append(icon, name, size);
  return chip;
}
