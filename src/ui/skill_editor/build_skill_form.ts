import type { EditorSkillDraft } from "../../skills/editor_skill.js";
import { holdFields } from "./hold_fields.js";
import type { SkillEditorStrings } from "./skill_editor_strings.js";
import type { SkillScopePart } from "./skill_scope_part.js";

/** The editor's form, what it holds now, and where a refusal is shown. */
export interface SkillForm {
  readonly form: HTMLFormElement;
  /** The draft the fields hold. */
  read(): EditorSkillDraft;
  /**
   * Show a refusal under the field it names, or above the fields when it
   * names none the form has: the server's words, never rewritten.
   */
  showError(message: string, field: string | null): void;
  /** Take what the last refusal said away. */
  clearErrors(): void;
  /** Keep the form as it is while a write of the skill is on its way, or all but `scope`, whose question then says so. */
  hold(held: boolean, butScope: boolean): void;
}

const TEXT_FIELDS = ["name", "description", "body"] as const;
type TextField = (typeof TEXT_FIELDS)[number];

/** A field's part, with the name a host styles a refused one by. */
function inputPart(key: TextField, invalid: boolean): string {
  return invalid ? `skill-${key}-input skill-input-invalid` : `skill-${key}-input`;
}

/**
 * Build the editor's fields over `draft`, with `scope` among who can use the
 * skill; `onSubmit` runs on Enter in a one-line field, and `edited` on every
 * edit, told whether the fields differ from `draft`.
 */
