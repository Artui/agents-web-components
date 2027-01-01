import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { EditorsServer } from "../helpers/editors_server.js";
import {
  type EditorKind,
  type MountedEditor,
  mountEditor,
  settleEditor,
} from "../helpers/mount_editor.js";

/** How an editor shows that it is written to, in Chromium: what is dimmed, by how much, and what takes no input. */

let server: EditorsServer;

beforeEach(() => {
  server = new EditorsServer();
  server.install();
  vi.spyOn(window, "open").mockReturnValue(null);
});

afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function mounted(kind: EditorKind): Promise<MountedEditor> {
  const at = mountEditor(kind);
  await settleEditor();
  return at;
}

/** Hold the answers to every write. */
function hold(): void {
  for (const method of ["POST", "PUT", "PATCH", "DELETE"]) {
    server.held.set(method, []);
  }
}

/** The opacity a person sees `control` at: its own times that of every box around it. */
function seen(control: Element): number {
  let opacity = 1;
  for (let one: Element | null = control; one !== null; one = one.parentElement) {
    opacity *= Number(getComputedStyle(one).opacity);
  }
  return opacity;
}

function focused(at: MountedEditor): Element | null {
  return (at.el.shadowRoot as ShadowRoot).activeElement;
}

/** Each form while it is written, and its part names: its add button, its Save and a field. */
const FORMS = [
  ["routines", "new-routine-button", "routine-save", "routine-prompt-input"],
  ["skills", "new-skill-button", "skill-save", "skill-body-input"],
  ["connectors", "new-connector-button", "connector-save", "connector-name-input"],
] as const;

describe("a row's button that works", () => {
  it.each([
    ["routines", "1", "routine-toggle", ["routine-run", "routine-delete"]],
    ["skills", "2", "skill-turn-on", []],
    ["connectors", "1", "connector-action", []],
  ] as const)(
    "keeps its ink and its width, and the others are off, %s",
    async (kind, id, part, others) => {
      const at = await mounted(kind);
      hold();
      const button = at.inRow(id, part);
      const { width } = button.getBoundingClientRect();
      button.click();
      expect(seen(button)).toBe(1);
      expect(button.getBoundingClientRect().width).toBeCloseTo(width, 1);
      for (const other of others) {
        expect(seen(at.inRow(id, other)), other).toBe(0.5);
      }
      at.el.style.setProperty("--ag-ui-disabled-opacity", "0.8");
      for (const other of others) {
        expect(seen(at.inRow(id, other)), other).toBe(0.8);
      }
    },
  );
});

describe("a form that is written", () => {
  it.each(FORMS)("is off once, its Save at full ink, %s", async (kind, add, save, field) => {
    const at = await mounted(kind);
    hold();
    at.part(add).click();
    if (kind === "connectors") {
      at.part<HTMLInputElement>("connector-name-input").value = "GitHub";
      at.part<HTMLInputElement>("connector-url-input").value = "https://mcp.example.com/mcp";
    }
    expect(seen(at.part(field))).toBe(1);
    at.part(save).click();
    expect(seen(at.part(field))).toBe(0.5);
    expect(seen(at.part(save))).toBe(1);
    at.el.style.setProperty("--ag-ui-disabled-opacity", "0.8");
    expect(seen(at.part(field))).toBe(0.8);
  });

  it("keeps the focus on Save, sent with Enter, and takes no typing until a refusal", async () => {
    const at = await mounted("skills");
    at.inRow("1", "skill-row-button").click();
    server.held.set("PUT", []);
    server.refuse.set("PUT", 400);
    const name = at.part<HTMLInputElement>("skill-name-input");
    const before = name.value;
    await userEvent.click(name);
    await userEvent.keyboard("{Enter}x");
    expect(focused(at)).toBe(at.part("skill-save"));
    name.focus();
    await userEvent.keyboard("x");
    expect(focused(at)).toBe(at.part("skill-save"));
    expect(name.value).toBe(before);
    server.release("PUT");
    await settleEditor();
    await userEvent.click(name);
    await userEvent.keyboard("{End}x");
    expect(name.value).toBe(`${before}x`);
  });

  it("holds a control the page put in it", async () => {
    const at = await mounted("routines");
    const control = document.createElement("input");
    control.slot = "routine-timezone";
    at.el.append(control);
    at.part("new-routine-button").click();
    control.focus();
    expect(document.activeElement).toBe(control);
    hold();
    at.part("routine-save").click();
    control.focus();
    expect(document.activeElement).not.toBe(control);
  });
});

describe("a stored skill's form", () => {
  async function opened(): Promise<MountedEditor> {
    const at = await mounted("skills");
    at.inRow("1", "skill-row-button").click();
    hold();
    return at;
  }

  it("has Save off while Turn off works", async () => {
    const at = await opened();
    at.part("skill-turn-off").click();
    expect(seen(at.part("skill-save"))).toBe(0.5);
    expect(seen(at.part("skill-turn-off"))).toBe(1);
    expect(seen(at.part("skill-body-input"))).toBe(0.5);
  });

  it("has Save, Turn off and the fields off while it is shared, and not the question that says so", async () => {
    const at = await opened();
    at.part("skill-share").click();
    at.part("skill-share-agree").click();
    for (const name of [
      "skill-save",
      "skill-turn-off",
      "skill-body-input",
      "editor-switch-input",
    ]) {
      expect(seen(at.part(name)), name).toBe(0.5);
    }
    expect(seen(at.part("skill-share-question"))).toBe(1);
  });
});
