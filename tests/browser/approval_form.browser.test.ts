/**
 * The approval form in a real layout, at the narrow end.
 *
 * Under approveWithEdits a gated call whose tool has an argument projection
 * reads as a list with two buttons, and Edit opens a field per argument. Each
 * control is a new box in the card, so each is measured against the card at a
 * 240px panel rather than checked for display: a select is as wide as its
 * longest choice and a date input has a wide intrinsic minimum. The labels and
 * choices come from the server, so markup in them is shown as written.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ELEMENT_TAG } from "../../src/constants.js";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import { defineChat } from "../../src/core/define_chat.js";
import type { ToolPayloadFormatter } from "../../src/ui/progress/tool_call_card.js";
import { makeFakeAgent } from "../helpers/fake_agent.js";

const MARKUP_TITLE = '<img src="x" data-pwned="label">Room';
const MARKUP_CHOICE = '<b data-pwned="choice">Oak</b> room';
const LONG_CHOICE = "The long boardroom on the fourth floor, past the kitchen";

const CATALOG = [
  {
    name: "book_room",
    summary: "Book a room",
    arguments: {
      room: {
        title: MARKUP_TITLE,
        oneOf: [
          { const: "oak", title: MARKUP_CHOICE },
          { const: "board", title: LONG_CHOICE },
        ],
      },
      day: { title: "Day", format: "date" },
      request_id: { "x-hidden": true },
    },
  },
];

const ARGS = {
  room: "oak",
  day: "2026-08-14",
  attendees: 4,
  projector: true,
  note: "Bring the quarterly numbers and the slides from last week",
  request_id: "req-81",
};

/** The resume payloads the fake agent received, in order. */
const resumed: unknown[] = [];

async function settle(): Promise<void> {
  for (let i = 0; i < 20; i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  await new Promise((resolve) => requestAnimationFrame(resolve));
}

async function mount(
  display: string | null = "full",
  args: Record<string, unknown> = ARGS,
  format: ToolPayloadFormatter | null = null,
): Promise<ShadowRoot> {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ json: () => Promise.resolve(CATALOG) }));
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  el.setAttribute("endpoint", "/agent/");
  el.setAttribute("placement", "floating");
  el.setAttribute("data-start-open", "");
  if (display !== null) {
    el.setAttribute("data-tool-display", display);
  }
  el.setAttribute("data-tools-url", "/agent/tools/");
  el.style.setProperty("--ag-ui-width", "240px");
  el.approveWithEdits = true;
  el.formatToolPayload = format;
  el.agentFactory = () =>
    makeFakeAgent({
      script: (emit, params) => {
        emit.runStart();
        if (params.resume !== undefined) {
          resumed.push(params.resume);
          emit.runEnd();
          return;
        }
        emit.toolCall("call-1", "book_room", args);
        emit.interrupt([{ id: "int-1", reason: "tool_call", toolCallId: "call-1" } as never]);
      },
    }).agent;
  document.body.append(el);
  await settle();
  const root = el.shadowRoot as ShadowRoot;
  const input = root.querySelector<HTMLTextAreaElement>(".input") as HTMLTextAreaElement;
  input.value = "book it";
  root.querySelector<HTMLButtonElement>(".send")?.click();
  await settle();
  return root;
}

function one(root: ShadowRoot, selector: string): HTMLElement {
  const found = root.querySelector<HTMLElement>(selector);
  if (found === null) {
    throw new Error(`no ${selector} in the shadow root`);
  }
  return found;
}

function inside(inner: DOMRect, outer: DOMRect): boolean {
  return inner.left >= outer.left - 0.5 && inner.right <= outer.right + 0.5;
}

