import { afterEach, describe, expect, it } from "vitest";
import { parseArgumentDisplays } from "../src/tools/parse_argument_displays.js";
import {
  type ConfirmationOptions,
  requestConfirmation,
} from "../src/ui/interrupts/confirmation_card.js";
import { DEFAULT_UI_STRINGS } from "../src/ui/ui_strings.js";
import { ASKED_VALUES } from "./helpers/asked_values.js";

afterEach(() => {
  document.body.innerHTML = "";
});

function host(): HTMLDivElement {
  const el = document.createElement("div");
  document.body.appendChild(el);
  return el;
}

/** Each top-level argument the card lists, as its label and its value. */
function rows(card: ParentNode | null): (string | null | undefined)[][] {
  const drawn = card?.querySelectorAll(".confirm-args > .tool-call-fields > .tool-call-field");
  return [...(drawn ?? [])].map((row) => [
    row.querySelector("dt")?.textContent,
    row.querySelector("dd")?.textContent,
  ]);
}

describe("requestConfirmation's arguments", () => {
  function ask(args: Record<string, unknown>, options?: ConfirmationOptions): HTMLElement {
    const node = host();
    void requestConfirmation(node, { toolName: "x", args }, options);
    return node.querySelector(".confirm") as HTMLElement;
  }

  it("lists a flat call under its own names", () => {
    const card = ask({ selector_or_label: "#title", value: "Hello" });
    expect(rows(card)).toEqual([
      ["Selector or label", "#title"],
      ["Value", "Hello"],
    ]);
  });

  it.each([
    ["en", ASKED_VALUES.english],
    ["de-DE", ASKED_VALUES.comma],
  ])("writes every digit and tells the empties apart in %s", (locale, drawn) => {
    const card = ask(ASKED_VALUES.args, { display: { locale } });
    expect(ASKED_VALUES.drawn(card)).toEqual(drawn);
  });

  it("writes a date-time with its seconds", () => {
    const display = { locale: "en-GB", arguments: new Map([["at", { format: "date-time" }]]) };
    expect(rows(ask({ at: "2026-08-14T10:00:07" }, { display }))).toEqual([
      ["At", "14 Aug 2026, 10:00:07"],
    ]);
  });

  it("opens a nested value as a group or a list", () => {
    const card = ask({ filter: { name: "Ana" }, ids: [1, 2] });
    expect(card.querySelector(".tool-call-field-group dt")?.textContent).toBe("Name");
    expect(card.querySelector(".tool-call-field-group dd")?.textContent).toBe("Ana");
    const items = card.querySelectorAll("ul.tool-call-field-items > li");
    expect([...items].map((item) => item.textContent)).toEqual(["1", "2"]);
  });

  it("spells out a control character in a key and a value, in the list and under View raw", () => {
    const card = ask({ "to\u0008": "ab\u0008cd\u009b" });
    const region = card.querySelector(".confirm-args");
    expect(rows(card)).toEqual([[String.raw`To\u0008`, String.raw`ab\u0008cd\u009b`]]);
    expect(region?.textContent).not.toMatch(/\p{Cc}/u);
    card.querySelector<HTMLButtonElement>(".tool-call-raw-toggle")?.click();
    expect(region?.textContent).toContain(String.raw`"to\b": "ab\bcd\u009b"`);
    expect(region?.textContent).not.toMatch(/[^\P{Cc}\n]/u);
  });

  it("reads titles, choices and dates from the display, in its locale", () => {
    const displays = parseArgumentDisplays({
      day: { title: "Tag", format: "date" },
      state: { oneOf: [{ const: "p", title: "Paid" }] },
    });
    const card = ask(
      { day: "2026-08-14", state: "p", rate: 1.239 },
      { display: { locale: "de", ...(displays === undefined ? {} : { arguments: displays }) } },
    );
    expect(rows(card)).toEqual([
      ["Tag", "14.08.2026"],
      ["State", "Paid"],
      ["Rate", "1,239"],
    ]);
  });

  it("shows the exact call under View raw, a hidden argument included, and the list again", () => {
    const args = { note: "hi", trace: "t-1", rate: 1.239 };
    const displays = parseArgumentDisplays({ trace: { "x-hidden": true } });
    const card = ask(args, { display: displays === undefined ? {} : { arguments: displays } });
    const region = card.querySelector(".confirm-args");
    const toggle = card.querySelector<HTMLButtonElement>(".tool-call-raw-toggle");
    expect(region?.textContent).not.toContain("t-1");
    expect(toggle?.textContent).toBe("View raw");
    expect(toggle?.getAttribute("part")).toBe("tool-card-raw-toggle confirm-raw-toggle");

    toggle?.click();
    expect(region?.textContent).toBe(JSON.stringify(args, null, 2));
    expect(toggle?.textContent).toBe("Hide raw");
    expect(toggle?.getAttribute("aria-pressed")).toBe("true");
    toggle?.click();
    expect(rows(card)).toHaveLength(2);
  });

  it("shows the exact call at once when every argument is hidden", () => {
    const displays = parseArgumentDisplays({ trace: { "x-hidden": true } });
    const card = ask(
      { trace: "t-1" },
      { display: displays === undefined ? {} : { arguments: displays } },
    );
    expect(card.querySelector(".confirm-args")?.textContent).toBe('{\n  "trace": "t-1"\n}');
    expect(card.querySelector(".tool-call-raw-toggle")).toBeNull();
  });

  it("shows no region and no control without arguments", () => {
    const card = ask({});
    expect(card.querySelector<HTMLElement>(".confirm-args")?.hidden).toBe(true);
    expect(card.querySelector(".tool-call-raw-toggle")).toBeNull();
  });

  it("shows a key and a value that look like HTML as written", () => {
    const card = ask({ "<b>key</b>": "<img src=x onerror=alert(1)>" });
    expect(rows(card)).toEqual([["<b>key</b>", "<img src=x onerror=alert(1)>"]]);
    card.querySelector<HTMLButtonElement>(".tool-call-raw-toggle")?.click();
    expect(card.querySelector("b, img")).toBeNull();
  });
});

