import { afterEach, describe, expect, it } from "vitest";
import type { ArgumentDisplay, ArgumentDisplays } from "../src/tools/parse_argument_displays.js";
import { requestApproval } from "../src/ui/interrupts/approval_card.js";

afterEach(() => {
  document.body.innerHTML = "";
});

function host(): HTMLDivElement {
  const el = document.createElement("div");
  document.body.appendChild(el);
  return el;
}

describe("requestApproval (inline card)", () => {
  it("shows the interrupt message and resolves true on approve", async () => {
    const node = host();
    const decision = requestApproval(node, {
      message: "Approve delete_thing({…})?",
      toolName: "delete_thing",
    });
    const card = node.querySelector(".approval");
    expect(card?.getAttribute("data-tool-name")).toBe("delete_thing");
    expect(card?.querySelector(".approval-body")?.textContent).toBe("Approve delete_thing({…})?");

    node.querySelector<HTMLButtonElement>(".approval-btn--approve")?.click();
    expect(await decision).toBe(true);
    expect(card?.getAttribute("data-resolved")).toBe("approved");
    expect(node.querySelector<HTMLButtonElement>(".approval-btn--approve")?.disabled).toBe(true);
    expect(node.querySelector<HTMLButtonElement>(".approval-btn--deny")?.disabled).toBe(true);
  });

  it("resolves false on deny and marks the card denied", async () => {
    const node = host();
    const decision = requestApproval(node, { message: "Approve x?" });
    node.querySelector<HTMLButtonElement>(".approval-btn--deny")?.click();
    expect(await decision).toBe(false);
    expect(node.querySelector(".approval")?.getAttribute("data-resolved")).toBe("denied");
  });

  it("falls back to the generic prompt with no message, and omits data-tool-name", async () => {
    const node = host();
    const decision = requestApproval(node, {});
    const card = node.querySelector(".approval");
    expect(card?.querySelector(".approval-body")?.textContent).toBe("Approve this action?");
    expect(card?.hasAttribute("data-tool-name")).toBe(false);
    node.querySelector<HTMLButtonElement>(".approval-btn--deny")?.click();
    await decision;
  });

  it("aborting the signal resolves the card as denied", async () => {
    const node = host();
    const controller = new AbortController();
    const decision = requestApproval(
      node,
      { message: "Approve x?" },
      { signal: controller.signal },
    );
    controller.abort();
    expect(await decision).toBe(false);
    expect(node.querySelector(".approval")?.getAttribute("data-resolved")).toBe("denied");
  });

  it("a decision before the abort wins; the late abort does not overwrite it", async () => {
    const node = host();
    const controller = new AbortController();
    const decision = requestApproval(
      node,
      { message: "Approve x?" },
      { signal: controller.signal },
    );
    node.querySelector<HTMLButtonElement>(".approval-btn--approve")?.click();
    controller.abort();
    expect(await decision).toBe(true);
    expect(node.querySelector(".approval")?.getAttribute("data-resolved")).toBe("approved");
  });

  it("an already-aborted signal denies immediately", async () => {
    const node = host();
    const controller = new AbortController();
    controller.abort();
    const decision = requestApproval(
      node,
      { message: "Approve x?" },
      { signal: controller.signal },
    );
    expect(await decision).toBe(false);
    expect(node.querySelector(".approval")?.getAttribute("data-resolved")).toBe("denied");
  });
});

