import type { Interrupt } from "@ag-ui/core";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { ELEMENT_TAG } from "../../src/constants.js";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import { defineChat } from "../../src/core/define_chat.js";
import { makeFakeAgent } from "../helpers/fake_agent.js";

/**
 * A gated call's nested arguments in a real layout, at the narrow end and right
 * to left, and what markup in their keys and values becomes in the DOM.
 */

const LONG = "a_very_long_argument_name_that_should_wrap_somewhere_in_its_column";
const ARGS = {
  name: "Acme",
  address: { address_1: "1 Main Street, second courtyard, door on the left", city: "Lyon" },
  loan: {},
  [LONG]: { [LONG]: "AVERYLONGUNBROKENVALUETHATHASTOBREAKINSIDETHECARD" },
  companies: [
    {
      role: "Owner",
      members: [
        { email: "ana.maria.roy@holding.acme.example", tags: ["new", "to call back tomorrow"] },
        { email: "bo@acme.example", tags: [] },
      ],
    },
    { role: "Guarantor", members: [] },
  ],
};

interface Mounted {
  readonly width: number;
  readonly edits?: boolean;
  readonly dir?: "rtl";
  readonly args?: Record<string, unknown>;
}

async function mount({ width, edits, dir, args = ARGS }: Mounted): Promise<ShadowRoot> {
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  el.setAttribute("endpoint", "/agent/");
  el.setAttribute("placement", "embedded");
  if (dir !== undefined) {
    el.setAttribute("dir", dir);
  }
  el.style.width = `${width}px`;
  el.style.height = "640px";
  el.approveWithEdits = edits === true;
  el.agentFactory = () =>
    makeFakeAgent({
      script: (emit) => {
        emit.runStart();
        emit.toolCall("c1", "create_company", args);
        emit.interrupt([
          { id: "i1", reason: "tool_call", toolCallId: "c1", message: "Create it?" } as Interrupt,
        ]);
      },
    }).agent;
  document.body.appendChild(el);
  void el.sendMessage("go");
  await vi.waitFor(() => {
    expect(el.shadowRoot?.querySelector(".approval")).not.toBeNull();
  });
  return el.shadowRoot as ShadowRoot;
}

function one(root: ParentNode, selector: string): HTMLElement {
  const found = root.querySelector<HTMLElement>(selector);
  if (found === null) {
    throw new Error(`expected ${selector}`);
  }
  return found;
}

/** The list the person approves from: the tool card's, or the approval card's own. */
const listOf = (root: ShadowRoot, edits: boolean): HTMLElement =>
  one(root, edits ? ".approval-edit > .tool-call-fields" : ".tool-call-args > .tool-call-fields");

const row = (list: ParentNode, key: string): HTMLElement => one(list, `[data-key="${key}"]`);
const rect = (node: Element): DOMRect => node.getBoundingClientRect();

beforeAll(() => {
  defineChat();
});

afterEach(() => {
  document.body.replaceChildren();
});

describe("nested arguments on the surface a person approves from", () => {
  for (const edits of [false, true]) {
    for (const width of [240, 320, 375]) {
      for (const dir of [undefined, "rtl"] as const) {
        it(`keep every label and value inside the card at ${width}px, ${dir ?? "ltr"}${edits ? ", under approveWithEdits" : ""}`, async () => {
          const root = await mount({ width, edits, ...(dir === undefined ? {} : { dir }) });
          const list = listOf(root, edits);
          const box = rect(one(root, edits ? ".approval" : ".tool-call-args"));
          expect(list.scrollWidth).toBeLessThanOrEqual(list.clientWidth);
          const cells = [...list.querySelectorAll("dt, dd, li, .tool-call-field-item-label")];
          expect(cells.length).toBeGreaterThan(20);
          for (const cell of cells) {
            const drawn = rect(cell);
            expect(drawn.height, cell.textContent ?? "").toBeGreaterThan(0);
            expect(drawn.left).toBeGreaterThanOrEqual(box.left);
            expect(drawn.right).toBeLessThanOrEqual(box.right);
          }
          // The deepest value keeps room to be read rather than one letter a line.
          expect(rect(one(row(list, "email"), "dd")).width).toBeGreaterThanOrEqual(50);
        });
      }
    }
  }

  it.each([undefined, "rtl"] as const)(
    "sit under their group's label, set in from the reading edge (%s)",
    async (dir) => {
      const list = listOf(
        await mount({ width: 375, ...(dir === undefined ? {} : { dir }) }),
        false,
      );
      const address = row(list, "address");
      const label = rect(one(address, "dt"));
      const city = rect(one(row(address, "city"), "dt"));
      expect(city.top).toBeGreaterThanOrEqual(label.bottom);
      if (dir === "rtl") {
        expect(city.right).toBeLessThan(label.right);
      } else {
        expect(city.left).toBeGreaterThan(label.left);
      }
    },
  );

  it("keep a plain value beside its label, and mark each element of a plain list", async () => {
    const list = listOf(await mount({ width: 375 }), false);
    const name = row(list, "name");
    expect(rect(one(name, "dd")).left).toBeGreaterThanOrEqual(rect(one(name, "dt")).right);
    expect(getComputedStyle(one(list, "ul > li")).listStyleType).toBe("disc");
    expect(getComputedStyle(one(list, "ol > li")).listStyleType).toBe("none");
    expect(one(list, "ol > li > .tool-call-field-item-label").textContent).toBe("1 of 2");
  });

  it("mute the empty marker wherever it stands, and no plain value", async () => {
    const list = listOf(await mount({ width: 375, args: { a: {}, b: [null, "x"] } }), false);
    const styleOf = (selector: string) => getComputedStyle(one(list, selector)).fontStyle;
    expect(styleOf('[data-key="a"] dd')).toBe("italic");
    expect(styleOf("li:first-child")).toBe("italic");
    expect(styleOf("li:last-child")).toBe("normal");
  });

  it("open the JSON field in the list's place from Edit as JSON", async () => {
    const root = await mount({ width: 240, edits: true });
    const list = listOf(root, true);
    const field = one(root, ".approval-args");
    const button = one(root, ".approval-mode--json");
    expect([rect(list).height > 0, rect(field).height]).toEqual([true, 0]);
    expect(rect(button).right).toBeLessThanOrEqual(rect(one(root, ".approval")).right);
    button.click();
    expect([rect(list).height, rect(field).height > 0]).toEqual([0, true]);
  });

  it.each([false, true])(
    "show markup in a nested key or value as written (edits %s)",
    async (edits) => {
      const win = window as unknown as { nestedFired?: boolean };
      const markup = '<img src=x onerror="window.nestedFired = true">';
      const root = await mount({
        width: 375,
        edits,
        args: { a: { [markup]: markup }, b: [markup], c: [{ "<b>k</b>": "<script>1</script>" }] },
      });
      const list = listOf(root, edits);
      expect(list.querySelector("img, b, script")).toBeNull();
      expect(one(list, "ul > li").textContent).toBe(markup);
      expect(one(row(list, "a"), "dl dl dd").textContent).toBe(markup);
      expect(one(list, "ol dt").textContent).toBe("<b>k</b>");
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(win.nestedFired).toBeUndefined();
    },
  );
});