describe("the approval form at a 240px panel", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
    resumed.length = 0;
    defineChat();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it.each([
    ["the default display", null],
    ["full", "full"],
  ])(
    "reads as a list with both edit buttons inside the card under %s, the fields and JSON not laid out",
    async (_mode, display) => {
      const root = await mount(display);
      const card = one(root, ".approval").getBoundingClientRect();

      const list = root.querySelectorAll<HTMLElement>(
        ".approval .tool-call-field-label, .approval .tool-call-field-value",
      );
      expect(list.length).toBe(10);
      for (const button of [
        ...list,
        ...root.querySelectorAll<HTMLElement>(".approval-mode, .approval-btn"),
      ]) {
        expect(inside(button.getBoundingClientRect(), card), button.className).toBe(true);
      }
      expect(getComputedStyle(one(root, ".approval-fields")).display).toBe("none");
      expect(getComputedStyle(one(root, ".approval .approval-args")).display).toBe("none");
    },
  );

  it.each([
    ["the default display", null],
    ["full", "full"],
  ])(
    "keeps every field inside the card once Edit opens it under %s, and hides the list and buttons",
    async (_mode, display) => {
      const root = await mount(display);
      one(root, ".approval-mode--fields").click();
      await settle();
      const card = one(root, ".approval").getBoundingClientRect();

      const controls = [...root.querySelectorAll<HTMLElement>(".approval-field-input")];
      expect(controls.map((control) => control.tagName)).toEqual([
        "SELECT",
        "INPUT",
        "INPUT",
        "INPUT",
        "INPUT",
      ]);
      for (const control of controls) {
        const box = control.getBoundingClientRect();
        expect(inside(box, card), control.outerHTML).toBe(true);
        expect(box.width).toBeGreaterThan(0);
      }
      for (const label of root.querySelectorAll<HTMLElement>(".approval-field-label")) {
        expect(inside(label.getBoundingClientRect(), card), label.textContent ?? "").toBe(true);
      }
      expect(getComputedStyle(one(root, ".approval .tool-call-fields")).display).toBe("none");
      expect(getComputedStyle(one(root, ".approval-modes")).display).toBe("none");
    },
  );

  it.each(["full", "compact", "inline"])(
    "holds what a host's formatter draws, and its View raw, inside the card under %s, until Edit opens",
    async (display) => {
      const root = await mount(display, ARGS, (payload) => {
        if (payload.kind !== "arguments") {
          return null;
        }
        const wide = document.createElement("div");
        wide.style.width = "900px";
        wide.textContent = "The host's own";
        return wide;
      });
      const card = one(root, ".approval").getBoundingClientRect();
      const region = one(root, ".approval .tool-call-args");
      const toggle = one(root, ".approval .tool-call-raw-toggle");
      for (const drawn of [region, toggle]) {
        expect(inside(drawn.getBoundingClientRect(), card), drawn.className).toBe(true);
        expect(drawn.getBoundingClientRect().height).toBeGreaterThan(0);
      }
      // At the end of the line, as on every other card with a View raw.
      expect(toggle.getBoundingClientRect().right).toBeCloseTo(
        region.getBoundingClientRect().right,
        0,
      );
      expect(getComputedStyle(region).whiteSpace).toBe("normal");
      toggle.click();
      expect(getComputedStyle(region).whiteSpace).toBe("pre-wrap");
      expect(inside(region.getBoundingClientRect(), card)).toBe(true);

      one(root, ".approval-mode--fields").click();
      await settle();
      expect(region.getBoundingClientRect().height).toBe(0);
      expect(toggle.getBoundingClientRect().height).toBe(0);
    },
  );

  it("marks a refused field with the danger border", async () => {
    const root = await mount();
    one(root, ".approval-mode--fields").click();
    const hours = one(root, '.approval-field[data-key="attendees"] input') as HTMLInputElement;
    hours.value = "";
    one(root, ".approval-btn--approve").click();
    await settle();

    expect(getComputedStyle(hours).borderTopColor).toBe(
      getComputedStyle(one(root, ".approval-error")).color,
    );
  });

  it("draws the select's chevron inset from its border, its text aligned with an input's", async () => {
    const root = await mount();
    one(root, ".approval-mode--fields").click();
    await settle();
    const select = getComputedStyle(one(root, '.approval-field[data-key="room"] select'));
    const input = getComputedStyle(one(root, '.approval-field[data-key="attendees"] input'));

    expect(select.appearance).toBe("none");
    expect(select.backgroundImage).toContain("linear-gradient");
    expect(Number.parseFloat(select.paddingRight)).toBeGreaterThanOrEqual(24);
    expect(select.paddingLeft).toBe(input.paddingLeft);
  });

  it("reads the chevron's ink and every field's fill from the host's tokens", async () => {
    const root = await mount();
    const host = root.host as HTMLElement;
    host.style.setProperty("--ag-ui-select-chevron", "rgb(255, 0, 0)");
    host.style.setProperty("--ag-ui-input-bg", "rgb(0, 0, 255)");
    one(root, ".approval-mode--fields").click();
    await settle();

    const select = getComputedStyle(one(root, '.approval-field[data-key="room"] select'));
    expect(select.backgroundImage).toContain("rgb(255, 0, 0)");
    for (const control of root.querySelectorAll<HTMLElement>(".approval-field-input")) {
      expect(getComputedStyle(control).backgroundColor, control.tagName).toBe("rgb(0, 0, 255)");
    }
  });

  it("shows markup in a label and a choice as written, never parsed", async () => {
    const root = await mount();
    one(root, ".approval-mode--fields").click();

    const form = one(root, ".approval-fields");
    expect(form.querySelector("[data-pwned]")).toBeNull();
    expect(one(root, '.approval-field[data-key="room"] .approval-field-label').textContent).toBe(
      MARKUP_TITLE,
    );
    const select = one(root, '.approval-field[data-key="room"] select') as HTMLSelectElement;
    expect(select.options[0]?.textContent).toBe(MARKUP_CHOICE);
    expect(root.querySelector(".approval [data-pwned]")).toBeNull();
  });

  it("approves an untouched form as proposed, whatever the engine does to a field's text", async () => {
    // A one-line input drops line breaks and a text area turns CRLF into LF, so
    // a field read back as the engine holds it would report an edit nobody made.
    const args = {
      room: "oak",
      day: "2026-08-14",
      attendees: 0.1 + 0.2,
      note: "first\r\nsecond",
      memo: "first\rsecond",
      request_id: "req-81",
    };
    const root = await mount(null, args);
    one(root, ".approval-mode--fields").click();
    const keys = [...root.querySelectorAll(".approval-field")].map((row) =>
      row.getAttribute("data-key"),
    );
    one(root, ".approval-btn--approve").click();
    await settle();

    expect(keys).toEqual(["room", "day", "attendees", "note", "memo"]);
    expect(one(root, ".approval").getAttribute("data-resolved")).toBe("approved");
    expect(resumed.at(-1)).toEqual([
      { interruptId: "int-1", status: "resolved", payload: { approved: true } },
    ]);
  });
});