describe("editing the arguments before approving", () => {
  const ARGS = { id: 7, note: "before" };

  function open(onEdit?: (a: Record<string, unknown>) => void): {
    node: HTMLElement;
    decision: Promise<boolean>;
  } {
    const node = host();
    const decision = requestApproval(
      node,
      { toolName: "update_row", args: ARGS },
      onEdit === undefined ? {} : { onEdit },
    );
    return { node, decision };
  }

  function field(node: HTMLElement): HTMLTextAreaElement {
    return node.querySelector(".approval-args") as HTMLTextAreaElement;
  }

  it("offers no editor when nothing can receive the edit", () => {
    // AG-UI gates this on the agent's own `approveWithEdits` capability, and a
    // card that let a user rewrite arguments the server discards is worse than
    // one that never offered.
    const { node } = open();

    expect(node.querySelector(".approval-args")).toBeNull();
  });

  it("shows the call's arguments as editable JSON", () => {
    const { node } = open(() => {});

    expect(JSON.parse(field(node).value)).toEqual(ARGS);
  });

  it("reports what the user wrote, not what was proposed", async () => {
    const seen: Record<string, unknown>[] = [];
    const { node, decision } = open((a) => seen.push(a));

    field(node).value = JSON.stringify({ id: 7, note: "after" });
    node.querySelector<HTMLButtonElement>(".approval-btn--approve")?.click();

    expect(await decision).toBe(true);
    expect(seen).toEqual([{ id: 7, note: "after" }]);
  });

  it("reports nothing when the arguments were left alone", async () => {
    // So a server can tell "approved as proposed" from "approved, but like
    // this" -- `editedArgs` rides only when something actually changed.
    const seen: unknown[] = [];
    const { node, decision } = open((a) => seen.push(a));

    node.querySelector<HTMLButtonElement>(".approval-btn--approve")?.click();

    expect(await decision).toBe(true);
    expect(seen).toEqual([]);
  });

  it("refuses to approve unparseable JSON, and says so on the card", () => {
    let resolved = false;
    const { node, decision } = open(() => {});
    void decision.then(() => {
      resolved = true;
    });

    field(node).value = "{ not json";
    node.querySelector<HTMLButtonElement>(".approval-btn--approve")?.click();

    // Approving what the user did not write -- the original arguments -- is the
    // one outcome they cannot see coming, so the card stays open instead.
    expect(resolved).toBe(false);
    const error = node.querySelector(".approval-error") as HTMLElement;
    expect(error.hidden).toBe(false);
    expect(error.getAttribute("role")).toBe("alert");
  });

  it("refuses arguments that parse but are not an object", () => {
    let resolved = false;
    const { node, decision } = open(() => {});
    void decision.then(() => {
      resolved = true;
    });

    field(node).value = "[1, 2]";
    node.querySelector<HTMLButtonElement>(".approval-btn--approve")?.click();

    expect(resolved).toBe(false);
    expect((node.querySelector(".approval-error") as HTMLElement).hidden).toBe(false);
  });

  it("lets a corrected edit through after a refused one", async () => {
    const seen: Record<string, unknown>[] = [];
    const { node, decision } = open((a) => seen.push(a));

    field(node).value = "{ not json";
    node.querySelector<HTMLButtonElement>(".approval-btn--approve")?.click();
    field(node).value = JSON.stringify({ id: 8 });
    node.querySelector<HTMLButtonElement>(".approval-btn--approve")?.click();

    expect(await decision).toBe(true);
    expect(seen).toEqual([{ id: 8 }]);
    expect((node.querySelector(".approval-error") as HTMLElement).hidden).toBe(true);
  });

  it("denies without asking about the edit", async () => {
    const seen: unknown[] = [];
    const { node, decision } = open((a) => seen.push(a));

    field(node).value = JSON.stringify({ id: 9 });
    node.querySelector<HTMLButtonElement>(".approval-btn--deny")?.click();

    expect(await decision).toBe(false);
    expect(seen).toEqual([]);
  });
});

