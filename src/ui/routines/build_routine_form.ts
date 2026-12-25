import { fillUiString } from "../fill_ui_string.js";
import { nearestLocale } from "../nearest_locale.js";
import { prettifyToolName } from "../progress/prettify_tool_name.js";
import type { GrantableTool, RoutineDraft } from "./routines_client.js";
import type { RoutinesStrings } from "./routines_strings.js";
import { slottedField } from "./slotted_field.js";
import { buildTimeField } from "./time_field.js";
import { buildTimezoneField } from "./timezone_field.js";
import { weekdayName } from "./utils.js";

/** The routine form, what it holds now, and where a refusal is shown. */
export interface RoutineForm {
  readonly form: HTMLFormElement;
  /** The draft the fields hold, every granted destructive tool named as confirmed. */
  read(): RoutineDraft;
  /** Show a refusal above the fields, in the server's words. */
  showError(message: string): void;
}

/**
 * Build the routine form over `draft`, offering `tools` to pre-approve.
 *
 * A destructive tool is granted only through an inline confirmation naming it
 * destructive; one already in `draft.confirmDestructive` (held by the routine)
 * starts granted. `onSubmit` runs on Enter in a one-line field.
 *
 * The time and the timezone are the named slots routine-time and
 * routine-timezone of `host`, the element whose shadow root shows the form,
 * falling back to the built-in fields. The form writes the routine's values
 * into the host's plugged controls and reads its data-routine-minute-step as
 * it is built; without `host` it does so a microtask later, from the shadow
 * root it was shown in, and names the weekdays in the browser's language.
 */