describe("requestConfirmation (inline card)", () => {
  it("renders the tool name + args and resolves true on confirm", async () => {
    const node = host();
    const decision = requestConfirmation(node, { toolName: "delete_user", args: { id: 7 } });
    const card = node.querySelector(".confirm");
    expect(card?.getAttribute("data-tool-name")).toBe("delete_user");
    expect(card?.querySelector(".confirm-body")?.textContent).toBe("Run “delete_user”?");
    expect(rows(card)).toEqual([["Id", "7"]]);

    node.querySelector<HTMLButtonElement>(".confirm-btn--confirm")?.click();
    expect(await decision).toBe(true);
    // Answering removes the prompt. The record of what was decided belongs to
    // the tool card it gates, which stays in the transcript in order; a spent
    // form left in place read as an outstanding question.
    expect(node.querySelector(".confirm")).toBeNull();
  });

  it("resolves false on cancel and marks the card declined", async () => {
    const node = host();
    const decision = requestConfirmation(node, { toolName: "x", args: {} });
    node.querySelector<HTMLButtonElement>(".confirm-btn--cancel")?.click();
    expect(await decision).toBe(false);
    expect(node.querySelector(".confirm")).toBeNull();
  });

  it("shows a custom x-confirm message when provided", async () => {
    const node = host();
    const decision = requestConfirmation(node, {
      toolName: "set_status",
      args: { active: true },
      message: "Activate this project?",
    });
    expect(node.querySelector(".confirm-body")?.textContent).toBe("Activate this project?");
    node.querySelector<HTMLButtonElement>(".confirm-btn--cancel")?.click();
    await decision;
  });

  it("aborting the signal resolves the card as declined", async () => {
    const node = host();
    const controller = new AbortController();
    const decision = requestConfirmation(
      node,
      { toolName: "x", args: {} },
      { signal: controller.signal },
    );
    controller.abort(); // the Stop control dismisses the pending card
    expect(await decision).toBe(false);
    expect(node.querySelector(".confirm")).toBeNull();
  });

  it("a user decision before the abort wins; the late abort does not overwrite it", async () => {
    const node = host();
    const controller = new AbortController();
    const decision = requestConfirmation(
      node,
      { toolName: "x", args: {} },
      { signal: controller.signal },
    );
    node.querySelector<HTMLButtonElement>(".confirm-btn--confirm")?.click();
    controller.abort();
    expect(await decision).toBe(true);
    expect(node.querySelector(".confirm")).toBeNull();
  });

  it("an already-aborted signal declines immediately", async () => {
    const node = host();
    const controller = new AbortController();
    controller.abort();
    const decision = requestConfirmation(
      node,
      { toolName: "x", args: {} },
      { signal: controller.signal },
    );
    expect(await decision).toBe(false);
    expect(node.querySelector(".confirm")).toBeNull();
  });

  it("omits the argument block for a call that takes none", () => {
    const node = host();
    void requestConfirmation(node, { toolName: "refresh", args: {} });
    expect(node.querySelector<HTMLElement>(".confirm-args")?.hidden).toBe(true);
  });
});

