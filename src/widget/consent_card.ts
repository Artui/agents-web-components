import { fillUiString } from "../ui/fill_ui_string.js";
import { escapeUnseen } from "../ui/interrupts/escape_unseen.js";
import type { AskedArguments } from "../ui/interrupts/fill_asked_arguments.js";
import { fillAskedArguments } from "../ui/interrupts/fill_asked_arguments.js";
import { notShownRow } from "../ui/interrupts/not_shown_row.js";
import { describeByNotShown } from "../ui/progress/describe_by_not_shown.js";
import type { WidgetConsent, WidgetStrings } from "./types.js";
import { asQuestion, button, part } from "./utils.js";

/**
 * The question before an action that writes: the server's prompt, or a plain
 * one, then the tool and every argument it would be called with.
 *
 * The prompt and the arguments may hold a value the person who saved the widget
 * chose, so each control, invisible or direction-changing character is spelled
 * out in them. The arguments are a labelled list with every level opened, unless the
 * host's formatter draws them; the exact JSON is under View raw. A line beside it says
 * how many arguments the list leaves out.
 * The card takes focus itself, not its Agree button: a key still held down from
 * the click must not answer it.
 */
export function consentCard(
  consent: WidgetConsent,
  strings: WidgetStrings,
  answer: (agreed: boolean) => void,
  drawn: Pick<AskedArguments, "source" | "display" | "format"> = {},
): HTMLElement {
  const card = part("div", "consent");
  const [prompt, tool, args] = [
    part("p", "consent-prompt"),
    part("p", "consent-tool"),
    part("div", "consent-arguments"),
  ];
  for (const each of [prompt, tool, args]) {
    each.id = each.className;
  }
  asQuestion(card, prompt.id, `${tool.id} ${args.id}`);
  prompt.textContent =
    consent.prompt === null ? strings.consentPrompt : escapeUnseen(consent.prompt);
  tool.textContent = fillUiString(strings.consentTool, { tool: escapeUnseen(consent.tool) });
  const tally = { notShown: 0 };
  const raw = fillAskedArguments(
    args,
    strings,
    { ...drawn, toolName: consent.tool, args: consent.arguments, rawPart: "consent-raw-toggle" },
    tally,
  );

  const buttons = document.createElement("div");
  buttons.className = "consent-buttons";
  const decline = button("consent-decline");
  decline.textContent = strings.consentDecline;
  decline.addEventListener("click", () => answer(false));
  const agree = button("consent-agree");
  agree.textContent = strings.consentAgree;
  agree.addEventListener("click", () => answer(true));
  buttons.append(decline, agree);

  const above = raw === null ? [] : [notShownRow(raw, tally.notShown, strings)];
  card.append(prompt, tool, ...above, args, buttons);
  describeByNotShown(agree, card);
  return card;
}