export function buildRoutineForm(
  draft: RoutineDraft,
  tools: readonly GrantableTool[],
  strings: RoutinesStrings,
  onSubmit: () => void,
  host: HTMLElement | null = null,
): RoutineForm {
  const form = document.createElement("form");
  form.className = "skill-form routine-form";
  form.setAttribute("part", "routine-form");
  form.noValidate = true;
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    onSubmit();
  });

  const formError = document.createElement("div");
  formError.className = "skill-form-error";
  formError.setAttribute("part", "editor-error routine-form-error");
  formError.setAttribute("role", "alert");
  formError.hidden = true;

  const field = (
    key: string,
    label: string,
    control: HTMLElement,
    hint?: string,
    shown: Node = control,
  ) => {
    const wrap = document.createElement("div");
    wrap.className = "skill-field";
    wrap.dataset["field"] = key;
    const caption = document.createElement("label");
    caption.className = "skill-field-label";
    caption.setAttribute("part", "editor-label routine-field-label");
    caption.textContent = label;
    control.id = `routine-field-${key}`;
    caption.htmlFor = control.id;
    wrap.append(caption, shown);
    if (hint !== undefined) {
      const note = document.createElement("div");
      note.className = "skill-field-hint";
      note.setAttribute("part", "editor-hint routine-field-hint");
      note.textContent = hint;
      wrap.append(note);
    }
    return wrap;
  };
  const input = (type: string, value: string): HTMLInputElement => {
    const control = document.createElement("input");
    control.type = type;
    control.autocomplete = "off";
    control.value = value;
    return control;
  };

  const name = input("text", draft.name);
  name.setAttribute("part", "routine-name-input");
  const prompt = document.createElement("textarea");
  prompt.setAttribute("part", "routine-prompt-input");
  prompt.rows = 4;
  prompt.value = draft.prompt;

  const when = document.createElement("fieldset");
  when.className = "skill-field routine-when";
  const legend = document.createElement("legend");
  legend.className = "skill-field-label";
  legend.setAttribute("part", "editor-label routine-field-label");
  legend.textContent = strings.routineSchedule;
  const kinds = document.createElement("div");
  kinds.className = "routine-kinds";
  const kind = (value: "weekly" | "interval", label: string): HTMLInputElement => {
    const row = document.createElement("label");
    row.setAttribute("part", "routine-kind");
    const radio = input("radio", value);
    radio.name = "routine-kind";
    radio.checked = draft.schedule.kind === value;
    radio.addEventListener("change", syncKind);
    row.append(radio, label);
    kinds.append(row);
    return radio;
  };
  const weekly = kind("weekly", strings.routineWeekly);
  kind("interval", strings.routineInterval);

  const weeklyPart = document.createElement("div");
  weeklyPart.className = "routine-weekly";
  const days = document.createElement("div");
  days.className = "routine-days";
  const held = draft.schedule.kind === "weekly" ? draft.schedule.weekdays : [0, 1, 2, 3, 4];
  const locale = host === null ? undefined : nearestLocale(host);
  const dayBoxes = [0, 1, 2, 3, 4, 5, 6].map((day) => {
    const chip = document.createElement("label");
    chip.className = "routine-day";
    const box = input("checkbox", String(day));
    box.checked = held.includes(day);
    const paint = (): void => {
      chip.setAttribute("part", "routine-day");
      if (box.checked) {
        chip.setAttribute("part", "routine-day routine-day-chosen");
      }
    };
    box.addEventListener("change", paint);
    paint();
    chip.append(box, weekdayName(day, locale));
    days.append(chip);
    return box;
  });
  const atValue = draft.schedule.kind === "weekly" ? draft.schedule.at : "09:00";
  const atCaption = document.createElement("span");
  atCaption.className = "skill-field-label";
  atCaption.setAttribute("part", "editor-label routine-field-label");
  atCaption.id = "routine-label-at";
  atCaption.textContent = strings.routineAt;
  const time = buildTimeField(atValue, atCaption.id, strings);
  const at = slottedField("routine-time", atValue, [time.element], time.value);
  const atField = document.createElement("div");
  atField.className = "skill-field";
  atField.dataset["field"] = "at";
  atField.append(atCaption, at.slot);
  weeklyPart.append(days, atField);

  const every = input(
    "number",
    String(draft.schedule.kind === "interval" ? draft.schedule.every_hours : 24),
  );
  every.setAttribute("part", "routine-every-input");
  every.min = "1";
  every.max = "8784";
  const intervalPart = field("every", strings.routineEvery, every);
  intervalPart.classList.add("routine-interval");
  const zone = buildTimezoneField(draft.timezone);
  zone.input.setAttribute("part", "routine-timezone-input");
  const timezone = slottedField(
    "routine-timezone",
    zone.input.value,
    [zone.input, zone.list],
    () => zone.input.value,
  );
  when.append(
    legend,
    kinds,
    weeklyPart,
    intervalPart,
    field("timezone", strings.routineTimezone, zone.input, undefined, timezone.slot),
  );
  function syncKind(): void {
    weeklyPart.hidden = !weekly.checked;
    intervalPart.hidden = weekly.checked;
  }
  syncKind();
  const plug = (target: Element): void => {
    time.useStep(target.getAttribute("data-routine-minute-step"));
    at.bind(target);
    timezone.bind(target);
  };
  if (host !== null) {
    plug(host);
  } else {
    queueMicrotask(() => {
      const root = form.getRootNode();
      if (root instanceof ShadowRoot) {
        plug(root.host);
      }
    });
  }

  const grant = document.createElement("fieldset");
  grant.className = "skill-field routine-tools";
  grant.setAttribute("part", "routine-tools");
  const grantLegend = document.createElement("legend");
  grantLegend.className = "skill-field-label";
  grantLegend.setAttribute("part", "editor-label routine-field-label");
  grantLegend.textContent = strings.routineTools;
  const grantHint = document.createElement("div");
  grantHint.className = "skill-field-hint";
  grantHint.setAttribute("part", "editor-hint routine-field-hint");
  grantHint.textContent = tools.length === 0 ? strings.routineNoTools : strings.routineToolsHint;
  grant.append(grantLegend, grantHint);
  const granted = new Set(draft.preapprovedTools);
  const confirmed = new Set(draft.confirmDestructive);
  for (const tool of tools) {
    grant.append(toolRow(tool, granted, confirmed, strings));
  }

  form.append(
    formError,
    field("name", strings.routineName, name),
    field("prompt", strings.routinePrompt, prompt, strings.routinePromptHint),
    when,
    grant,
  );

  return {
    form,
    read: () => {
      const preapproved = tools.map((tool) => tool.name).filter((tool) => granted.has(tool));
      return {
        name: name.value,
        prompt: prompt.value,
        schedule: weekly.checked
          ? {
              kind: "weekly",
              weekdays: dayBoxes.flatMap((box, day) => (box.checked ? [day] : [])),
              at: at.value(),
            }
          : { kind: "interval", every_hours: Number(every.value) },
        timezone: timezone.value(),
        enabled: draft.enabled,
        preapprovedTools: preapproved,
        confirmDestructive: tools
          .filter((tool) => tool.destructive && granted.has(tool.name))
          .map((tool) => tool.name),
      };
    },
    showError: (message) => {
      formError.textContent = message;
      formError.hidden = false;
      formError.scrollIntoView({ block: "nearest" });
    },
  };
}

