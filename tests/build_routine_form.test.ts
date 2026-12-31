import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { buildRoutineForm, type RoutineForm } from "../src/ui/routines/build_routine_form.js";
import type { RoutineDraft } from "../src/ui/routines/routines_client.js";
import { DEFAULT_UI_STRINGS } from "../src/ui/ui_strings.js";

const VIEWER = Intl.DateTimeFormat().resolvedOptions().timeZone;

function draft(at: string, timezone = "Europe/Paris"): RoutineDraft {
  return {
    name: "standup",
    prompt: "Summarise yesterday.",
    schedule: { kind: "weekly", weekdays: [0, 1], at },
    timezone,
    enabled: true,
    preapprovedTools: [],
    confirmDestructive: [],
  };
}

function select(form: RoutineForm, selector: string): HTMLSelectElement {
  const found = form.form.querySelector(selector);
  expect(found, selector).toBeInstanceOf(HTMLSelectElement);
  return found as HTMLSelectElement;
}

function minutes(form: RoutineForm): string[] {
  return [...select(form, "#routine-field-at-minute").options].map((option) => option.value);
}

/** Mount `form` inside a host's shadow root, the way the element shows it, with `children` slotted. */
async function mounted(
  build: () => RoutineForm,
  attrs: Record<string, string> = {},
  children: HTMLElement[] = [],
): Promise<{ form: RoutineForm; host: HTMLElement }> {
  const host = document.createElement("div");
  for (const [key, value] of Object.entries(attrs)) {
    host.setAttribute(key, value);
  }
  host.append(...children);
  const root = host.attachShadow({ mode: "open" });
  document.body.append(host);
  const form = build();
  root.append(form.form);
  await Promise.resolve();
  return { form, host };
}

function option(value: string): HTMLOptionElement {
  const choice = document.createElement("option");
  choice.value = value;
  choice.textContent = value;
  return choice;
}

function plugged(slot: string, values: string[]): HTMLSelectElement {
  const control = document.createElement("select");
  control.slot = slot;
  for (const value of values) {
    control.append(option(value));
  }
  return control;
}

const build = (at: string, timezone?: string) => () =>
  buildRoutineForm(draft(at, timezone), [], DEFAULT_UI_STRINGS, () => {});