describe("editing through the argument projection", () => {
  const DISPLAYS: ArgumentDisplays = new Map<string, ArgumentDisplay>([
    ["title", { title: "Event title" }],
    ["day", { title: "Day", format: "date" }],
    [
      "calendar",
      {
        title: "Calendar",
        choices: [
          { const: "team", title: "Team" },
          { const: "home", title: "Personal" },
        ],
      },
    ],
    ["trace_id", { hidden: true }],
  ]);
  const ARGS = {
    title: "Retro",
    day: "2026-08-15",
    start_hour: 10,
    remind: true,
    calendar: "team",
    trace_id: "t-1",
  };

  function open(
    args: Record<string, unknown> = ARGS,
    displays: ArgumentDisplays | null = DISPLAYS,
  ): { node: HTMLElement; decision: Promise<boolean>; seen: Record<string, unknown>[] } {
    const node = host();
    const seen: Record<string, unknown>[] = [];
    const decision = requestApproval(
      node,
      { toolName: "create_event", args },
      {
        onEdit: (edited) => seen.push(edited),
        ...(displays === null ? {} : { display: { arguments: displays } }),
      },
    );
    return { node, decision, seen };
  }

  function button(node: HTMLElement, selector: string): HTMLButtonElement {
    return node.querySelector(selector) as HTMLButtonElement;
  }

  function control<T extends HTMLElement>(node: HTMLElement, key: string): T {
    return node.querySelector(`.approval-field[data-key="${key}"] .approval-field-input`) as T;
  }

  function approve(node: HTMLElement): void {
    button(node, ".approval-btn--approve").click();
  }

  function settled(decision: Promise<boolean>): () => boolean {
    let done = false;
    void decision.then(() => {
      done = true;
    });
    return () => done;
  }

  it("reads the call as a labelled list with Edit and Edit as JSON, and no field open", () => {
    const { node } = open();

    const labels = [...node.querySelectorAll(".approval-edit .tool-call-field-label")].map(
      (label) => label.textContent,
    );
    expect(labels).toEqual(["Event title", "Day", "Start hour", "Remind", "Calendar"]);
    expect(button(node, ".approval-mode--fields").textContent).toBe("Edit");
    expect(button(node, ".approval-mode--json").textContent).toBe("Edit as JSON");
    expect((node.querySelector(".approval-fields") as HTMLElement).hidden).toBe(true);
    expect((node.querySelector(".approval-args") as HTMLElement).hidden).toBe(true);
  });

  it("approves as proposed from the list, with no edit reported", async () => {
    const { node, decision, seen } = open();

    approve(node);

    expect(await decision).toBe(true);
    expect(seen).toEqual([]);
  });

  it("opens one field per shown argument, labelled by its title, and leaves the hidden one out", () => {
    const { node } = open();

    button(node, ".approval-mode--fields").click();

    const fields = node.querySelector(".approval-fields") as HTMLElement;
    expect(fields.hidden).toBe(false);
    expect((node.querySelector(".tool-call-fields") as HTMLElement).hidden).toBe(true);
    expect((node.querySelector(".approval-modes") as HTMLElement).hidden).toBe(true);
    const rows = [...fields.querySelectorAll<HTMLElement>(".approval-field")].map((row) => [
      row.getAttribute("data-key"),
      row.querySelector(".approval-field-label")?.textContent,
      row.getAttribute("data-kind"),
    ]);
    expect(rows).toEqual([
      ["title", "Event title", "text"],
      ["day", "Day", "date"],
      ["start_hour", "Start hour", "number"],
      ["remind", "Remind", "checkbox"],
      ["calendar", "Calendar", "select"],
    ]);
    expect(control<HTMLInputElement>(node, "title").type).toBe("text");
    expect(control<HTMLInputElement>(node, "title").value).toBe("Retro");
    expect(control<HTMLInputElement>(node, "day").type).toBe("date");
    expect(control<HTMLInputElement>(node, "day").value).toBe("2026-08-15");
    expect(control<HTMLInputElement>(node, "start_hour").type).toBe("number");
    expect(control<HTMLInputElement>(node, "start_hour").value).toBe("10");
    expect(control<HTMLInputElement>(node, "remind").type).toBe("checkbox");
    expect(control<HTMLInputElement>(node, "remind").checked).toBe(true);
    const select = control<HTMLSelectElement>(node, "calendar");
    expect([...select.options].map((option) => option.textContent)).toEqual(["Team", "Personal"]);
    expect(select.selectedIndex).toBe(0);
  });

  it("focuses the first field when the form opens", () => {
    const { node } = open();

    button(node, ".approval-mode--fields").click();

    expect(document.activeElement).toBe(control(node, "title"));
  });

  it("approves an untouched form as proposed, with no edit reported", async () => {
    const { node, decision, seen } = open();

    button(node, ".approval-mode--fields").click();
    approve(node);

    expect(await decision).toBe(true);
    expect(seen).toEqual([]);
  });

  it("reports each field in its own type, the hidden argument unchanged, in the call's order", async () => {
    const { node, decision, seen } = open();

    button(node, ".approval-mode--fields").click();
    control<HTMLInputElement>(node, "title").value = "Retro, moved";
    control<HTMLInputElement>(node, "day").value = "2026-08-16";
    control<HTMLInputElement>(node, "start_hour").value = "11.5";
    control<HTMLInputElement>(node, "remind").checked = false;
    control<HTMLSelectElement>(node, "calendar").selectedIndex = 1;
    approve(node);

    expect(await decision).toBe(true);
    expect(seen).toEqual([
      {
        title: "Retro, moved",
        day: "2026-08-16",
        start_hour: 11.5,
        remind: false,
        calendar: "home",
        trace_id: "t-1",
      },
    ]);
    expect(Object.keys(seen[0] ?? {})).toEqual(Object.keys(ARGS));
  });

  it("refuses an emptied number field on the card, naming it, and lets the corrected one through", async () => {
    const { node, decision, seen } = open();
    const done = settled(decision);

    button(node, ".approval-mode--fields").click();
    const hour = control<HTMLInputElement>(node, "start_hour");
    hour.value = "";
    approve(node);
    await Promise.resolve();

    expect(done()).toBe(false);
    const error = node.querySelector(".approval-error") as HTMLElement;
    expect(error.hidden).toBe(false);
    expect(error.getAttribute("role")).toBe("alert");
    expect(error.textContent).toContain("Start hour");
    expect(hour.getAttribute("aria-invalid")).toBe("true");
    expect(document.activeElement).toBe(hour);

    hour.value = "12";
    approve(node);

    expect(await decision).toBe(true);
    expect(seen).toEqual([{ ...ARGS, start_hour: 12 }]);
    expect(error.hidden).toBe(true);
    expect(hour.hasAttribute("aria-invalid")).toBe(false);
  });

  it("refuses a number field that reads as no finite number, which JSON cannot carry", async () => {
    const { node, decision } = open();
    const done = settled(decision);

    button(node, ".approval-mode--fields").click();
    control<HTMLInputElement>(node, "start_hour").value = "1e999";
    approve(node);
    await Promise.resolve();

    expect(done()).toBe(false);
    expect((node.querySelector(".approval-error") as HTMLElement).hidden).toBe(false);
  });

  it("refuses an emptied date field", async () => {
    const { node, decision } = open();
    const done = settled(decision);

    button(node, ".approval-mode--fields").click();
    control<HTMLInputElement>(node, "day").value = "";
    approve(node);
    await Promise.resolve();

    expect(done()).toBe(false);
    expect(node.querySelector(".approval-error")?.textContent).toContain("Day");
  });

  it("keeps an emptied text field as an empty string rather than dropping the key", async () => {
    const { node, decision, seen } = open();

    button(node, ".approval-mode--fields").click();
    control<HTMLInputElement>(node, "title").value = "";
    approve(node);

    expect(await decision).toBe(true);
    expect(seen).toEqual([{ ...ARGS, title: "" }]);
  });

  it("opens today's JSON field from Edit as JSON, which reports what was written", async () => {
    const { node, decision, seen } = open();

    button(node, ".approval-mode--json").click();
    const field = node.querySelector(".approval-args") as HTMLTextAreaElement;
    expect(field.hidden).toBe(false);
    expect(document.activeElement).toBe(field);
    expect(JSON.parse(field.value)).toEqual(ARGS);
    expect((node.querySelector(".approval-fields") as HTMLElement).hidden).toBe(true);
    field.value = JSON.stringify({ title: "Other" });
    approve(node);

    expect(await decision).toBe(true);
    expect(seen).toEqual([{ title: "Other" }]);
  });

  it("refuses unparseable JSON from Edit as JSON, as the card always has", async () => {
    const { node, decision } = open();
    const done = settled(decision);

    button(node, ".approval-mode--json").click();
    (node.querySelector(".approval-args") as HTMLTextAreaElement).value = "{ not json";
    approve(node);
    await Promise.resolve();

    expect(done()).toBe(false);
    expect(node.querySelector(".approval-error")?.textContent).toBe(
      "That is not valid JSON, so nothing was sent.",
    );
  });

  it("denies an edited form without reporting the edit", async () => {
    const { node, decision, seen } = open();

    button(node, ".approval-mode--fields").click();
    control<HTMLInputElement>(node, "title").value = "Changed";
    button(node, ".approval-btn--deny").click();

    expect(await decision).toBe(false);
    expect(seen).toEqual([]);
  });

  it.each([
    ["no projection", ARGS, null],
    ["a nested value", { ...ARGS, attendees: ["a", "b"] }, DISPLAYS],
    ["a nested object", { ...ARGS, place: { room: 4 } }, DISPLAYS],
    ["every argument hidden", { trace_id: "t" }, DISPLAYS],
    ["no arguments at all", {}, DISPLAYS],
  ])("falls back to today's open JSON field for %s", (_case, args, displays) => {
    const { node } = open(args, displays);

    const field = node.querySelector(".approval-args") as HTMLTextAreaElement;
    expect(field.hidden).toBe(false);
    expect(JSON.parse(field.value)).toEqual(args);
    expect(node.querySelector(".approval-modes")).toBeNull();
    expect(node.querySelector(".approval-fields")).toBeNull();
    expect(node.querySelector(".tool-call-fields")).toBeNull();
  });

  it("keeps a nested value under a hidden key, and still offers the form", async () => {
    const args = { title: "Retro", trace_id: { span: 3 } };
    const { node, decision, seen } = open(args);

    button(node, ".approval-mode--fields").click();
    control<HTMLInputElement>(node, "title").value = "Moved";
    approve(node);

    expect(await decision).toBe(true);
    expect(seen).toEqual([{ title: "Moved", trace_id: { span: 3 } }]);
  });

  it("keeps a null value null when its field is left empty, and sends what is typed", async () => {
    const args = { title: "Retro", note: null };
    const untouched = open(args);
    button(untouched.node, ".approval-mode--fields").click();
    expect(control<HTMLInputElement>(untouched.node, "note").value).toBe("");
    approve(untouched.node);
    expect(await untouched.decision).toBe(true);
    expect(untouched.seen).toEqual([]);

    const typed = open(args);
    button(typed.node, ".approval-mode--fields").click();
    control<HTMLInputElement>(typed.node, "note").value = "bring slides";
    approve(typed.node);
    expect(await typed.decision).toBe(true);
    expect(typed.seen).toEqual([{ title: "Retro", note: "bring slides" }]);
  });

  it("offers an empty first choice for a null enumerated value, which keeps it null", async () => {
    const args = { title: "Retro", calendar: null };
    const untouched = open(args);
    button(untouched.node, ".approval-mode--fields").click();
    const select = control<HTMLSelectElement>(untouched.node, "calendar");
    expect([...select.options].map((option) => option.textContent)).toEqual([
      "None",
      "Team",
      "Personal",
    ]);
    expect(select.selectedIndex).toBe(0);
    approve(untouched.node);
    expect(await untouched.decision).toBe(true);
    expect(untouched.seen).toEqual([]);

    const chosen = open(args);
    button(chosen.node, ".approval-mode--fields").click();
    control<HTMLSelectElement>(chosen.node, "calendar").selectedIndex = 1;
    approve(chosen.node);
    expect(await chosen.decision).toBe(true);
    expect(chosen.seen).toEqual([{ title: "Retro", calendar: "team" }]);
  });

  it("draws a choice the server gave no title as its value", () => {
    const displays: ArgumentDisplays = new Map([
      ["size", { choices: [{ const: 2 }, { const: 4 }] }],
    ]);
    const { node } = open({ size: 4 }, displays);

    button(node, ".approval-mode--fields").click();

    const select = control<HTMLSelectElement>(node, "size");
    expect([...select.options].map((option) => option.textContent)).toEqual(["2", "4"]);
    expect(select.selectedIndex).toBe(1);
  });

  it("edits a value that is not among the choices as its own type, rather than replacing it", () => {
    const { node } = open({ ...ARGS, calendar: "archived" });

    button(node, ".approval-mode--fields").click();

    expect(control<HTMLInputElement>(node, "calendar").value).toBe("archived");
    expect(
      node.querySelector('.approval-field[data-key="calendar"]')?.getAttribute("data-kind"),
    ).toBe("text");
  });

  it.each([
    ["a date and time", "2026-08-15T10:00:00Z"],
    ["a day no calendar has", "2026-02-30"],
  ])("edits %s in a date format as text, so it survives untouched", async (_case, day) => {
    const { node, decision, seen } = open({ ...ARGS, day });

    button(node, ".approval-mode--fields").click();
    expect(control<HTMLInputElement>(node, "day").type).toBe("text");
    approve(node);

    expect(await decision).toBe(true);
    expect(seen).toEqual([]);
  });

  it("edits a multi-line string in a text area, so its line breaks survive", async () => {
    const { node, decision, seen } = open({ title: "Retro", note: "one\ntwo" });

    button(node, ".approval-mode--fields").click();
    const note = control(node, "note");
    expect(note.tagName).toBe("TEXTAREA");
    expect((note as HTMLTextAreaElement).value).toBe("one\ntwo");
    approve(node);

    expect(await decision).toBe(true);
    expect(seen).toEqual([]);
  });

  it("ignores the projection when nothing can receive an edit", () => {
    const node = host();
    void requestApproval(
      node,
      { toolName: "create_event", args: ARGS },
      { display: { arguments: DISPLAYS } },
    );

    expect(node.querySelector(".approval-edit")).toBeNull();
    expect(node.querySelector(".tool-call-fields")).toBeNull();
  });
});
