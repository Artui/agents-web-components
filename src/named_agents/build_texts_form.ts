import { fillUiString } from "../ui/fill_ui_string.js";
import { partElement } from "../ui/routines/part_element.js";
import { RefusableFields } from "./refusable_fields.js";
import type { NamedAgentDraft, NamedAgentsStrings } from "./types.js";

/** The most characters of each text, counted in code points, as the contract counts them. */
const MOST: Readonly<Record<keyof NamedAgentDraft, number>> = {
  name: 120,
  description: 300,
  instructions: 20_000,
};

/** The three texts of an agent as a form. */
export interface TextsForm {
  readonly form: HTMLFormElement;
  /** What takes no edit during a write: the fields, without the button that has the focus then. */
  readonly held: HTMLElement;
  /** What the fields hold, or `null` when one is too long, which its line then says. */
  read(): NamedAgentDraft | null;
  /** Put the texts as the server keeps them in the fields. */
  write(draft: NamedAgentDraft): void;
  /** Whether the fields hold other than what was last put in them. */
  changed(): boolean;
  refuse(message: string, field: string | null): void;
}

/** Build the form over `draft`; `onSubmit` runs on Enter in the name. */
export function buildTextsForm(
  draft: NamedAgentDraft,
  strings: NamedAgentsStrings,
  onSubmit: () => void,
): TextsForm {
  const form = partElement("form", "skill-form named-agent-form", "named-agent-form");
  form.noValidate = true;
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    onSubmit();
  });
  const fields = new RefusableFields();
  const name = document.createElement("input");
  name.type = "text";
  name.autocomplete = "off";
  const description = document.createElement("textarea");
  description.rows = 2;
  const instructions = document.createElement("textarea");
  instructions.rows = 7;
  const controls = { name, description, instructions };
  const keys = ["name", "description", "instructions"] as const;
  const values = (): string => JSON.stringify(keys.map((key) => controls[key].value));
  // Read back from the fields, which rewrite line ends.
  let written = "";
  const write = (texts: NamedAgentDraft): void => {
    for (const key of keys) {
      controls[key].value = texts[key];
    }
    written = values();
    fields.clear();
  };
  write(draft);
  const held = partElement("div", "skill-form", "named-agent-fields");
  held.append(
    fields.general,
    fields.add("name", strings.namedAgentName, name),
    fields.add(
      "description",
      strings.namedAgentDescription,
      description,
      strings.namedAgentDescriptionHint,
    ),
    fields.add(
      "instructions",
      strings.namedAgentInstructions,
      instructions,
      strings.namedAgentInstructionsHint,
    ),
  );
  form.append(held);
  return {
    form,
    held,
    write,
    changed: () => values() !== written,
    read: () => {
      fields.clear();
      for (const key of keys) {
        const count = [...controls[key].value].length;
        if (count > MOST[key]) {
          const values = { limit: MOST[key], count };
          fields.refuse(fillUiString(strings.namedAgentTooLong, values), key);
          return null;
        }
      }
      return {
        name: name.value,
        description: description.value,
        instructions: instructions.value,
      };
    },
    refuse: (message, field) => fields.refuse(message, field),
  };
}
