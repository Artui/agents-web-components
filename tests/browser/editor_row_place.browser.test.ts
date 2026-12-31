import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EditorsServer } from "../helpers/editors_server.js";
import {
  type EditorKind,
  type MountedEditor,
  mountEditor,
  settleEditor,
} from "../helpers/mount_editor.js";

let server: EditorsServer;

beforeEach(() => {
  server = new EditorsServer();
  for (const [url, rows] of Object.entries(server.lists)) {
    server.lists[url] = Array.from({ length: 20 }, (_, at) => ({
      ...rows[at % 2],
      id: String(at + 1),
    }));
  }
  server.install();
  document.body.style.cssText = "height: 420px; display: flex; flex-direction: column";
});

afterEach(() => {
  document.body.replaceChildren();
  document.body.removeAttribute("style");
  vi.unstubAllGlobals();
});

async function mounted(kind: EditorKind): Promise<MountedEditor> {
  const at = mountEditor(kind);
  at.el.style.flex = "1 1 0";
  at.el.style.minHeight = "0";
  await settleEditor();
  return at;
}

function focused(at: MountedEditor): Element | null {
  return (at.el.shadowRoot as ShadowRoot).activeElement;
}

/** Scroll the list well down and put focus on `control`; answers where it is scrolled to. */
function scrolledTo(at: MountedEditor, control: HTMLElement): number {
  const body = at.part("panel-view-body");
  control.focus({ preventScroll: true });
  body.scrollTop = 600;
  expect(body.scrollTop).toBeGreaterThan(300);
  return body.scrollTop;
}

describe("a row's button", () => {
  it.each([
    ["pausing", true, "is paused"],
    ["resuming", false, "is on again"],
  ])("keeps the list's place and focus after %s a routine", async (_, enabled, said) => {
    server.lists["/r/"] = (server.lists["/r/"] ?? []).map((row) => ({ ...row, enabled }));
    const at = await mounted("routines");
    const button = at.inRow("10", "routine-toggle");
    const top = scrolledTo(at, button);
    button.click();
    await settleEditor();
    expect(at.status()).toContain(said);
    expect(at.inRow("10", "routine-toggle")).not.toBe(button);
    expect(focused(at)).toBe(at.inRow("10", "routine-toggle"));
    expect(at.part("panel-view-body").scrollTop).toBe(top);
  });

  it("hands focus to the skill's row once Turn on is gone, where the list was", async () => {
    const at = await mounted("skills");
    const button = at.inRow("10", "skill-turn-on");
    const top = scrolledTo(at, button);
    button.click();
    await settleEditor();
    expect(at.status()).toBe("/weekly-report is on again");
    expect(at.inRow("10", "skill-turn-on")).toBeNull();
    expect(focused(at)).toBe(at.inRow("10", "skill-row-button"));
    expect(at.part("panel-view-body").scrollTop).toBe(top);
  });

  it.each([
    ["turning a connector on", { enabled: false }, "PATCH", ""],
    ["signing a member out", { editable: false, authorized: true }, "DELETE", "Signed out of"],
  ])("keeps the list's place and focus after %s", async (_, fields, method, said) => {
    server.lists["/c/"] = (server.lists["/c/"] ?? []).map((row) => ({ ...row, ...fields }));
    const at = await mounted("connectors");
    server.held.set(method, []);
    const button = at.inRow("10", "connector-action");
    const top = scrolledTo(at, button);
    button.click();
    server.release(method);
    await settleEditor();
    expect(at.status()).toContain(said);
    expect(at.inRow("10", "connector-action")).not.toBe(button);
    expect(focused(at)?.closest("[data-row]")?.getAttribute("data-row")).toBe("10");
    expect(at.part("panel-view-body").scrollTop).toBe(top);
  });

  it("keeps the list's place when Turn on is refused as not usable", async () => {
    const at = await mounted("connectors");
    server.refuse.set("PATCH", 409);
    const button = at.inRow("10", "connector-action");
    const top = scrolledTo(at, button);
    button.click();
    await settleEditor();
    expect(at.status()).toBe("No.");
    expect(focused(at)).toBe(at.inRow("10", "connector-action"));
    expect(at.part("panel-view-body").scrollTop).toBe(top);
  });

  it("leaves focus on the control the person moved to before the answer", async () => {
    const at = await mounted("skills");
    server.held.set("PATCH", []);
    at.inRow("10", "skill-turn-on").click();
    const other = at.inRow("9", "skill-row-button");
    const top = scrolledTo(at, other);
    server.release("PATCH");
    await settleEditor();
    expect(focused(at)).toBe(at.inRow("9", "skill-row-button"));
    expect(at.part("panel-view-body").scrollTop).toBe(top);
  });
});

