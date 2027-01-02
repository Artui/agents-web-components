import { prettifyToolName } from "../ui/progress/prettify_tool_name.js";
import { partElement } from "../ui/routines/part_element.js";
import { RefusableFields } from "./refusable_fields.js";
import { shownAmount } from "./shown_amount.js";
import type {
  NamedAgentLimits,
  NamedAgentLimitsDraft,
  NamedAgentsStrings,
  NamedAgentTool,
} from "./types.js";

/** What an agent may spend and use on its own, as a form. */
export interface LimitsForm {
  readonly form: HTMLFormElement;
  /** What takes no edit during a write: the fields, without the button that has the focus then. */
  readonly held: HTMLElement;
  read(): NamedAgentLimitsDraft;
  /** Whether the fields hold other than they were built with. */
  changed(): boolean;
  refuse(message: string, field: string | null): void;
}

/**
 * Build the form over an agent's `limits` and `ownTools`, offering `grantable`. A tool the agent
 * holds that `grantable` does not name is listed too, and stays unless it is taken out. `save`
 * becomes the form's submit button, so a press of it and Enter in a field are both its click.
 */
export function buildLimitsForm(
  limits: NamedAgentLimits,
  ownTools: readonly string[],
  grantable: readonly NamedAgentTool[],
  strings: NamedAgentsStrings,
  save: HTMLButtonElement,
): LimitsForm {
  const form = partElement("form", "skill-form named-agent-limits", "named-agent-limits-form");
  form.noValidate = true;
  // The save button's click does the work; the page must not load anew.
  form.addEventListener("submit", (event) => event.preventDefault());
  save.type = "submit";
  const fields = new RefusableFields();
  const run = amountField(limits.runUsd);
  const day = amountField(limits.dayUsd);
  const offered = new Map(grantable.map((tool) => [tool.name, tool]));
  const boxes = [...new Set([...offered.keys(), ...ownTools])].map((name) => {
    const tool = offered.get(name);
    const note =
      tool === undefined
        ? strings.namedAgentToolGone
        : tool.destructive
          ? strings.namedAgentToolAsks
          : null;
    return toolBox(name, note, ownTools.includes(name));
  });
  const amounts = partElement("div", "named-agent-amounts", "named-agent-amounts");
  amounts.append(
    fields.add("runUsd", strings.namedAgentRunLimit, run, strings.namedAgentLimitHint),
    fields.add("dayUsd", strings.namedAgentDayLimit, day, strings.namedAgentDayLimitHint),
  );
  const none = partElement("p", "named-agent-text", "named-agent-text");
  none.textContent = strings.namedAgentOwnToolsNone;
  const held = partElement("div", "skill-form named-agent-limits", "named-agent-fields");
  held.append(
    fields.general,
    amounts,
    fields.group(
      "ownTools",
      strings.namedAgentOwnTools,
      strings.namedAgentOwnToolsHint,
      boxes.length === 0 ? [none] : boxes.map(({ row }) => row),
    ),
  );
  form.append(held, save);
  const values = (): string =>
    JSON.stringify([run.value.trim(), day.value.trim(), boxes.map(({ box }) => box.checked)]);
  const built = values();
  return {
    form,
    held,
    read: () => {
      fields.clear();
      return {
        runUsd: run.value.trim() || null,
        dayUsd: day.value.trim() || null,
        ownTools: boxes.filter(({ box }) => box.checked).map(({ box }) => box.name),
      };
    },
    changed: () => values() !== built,
    refuse: (message, field) => fields.refuse(message, field),
  };
}

/** An amount stays text: a number field would rewrite what was typed. */
function amountField(amount: string | null): HTMLInputElement {
  const field = document.createElement("input");
  field.type = "text";
  field.inputMode = "decimal";
  field.autocomplete = "off";
  field.value = amount === null ? "" : shownAmount(amount);
  return field;
}

/** One tool's box. Its raw name stays on the box, and is what is sent. */
function toolBox(
  name: string,
  note: string | null,
  isHeld: boolean,
): { readonly row: HTMLElement; readonly box: HTMLInputElement } {
  const row = partElement("label", "named-agent-tool", "named-agent-tool");
  const box = document.createElement("input");
  box.type = "checkbox";
  box.name = name;
  box.checked = isHeld;
  box.setAttribute("part", "named-agent-tool-input");
  const words = document.createElement("span");
  words.append(
    partElement("span", "named-agent-tool-name", "named-agent-tool-name", prettifyToolName(name)),
  );
  if (note !== null) {
    words.append(partElement("small", "skill-field-hint", "named-agent-tool-note", note));
  }
  row.append(box, words);
  return { row, box };
}