export function buildSkillForm(
  draft: EditorSkillDraft,
  strings: SkillEditorStrings,
  onSubmit: () => void,
  scope: SkillScopePart | null = null,
  edited: (unsaved: boolean) => void = () => {},
): SkillForm {
  const form = document.createElement("form");
  form.className = "skill-form";
  form.setAttribute("part", "skill-form");
  form.noValidate = true;
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    onSubmit();
  });

  const formError = document.createElement("div");
  formError.className = "skill-form-error";
  formError.setAttribute("part", "editor-error skill-form-error");
  formError.setAttribute("role", "alert");
  formError.hidden = true;

  const name = document.createElement("input");
  name.type = "text";
  name.setAttribute("part", "skill-name-input");
  name.spellcheck = false;
  name.autocomplete = "off";
  name.value = draft.name;
  const description = document.createElement("textarea");
  description.setAttribute("part", "skill-description-input");
  description.rows = 3;
  description.value = draft.description;
  const body = document.createElement("textarea");
  body.className = "skill-form-body";
  body.setAttribute("part", "skill-body-input");
  body.spellcheck = false;
  body.value = draft.body;

  const errorLine = (): HTMLDivElement => {
    const error = document.createElement("div");
    error.className = "skill-field-error";
    error.setAttribute("part", "editor-error skill-field-error");
    error.setAttribute("role", "alert");
    error.hidden = true;
    return error;
  };
  const parts = new Map<
    TextField,
    { readonly wrap: HTMLDivElement; readonly error: HTMLDivElement }
  >();
  const field = (
    key: TextField,
    label: string,
    control: HTMLElement,
    hint: string,
  ): HTMLDivElement => {
    const wrap = document.createElement("div");
    wrap.className = "skill-field";
    wrap.dataset["field"] = key;
    const caption = document.createElement("label");
    caption.className = "skill-field-label";
    caption.setAttribute("part", "editor-label skill-field-label");
    caption.textContent = label;
    const id = `skill-field-${key}`;
    control.id = id;
    caption.htmlFor = id;
    const error = errorLine();
    const note = document.createElement("div");
    note.className = "skill-field-hint";
    note.setAttribute("part", "editor-hint skill-field-hint");
    note.textContent = hint;
    let input: HTMLElement = control;
    if (key === "name") {
      input = document.createElement("div");
      input.className = "skill-field-slash";
      const slash = document.createElement("span");
      slash.textContent = "/";
      input.append(slash, control);
    }
    wrap.append(caption, input, error, note);
    parts.set(key, { wrap, error });
    return wrap;
  };
  const nameField = field("name", strings.skillName, name, strings.skillNameHint);
  const descriptionField = field(
    "description",
    strings.skillDescription,
    description,
    strings.skillDescriptionHint,
  );

  const reach = document.createElement("fieldset");
  reach.className = "skill-field skill-reach";
  const legend = document.createElement("legend");
  legend.className = "skill-field-label";
  legend.setAttribute("part", "editor-label skill-field-label");
  legend.textContent = strings.skillReach;
  const unreachable = document.createElement("div");
  unreachable.className = "skill-notice";
  unreachable.setAttribute("part", "skill-form-notice");
  unreachable.textContent = strings.skillUnreachable;
  const toggle = (label: string, hint: string, checked: boolean): HTMLInputElement => {
    const row = document.createElement("label");
    row.className = "skill-switch";
    row.setAttribute("part", "editor-switch skill-switch");
    const text = document.createElement("span");
    const strong = document.createElement("b");
    strong.setAttribute("part", "editor-switch-label skill-switch-label");
    strong.textContent = label;
    const small = document.createElement("small");
    small.setAttribute("part", "editor-hint skill-switch-hint");
    small.textContent = hint;
    text.append(strong, small);
    const box = document.createElement("input");
    box.type = "checkbox";
    box.setAttribute("part", "editor-switch-input skill-switch-input");
    box.checked = checked;
    box.addEventListener("change", syncReach);
    row.append(text, box);
    reach.append(row);
    return box;
  };
  reach.append(legend);
  const scopeError = errorLine();
  if (scope !== null) {
    reach.append(scope.element, scopeError);
  }
  const inMenu = toggle(strings.skillInMenu, strings.skillInMenuHint, draft.userInvocable);
  const mayLoad = toggle(
    strings.skillAgentMayLoad,
    strings.skillAgentMayLoadHint,
    draft.modelInvocable,
  );
  reach.append(unreachable);
  function syncReach(): void {
    unreachable.hidden = inMenu.checked || mayLoad.checked;
  }
  syncReach();

  const bodyField = field("body", strings.skillBody, body, strings.skillBodyHint);
  form.append(formError, nameField, descriptionField, reach, bodyField);
  const controls: Record<TextField, HTMLInputElement | HTMLTextAreaElement> = {
    name,
    description,
    body,
  };

  const fields = (): EditorSkillDraft => ({
    name: name.value,
    description: description.value,
    body: body.value,
    userInvocable: inMenu.checked,
    modelInvocable: mayLoad.checked,
  });
  // As the fields give it back: a textarea rewrites the line ends of what it is given.
  const saved = JSON.stringify(fields());
  form.addEventListener("input", () => {
    const unsaved = JSON.stringify(fields()) !== saved;
    scope?.edited?.(unsaved);
    edited(unsaved);
  });

  const clearErrors = (): void => {
    formError.hidden = true;
    scopeError.hidden = true;
    for (const [key, { wrap, error }] of parts) {
      error.hidden = true;
      wrap.classList.remove("skill-field--bad");
      controls[key].removeAttribute("aria-invalid");
      controls[key].setAttribute("part", inputPart(key, false));
    }
  };

  return {
    form,
    read: () => ({ ...fields(), ...(scope?.chosen ? { scope: scope.chosen() } : {}) }),
    clearErrors,
    hold: (held, butScope) => {
      holdFields(form, held && !butScope);
      for (const each of form.querySelectorAll<HTMLElement>("[data-field], .skill-switch")) {
        holdFields(each, held && butScope);
      }
    },
    showError: (message, named) => {
      clearErrors();
      if (named === "scope" && scope !== null) {
        scopeError.textContent = message;
        scopeError.hidden = false;
        scope.focus?.();
        return;
      }
      const key = TEXT_FIELDS.find((candidate) => candidate === named);
      if (key === undefined) {
        formError.textContent = message;
        formError.hidden = false;
        formError.scrollIntoView({ block: "nearest" });
        return;
      }
      const { wrap, error } = parts.get(key) as { wrap: HTMLDivElement; error: HTMLDivElement };
      error.textContent = message;
      error.hidden = false;
      wrap.classList.add("skill-field--bad");
      controls[key].setAttribute("aria-invalid", "true");
      controls[key].setAttribute("part", inputPart(key, true));
      controls[key].focus();
    },
  };
}