describe("a connector's approval card at a 240px panel", () => {
  const TOOL = "delete_every_closed_issue_older_than_a_year";
  const RULE = `You may not always allow ${TOOL}.`;
  const CONNECTOR = {
    id: "1",
    name: "Linear",
    host: "a-rather-long-workspace-subdomain.mcp.linear.app",
    editable: true,
    sharedCredential: false,
  };

  async function mountConnector(): Promise<ShadowRoot> {
    const entry = {
      ...CONNECTOR,
      url: `https://${CONNECTOR.host}/mcp`,
      enabled: true,
      authorized: true,
      allowedTools: [TOOL],
      approvedTools: [{ name: TOOL, schemaHash: "h-1" }],
      alwaysAllowedTools: [],
    };
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init: RequestInit = {}) =>
        init.method === "PUT"
          ? new Response(JSON.stringify({ error: RULE, field: "tools" }), { status: 403 })
          : new Response(JSON.stringify({ connectors: [entry] }), { status: 200 }),
      ),
    );
    const el = document.createElement(ELEMENT_TAG) as AgUiChat;
    el.setAttribute("endpoint", "/agent/");
    el.setAttribute("placement", "floating");
    el.setAttribute("data-start-open", "");
    el.setAttribute("data-connectors-url", "/agent/connectors/");
    el.style.setProperty("--ag-ui-width", "240px");
    el.agentFactory = () =>
      makeFakeAgent({
        script: (emit, params) => {
          emit.runStart();
          if (params.resume !== undefined) {
            emit.runEnd();
            return;
          }
          emit.toolCall("call-1", `linear__${TOOL}`, {});
          emit.interrupt([
            {
              id: "int-1",
              reason: "tool_approval",
              toolCallId: "call-1",
              metadata: { kind: "approval", connector: CONNECTOR },
            } as never,
          ]);
        },
      }).agent;
    document.body.append(el);
    await settle();
    const root = el.shadowRoot as ShadowRoot;
    const input = root.querySelector<HTMLTextAreaElement>(".input") as HTMLTextAreaElement;
    input.value = "clean up";
    root.querySelector<HTMLButtonElement>(".send")?.click();
    await settle();
    return root;
  }

  /** Where an element's text is drawn, which a block's own box does not show when a word overflows it. */
  function textBox(element: HTMLElement): DOMRect {
    const range = document.createRange();
    range.selectNodeContents(element);
    return range.getBoundingClientRect();
  }

  beforeEach(() => {
    document.body.innerHTML = "";
    defineChat();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("keeps the provenance line and the Always allow box inside the card, each a line or a few", async () => {
    const root = await mountConnector();
    const card = one(root, ".approval").getBoundingClientRect();
    const line = one(root, ".approval .connector-provenance");
    const label = one(root, ".approval-always");
    expect(line.textContent).toBe(`From Linear (${CONNECTOR.host}), your connector`);
    expect(label.textContent).toBe(`Always allow ${TOOL}`);
    for (const part of [line, label, one(root, ".approval-always input")]) {
      const box = part.getBoundingClientRect();
      expect(inside(box, card), part.className).toBe(true);
      expect(box.width).toBeGreaterThan(0);
      expect(box.height).toBeGreaterThan(0);
      expect(box.height, part.className).toBeLessThan(80);
    }
    for (const part of [line, label]) {
      expect(inside(textBox(part), card), `${part.className} text`).toBe(true);
    }
    expect(line.getBoundingClientRect().top).toBeGreaterThanOrEqual(
      one(root, ".approval-body").getBoundingClientRect().bottom,
    );
    expect(label.getBoundingClientRect().bottom).toBeLessThanOrEqual(
      one(root, ".approval-actions").getBoundingClientRect().top,
    );
  });

  it("puts the server's rule inside the card in the box's place once the write is refused", async () => {
    const root = await mountConnector();
    one(root, ".approval-always input").click();
    one(root, ".approval-btn--approve").click();
    await settle();
    expect(root.querySelector(".approval-always")).toBeNull();
    const note = one(root, ".approval-always-note");
    expect(note.textContent).toBe(RULE);
    const card = one(root, ".approval").getBoundingClientRect();
    expect(inside(note.getBoundingClientRect(), card)).toBe(true);
    expect(inside(textBox(note), card)).toBe(true);
    expect(note.getBoundingClientRect().height).toBeGreaterThan(0);
  });

  it("lays out no box carrying the hidden attribute", async () => {
    const root = await mountConnector();
    const label = one(root, ".approval-always");
    expect(getComputedStyle(label).display).toBe("flex");
    label.hidden = true;
    expect(getComputedStyle(label).display).toBe("none");
  });
});
