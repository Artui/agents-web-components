import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EDITOR_URLS, EditorsServer } from "./helpers/editors_server.js";
import {
  type EditorKind,
  type MountedEditor,
  mountEditor,
  settleEditor,
} from "./helpers/mount_editor.js";

/** Each editor's list, the button that opens its form, and the fields a person types in. */
const KINDS: readonly {
  readonly kind: EditorKind;
  readonly names: readonly string[];
  readonly open: string;
  readonly fields: readonly string[];
}[] = [
  {
    kind: "routines",
    names: ["Daily digest", "Weekly report"],
    open: "new-routine-button",
    fields: ["routine-name-input", "routine-prompt-input"],
  },
  {
    kind: "skills",
    names: ["/daily-digest", "/weekly-report"],
    open: "new-skill-button",
    fields: ["skill-name-input", "skill-description-input", "skill-body-input"],
  },
  {
    kind: "connectors",
    names: ["GitHub", "Linear"],
    open: "new-connector-button",
    fields: ["connector-name-input", "connector-url-input"],
  },
];

let server: EditorsServer;

beforeEach(() => {
  document.body.replaceChildren();
  server = new EditorsServer();
  server.install();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

/** Another tab deletes the first row. */
function dropFirst(kind: EditorKind): void {
  const url = EDITOR_URLS[kind];
  server.lists[url] = (server.lists[url] ?? []).slice(1);
}

function type(at: MountedEditor, fields: readonly string[]): void {
  for (const field of fields) {
    const input = at.part<HTMLInputElement>(field);
    input.value = `typed in ${field}`;
    input.dispatchEvent(new Event("input", { bubbles: true }));
  }
}

function typed(at: MountedEditor, fields: readonly string[]): (string | undefined)[] {
  return fields.map((field) => at.part<HTMLInputElement>(field)?.value);
}

describe.each(KINDS)("refresh() on the $kind element", ({ kind, names, open, fields }) => {
  const url = EDITOR_URLS[kind];

  async function mounted(): Promise<MountedEditor> {
    const at = mountEditor(kind);
    await settleEditor();
    expect(at.names()).toEqual(names);
    return at;
  }

  it("draws what the server lists now, once it resolves", async () => {
    const at = await mounted();
    dropFirst(kind);
    await at.el.refresh();
    expect(at.names()).toEqual(names.slice(1));
  });

  it("keeps every typed value of an open form, and the list is fresh on the way back", async () => {
    const at = await mounted();
    at.part(open).click();
    type(at, fields);
    const heading = at.title();
    const form = at.part(fields[0] as string);
    dropFirst(kind);
    await at.el.refresh();
    await settleEditor();
    expect(server.reads(url)).toBe(1);
    expect(at.title()).toBe(heading);
    expect(at.part(fields[0] as string)).toBe(form);
    expect(typed(at, fields)).toEqual(fields.map((field) => `typed in ${field}`));
    at.part("back-button").click();
    await settleEditor();
    expect(at.names()).toEqual(names.slice(1));
    expect(server.reads(url)).toBe(2);
  });

  it("owes the list one read, however often it was asked for over the form", async () => {
    const at = await mounted();
    const visit = async (): Promise<number> => {
      const before = server.reads(url);
      at.part("back-button").click();
      await settleEditor();
      return server.reads(url) - before;
    };
    at.part(open).click();
    await at.el.refresh();
    await at.el.refresh();
    expect(await visit()).toBe(1);
    at.part(open).click();
    // Connectors reads its list on every way back.
    expect(await visit()).toBe(kind === "connectors" ? 1 : 0);
  });

  it("leaves a form alone that was opened while the read was out", async () => {
    const at = await mounted();
    server.held.set("GET", []);
    dropFirst(kind);
    const read = at.el.refresh();
    await Promise.resolve();
    at.part(open).click();
    type(at, fields);
    server.release("GET");
    server.held.delete("GET");
    await read;
    expect(typed(at, fields)).toEqual(fields.map((field) => `typed in ${field}`));
    at.part("back-button").click();
    await settleEditor();
    expect(at.names()).toEqual(names.slice(1));
  });

  it("still owes the list a read asked for over the form, when an older one answers after it", async () => {
    const at = await mounted();
    server.held.set("GET", []);
    const older = at.el.refresh();
    await Promise.resolve();
    at.part(open).click();
    dropFirst(kind);
    await at.el.refresh();
    server.release("GET");
    server.held.delete("GET");
    await older;
    at.part("back-button").click();
    await settleEditor();
    expect(at.names()).toEqual(names.slice(1));
  });

  it.each([500, 0])("keeps the list on screen when the read fails with %s", async (status) => {
    const at = await mounted();
    const rows = at.parts(`${kind.slice(0, -1)}-row`);
    server.refuse.set("GET", status);
    await expect(at.el.refresh()).resolves.toBeUndefined();
    expect(at.parts(`${kind.slice(0, -1)}-row`)).toEqual(rows);
    expect(at.names()).toEqual(names);
  });

  it("draws the list where the first read had failed", async () => {
    server.refuse.set("GET", 500);
    const at = mountEditor(kind);
    await settleEditor();
    expect(at.parts(`${kind.slice(0, -1)}-unavailable`)).toHaveLength(1);
    await at.el.refresh();
    expect(at.parts(`${kind.slice(0, -1)}-unavailable`)).toHaveLength(1);
    server.refuse.clear();
    await at.el.refresh();
    expect(at.names()).toEqual(names);
  });

  it("reads once for the calls of one task, and once more for a call while a read is out", async () => {
    const at = await mounted();
    const first = at.el.refresh();
    expect(at.el.refresh()).toBe(first);
    await first;
    expect(server.reads(url)).toBe(2);

    server.held.set("GET", []);
    const slow = at.el.refresh();
    await Promise.resolve();
    dropFirst(kind);
    const later = at.el.refresh();
    await settleEditor();
    expect(server.reads(url)).toBe(4);
    let settled = false;
    void slow.then(() => {
      settled = true;
    });
    server.release("GET");
    await settleEditor();
    expect(settled).toBe(false);
    expect(at.names()).toEqual(names);
    server.release("GET");
    await Promise.all([slow, later]);
    expect(at.names()).toEqual(names.slice(1));
  });

  it("resolves and asks nothing without a URL, off the page, or held shut by the chat", async () => {
    const at = await mounted();
    const before = server.seen.length;
    at.el.remove();
    await at.el.refresh();
    const bare = document.createElement(at.el.localName) as MountedEditor["el"];
    await bare.refresh();
    document.body.append(bare);
    await bare.refresh();
    const chat = Object.assign(document.createElement("div"), {
      request: vi.fn(),
      getCapabilities: () => Promise.resolve(undefined),
    });
    chat.setAttribute("data-capabilities-url", "/capabilities/");
    Object.assign(at.el, { chat });
    document.body.append(at.el);
    await settleEditor();
    await at.el.refresh();
    expect(at.parts("editor-unavailable")).toHaveLength(1);
    expect(server.seen).toHaveLength(before);
    expect(chat.request).not.toHaveBeenCalled();
  });

  it("drops the read and still resolves when the element leaves the page meanwhile", async () => {
    const at = await mounted();
    server.held.set("GET", []);
    const read = at.el.refresh();
    await Promise.resolve();
    at.el.remove();
    server.release("GET");
    await read;
    expect(at.names()).toEqual([]);
  });

  it("leaves reload() dropping an open form", async () => {
    const at = await mounted();
    at.part(open).click();
    type(at, fields);
    at.el.reload();
    await settleEditor();
    expect(at.names()).toEqual(names);
  });
});

describe("a form open over a list that could not be read again", () => {
  it.each(["routines", "skills"] as const)("tries once more on the way back, %s", async (kind) => {
    const at = mountEditor(kind);
    await settleEditor();
    server.held.set("GET", []);
    server.refuse.set("GET", 500);
    const read = at.el.refresh();
    await Promise.resolve();
    at.part(`new-${kind.slice(0, -1)}-button`).click();
    server.release("GET");
    await read;
    server.held.clear();
    server.refuse.clear();
    dropFirst(kind);
    at.part("back-button").click();
    await settleEditor();
    expect(at.names()).toHaveLength(1);
  });
});

describe("a write that lands while refresh() reads", () => {
  it.each([
    ["routines", "routine-toggle"],
    ["skills", "skill-turn-on"],
  ] as const)("is not undone by the older list, %s", async (kind, press) => {
    const at = mountEditor(kind);
    await settleEditor();
    const label = () => at.inRow("2", press)?.textContent;
    const before = label();
    server.held.set("GET", []);
    const read = at.el.refresh();
    await Promise.resolve();
    at.inRow("2", press).click();
    await settleEditor();
    const after = label();
    expect(after).not.toBe(before);
    server.release("GET");
    await settleEditor();
    expect(label()).toBe(after);
    server.release("GET");
    await read;
    expect(label()).toBe(after);
  });

  it("does not bring a deleted routine back", async () => {
    const at = mountEditor("routines");
    await settleEditor();
    server.held.set("GET", []);
    const read = at.el.refresh();
    await Promise.resolve();
    at.inRow("1", "routine-delete").click();
    at.inRow("1", "routine-delete-agree").click();
    await settleEditor();
    server.release("GET");
    server.release("GET");
    await read;
    expect(at.names()).toEqual(["Weekly report"]);
  });
});

describe("a skill whose move has landed, its form waiting for the list", () => {
  it("gives way to the newer read, and still says what became of it", async () => {
    const at = mountEditor("skills");
    await settleEditor();
    at.inRow("1", "skill-row-button").click();
    at.part("skill-share").click();
    server.held.set("GET", []);
    at.part("skill-share-agree").click();
    await settleEditor();
    expect(server.reads("/s/")).toBe(2);
    dropFirst("skills");
    const read = at.el.refresh();
    await settleEditor();
    expect(server.reads("/s/")).toBe(3);
    server.release("GET");
    server.release("GET");
    await read;
    await settleEditor();
    expect(at.names()).toEqual(["/weekly-report"]);
    expect(at.status()).toBe("/daily-digest is shared");
  });
});

describe("a routine's run over a refresh()", () => {
  it("is asked after no more once the routine was deleted elsewhere", async () => {
    vi.useFakeTimers();
    try {
      const at = mountEditor("routines");
      await vi.advanceTimersByTimeAsync(1);
      at.inRow("1", "routine-run").click();
      await vi.advanceTimersByTimeAsync(1);
      dropFirst("routines");
      await at.el.refresh();
      expect(at.names()).toEqual(["Weekly report"]);
      const asked = () => server.seen.filter((one) => one === "GET /r/1/runs/").length;
      const before = asked();
      await vi.advanceTimersByTimeAsync(30_000);
      expect(asked()).toBe(before);
    } finally {
      vi.useRealTimers();
    }
  });

  it("keeps the run just started, which the server may not list yet", async () => {
    const at = mountEditor("routines");
    await settleEditor();
    at.inRow("1", "routine-run").click();
    await settleEditor();
    const running = at.inRow("1", "routine-last").textContent;
    server.runs.set("1", [{ threadId: "t-old", state: "finished", outcome: "ok" }]);
    await at.el.refresh();
    await settleEditor();
    expect(at.inRow("1", "routine-last").textContent).toBe(running);
    server.runs.set("1", [{ threadId: "t-new", state: "finished", outcome: "error" }]);
    await at.el.refresh();
    await settleEditor();
    expect(at.inRow("1", "routine-last").textContent).not.toBe(running);
    expect(at.status()).toContain("Daily digest");
  });
});

describe("a connector's list that could not be read after a write", () => {
  it("does not say what the write did over a list read later", async () => {
    server.lists["/c/"] = (server.lists["/c/"] ?? []).map((row) => ({ ...row, enabled: true }));
    const at = mountEditor("connectors");
    await settleEditor();
    at.inRow("1", "connector-row-button").click();
    server.refuse.set("GET", 500);
    at.part("connector-toggle").click();
    await settleEditor();
    expect(at.parts("connector-unavailable")).toHaveLength(1);
    server.refuse.clear();
    await at.el.refresh();
    expect(at.names()).toEqual(["GitHub", "Linear"]);
    expect(at.status()).toBe("");
  });
});

describe("a connector's test over a refresh()", () => {
  it("is asked again by a list come back to before it answered", async () => {
    const [first] = server.lists["/c/"] ?? [];
    server.lists["/c/"] = [{ ...first, enabled: true, authorized: true }];
    server.held.set("POST", []);
    server.refuse.set("POST", 502);
    const at = mountEditor("connectors");
    await settleEditor();
    const before = at.part("connector-row").dataset["status"];
    at.part("new-connector-button").click();
    at.part("back-button").click();
    await settleEditor();
    server.release("POST");
    server.release("POST");
    await settleEditor();
    expect(at.part("connector-row").dataset["status"]).not.toBe(before);
  });

  it("leaves a row that is read-only by now as the list has it", async () => {
    const [first] = server.lists["/c/"] ?? [];
    server.lists["/c/"] = [{ ...first, enabled: true, authorized: true }];
    server.held.set("POST", []);
    const at = mountEditor("connectors");
    await settleEditor();
    server.lists["/c/"] = [{ ...first, enabled: true, authorized: true, editable: false }];
    await at.el.refresh();
    const row = at.part("connector-row");
    expect(row.dataset["readOnly"]).toBe("");
    server.release("POST");
    await settleEditor();
    expect(at.part("connector-row")).toBe(row);
  });

  it("is asked once, and lands on the newer row", async () => {
    server.lists["/c/"] = (server.lists["/c/"] ?? []).map((row) => ({
      ...row,
      enabled: true,
      authorized: true,
    }));
    server.held.set("POST", []);
    server.refuse.set("POST", 502);
    const at = mountEditor("connectors");
    await settleEditor();
    const tests = () => server.seen.filter((one) => one.endsWith("/test/"));
    expect(tests()).toHaveLength(2);
    dropFirst("connectors");
    await at.el.refresh();
    expect(tests()).toHaveLength(2);
    const before = at.part("connector-row").dataset["status"];
    server.release("POST");
    server.release("POST");
    await settleEditor();
    expect(at.names()).toEqual(["Linear"]);
    expect(at.part("connector-row").dataset["status"]).not.toBe(before);
  });
});