/** One tool's switch; a destructive one asks, naming it destructive, before it is granted. */
function toolRow(
  tool: GrantableTool,
  granted: Set<string>,
  confirmed: Set<string>,
  strings: RoutinesStrings,
): HTMLElement {
  const wrap = document.createElement("div");
  wrap.className = "routine-tool";
  wrap.setAttribute("part", "routine-tool");
  const row = document.createElement("label");
  row.className = "skill-switch";
  row.setAttribute("part", "editor-switch routine-switch");
  const text = document.createElement("span");
  // The wire carries no title; the raw name stays on the switch and in what is sent.
  const name = document.createElement("span");
  name.className = "routine-tool-name";
  name.setAttribute("part", "editor-switch-label routine-tool-name");
  name.textContent = prettifyToolName(tool.name);
  text.append(name);
  if (tool.destructive) {
    const tag = document.createElement("span");
    tag.className = "routine-destructive";
    tag.setAttribute("part", "routine-destructive");
    tag.textContent = strings.routineDestructive;
    text.append(tag);
  }
  const box = document.createElement("input");
  box.type = "checkbox";
  box.setAttribute("part", "editor-switch-input routine-switch-input");
  box.name = tool.name;
  box.checked = granted.has(tool.name);
  row.append(text, box);
  wrap.append(row);

  const confirm = document.createElement("div");
  confirm.className = "routine-confirm";
  confirm.setAttribute("part", "routine-grant-question");
  confirm.setAttribute("role", "alertdialog");
  confirm.hidden = true;
  const question = document.createElement("p");
  const asked = fillUiString(strings.routineGrantDestructive, {
    name: prettifyToolName(tool.name),
  });
  question.setAttribute("part", "routine-grant-prompt");
  question.textContent = asked;
  const yes = document.createElement("button");
  yes.type = "button";
  yes.className = "skill-editor-btn skill-editor-btn--danger";
  yes.setAttribute("part", "editor-button routine-grant-agree");
  yes.textContent = strings.routineGrant;
  const no = document.createElement("button");
  no.type = "button";
  no.className = "skill-editor-btn skill-editor-btn--ghost";
  no.setAttribute("part", "editor-button routine-grant-cancel");
  no.textContent = strings.cancel;
  confirm.append(question, yes, no);
  confirm.setAttribute("aria-label", asked);
  wrap.append(confirm);

  box.addEventListener("change", () => {
    if (!box.checked) {
      granted.delete(tool.name);
      confirmed.delete(tool.name);
      confirm.hidden = true;
      return;
    }
    if (tool.destructive && !confirmed.has(tool.name)) {
      box.checked = false;
      confirm.hidden = false;
      yes.focus();
      return;
    }
    granted.add(tool.name);
  });
  yes.addEventListener("click", () => {
    confirmed.add(tool.name);
    granted.add(tool.name);
    box.checked = true;
    confirm.hidden = true;
    box.focus();
  });
  no.addEventListener("click", () => {
    confirm.hidden = true;
    box.focus();
  });
  return wrap;
}