describe("the session waiver", () => {
  it("offers no third button when nothing can honour one", () => {
    const node = host();
    void requestConfirmation(node, { toolName: "x", args: {} });
    // Presence of the handler is what enables the button, so the affordance
    // can never be rendered with nothing listening.
    expect(node.querySelector(".confirm-btn--always")).toBeNull();
  });

  it("reports the waiver and still approves this call", async () => {
    const node = host();
    let waived = 0;
    const decision = requestConfirmation(
      node,
      { toolName: "publish", args: {} },
      { onAlwaysAllow: () => (waived += 1) },
    );

    node.querySelector<HTMLButtonElement>(".confirm-btn--always")?.click();

    // The extra decision is *in addition to* approving this call, not instead
    // of it: the tool the user was asked about still runs.
    expect(await decision).toBe(true);
    expect(waived).toBe(1);
    expect(node.querySelector(".confirm")).toBeNull();
  });

  it("puts confirm last so the wider decision is not where the eye lands", () => {
    const node = host();
    void requestConfirmation(node, { toolName: "x", args: {} }, { onAlwaysAllow: () => {} });

    const labels = [...node.querySelectorAll(".confirm-actions button")].map(
      (b) => b.getAttribute("part")?.split(" ")[1],
    );
    expect(labels).toEqual(["confirm-cancel", "confirm-always", "confirm-confirm"]);
  });

  it("does not report a waiver when the card is answered any other way", async () => {
    const node = host();
    let waived = 0;
    const decision = requestConfirmation(
      node,
      { toolName: "x", args: {} },
      { onAlwaysAllow: () => (waived += 1) },
    );

    node.querySelector<HTMLButtonElement>(".confirm-btn--confirm")?.click();

    expect(await decision).toBe(true);
    expect(waived).toBe(0);
  });
});

describe("the tool name in the prompt", () => {
  it("names a tool whose name carries a dollar pattern exactly as the server sent it", () => {
    // A string replacement reads `$&` in the inserted value as "the matched
    // token", so the prompt used to read `Run “drop_{tool}_rows”?`. Tool names
    // come from whoever registered the tool; nothing keeps them to identifiers.
    const node = host();
    void requestConfirmation(
      node,
      { toolName: "drop_$&_rows", args: {} },
      {
        onAlwaysAllow: () => {},
        strings: { ...DEFAULT_UI_STRINGS, confirmAlways: "Always allow {tool}" },
      },
    );

    expect(node.querySelector(".confirm-body")?.textContent).toBe("Run “drop_$&_rows”?");
    expect(node.querySelector(".confirm-btn--always")?.textContent).toBe(
      "Always allow drop_$&_rows",
    );
  });

  it("fills the tool name everywhere a translation uses it", () => {
    const node = host();
    void requestConfirmation(
      node,
      { toolName: "archive", args: {} },
      {
        onAlwaysAllow: () => {},
        strings: {
          ...DEFAULT_UI_STRINGS,
          confirmRun: "{tool}: run {tool}?",
          confirmAlways: "{tool}: always allow {tool}",
        },
      },
    );

    expect(node.querySelector(".confirm-body")?.textContent).toBe("archive: run archive?");
    expect(node.querySelector(".confirm-btn--always")?.textContent).toBe(
      "archive: always allow archive",
    );
  });
});
