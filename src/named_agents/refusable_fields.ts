import { nameState } from "../ui/name_state.js";
import { partElement } from "../ui/routines/part_element.js";

/** One field of a form: its control, and the line under it that says why it was refused. */
interface Field {
  /** What a refusal marks and focuses; `null` for a group, whose first control takes the focus. */
  readonly control: HTMLInputElement | HTMLTextAreaElement | null;
  readonly wrap: HTMLElement;
  readonly line: HTMLElement;
}

/** The fields of one form, and where each refusal of its write is said. */
export class RefusableFields {
  /** Where a refusal that names no field here is said; the form's first line. */
  readonly general: HTMLElement;
  readonly #fields = new Map<string, Field>();

  constructor() {
    this.general = errorLine("skill-form-error");
  }

  /** A labelled control, with a hint under it. `key` is the server's, and its part is in lower case. */
  add(
    key: string,
    label: string,
    control: HTMLInputElement | HTMLTextAreaElement,
    hint?: string,
  ): HTMLElement {
    const wrap = partElement("div", "skill-field", "named-agent-field");
    const caption = partElement("label", "skill-field-label", "editor-label", label);
    control.id = `named-agent-${key}`;
    const name = key.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
    control.setAttribute("part", `named-agent-input named-agent-${name}-input`);
    caption.htmlFor = control.id;
    wrap.append(caption, control, this.#line(key, wrap, control));
    if (hint !== undefined) {
      const text = hintLine(hint);
      text.id = `named-agent-${key}-hint`;
      control.setAttribute("aria-describedby", text.id);
      wrap.append(text);
    }
    return wrap;
  }

  /** A group of `controls` under one heading. */
  group(key: string, label: string, hint: string, controls: readonly Node[]): HTMLElement {
    const wrap = partElement("fieldset", "skill-field named-agent-group", "named-agent-field");
    wrap.append(
      partElement("legend", "skill-field-label", "editor-label", label),
      hintLine(hint),
      ...controls,
      this.#line(key, wrap, null),
    );
    return wrap;
  }

  /** Say why the write was refused, under the field at fault, and put the focus there. */
  refuse(message: string, field: string | null): void {
    this.clear();
    const refused = field === null ? undefined : this.#fields.get(field);
    const line = refused?.line ?? this.general;
    line.textContent = message;
    line.hidden = false;
    if (refused?.control) {
      refused.control.setAttribute("aria-invalid", "true");
      nameState(refused.control, "named-agent-input-invalid", true);
    }
    (refused?.control ?? refused?.wrap.querySelector("input"))?.focus();
    line.scrollIntoView({ block: "nearest" });
  }

  clear(): void {
    this.general.hidden = true;
    for (const { control, line } of this.#fields.values()) {
      line.hidden = true;
      if (control !== null) {
        control.removeAttribute("aria-invalid");
        nameState(control, "named-agent-input-invalid", false);
      }
    }
  }

  #line(key: string, wrap: HTMLElement, control: Field["control"]): HTMLElement {
    const line = errorLine("skill-field-error");
    this.#fields.set(key, { control, wrap, line });
    return line;
  }
}

/** A line that is read out when it is shown. */
function errorLine(className: string): HTMLElement {
  const line = partElement("div", className, "editor-error");
  line.setAttribute("role", "alert");
  line.hidden = true;
  return line;
}

function hintLine(text: string): HTMLElement {
  return partElement("div", "skill-field-hint", "editor-hint", text);
}
