import { fillUiString } from "../ui/fill_ui_string.js";
import { escapeControls } from "../ui/interrupts/escape_controls.js";
import { escapeUnits } from "../ui/interrupts/escape_units.js";
import type { AskedArguments } from "../ui/interrupts/fill_asked_arguments.js";
import { fillAskedArguments } from "../ui/interrupts/fill_asked_arguments.js";
import type { WidgetConsent, WidgetStrings } from "./types.js";

/**
 * The question before an action that writes: the server's prompt, or a plain
 * one, then the tool and every argument it would be called with.
 *
 * The prompt and the arguments may hold a value the person who saved the widget
 * chose, so each control, invisible or direction-changing character is spelled
 * out in them. The arguments are a labelled list, which counts what is nested
 * past its depth limits, unless the host's formatter draws them; only the exact JSON under View raw is never cut short.
 * The card takes focus itself, not its Agree button: a key still held down from
 * the click must not answer it.
 */
export function consentCard(
  consent: WidgetConsent,
  strings: WidgetStrings,
  answer: (agreed: boolean) => void,
  drawn: Pick<AskedArguments, "source" | "display" | "format"> = {},
): HTMLElement {
  const card = document.createElement("div");
  card.className = "consent";
  card.setAttribute("part", "consent");
  card.setAttribute("role", "group");
  card.setAttribute("aria-labelledby", "consent-prompt");
  card.setAttribute("aria-describedby", "consent-tool consent-arguments");
  card.tabIndex = -1;

  const prompt = document.createElement("p");
  prompt.id = "consent-prompt";
  prompt.className = "consent-prompt";
  prompt.setAttribute("part", "consent-prompt");
  prompt.textContent = consent.prompt === null ? strings.consentPrompt : visible(consent.prompt);

  const tool = document.createElement("p");
  tool.id = "consent-tool";
  tool.className = "consent-tool";
  tool.setAttribute("part", "consent-tool");
  tool.textContent = fillUiString(strings.consentTool, { tool: visible(consent.tool) });

  const args = document.createElement("div");
  args.id = "consent-arguments";
  args.className = "consent-arguments";
  args.setAttribute("part", "consent-arguments");
  const raw = fillAskedArguments(args, strings, {
    ...drawn,
    toolName: consent.tool,
    args: consent.arguments,
    rawPart: "consent-raw-toggle",
    written: visible,
  });

  const buttons = document.createElement("div");
  buttons.className = "consent-buttons";
  const decline = document.createElement("button");
  decline.type = "button";
  decline.className = "frame-button";
  decline.setAttribute("part", "consent-decline");
  decline.textContent = strings.consentDecline;
  decline.addEventListener("click", () => answer(false));
  const agree = document.createElement("button");
  agree.type = "button";
  agree.className = "frame-button agree";
  agree.setAttribute("part", "consent-agree");
  agree.textContent = strings.consentAgree;
  agree.addEventListener("click", () => answer(true));
  buttons.append(decline, agree);

  card.append(prompt, tool, ...(raw === null ? [] : [raw]), args, buttons);
  return card;
}

/** `text` with each control, invisible character and line separator as its JSON escape. */
function visible(text: string): string {
  return escapeControls(text).replace(
    /[\p{Cf}\p{Default_Ignorable_Code_Point}\u2028\u2029]/gu,
    escapeUnits,
  );
}
