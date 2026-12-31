import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EDITOR_URLS, EditorsServer } from "../helpers/editors_server.js";
import { type EditorKind, mountEditor, settleEditor } from "../helpers/mount_editor.js";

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

const CONTROL: Readonly<Record<EditorKind, string>> = {
  routines: "routine-toggle",
  skills: "skill-turn-on",
  connectors: "connector-action",
};

describe.each(["routines", "skills", "connectors"] as const)("refresh() of %s", (kind) => {
  it("keeps the place it is scrolled to and the control that has focus", async () => {
    const at = mountEditor(kind);
    at.el.style.flex = "1 1 0";
    at.el.style.minHeight = "0";
    await settleEditor();
    const body = at.part("panel-view-body");
    const control = at.inRow("16", CONTROL[kind]);
    control.focus();
    body.scrollTop = 500;
    const top = body.scrollTop;
    expect(top).toBeGreaterThan(200);
    await at.el.refresh();
    await settleEditor();
    const now = at.inRow("16", CONTROL[kind]);
    expect(now).not.toBe(control);
    expect((at.el.shadowRoot as ShadowRoot).activeElement).toBe(now);
    expect(body.scrollTop).toBe(top);
  });

  it("puts focus on the heading when the focused row is gone, and takes none from the page", async () => {
    const at = mountEditor(kind);
    await settleEditor();
    at.inRow("16", CONTROL[kind]).focus();
    const url = EDITOR_URLS[kind];
    server.lists[url] = (server.lists[url] ?? []).slice(0, 3);
    await at.el.refresh();
    const root = at.el.shadowRoot as ShadowRoot;
    expect(root.activeElement).toBe(at.part("panel-view-title"));

    const field = document.createElement("input");
    document.body.prepend(field);
    field.focus();
    await at.el.refresh();
    await settleEditor();
    expect(document.activeElement).toBe(field);
  });
});

describe("a write that the server kept", () => {
  it("is told with the element as its target, and what was said stays after the refresh() it causes", async () => {
    const at = mountEditor("routines");
    await settleEditor();
    const targets: EventTarget[] = [];
    const hear = (event: Event): void => {
      targets.push(event.target as EventTarget);
      void at.el.refresh();
    };
    document.addEventListener("ag-ui-routines-change", hear);
    at.inRow("1", "routine-toggle").click();
    await settleEditor();
    document.removeEventListener("ag-ui-routines-change", hear);
    expect(targets).toEqual([at.el]);
    expect(at.status()).toContain("Daily digest");
    expect(server.reads("/r/")).toBe(2);
  });
});

describe("a refused Turn off", () => {
  it("is in view on a form scrolled to its end", async () => {
    const at = mountEditor("skills");
    at.el.style.height = "360px";
    await settleEditor();
    at.inRow("1", "skill-row-button").click();
    const body = at.part("panel-view-body");
    body.scrollTop = body.scrollHeight;
    expect(body.scrollTop).toBeGreaterThan(100);
    server.refuse.set("PATCH", 403);
    at.part("skill-turn-off").click();
    await settleEditor();
    const line = at.part("skill-form-error").getBoundingClientRect();
    const box = body.getBoundingClientRect();
    expect(line.height).toBeGreaterThan(0);
    expect(line.top).toBeGreaterThanOrEqual(box.top - 1);
    expect(line.bottom).toBeLessThanOrEqual(box.bottom + 1);
  });
});
