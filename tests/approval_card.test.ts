import { afterEach, describe, expect, it, type Mock, vi } from "vitest";
import type { AlwaysAllowOutcome } from "../src/connectors/types.js";
import {
  type ArgumentDisplay,
  type ArgumentDisplays,
  parseArgumentDisplays,
} from "../src/tools/parse_argument_displays.js";
import { fillUiString } from "../src/ui/fill_ui_string.js";
import { requestApproval } from "../src/ui/interrupts/approval_card.js";
import type { PayloadDisplay } from "../src/ui/progress/readable_payload.js";
import { DEFAULT_UI_STRINGS } from "../src/ui/ui_strings.js";
import recorded from "./fixtures/connectors.json";
import { ASKED_VALUES } from "./helpers/asked_values.js";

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
    // Only the decision is left where the buttons were.
    expect(node.querySelector(".approval-btn, .approval-actions")).toBeNull();
    const last = card?.lastElementChild;
    expect(last?.getAttribute("part")).toBe("approval-decision");
    expect(last?.textContent).toBe("approved by you");
  });

  it("resolves false on deny and marks the card denied", async () => {
    const node = host();
    const decision = requestApproval(node, { message: "Approve x?" });
    node.querySelector<HTMLButtonElement>(".approval-btn--deny")?.click();
    expect(await decision).toBe(false);
    expect(node.querySelector(".approval")?.getAttribute("data-resolved")).toBe("denied");
    expect(node.querySelector(".approval-decision")?.textContent).toBe("declined by you");
    expect(node.querySelector(".approval-btn")).toBeNull();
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

describe("the values an approval card lists", () => {
  it.each([
    ["en", ASKED_VALUES.english],
    ["de-DE", ASKED_VALUES.comma],
  ])("writes every digit and tells the empties apart in %s", (locale, drawn) => {
    const node = host();
    void requestApproval(
      node,
      { toolName: "x", args: ASKED_VALUES.args },
      { onEdit: () => {}, display: { locale } },
    );
    expect(ASKED_VALUES.drawn(node)).toEqual(drawn);
  });

  it("writes a date-time with its seconds", () => {
    const node = host();
    const display = { locale: "en-GB", arguments: new Map([["at", { format: "date-time" }]]) };
    const request = { toolName: "x", args: { at: "2026-08-14T10:00:07" } };
    void requestApproval(node, request, { onEdit: () => {}, display });
    expect(ASKED_VALUES.drawn(node)).toEqual(["14 Aug 2026, 10:00:07"]);
  });
});

describe("control characters in a call the card lists", () => {
  // None of these draws as anything, and JSON leaves the DEL and the C1 ones as they are.
  const ARGS = {
    "no\u0085te": "pay\u007fee\u001b",
    typed: "\\u200b \\u0085",
    amount: 1,
  };
  const NESTED = {
    meta: { "k\u009f": "v\u0085" },
    tags: ["a\u007f", ["b\r"]],
    rows: [{ "c\u0000": "d\u0090" }],
  };

  function open(args: Record<string, unknown>): {
    node: HTMLElement;
    seen: Record<string, unknown>[];
    approve: () => void;
  } {
    const node = host();
    const seen: Record<string, unknown>[] = [];
    void requestApproval(
      node,
      { toolName: "pay", args },
      { onEdit: (edited) => seen.push(edited), display: { arguments: new Map() } },
    );
    const approve = () => node.querySelector<HTMLButtonElement>(".approval-btn--approve")?.click();
    return { node, seen, approve };
  }

  const texts = (node: HTMLElement, selector: string) =>
    [...node.querySelectorAll(`.approval-edit > .tool-call-fields ${selector}`)].map(
      (each) => each.textContent,
    );

  it("lists each one in a key and in a value as its escape", () => {
    const { node } = open(ARGS);

    expect(texts(node, ".tool-call-field-label")).toEqual([
      String.raw`No\u0085te`,
      "Typed",
      "Amount",
    ]);
    // Text that already reads as an escape lists as it is, so the list alone does not tell them apart.
    expect(texts(node, "[data-kind]")).toEqual([
      String.raw`pay\u007fee\u001b`,
      String.raw`\u200b \u0085`,
      "1",
    ]);
  });

  it("does so in nested values and in the items of lists", () => {
    const list = open(NESTED).node.querySelector(".approval-edit > .tool-call-fields");

    for (const escaped of [
      String.raw`K\u009f`,
      String.raw`v\u0085`,
      String.raw`a\u007f`,
      String.raw`b\u000d`,
      String.raw`C\u0000`,
      String.raw`d\u0090`,
    ]) {
      expect(list?.textContent).toContain(escaped);
    }
    expect(list?.textContent).not.toMatch(/\p{Cc}/u);
  });

  it("labels a field of the form with the escape, and names it so when it refuses", () => {
    const { node, seen, approve } = open({ "no\u007fte": 1 });
    node.querySelector<HTMLButtonElement>(".approval-mode--fields")?.click();
    const input = node.querySelector(".approval-field-input") as HTMLInputElement;
    const label = String.raw`No\u007fte`;
    expect(node.querySelector(".approval-field-label")?.textContent).toBe(label);

    input.value = "";
    approve();

    expect(node.querySelector(".approval-error")?.textContent).toBe(
      fillUiString(DEFAULT_UI_STRINGS.approvalFieldInvalid, { field: label }),
    );
    expect(node.querySelector(".approval-field")?.getAttribute("data-key")).toBe("no\u007fte");

    input.value = "2";
    approve();

    expect(seen).toStrictEqual([{ "no\u007fte": 2 }]);
  });

  it("spells them in the prompt, which a server writes from the raw arguments", () => {
    const node = host();
    const request = { message: 'Approve pay({"to":"no\u007fte"})?', toolName: "pay" };

    void requestApproval(node, request);

    expect(node.querySelector(".approval-body")?.textContent).toBe(
      String.raw`Approve pay({"to":"no\u007fte"})?`,
    );
    expect(request.message).toBe('Approve pay({"to":"no\u007fte"})?');
  });

  it("asks in its own words when a host's store holds a null prompt", () => {
    const node = host();
    const stored = JSON.parse('{"message":null,"toolName":"pay"}');

    void requestApproval(node, stored);

    expect(node.querySelector(".approval-body")?.textContent).toBe("Approve this action?");
  });

  it("approves a call left alone as it was proposed", () => {
    const { seen, approve } = open(ARGS);

    approve();

    expect(seen).toEqual([]);
  });

  it("sends the original characters beside a field that was edited", () => {
    const { node, seen, approve } = open(ARGS);
    node.querySelector<HTMLButtonElement>(".approval-mode--fields")?.click();
    const [note, typed, amount] = [
      ...node.querySelectorAll<HTMLInputElement>(".approval-field-input"),
    ];
    expect([note?.value, typed?.value]).toEqual(["pay\u007fee\u001b", "\\u200b \\u0085"]);

    (amount as HTMLInputElement).value = "2";
    approve();

    expect(seen).toStrictEqual([
      { "no\u0085te": "pay\u007fee\u001b", typed: "\\u200b \\u0085", amount: 2 },
    ]);
  });

  it("sends the original characters from the JSON field", () => {
    const { node, seen, approve } = open({ ...ARGS, ...NESTED });
    node.querySelector<HTMLButtonElement>(".approval-mode--json")?.click();
    const field = node.querySelector(".approval-args") as HTMLTextAreaElement;
    expect(field.value).toBe(JSON.stringify({ ...ARGS, ...NESTED }, null, 2));

    field.value = field.value.replace('"amount": 1', '"amount": 2');
    approve();

    expect(seen).toStrictEqual([{ ...ARGS, ...NESTED, amount: 2 }]);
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

  /** The JSON field, opened from Edit as JSON. */
  function field(node: HTMLElement): HTMLTextAreaElement {
    const mode = node.querySelector<HTMLElement>(".approval-modes:not([hidden]) button");
    mode?.click();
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

  it("reports nothing when the JSON was opened and left alone", async () => {
    const seen: unknown[] = [];
    const { node, decision } = open((a) => seen.push(a));

    expect(field(node).hidden).toBe(false);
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
    expect(node.querySelector(".approval-error")).toBeNull();
  });

  it("leaves no way to edit a call that was answered, and shows what was sent", async () => {
    const { node, decision } = open(() => undefined);
    const sent = JSON.stringify({ id: 8 });
    field(node).value = sent;
    node.querySelector<HTMLButtonElement>(".approval-btn--approve")?.click();
    await decision;
    expect(node.querySelector(".approval-mode")).toBeNull();
    expect(field(node).disabled).toBe(true);
    expect(field(node).value).toBe(sent);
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

  it.each<[string]>([[".approval-btn--approve"], [".approval-btn--deny"]])(
    "leaves no field of the form editable once %s answered the call",
    async (answer) => {
      const { node, decision } = open();
      button(node, ".approval-mode--fields").click();
      const fields = [...node.querySelectorAll<HTMLInputElement>(".approval-field-input")];
      expect(fields.map((each) => each.disabled)).toEqual([false, false, false, false, false]);

      button(node, answer).click();
      await decision;
      expect(fields.map((each) => each.disabled)).toEqual([true, true, true, true, true]);
    },
  );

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

  it.each<[string, Record<string, unknown>, ArgumentDisplays | null, string]>([
    ["no projection", ARGS, null, "Retro"],
    ["a list", { ...ARGS, attendees: ["Ana", "Bo"] }, DISPLAYS, "Bo"],
    ["an object", { ...ARGS, place: { room: "Oak" } }, DISPLAYS, "Oak"],
    [
      "a null described as an object",
      { title: "Retro", place: null },
      new Map([["place", { properties: new Map([["city", { title: "Town" }]]) }]]),
      "None",
    ],
    [
      "a null described as a list",
      { title: "Retro", place: null },
      new Map([["place", { items: { format: "date" } }]]),
      "None",
    ],
  ])("reads a call with %s as the list with Edit as JSON alone", (_case, args, displays, shown) => {
    const { node } = open(args, displays);

    expect(node.querySelector<HTMLElement>(".approval-args")?.hidden).toBe(true);
    expect(node.querySelector(".approval-edit > .tool-call-fields")?.textContent).toContain(shown);
    expect(
      [...node.querySelectorAll(".approval-modes > button")].map((each) => each.textContent),
    ).toEqual(["Edit as JSON"]);
    expect(node.querySelector(".approval-fields")).toBeNull();
  });

  it("shows every nested value of a call with its label, and edits it from Edit as JSON", async () => {
    const args = {
      name: "Acme",
      address: { address_1: "1 Main St", city: "Lyon", state: "ARA", zip_code: "69001" },
      loan: {},
      companies: [
        {
          role: "Owner",
          name: "Acme Holding",
          members: [{ email: "a@acme.test", first_name: "Ana", last_name: "Roy" }],
        },
      ],
    };
    const { node, decision, seen } = open(args, null);
    const list = node.querySelector(".approval-edit > .tool-call-fields") as HTMLElement;
    const text = (name: string) =>
      [...list.querySelectorAll(name)].map((cell) => cell.textContent).join("|");

    expect(text("dt")).toBe(
      "Name|Address|Address 1|City|State|Zip code|Loan|Companies|Role|Name|Members|Email|First name|Last name",
    );
    expect(text("dd:not(:has(dl))")).toBe(
      "Acme|1 Main St|Lyon|ARA|69001|Empty object|Owner|Acme Holding|a@acme.test|Ana|Roy",
    );

    button(node, ".approval-mode--json").click();
    const field = node.querySelector(".approval-args") as HTMLTextAreaElement;
    expect([list.hidden, field.hidden]).toEqual([true, false]);
    expect(document.activeElement).toBe(field);
    expect(JSON.parse(field.value)).toEqual(args);
    field.value = JSON.stringify({ ...args, address: { city: "Nice" } });
    approve(node);
    expect(await decision).toBe(true);
    expect(seen).toEqual([{ ...args, address: { city: "Nice" } }]);
  });

  it("approves a nested call as proposed from the list", async () => {
    const { node, decision, seen } = open({ place: { room: 4 } }, null);

    approve(node);

    expect(await decision).toBe(true);
    expect(seen).toEqual([]);
  });

  it.each([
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

  it("still gives plain text its field where the argument is described as an object", () => {
    const nested: ArgumentDisplay = { properties: new Map([["city", { title: "Town" }]]) };
    const { node } = open({ place: "Lyon" }, new Map([["place", nested]]));

    button(node, ".approval-mode--fields").click();
    expect(control<HTMLInputElement>(node, "place").value).toBe("Lyon");
  });

  it("gives a null scalar its text field when the call leaves a nested argument out", async () => {
    const nested: ArgumentDisplay = { properties: new Map([["city", { title: "Town" }]]) };
    const { node, decision, seen } = open({ note: null }, new Map([["place", nested]]));

    button(node, ".approval-mode--fields").click();
    control<HTMLInputElement>(node, "note").value = "Bring slides";
    approve(node);

    expect(await decision).toBe(true);
    expect(seen).toEqual([{ note: "Bring slides" }]);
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

describe("a connector's call: its provenance line and Always allow", () => {
  const CONNECTOR = recorded.approvalFinished.outcome.interrupts[0]?.metadata as {
    kind: string;
    connector: Record<string, unknown>;
  };
  const READ_ONLY = recorded.readOnly.approvalFinished.outcome.interrupts[0]?.metadata;

  function always(outcome: Promise<AlwaysAllowOutcome> = Promise.resolve({ kind: "saved" })): {
    tool: string;
    save: Mock<(connectorId: string) => Promise<AlwaysAllowOutcome>>;
  } {
    return { tool: "delete_issue", save: vi.fn((_connectorId: string) => outcome) };
  }

  function tick(node: ParentNode): HTMLInputElement {
    const box = node.querySelector<HTMLInputElement>(".approval-always input") as HTMLInputElement;
    box.checked = true;
    return box;
  }

  async function settled(): Promise<void> {
    for (let i = 0; i < 5; i += 1) {
      await Promise.resolve();
    }
  }

  it("names the connector under the prompt, as text", () => {
    const node = host();
    void requestApproval(node, { message: "Approve?" }, { metadata: CONNECTOR });
    const card = node.querySelector(".approval") as HTMLElement;
    const line = card.querySelector(".connector-provenance");
    expect(line?.textContent).toBe("From Linear (mcp.linear.app), your connector");
    expect(line?.previousElementSibling?.className).toBe("approval-body");
    expect(card.querySelector(".approval-always")).toBeNull();
  });

  it("writes the unseen characters of the connector and the tool as escapes", async () => {
    const node = host();
    const connector = { id: "1", name: "Mail\u202eevil", host: "a\u200b.example", editable: true };
    const { save } = always(Promise.reject(new Error("offline")));
    const alwaysAllow = { tool: "se\u200bnd", save };
    void requestApproval(node, {}, { metadata: { connector }, alwaysAllow });
    expect(node.querySelector(".connector-provenance")?.textContent).toBe(
      String.raw`From Mail\u202eevil (a\u200b.example), your connector`,
    );
    expect(node.querySelector(".approval-always")?.textContent).toBe(
      String.raw`Always allow se\u200bnd`,
    );
    tick(node);
    node.querySelector<HTMLButtonElement>(".approval-btn--approve")?.click();
    await settled();
    expect(node.textContent).toContain(String.raw`se\u200bnd`);
    expect(node.textContent).not.toMatch(/[\u200b\u202e]/);
  });

  it("offers Always allow beside the line, unticked, before the buttons", () => {
    const node = host();
    void requestApproval(node, {}, { metadata: CONNECTOR, alwaysAllow: always() });
    const label = node.querySelector(".approval-always") as HTMLElement;
    expect(label.getAttribute("part")).toBe("approval-always");
    expect(label.textContent).toBe("Always allow delete_issue");
    expect(label.querySelector("input")?.checked).toBe(false);
    expect(label.previousElementSibling?.className).toBe("connector-provenance");
    expect(label.nextElementSibling?.className).toBe("approval-actions");
  });

  it.each([
    ["no metadata", undefined],
    ["no connector", { kind: "approval" }],
    ["a connector missing its host", { connector: { id: "1", name: "Linear" } }],
  ])("draws neither the line nor the box for %s", (_case, metadata) => {
    const node = host();
    void requestApproval(node, {}, { metadata, alwaysAllow: always() });
    expect(node.querySelector(".connector-provenance")).toBeNull();
    expect(node.querySelector(".approval-always")).toBeNull();
  });

  it("still asks, and resolves on Approve, for connector-less metadata with an alwaysAllow", async () => {
    const node = host();
    const alwaysAllow = always();
    const decision = requestApproval(node, {}, { metadata: { kind: "approval" }, alwaysAllow });
    expect(node.querySelector(".approval-always")).toBeNull();
    (node.querySelector(".approval-btn--approve") as HTMLButtonElement).click();
    expect(await decision).toBe(true);
    expect(alwaysAllow.save).not.toHaveBeenCalled();
  });

  it("offers no box for a connector the caller may not edit, only the line that each call asks", () => {
    const node = host();
    expect(READ_ONLY?.connector.editable).toBe(false);
    void requestApproval(node, {}, { metadata: READ_ONLY, alwaysAllow: always() });
    expect(node.querySelector(".connector-provenance")?.textContent).toBe(
      "From Shared wiki (mcp.wiki.example), a shared connector",
    );
    expect(node.querySelector(".approval-always")).toBeNull();
    const asks = node.querySelector(".approval-always-asks") as HTMLElement;
    expect(asks.getAttribute("part")).toBe("approval-always-asks");
    expect(asks.textContent).toBe("Every call to a shared connector asks you first.");
    expect(asks.previousElementSibling?.className).toBe("connector-provenance");
    expect(asks.nextElementSibling?.className).toBe("approval-actions");
  });

  it("offers no box for a tool the caller may not always allow, only the line that it asks", async () => {
    const node = host();
    const alwaysAllow = always();
    const metadata = { connector: { ...CONNECTOR.connector, canAlwaysAllow: false } };
    const decision = requestApproval(node, {}, { metadata, alwaysAllow });
    expect(node.querySelector(".connector-provenance")?.textContent).toBe(
      "From Linear (mcp.linear.app), your connector",
    );
    expect(node.querySelector(".approval-always")).toBeNull();
    const asks = node.querySelectorAll<HTMLElement>(".approval-always-asks");
    expect([...asks].map((line) => line.textContent)).toEqual([
      "Every call to this tool asks you first.",
    ]);
    expect(asks[0]?.getAttribute("part")).toBe("approval-always-asks");
    expect(asks[0]?.previousElementSibling?.className).toBe("connector-provenance");
    expect(asks[0]?.nextElementSibling?.className).toBe("approval-actions");
    node.querySelector<HTMLButtonElement>(".approval-btn--approve")?.click();
    expect(await decision).toBe(true);
    expect(alwaysAllow.save).not.toHaveBeenCalled();
  });

  it("says such a tool asks for a connector with no editable, and with no Always allow on offer", () => {
    const node = host();
    const connector = { id: "1", name: "Linear", host: "mcp.linear.app", canAlwaysAllow: false };
    void requestApproval(node, {}, { metadata: { connector } });
    expect(node.querySelector(".approval-always-asks")?.textContent).toBe(
      "Every call to this tool asks you first.",
    );
  });

  it.each([
    ["true", true],
    ["null", null],
    ["a string", "false"],
    ["zero", 0],
  ])("keeps the box when canAlwaysAllow is %s", (_case, canAlwaysAllow) => {
    const node = host();
    const metadata = { connector: { ...CONNECTOR.connector, canAlwaysAllow } };
    void requestApproval(node, {}, { metadata, alwaysAllow: always() });
    expect(node.querySelector(".approval-always")).not.toBeNull();
    expect(node.querySelector(".approval-always-asks")).toBeNull();
  });

  it.each([true, false])(
    "says a read-only connector is shared whatever its canAlwaysAllow, here %s",
    (canAlwaysAllow) => {
      const node = host();
      const metadata = { connector: { ...READ_ONLY?.connector, canAlwaysAllow } };
      void requestApproval(node, {}, { metadata, alwaysAllow: always() });
      expect(node.querySelector(".approval-always")).toBeNull();
      const asks = node.querySelectorAll(".approval-always-asks");
      expect([...asks].map((line) => line.textContent)).toEqual([
        "Every call to a shared connector asks you first.",
      ]);
    },
  );

  it("says a shared connector asks even where the chat offers no Always allow", () => {
    const node = host();
    void requestApproval(node, {}, { metadata: READ_ONLY });
    expect(node.querySelector(".approval-always-asks")).not.toBeNull();
  });

  it.each([
    ["an editable connector", { metadata: CONNECTOR }],
    ["no connector", { metadata: { kind: "approval", connector: { editable: false } } }],
  ])("draws no such line for %s", (_case, options) => {
    const node = host();
    void requestApproval(node, {}, { ...options, alwaysAllow: always() });
    expect(node.querySelector(".approval-always-asks")).toBeNull();
  });

  it("keeps the box for an older server's connector with no editable, which reads as shared", () => {
    const node = host();
    const connector = { id: "1", name: "Linear", host: "mcp.linear.app" };
    void requestApproval(
      node,
      {},
      { metadata: { kind: "approval", connector }, alwaysAllow: always() },
    );
    expect(node.querySelector(".approval-always")).not.toBeNull();
    expect(node.querySelector(".approval-always-asks")).toBeNull();
    expect(node.querySelector(".connector-provenance")?.textContent).toBe(
      "From Linear (mcp.linear.app), a shared connector",
    );
  });

  it("offers the box when editable is true, ignoring keys it does not know", () => {
    const node = host();
    const metadata = {
      connector: { ...CONNECTOR.connector, editable: true, sharedCredential: false, later: 1 },
    };
    void requestApproval(node, {}, { metadata, alwaysAllow: always() });
    expect(node.querySelector(".approval-always")).not.toBeNull();
  });

  it("writes nothing when approved with the box unticked", async () => {
    const node = host();
    const alwaysAllow = always();
    const decision = requestApproval(node, {}, { metadata: CONNECTOR, alwaysAllow });
    node.querySelector<HTMLButtonElement>(".approval-btn--approve")?.click();
    expect(await decision).toBe(true);
    expect(alwaysAllow.save).not.toHaveBeenCalled();
    expect(node.querySelector(".approval-always")).toBeNull();
  });

  it("writes nothing when denied with the box ticked", async () => {
    const node = host();
    const alwaysAllow = always();
    const decision = requestApproval(node, {}, { metadata: CONNECTOR, alwaysAllow });
    tick(node);
    node.querySelector<HTMLButtonElement>(".approval-btn--deny")?.click();
    expect(await decision).toBe(false);
    expect(alwaysAllow.save).not.toHaveBeenCalled();
    // A ticked box left there would say it was allowed.
    expect(node.querySelector(".approval-always")).toBeNull();
  });

  it("approves at once with the box ticked, never waiting on the write", async () => {
    const node = host();
    const alwaysAllow = always(new Promise<AlwaysAllowOutcome>(() => undefined));
    const decision = requestApproval(node, {}, { metadata: CONNECTOR, alwaysAllow });
    const box = tick(node);
    node.querySelector<HTMLButtonElement>(".approval-btn--approve")?.click();
    expect(await decision).toBe(true);
    expect(alwaysAllow.save).toHaveBeenCalledWith("1");
    expect(box.disabled).toBe(true);
  });

  it("approves even when the write throws before it starts, and says it was not saved", async () => {
    const node = host();
    const alwaysAllow = {
      tool: "delete_issue",
      save: (): Promise<AlwaysAllowOutcome> => {
        throw new Error("a connectors URL that does not parse");
      },
    };
    const decision = requestApproval(node, {}, { metadata: CONNECTOR, alwaysAllow });
    tick(node);
    node.querySelector<HTMLButtonElement>(".approval-btn--approve")?.click();
    expect(await decision).toBe(true);
    await settled();
    expect(node.querySelector(".approval-always-note")?.textContent).toBe(
      "Always allow delete_issue was not saved, so it will ask again next time.",
    );
  });

  it("keeps the ticked box once the write is saved", async () => {
    const node = host();
    const decision = requestApproval(node, {}, { metadata: CONNECTOR, alwaysAllow: always() });
    tick(node);
    node.querySelector<HTMLButtonElement>(".approval-btn--approve")?.click();
    await decision;
    await settled();
    expect(node.querySelector(".approval-always input")).not.toBeNull();
    expect(node.querySelector(".approval-always-note")).toBeNull();
  });

  it.each<[string, () => Promise<AlwaysAllowOutcome>, string]>([
    [
      "the server's rule when the policy refuses",
      () => Promise.resolve({ kind: "forbidden", rule: "You may not always allow delete_issue." }),
      "You may not always allow delete_issue.",
    ],
    [
      "that the tool asks every time, when the refusal names no rule",
      () => Promise.resolve({ kind: "forbidden", rule: null }),
      DEFAULT_UI_STRINGS.approvalToolAsks,
    ],
    [
      "a failure line when the write failed",
      () => Promise.resolve({ kind: "failed" }),
      "Always allow delete_issue was not saved, so it will ask again next time.",
    ],
    [
      "a failure line when the write threw",
      () => Promise.reject(new Error("offline")),
      "Always allow delete_issue was not saved, so it will ask again next time.",
    ],
  ])("shows %s in place of the box, the call still approved", async (_case, outcome, text) => {
    const node = host();
    const decision = requestApproval(
      node,
      {},
      { metadata: CONNECTOR, alwaysAllow: always(outcome()) },
    );
    tick(node);
    node.querySelector<HTMLButtonElement>(".approval-btn--approve")?.click();
    expect(await decision).toBe(true);
    await settled();
    expect(node.querySelector(".approval-always")).toBeNull();
    const note = node.querySelector(".approval-always-note") as HTMLElement;
    expect(note.textContent).toBe(text);
    expect(note.getAttribute("part")).toBe("approval-always-note");
    expect(note.getAttribute("role")).toBe("status");
    expect(node.querySelector(".approval")?.getAttribute("data-resolved")).toBe("approved");
  });
});

describe("requestApproval's Edit form, over keys that read alike", () => {
  const args = { user_id: 41, userId: 42, "": "no name", "\u200b": " ", owner_id: 7 };
  const display = parseArgumentDisplays({ owner_id: { title: "User id" } }) as ArgumentDisplays;

  function edit(onEdit: (edited: Record<string, unknown>) => void = () => {}): HTMLElement {
    const node = host();
    void requestApproval(node, { args }, { onEdit, display: { arguments: display } });
    node.querySelector<HTMLButtonElement>(".approval-mode--fields")?.click();
    return node.querySelector(".approval-fields") as HTMLElement;
  }

  const labels = (form: HTMLElement) =>
    [...form.querySelectorAll(".approval-field-label")].map((label) => label.textContent);

  it("labels each field as the list labels its row, and leaves a title alone", () => {
    expect(labels(edit())).toEqual(['"user_id"', '"userId"', '""', String.raw`\u200b`, "User id"]);
  });

  it("reads the keys the form shows, so a hidden one shares no label", () => {
    const node = host();
    const hidden = parseArgumentDisplays({ user_id: { "x-hidden": true } }) as ArgumentDisplays;
    void requestApproval(
      node,
      { args: { user_id: 41, userId: 42 } },
      { onEdit: () => {}, display: { arguments: hidden } },
    );

    expect(node.querySelector(".approval-field-label")?.textContent).toBe("User id");
  });

  it("holds each value as it is in its input, and sends the others as they came", () => {
    const onEdit = vi.fn();
    const form = edit(onEdit);
    const inputs = [...form.querySelectorAll<HTMLInputElement>(".approval-field-input")];
    expect(inputs.map((input) => input.value)).toEqual(["41", "42", "no name", " ", "7"]);

    (inputs[0] as HTMLInputElement).value = "43";
    form.closest(".approval")?.querySelector<HTMLButtonElement>(".approval-btn--approve")?.click();

    expect(onEdit).toHaveBeenCalledWith({ ...args, user_id: 43 });
  });

  it("names a refused field by the label it shows", () => {
    const form = edit();
    (form.querySelector(".approval-field-input") as HTMLInputElement).value = "";
    const card = form.closest(".approval") as HTMLElement;

    card.querySelector<HTMLButtonElement>(".approval-btn--approve")?.click();

    expect(card.querySelector(".approval-error")?.textContent).toContain('"user_id"');
  });
});

describe("editing a call nested too deep to send back", () => {
  /** `levels` objects, one in another, around a word that has to be read. */
  const within = (levels: number): Record<string, unknown> => {
    let value: unknown = "the last one";
    for (let level = 0; level < levels; level += 1) {
      value = { next: value };
    }
    return value as Record<string, unknown>;
  };
  const HIDDEN: ArgumentDisplays = new Map<string, ArgumentDisplay>([["next", { hidden: true }]]);

  function open(args: Record<string, unknown>, displays?: ArgumentDisplays) {
    const node = host();
    const onEdit = vi.fn();
    let redraw: (display: PayloadDisplay) => void = () => {};
    const decision = requestApproval(
      node,
      { toolName: "file_folder", args },
      {
        onEdit,
        ...(displays === undefined ? {} : { display: { arguments: displays } }),
        onDrawn: (handed) => {
          redraw = handed;
        },
      },
    );
    const one = <T extends HTMLElement>(selector: string) => node.querySelector(selector) as T;
    const field = one<HTMLTextAreaElement>(".approval-args");
    const click = (selector: string) => one<HTMLButtonElement>(selector).click();
    const modes = () => node.querySelectorAll(".approval-mode, .approval-fields").length;
    return { node, one, field, click, modes, decision, onEdit, redraw: () => redraw };
  }

  it("offers an editor for five hundred levels, and none for one more", () => {
    expect(open(within(500)).modes()).toBe(1);

    const past = open(within(501));
    expect(past.modes()).toBe(0);
    expect(past.field.hidden).toBe(true);
    expect(past.one(".approval-edit").textContent).toContain("the last one");
  });

  it("approves such a call as it came", async () => {
    const card = open(within(501));
    card.click(".approval-btn--approve");
    await expect(card.decision).resolves.toBe(true);
    expect(card.onEdit).not.toHaveBeenCalled();
  });

  it("shows it read-only where there is nothing to list", async () => {
    const card = open(within(501), HIDDEN);
    expect(card.field.hidden).toBe(false);
    expect(card.field.readOnly).toBe(true);
    expect(open(within(500), HIDDEN).field.readOnly).toBe(false);

    card.click(".approval-btn--approve");
    await expect(card.decision).resolves.toBe(true);
    expect(card.onEdit).not.toHaveBeenCalled();
  });

  it("builds no form over the flat arguments beside a hidden one that is too deep", () => {
    const displays: ArgumentDisplays = new Map<string, ArgumentDisplay>([
      ["deep", { hidden: true }],
      ["name", { title: "Name" }],
    ]);
    expect(open({ name: "a", deep: within(500) }, displays).modes()).toBe(0);
    expect(open({ name: "a", deep: within(499) }, displays).modes()).toBe(3);
  });

  it("brings no editor back when the displays arrive", () => {
    const displays: ArgumentDisplays = new Map<string, ArgumentDisplay>([
      ["deep", { hidden: true }],
      ["name", { title: "Name" }],
    ]);
    const listed = open({ name: "a", deep: within(500) });
    listed.redraw()({ arguments: displays });
    expect(listed.one(".approval-edit").textContent).toContain("Name");
    expect(listed.modes()).toBe(0);

    const emptied = open(within(501));
    emptied.redraw()({ arguments: HIDDEN });
    expect(emptied.field.hidden).toBe(false);
    expect(emptied.field.readOnly).toBe(true);
    expect(emptied.modes()).toBe(0);
  });

  it("refuses a typed edit that deep, and takes one within it", async () => {
    const card = open({ id: 7 });
    card.click(".approval-mode--json");
    card.field.value = JSON.stringify(within(501));
    card.click(".approval-btn--approve");
    expect(card.one(".approval-error").textContent).toBe(DEFAULT_UI_STRINGS.approvalArgsInvalid);
    expect(card.node.querySelector("[data-resolved]")).toBeNull();
    expect(card.onEdit).not.toHaveBeenCalled();

    card.field.value = JSON.stringify(within(500));
    card.click(".approval-btn--approve");
    await expect(card.decision).resolves.toBe(true);
    expect(card.onEdit).toHaveBeenCalledWith(within(500));
  });
});