describe("a deleted routine's focus", () => {
  async function remove(at: MountedEditor, id: string): Promise<void> {
    at.inRow(id, "routine-delete").click();
    at.inRow(id, "routine-delete-agree").click();
    await settleEditor();
  }

  it("goes to the next row, with the list where it was", async () => {
    const at = await mounted("routines");
    at.inRow("10", "routine-delete").click();
    const agree = at.inRow("10", "routine-delete-agree");
    const top = scrolledTo(at, agree);
    agree.click();
    await settleEditor();
    expect(at.status()).toContain("Deleted");
    expect(focused(at)).toBe(at.inRow("11", "routine-row-button"));
    expect(at.part("panel-view-body").scrollTop).toBe(top);
  });

  /** Confirm the delete of row 10 and hold its answer. */
  async function deleting(at: MountedEditor): Promise<void> {
    server.held.set("DELETE", []);
    at.inRow("10", "routine-delete").click();
    at.inRow("10", "routine-delete-agree").click();
    await settleEditor();
  }

  it.each([
    ["accepted", 200],
    ["refused", 403],
  ])("stays where the person moved it when the delete is %s", async (_, status) => {
    const at = await mounted("routines");
    if (status !== 200) {
      server.refuse.set("DELETE", status);
    }
    await deleting(at);
    const other = at.inRow("5", "routine-row-button");
    const top = scrolledTo(at, other);
    server.release("DELETE");
    await settleEditor();
    expect(focused(at)).toBe(at.inRow("5", "routine-row-button"));
    expect(at.part("panel-view-body").scrollTop).toBe(top);
  });

  it("is not pulled from the page around the editor", async () => {
    const outside = document.createElement("input");
    document.body.append(outside);
    const at = await mounted("routines");
    await deleting(at);
    outside.focus();
    server.release("DELETE");
    await settleEditor();
    expect(document.activeElement).toBe(outside);
  });

  it("goes to the next row when it was on nothing", async () => {
    const at = await mounted("routines");
    await deleting(at);
    (focused(at) as HTMLElement).blur();
    server.release("DELETE");
    await settleEditor();
    expect(focused(at)).toBe(at.inRow("11", "routine-row-button"));
  });

  it("goes to the row before when it was the last, then to New routine", async () => {
    server.lists["/r/"] = (server.lists["/r/"] ?? []).slice(0, 2);
    const at = await mounted("routines");
    await remove(at, "2");
    expect(focused(at)).toBe(at.inRow("1", "routine-row-button"));
    await remove(at, "1");
    expect(focused(at)).toBe(at.part("new-routine-button"));
  });
});

describe("the line that says why Turn off is off", () => {
  it.each([
    ["240px", false],
    ["600px", false],
    ["240px", true],
  ])("fits a %s editor, Share offered: %s", async (width, share) => {
    server.lists["/s/"] = [
      { ...server.lists["/s/"]?.[0], ...(share ? {} : { scopes: undefined }) },
    ];
    const at = await mounted("skills");
    at.el.style.width = width;
    at.inRow("1", "skill-row-button").click();
    const field = at.part<HTMLTextAreaElement>("skill-body-input");
    field.value = "typed";
    field.dispatchEvent(new Event("input", { bubbles: true }));
    const turnOff = at.part<HTMLButtonElement>("skill-turn-off");
    expect(getComputedStyle(turnOff).opacity).not.toBe("1");
    const [line, ...more] = at.parts("skill-share-unsaved");
    expect(more).toEqual([]);
    const box = (line as HTMLElement).getBoundingClientRect();
    const footer = at.part("panel-view-footer").getBoundingClientRect();
    expect(box.height).toBeGreaterThan(0);
    const around = share ? at.part("panel-view-body").getBoundingClientRect() : footer;
    expect(box.left).toBeGreaterThanOrEqual(around.left);
    expect(box.right).toBeLessThanOrEqual(around.right);
    for (const button of [turnOff, at.part("skill-cancel"), at.part("skill-save")]) {
      const rect = button.getBoundingClientRect();
      expect(rect.right).toBeLessThanOrEqual(footer.right);
      expect(rect.left).toBeGreaterThanOrEqual(footer.left);
      if (!share) {
        expect(rect.top).toBeGreaterThanOrEqual(box.bottom);
      }
    }
  });
});