describe("buildRoutineForm's refusals", () => {
  beforeEach(() => {
    // happy-dom keeps the control the last test focused, which has left the page.
    const other = document.createElement("button");
    document.body.append(other);
    other.focus();
    other.blur();
    other.remove();
  });

  const TOOLS = [
    { name: "look", destructive: false },
    { name: "drop_table", destructive: true },
  ];

  /** The messages on show, each with the data-field it stands in or its fieldset's class. */
  function shown(form: RoutineForm): [string | undefined, string | null][] {
    return [...form.form.querySelectorAll<HTMLElement>("[role='alert']")]
      .filter((line) => !line.hidden)
      .map((line) => {
        const field = line.closest<HTMLElement>(".skill-field");
        return [field?.dataset["field"] ?? field?.className, line.textContent];
      });
  }
  const marked = (form: RoutineForm) =>
    [...form.form.querySelectorAll("[aria-invalid]")].map((control) => [
      control.id,
      control.getAttribute("part"),
    ]);
  const focused = (host: HTMLElement) => host.shadowRoot?.activeElement;

  const interval: RoutineDraft = {
    ...draft("08:00"),
    schedule: { kind: "interval", every_hours: 6 },
  };
  const weekly = draft("08:00");
  const form = (of: RoutineDraft, tools = TOOLS) =>
    mounted(() => buildRoutineForm(of, tools, DEFAULT_UI_STRINGS, () => {}));

  it.each(["name", "prompt", "timezone"])(
    "shows a refusal of the %s under it, marked and focused",
    async (key) => {
      const { form: built, host } = await form(weekly);
      built.showError("No.", key);
      expect(shown(built)).toEqual([[key, "No."]]);
      expect(marked(built)).toEqual([
        [`routine-field-${key}`, `routine-${key}-input routine-input-invalid`],
      ]);
      expect(focused(host)?.id).toBe(`routine-field-${key}`);
    },
  );

  it("shows a refused schedule after its controls, on the days or the hours in use", async () => {
    const days = await form(weekly);
    days.form.showError("No day.", "schedule");
    expect(shown(days.form)).toEqual([["skill-field routine-when", "No day."]]);
    expect(marked(days.form)).toEqual([]);
    expect((focused(days.host) as HTMLInputElement).type).toBe("checkbox");
    const hours = await form(interval);
    hours.form.showError("Too long.", "schedule");
    expect(shown(hours.form)).toEqual([["skill-field routine-when", "Too long."]]);
    expect(marked(hours.form)).toEqual([
      ["routine-field-every", "routine-every-input routine-input-invalid"],
    ]);
    expect(focused(hours.host)?.id).toBe("routine-field-every");
  });

  it.each(["preapprovedTools", "confirmDestructive"])(
    "shows a refusal of %s above the fields of a form with no box for tools",
    async (key) => {
      const { form: built, host } = await form(weekly, []);
      expect(built.form.querySelector("[part~='routine-tools']")).toBeNull();
      built.showError("Not that one.", key);
      expect(shown(built)).toEqual([[undefined, "Not that one."]]);
      expect(focused(host)).toBeNull();
    },
  );

  it.each(["preapprovedTools", "confirmDestructive"])(
    "shows a refusal of %s with the tools",
    async (key) => {
      const { form: built, host } = await form(weekly);
      built.showError("Not that one.", key);
      expect(shown(built)).toEqual([["skill-field routine-tools", "Not that one."]]);
      expect((focused(host) as HTMLInputElement).name).toBe("look");
    },
  );

  it.each([null, "agentId", "enabled"])(
    "shows a refusal of %s above the fields, moving no focus",
    async (key) => {
      const { form: built, host } = await form(weekly);
      built.showError("No.", key);
      expect(shown(built)).toEqual([[undefined, "No."]]);
      expect(built.form.firstElementChild?.textContent).toBe("No.");
      expect(marked(built)).toEqual([]);
      expect(focused(host)).toBeNull();
    },
  );

  it("takes the last refusal away when the next one comes, wherever each stood", async () => {
    const { form: built, host } = await form(weekly);
    const name = built.form.querySelector("#routine-field-name") as HTMLInputElement;
    const prompt = built.form.querySelector("#routine-field-prompt") as HTMLTextAreaElement;
    /** The text of each description of `control` that the form holds. */
    const said = (control: Element): (string | null | undefined)[] =>
      (control.getAttribute("aria-describedby")?.split(" ") ?? []).map(
        (id) => built.form.querySelector(`#${id}`)?.textContent,
      );
    let describedAtFocus: string | null = null;
    name.addEventListener("focus", () => {
      describedAtFocus = name.getAttribute("aria-describedby");
    });
    built.showError("One.", "name");
    expect(focused(host)).toBe(name);
    expect(describedAtFocus).toBe("routine-error-name");
    expect(said(name)).toEqual(["One."]);
    built.showError("Two.", "prompt");
    expect(shown(built)).toEqual([["prompt", "Two."]]);
    expect(marked(built).map(([id]) => id)).toEqual(["routine-field-prompt"]);
    expect(name.hasAttribute("aria-describedby")).toBe(false);
    expect(prompt.getAttribute("aria-describedby")).toBe("routine-error-prompt");
    built.showError("Again.", "prompt");
    expect(prompt.getAttribute("aria-describedby")).toBe("routine-error-prompt");
    built.showError("Three.", null);
    expect(shown(built)).toEqual([[undefined, "Three."]]);
    expect(marked(built)).toEqual([]);
    expect(prompt.hasAttribute("aria-describedby")).toBe(false);
    built.showError("Four.", "name");
    expect(shown(built)).toEqual([["name", "Four."]]);
    expect(said(name)).toEqual(["Four."]);
    const ids = [...built.form.querySelectorAll("[id]")].map((each) => each.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("describes the hours by the schedule's message, which refused them", async () => {
    const { form: built } = await form(interval);
    built.showError("Too long.", "schedule");
    const every = built.form.querySelector("#routine-field-every") as HTMLInputElement;
    expect(every.getAttribute("aria-describedby")).toBe("routine-error-schedule");
    expect(built.form.querySelector("#routine-error-schedule")?.textContent).toBe("Too long.");
  });

  it("focuses the control a host plugged in as the timezone", async () => {
    const zone = plugged("routine-timezone", ["UTC", "Europe/Paris"]);
    const { form: built } = await mounted(build("08:00"), {}, [zone]);
    built.showError("No such zone.", "timezone");
    expect(shown(built)).toEqual([["timezone", "No such zone."]]);
    expect(document.activeElement).toBe(zone);
    expect(marked(built)).toEqual([]);
  });
});

describe("buildRoutineForm's time and timezone fields", () => {
  afterEach(() => {
    document.body.replaceChildren();
  });

  it("draws the time as an hour and a minute select in one labelled group, no native time input", async () => {
    const { form } = await mounted(build("07:15"));
    expect(form.form.querySelector("input[type='time']")).toBeNull();
    const group = form.form.querySelector("[role='group']") as HTMLElement;
    const caption = form.form.querySelector(`#${group.getAttribute("aria-labelledby")}`);
    expect(caption?.textContent).toBe("At");
    const [hour, minute] = [...group.querySelectorAll("select")];
    expect([hour?.getAttribute("aria-label"), minute?.getAttribute("aria-label")]).toEqual([
      "Hour",
      "Minute",
    ]);
    expect([...(hour as HTMLSelectElement).options].map((option) => option.value)).toHaveLength(24);
    expect(minutes(form)).toEqual(
      Array.from({ length: 12 }, (_, i) => String(i * 5).padStart(2, "0")),
    );
    expect(form.read().schedule).toEqual({ kind: "weekly", weekdays: [0, 1], at: "07:15" });
    (hour as HTMLSelectElement).value = "23";
    (minute as HTMLSelectElement).value = "55";
    expect(form.read().schedule).toEqual({ kind: "weekly", weekdays: [0, 1], at: "23:55" });
  });

  it("keeps a minute off the step as its own option rather than rounding it", async () => {
    const { form } = await mounted(build("08:07"));
    expect(minutes(form)).toContain("07");
    expect(minutes(form).indexOf("07")).toBe(2);
    expect(form.read().schedule).toMatchObject({ at: "08:07" });
  });

  it.each([
    ["15", ["00", "15", "30", "45"]],
    ["0", null],
    ["7.5", null],
    ["31", null],
    ["soon", null],
  ])("reads data-routine-minute-step=%s from the host when the form opens", async (step, want) => {
    const { form } = await mounted(build("09:30"), { "data-routine-minute-step": step });
    expect(minutes(form)).toEqual(
      want ?? Array.from({ length: 12 }, (_, i) => String(i * 5).padStart(2, "0")),
    );
    expect(form.read().schedule).toMatchObject({ at: "09:30" });
  });

  it("keeps the off-step minute when a host step rebuilds the minutes", async () => {
    const { form } = await mounted(build("09:20"), { "data-routine-minute-step": "15" });
    expect(minutes(form)).toEqual(["00", "15", "20", "30", "45"]);
    expect(form.read().schedule).toMatchObject({ at: "09:20" });
  });

  it("keeps the default step when the form is never shown in a shadow root", async () => {
    const form = build("10:00")();
    document.body.append(form.form);
    await Promise.resolve();
    expect(minutes(form)).toHaveLength(12);
  });

  it("offers the browser's IANA zones, the routine's and the viewer's among them", async () => {
    const { form } = await mounted(build("09:00", "Asia/Calcutta"));
    const zone = form.form.querySelector("#routine-field-timezone") as HTMLInputElement;
    expect(zone.type).toBe("text");
    const label = form.form.querySelector("label[for='routine-field-timezone']");
    expect(label?.textContent).toBe("Timezone");
    const offered = [...(zone.list?.options ?? [])].map((option) => option.value);
    expect(offered).toEqual(expect.arrayContaining(["Europe/Paris", "Asia/Calcutta", VIEWER]));
    expect(new Set(offered).size).toBe(offered.length);
    expect(form.read().timezone).toBe("Asia/Calcutta");
  });

  it("defaults an empty zone to the viewer's", async () => {
    const { form } = await mounted(build("09:00", ""));
    expect(form.read().timezone).toBe(VIEWER);
  });

  it("applies a host it is handed at once: its step and its slotted controls, before it is shown", () => {
    const host = document.createElement("div");
    host.setAttribute("data-routine-minute-step", "30");
    const time = plugged("routine-time", ["06:00", "08:07"]);
    const zone = plugged("routine-timezone", ["UTC", "Europe/Paris"]);
    const other = plugged("routine-other", ["21:00", "08:07"]);
    host.append(time, zone, other);
    const form = buildRoutineForm(draft("08:07"), [], DEFAULT_UI_STRINGS, () => {}, host);
    expect(minutes(form)).toEqual(["00", "07", "30"]);
    expect([time.value, zone.value, other.value]).toEqual(["08:07", "Europe/Paris", "21:00"]);
  });

  it("writes the routine's values into slotted controls and saves what they hold", async () => {
    const time = plugged("routine-time", ["06:00", "08:07", "18:00"]);
    const zone = plugged("routine-timezone", ["UTC", "Europe/Paris", "Asia/Tokyo"]);
    const { form, host } = await mounted(build("08:07"), {}, [time, zone]);
    const slots = [...form.form.querySelectorAll("slot")].map((slot) => slot.name);
    expect(slots).toEqual(["routine-time", "routine-timezone"]);
    expect([time.value, zone.value]).toEqual(["08:07", "Europe/Paris"]);
    time.value = "18:00";
    zone.value = "Asia/Tokyo";
    expect(form.read()).toMatchObject({
      schedule: { kind: "weekly", at: "18:00" },
      timezone: "Asia/Tokyo",
    });
    const late = plugged("routine-time", ["06:00", "08:07", "21:00"]);
    expect(late.value).toBe("06:00");
    time.remove();
    host.append(late);
    const slot = form.form.querySelector("slot[name='routine-time']") as HTMLSlotElement;
    slot.dispatchEvent(new Event("slotchange"));
    expect(late.value).toBe("08:07");
    late.value = "21:00";
    slot.dispatchEvent(new Event("slotchange"));
    expect(late.value).toBe("21:00");
    expect(form.read().schedule).toMatchObject({ at: "21:00" });
  });
});
