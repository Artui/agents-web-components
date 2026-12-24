import type { UiStrings } from "../ui_strings.js";
import { suggestionPrompts } from "./suggestion_prompts.js";

/**
 * Draw follow-up prompts as chips that send themselves when clicked.
 *
 * Returns `null` when nothing survives, which is the registry's signal to draw
 * nothing rather than an empty row -- the same contract the chart renderer uses
 * for a spec it cannot draw.
 *
 * Buttons rather than links or list items: each one performs an action in the
 * page, and the thing it sends is the label, so the accessible name is the
 * prompt itself and needs no `aria-label` restating it.
 */
export function renderSuggestionChips(
  content: unknown,
  strings: UiStrings,
  onPick: (prompt: string) => void,
): HTMLElement | null {
  const prompts = suggestionPrompts(content);
  if (prompts === null) {
    return null;
  }
  const row = document.createElement("div");
  row.className = "suggestions";
  row.setAttribute("part", "suggestions");
  // A group, labelled: without it a screen reader meets a row of unrelated
  // buttons with no hint that they are the assistant's offer rather than the
  // page's own controls.
  row.setAttribute("role", "group");
  row.setAttribute("aria-label", strings.suggestions);
  for (const prompt of prompts) {
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = "suggestion-chip";
    chip.setAttribute("part", "suggestion-chip");
    chip.textContent = prompt;
    chip.addEventListener("click", () => onPick(prompt));
    row.appendChild(chip);
  }
  return row;
}
