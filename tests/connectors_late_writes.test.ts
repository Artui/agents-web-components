import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import recorded from "./fixtures/connectors.json";
import { type MountedEditor, mountEditor, settleEditor } from "./helpers/mount_editor.js";

const A = recorded.answers;
const GITHUB = { ...A.reviewed.body, id: "1", name: "GitHub" };
const LINEAR = { ...A.reviewed.body, id: "2", name: "Linear" };

type Row = Record<string, unknown>;

let rows: Row[];
let seen: string[];
/** The status a request answers with in place of its own answer, by `METHOD url`. */
let refused: Map<string, number>;
/** The requests that wait, in order, by `METHOD url`. */
let held: Map<string, (() => void)[]>;
let popups: { location: { href: string }; close: ReturnType<typeof vi.fn>; closed: boolean }[];
/** Whether a test reads the tools a connector has approved as approved, and not as new. */
let reviewedOnce: boolean;
/** What the server says of a connector it makes, over the recorded one. */
let madeAs: Row;

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

/** What the server does with a request: a read as of when it is asked, a write as it is answered. */
function answer(method: string, url: string, body: Row): Response {
  const status = refused.get(`${method} ${url}`);
  if (status !== undefined) {
    return json(status, { error: "No." });
  }
  const [id, action] = url.slice("/c/".length).split("/");
  if (url === "/c/available/") {
    return json(200, { connectors: rows });
  }
  if (action === "test") {
    const approved = rows.find((row) => row["id"] === id)?.["approvedTools"] as Row[] | undefined;
    const names = new Set(approved?.map((tool) => tool["name"]));
    const tools = A.firstTest.body.tools.map((tool) =>
      reviewedOnce && names.has(tool.name) ? { ...tool, status: "approved" } : tool,
    );
    return json(200, { ...A.firstTest.body, tools });
  }
  if (action === "authorize") {
    rows = rows.map((row) => (row["id"] === id ? { ...row, authorized: method === "POST" } : row));
    return method === "POST"
      ? json(200, { id, authorized: true })
      : new Response(null, { status: 204 });
  }
  if (method === "POST") {
    const made = { ...A.created.body, id: "9", name: body["name"], url: body["url"], ...madeAs };
    rows = [...rows, made];
    return json(201, made);
  }
  if (method === "DELETE") {
    rows = rows.filter((row) => row["id"] !== id);
    return new Response(null, { status: 204 });
  }
  const { tools, ...written } = body;
  const chosen = tools as Row[] | undefined;
  const picked =
    chosen === undefined
      ? {}
      : {
          approvedTools: chosen.map(({ name, schemaHash }) => ({ name, schemaHash })),
          allowedTools: chosen.filter((tool) => tool["allowed"]).map((tool) => tool["name"]),
        };
  rows = rows.map((row) => (row["id"] === id ? { ...row, ...written, ...picked } : row));
  return json(
    200,
    rows.find((row) => row["id"] === id),
  );
}

beforeEach(() => {
  document.body.replaceChildren();
  rows = [GITHUB, LINEAR];
  seen = [];
  refused = new Map();
  held = new Map();
  popups = [];
  madeAs = {};
  reviewedOnce = false;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init: RequestInit = {}) => {
      const method = init.method ?? "GET";
      const key = `${method} ${url}`;
      seen.push(key);
      const body = typeof init.body === "string" ? (JSON.parse(init.body) as Row) : {};
      const read = method === "GET" ? answer(method, url, body) : null;
      const waiting = held.get(key);
      if (waiting !== undefined) {
        await new Promise<void>((resolve) => waiting.push(resolve));
      }
      return read ?? answer(method, url, body);
    }),
  );
  vi.spyOn(window, "open").mockImplementation(() => {
    const popup = { location: { href: "" }, close: vi.fn(), closed: false };
    popups.push(popup);
    return popup as unknown as Window;
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function hold(key: string): void {
  held.set(key, []);
}

async function release(key: string): Promise<void> {
  held.get(key)?.shift()?.();
  await settleEditor();
}

function times(key: string): number {
  return seen.filter((one) => one === key).length;
}

async function mounted(): Promise<MountedEditor> {
  const at = mountEditor("connectors");
  await settleEditor();
  return at;
}

/** The first button reading `text` that no closed question hides. */
function press(at: MountedEditor, text: string): void {
  const found = [...(at.el.shadowRoot as ShadowRoot).querySelectorAll("button")].find(
    (button) => button.textContent === text && button.closest("[hidden]") === null,
  );
  (found as HTMLButtonElement).click();
}

/** Open a connector's screen from its row, once its test has answered. */
async function open(at: MountedEditor, id: string): Promise<void> {
  at.inRow(id, "connector-row-button").click();
  await settleEditor();
}

function back(at: MountedEditor): void {
  at.part("back-button").click();
}

function add(at: MountedEditor): HTMLInputElement {
  at.part("new-connector-button").click();
  return at.part<HTMLInputElement>("connector-name-input");
}

/** Fill the add form and press its save. */
function submit(at: MountedEditor, name = "Notion"): void {
  add(at).value = name;
  at.part<HTMLInputElement>("connector-url-input").value = "https://mcp.notion.example/mcp";
  at.part("connector-save").click();
}

/** What the button on a connector's row reads. */
function action(at: MountedEditor, id: string): string | null | undefined {
  return at.inRow(id, "connector-action")?.textContent;
}

describe("Turn on from a row, answered after the person left the list", () => {
  beforeEach(() => {
    rows = [
      { ...GITHUB, enabled: false },
      { ...LINEAR, enabled: false },
    ];
  });

  const PATCH = "PATCH /c/1/";

  async function pressed(strings?: object): Promise<MountedEditor> {
    const at = await mounted();
    if (strings !== undefined) {
      at.el.strings = strings;
      await settleEditor();
    }
    hold(PATCH);
    at.inRow("1", "connector-action").click();
    return at;
  }

  it("says a refusal in the status line, naming the connector, and keeps the open screen", async () => {
    refused.set(PATCH, 403);
    const at = await pressed();
    const field = add(at);
    await release(PATCH);
    expect(at.status()).toBe("GitHub: No.");
    expect(at.part("connector-name-input")).toBe(field);
  });

  it("says it in the host's words", async () => {
    refused.set(PATCH, 403);
    const at = await pressed({ connectorRefusedElsewhere: "{reason} ({name})" });
    add(at);
    await release(PATCH);
    expect(at.status()).toBe("No. (GitHub)");
  });

  it("keeps the open screen for an accepted one, and has it on the way back", async () => {
    const at = await pressed();
    const field = add(at);
    await release(PATCH);
    expect(at.part("connector-name-input")).toBe(field);
    back(at);
    await settleEditor();
    expect(action(at, "1")).not.toBe("Turn on");
  });

  it("reads the list again in place for an accepted one, once the person is back on it", async () => {
    const at = await pressed();
    add(at);
    back(at);
    await settleEditor();
    expect(action(at, "1")).toBe("Turn on");
    at.inRow("2", "connector-row-button").focus();
    await release(PATCH);
    expect(action(at, "1")).not.toBe("Turn on");
    expect((at.el.shadowRoot as ShadowRoot).activeElement).toBe(
      at.inRow("2", "connector-row-button"),
    );
  });

  it("says a refusal in today's words once the row is back on screen", async () => {
    refused.set(PATCH, 403);
    const at = await pressed();
    add(at);
    back(at);
    await settleEditor();
    await release(PATCH);
    expect(at.status()).toBe("No.");
  });

  it("says a refusal that another row's accepted write left behind", async () => {
    const at = await pressed();
    refused.set("PATCH /c/2/", 403);
    hold("PATCH /c/2/");
    at.inRow("2", "connector-action").click();
    await release(PATCH);
    await release("PATCH /c/2/");
    expect(at.status()).toBe("No.");
  });

  it("keeps a refusal that lands while the list is on its way", async () => {
    refused.set(PATCH, 403);
    const at = await pressed();
    add(at);
    hold("GET /c/available/");
    back(at);
    await release(PATCH);
    await release("GET /c/available/");
    await release("GET /c/available/");
    expect(at.names()).toHaveLength(2);
    expect(at.status()).toBe("GitHub: No.");
  });

  it("keeps it when that read fails", async () => {
    refused.set(PATCH, 403);
    const at = await pressed();
    add(at);
    refused.set("GET /c/available/", 500);
    hold("GET /c/available/");
    back(at);
    await release(PATCH);
    await release("GET /c/available/");
    await release("GET /c/available/");
    expect(at.part("connector-unavailable")).toBeDefined();
    expect(at.status()).toBe("GitHub: No.");
  });

  it("keeps a refusal on a connector's screen whose test answers later", async () => {
    refused.set(PATCH, 403);
    rows = [{ ...GITHUB, enabled: false }, LINEAR];
    const at = mountEditor("connectors");
    hold("POST /c/2/test/");
    await settleEditor();
    hold(PATCH);
    at.inRow("1", "connector-action").click();
    at.inRow("2", "connector-row-button").click();
    await release(PATCH);
    expect(at.status()).toBe("GitHub: No.");
    await release("POST /c/2/test/");
    await release("POST /c/2/test/");
    expect(at.parts("connector-tool-input").length).toBeGreaterThan(0);
    expect(at.status()).toBe("GitHub: No.");
  });

  it("leaves the status line as it is for an accepted one", async () => {
    const at = await pressed();
    add(at);
    back(at);
    await settleEditor();
    refused.set("PATCH /c/2/", 403);
    at.inRow("2", "connector-action").click();
    await settleEditor();
    await release(PATCH);
    expect(at.status()).toBe("No.");
  });

  it("drops an answer for a list opened anew", async () => {
    refused.set(PATCH, 403);
    const at = await pressed();
    at.el.reload();
    await settleEditor();
    await release(PATCH);
    expect(at.status()).toBe("");
  });
});

describe("a test asked by the list on screen, outdated by a late write", () => {
  it("is asked again", async () => {
    const at = mountEditor("connectors");
    hold("POST /c/1/test/");
    await settleEditor();
    await open(at, "1");
    hold("PATCH /c/1/");
    refused.set("PATCH /c/1/", 403);
    press(at, "Turn off");
    back(at);
    await settleEditor();
    const asked = times("POST /c/1/test/");
    await release("PATCH /c/1/");
    expect(times("POST /c/1/test/")).toBe(asked + 1);
  });
});

describe("Turn off and Save from a connector's screen, answered after it was left", () => {
  it("says nothing of an accepted Turn off on another connector's screen", async () => {
    const at = await mounted();
    await open(at, "1");
    hold("PATCH /c/1/");
    at.part("connector-toggle").click();
    back(at);
    await settleEditor();
    await open(at, "2");
    await release("PATCH /c/1/");
    expect(at.title()).toBe("Linear");
    expect(at.status()).toBe("");
  });

  it("says an accepted Turn off on the list the person went back to", async () => {
    const at = await mounted();
    await open(at, "1");
    hold("PATCH /c/1/");
    at.part("connector-toggle").click();
    back(at);
    await settleEditor();
    await release("PATCH /c/1/");
    expect(at.status()).toBe("GitHub is off; its sign-in and tools are kept");
  });

  it("names a refused Turn off on the list the person went back to", async () => {
    const at = await mounted();
    await open(at, "1");
    refused.set("PATCH /c/1/", 403);
    hold("PATCH /c/1/");
    at.part("connector-toggle").click();
    back(at);
    await settleEditor();
    await release("PATCH /c/1/");
    expect(at.status()).toBe("GitHub: No.");
  });

  it("says a refused Save, naming the connector", async () => {
    const at = await mounted();
    await open(at, "1");
    refused.set("PUT /c/1/", 400);
    hold("PUT /c/1/");
    at.part("connector-save").click();
    back(at);
    await settleEditor();
    await open(at, "2");
    await release("PUT /c/1/");
    expect(at.title()).toBe("Linear");
    expect(at.status()).toBe("GitHub: No.");
  });

  it("says an accepted Save on the list, and tests the connector anew for it", async () => {
    const at = await mounted();
    await open(at, "1");
    hold("PUT /c/1/");
    at.part("connector-save").click();
    back(at);
    await settleEditor();
    const tested = times("POST /c/1/test/");
    await release("PUT /c/1/");
    expect(at.status()).toBe("Saved GitHub");
    expect(times("POST /c/1/test/")).toBe(tested + 1);
  });
});

describe("a member's Sign out, answered after its row or screen was left", () => {
  const DELETE = "DELETE /c/1/authorize/";

  async function pressed(): Promise<MountedEditor> {
    const member = { editable: false, tools: [], appTools: [], unavailableReason: null };
    rows = [{ ...GITHUB, ...member }, LINEAR];
    const at = await mounted();
    hold(DELETE);
    at.inRow("1", "connector-action").click();
    return at;
  }

  it("says a refusal, naming the connector", async () => {
    refused.set(DELETE, 403);
    const at = await pressed();
    const field = add(at);
    await release(DELETE);
    expect(at.status()).toBe("GitHub: No.");
    expect(at.part("connector-name-input")).toBe(field);
  });

  it("says it was done on the list, and leaves another screen as it is", async () => {
    const at = await pressed();
    add(at);
    back(at);
    await settleEditor();
    await release(DELETE);
    expect(at.status()).toBe("Signed out of GitHub");
  });
});

describe.each([
  ["its row", false],
  ["its screen", true],
])("a member's Sign out on %s", (_, onScreen) => {
  const DELETE = "DELETE /c/1/authorize/";
  const action = (at: MountedEditor) => at.part("connector-action");

  it("is busy until a refusal, and sent once however often it is pressed", async () => {
    const member = { editable: false, tools: [], appTools: [], unavailableReason: null };
    rows = [{ ...GITHUB, ...member }];
    refused.set(DELETE, 403);
    hold(DELETE);
    const at = await mounted();
    if (onScreen) {
      await open(at, "1");
    }
    action(at).focus();
    action(at).click();
    action(at).click();
    await settleEditor();
    expect(times(DELETE)).toBe(1);
    expect(action(at).getAttribute("aria-busy")).toBe("true");
    expect((at.el.shadowRoot as ShadowRoot).activeElement).toBe(action(at));
    await release(DELETE);
    expect(action(at).getAttribute("aria-busy")).not.toBe("true");
    expect(at.status()).toBe("No.");
    action(at).click();
    await settleEditor();
    expect(times(DELETE)).toBe(2);
  });
});

describe("the add form, answered after it was left", () => {
  const POST = "POST /c/";

  async function left(token = false, leave = true): Promise<MountedEditor> {
    const at = mountEditor("connectors");
    if (token) {
      at.el.setAttribute(
        "data-connector-presets",
        JSON.stringify([{ name: "Notion", url: "https://mcp.notion.example/mcp", token: true }]),
      );
    }
    await settleEditor();
    hold(POST);
    if (token) {
      add(at);
      const preset = at.part<HTMLSelectElement>("connector-preset-input");
      preset.value = "0";
      preset.dispatchEvent(new Event("change"));
      at.part<HTMLInputElement>("connector-token-input").value = "secret";
      at.part("connector-save").click();
    } else {
      submit(at);
    }
    if (leave) {
      back(at);
    }
    await settleEditor();
    return at;
  }

  it("closes the blank popup as the person leaves", async () => {
    await left();
    expect(popups[0]?.close).toHaveBeenCalledOnce();
  });

  it("says a refusal, naming what was typed", async () => {
    refused.set(POST, 400);
    const at = await left();
    await release(POST);
    expect(at.status()).toBe("Notion: No.");
    expect(at.title()).toBe("Connectors");
  });

  it("lists the accepted connector, without opening its sign-in", async () => {
    const at = await left();
    await release(POST);
    expect(at.title()).toBe("Connectors");
    expect(at.names()).toContain("Notion");
    expect(at.status()).toBe("Saved Notion");
  });

  it("still sends the token of an accepted one", async () => {
    const at = await left(true);
    await release(POST);
    expect(times("POST /c/9/authorize/")).toBe(1);
    expect(at.title()).toBe("Connectors");
    expect(at.status()).toBe("Saved Notion");
  });

  it("says nothing of an accepted one on another screen", async () => {
    const at = await left(true);
    const field = add(at);
    await release(POST);
    expect(times("POST /c/9/authorize/")).toBe(1);
    expect(at.status()).toBe("");
    expect(at.part("connector-name-input")).toBe(field);
  });

  it("sends no token for one that may not be used", async () => {
    madeAs = { unavailableReason: "Not on this site." };
    const at = await left(true);
    await release(POST);
    expect(at.names()).toContain("Notion");
    expect(times("POST /c/9/authorize/")).toBe(0);
  });

  it("is held until its token was taken too, where it is not left", async () => {
    const at = await left(true, false);
    const token = at.part("connector-token-input");
    hold("POST /c/9/authorize/");
    await release(POST);
    expect(token.isConnected).toBe(true);
    expect(token.closest("[inert]")).not.toBeNull();
    expect(at.part("connector-save").getAttribute("aria-busy")).toBe("true");
    at.part("connector-save").click();
    await release("POST /c/9/authorize/");
    expect(times(POST)).toBe(1);
    expect(at.title()).toBe("Notion");
  });

  it("says a refused token, naming the connector", async () => {
    refused.set("POST /c/9/authorize/", 403);
    const at = await left(true);
    await release(POST);
    expect(at.status()).toBe("Notion: No.");
  });
});

describe("an editor's Sign out and Remove, answered after their screen was left", () => {
  const DELETE = "DELETE /c/1/";

  async function removing(): Promise<MountedEditor> {
    const at = await mounted();
    await open(at, "1");
    hold(DELETE);
    at.part("connector-remove").click();
    press(at, "Remove");
    back(at);
    await settleEditor();
    return at;
  }

  it("says a refusal on another connector's screen, naming the connector", async () => {
    refused.set(DELETE, 403);
    const at = await removing();
    await open(at, "2");
    await release(DELETE);
    expect(at.title()).toBe("Linear");
    expect(at.status()).toBe("GitHub: No.");
  });

  it("leaves the add form as it is once it was done", async () => {
    const at = await removing();
    const field = add(at);
    await release(DELETE);
    expect(at.status()).toBe("");
    expect(at.part("connector-name-input")).toBe(field);
  });

  it("names a refusal on the list, read again in place", async () => {
    refused.set(DELETE, 403);
    const at = await removing();
    at.inRow("2", "connector-row-button").focus();
    await release(DELETE);
    expect(at.status()).toBe("GitHub: No.");
    expect((at.el.shadowRoot as ShadowRoot).activeElement).toBe(
      at.inRow("2", "connector-row-button"),
    );
  });
});

describe("a row whose write was answered, where the list cannot be read again", () => {
  const LIST = "GET /c/available/";
  const MEMBER = { editable: false, tools: [], appTools: [], unavailableReason: null };

  /** Answer the held request with the list unreadable from here on. */
  async function releaseUnread(key: string): Promise<void> {
    refused.set(LIST, 503);
    await release(key);
  }

  it("draws Turn on's row as written", async () => {
    rows = [
      { ...GITHUB, enabled: false },
      { ...LINEAR, enabled: false },
    ];
    const at = await mounted();
    hold("PATCH /c/1/");
    at.inRow("1", "connector-action").click();
    await releaseUnread("PATCH /c/1/");
    expect(action(at, "1")).toBeUndefined();
    expect(action(at, "2")).toBe("Turn on");
  });

  it("draws it so once the person left the list and came back", async () => {
    rows = [{ ...GITHUB, enabled: false }, LINEAR];
    const at = await mounted();
    hold("PATCH /c/1/");
    at.inRow("1", "connector-action").click();
    add(at);
    back(at);
    await settleEditor();
    await releaseUnread("PATCH /c/1/");
    expect(action(at, "1")).toBeUndefined();
  });

  it("draws a member's Sign out as signed out", async () => {
    rows = [{ ...GITHUB, ...MEMBER }, LINEAR];
    const at = await mounted();
    hold("DELETE /c/1/authorize/");
    at.inRow("1", "connector-action").click();
    await releaseUnread("DELETE /c/1/authorize/");
    expect(at.status()).toBe("Signed out of GitHub");
    expect(action(at, "1")).toBe("Connect");
  });

  it("draws a preset's sign-in once its token was taken", async () => {
    const at = mountEditor("connectors");
    at.el.setAttribute(
      "data-connector-presets",
      JSON.stringify([{ name: "Notion", url: "https://mcp.notion.example/mcp", token: true }]),
    );
    await settleEditor();
    hold("POST /c/");
    hold("POST /c/9/authorize/");
    add(at);
    const preset = at.part<HTMLSelectElement>("connector-preset-input");
    preset.value = "0";
    preset.dispatchEvent(new Event("change"));
    at.part<HTMLInputElement>("connector-token-input").value = "secret";
    at.part("connector-save").click();
    back(at);
    await settleEditor();
    await release("POST /c/");
    expect(action(at, "9")).toBe("Connect");
    await releaseUnread("POST /c/9/authorize/");
    expect(action(at, "9")).not.toBe("Connect");
  });

  /** GitHub's screen, its Sign out or Remove pressed and held, and the person back on the list. */
  async function ended(part: string, text: string, key: string): Promise<MountedEditor> {
    const at = await mounted();
    await open(at, "1");
    hold(key);
    at.part(part).click();
    press(at, text);
    back(at);
    await settleEditor();
    return at;
  }

  it("lets Connect be pressed again after a refused Remove", async () => {
    rows = [{ ...GITHUB, authorized: false }, LINEAR];
    refused.set("DELETE /c/1/", 403);
    const at = await ended("connector-remove", "Remove", "DELETE /c/1/");
    expect(at.inRow("1", "connector-action").getAttribute("aria-disabled")).toBe("true");
    await releaseUnread("DELETE /c/1/");
    expect(at.inRow("1", "connector-action").getAttribute("aria-disabled")).toBe("false");
  });

  it("draws an editor's Sign out as signed out", async () => {
    const at = await ended("connector-sign-out", "Sign out", "DELETE /c/1/authorize/");
    await releaseUnread("DELETE /c/1/authorize/");
    expect(at.status()).toBe("Signed out of GitHub");
    expect(action(at, "1")).toBe("Connect");
  });

  it("takes a removed connector off the list", async () => {
    const at = await ended("connector-remove", "Remove", "DELETE /c/1/");
    await releaseUnread("DELETE /c/1/");
    expect(at.names()).toEqual(["Linear"]);
  });

  /** Remove the connector from its screen, and be back on the list before the DELETE answers. */
  async function removedAndLeft(at: MountedEditor, id: string): Promise<void> {
    await open(at, id);
    hold(`DELETE /c/${id}/`);
    at.part("connector-remove").click();
    press(at, "Remove");
    back(at);
    await settleEditor();
  }

  it("brings back no connector that a refresh had dropped", async () => {
    const at = await mounted();
    rows = [GITHUB];
    await at.el.refresh();
    expect(at.names()).toEqual(["GitHub"]);
    await removedAndLeft(at, "1");
    await releaseUnread("DELETE /c/1/");
    expect(at.names()).toEqual([]);
    expect(at.parts("connector-empty")).toHaveLength(1);
  });

  it("draws nothing of the list it showed before a reload", async () => {
    const at = await mounted();
    rows = [
      { ...GITHUB, id: "7", name: "OtherAgentOnly" },
      { ...LINEAR, id: "8", name: "Second" },
    ];
    at.el.reload();
    await settleEditor();
    await removedAndLeft(at, "7");
    await releaseUnread("DELETE /c/7/");
    expect(at.names()).toEqual(["Second"]);
  });

  it("brings back no connector removed before", async () => {
    const at = await mounted();
    await open(at, "1");
    at.part("connector-remove").click();
    press(at, "Remove");
    await settleEditor();
    expect(at.names()).toEqual(["Linear"]);
    await removedAndLeft(at, "2");
    await releaseUnread("DELETE /c/2/");
    expect(at.names()).toEqual([]);
  });

  it("draws a member's row as a member's again", async () => {
    rows = [{ ...GITHUB, ...MEMBER }, LINEAR];
    const at = await mounted();
    hold("DELETE /c/1/authorize/");
    at.inRow("1", "connector-action").click();
    await releaseUnread("DELETE /c/1/authorize/");
    expect(at.inRow("1", "connector-state").textContent).toBe("On");
  });

  it("leaves a refused Sign out drawn as signed in", async () => {
    refused.set("DELETE /c/1/authorize/", 403);
    const at = await ended("connector-sign-out", "Sign out", "DELETE /c/1/authorize/");
    await releaseUnread("DELETE /c/1/authorize/");
    expect(at.status()).toBe("GitHub: No.");
    expect(action(at, "1")).toBe("Review");
  });

  it("draws a write's change on a row a test had drawn again", async () => {
    const TEST = "POST /c/1/test/";
    hold(TEST);
    const at = await ended("connector-sign-out", "Sign out", "DELETE /c/1/authorize/");
    // Asked by the first list, by the screen and by the list on screen, whose answer draws its row.
    expect(times(TEST)).toBe(3);
    for (let asked = 0; asked < 3; asked += 1) {
      await release(TEST);
    }
    await releaseUnread("DELETE /c/1/authorize/");
    expect(action(at, "1")).toBe("Connect");
  });

  it("leaves the line that the list could not be loaded", async () => {
    const at = await mounted();
    await open(at, "1");
    hold("DELETE /c/1/");
    at.part("connector-remove").click();
    press(at, "Remove");
    refused.set(LIST, 503);
    back(at);
    await settleEditor();
    await release("DELETE /c/1/");
    expect(at.parts("connector-unavailable")).toHaveLength(1);
    expect(at.parts("connector-rows")).toHaveLength(0);
  });
});

/** Take the editor off the page and put it back, as closing and opening its panel does. */
async function reopened(at: MountedEditor): Promise<void> {
  at.el.remove();
  document.body.append(at.el);
  await settleEditor();
}

/** Whether `part` takes no press, and says so to the page's CSS. */
function dimmed(at: MountedEditor, part: string): boolean {
  const box = at.part(part).closest("[inert]");
  expect(box?.matches('[part~="editor-held"]') ?? false).toBe(box !== null);
  return box !== null;
}

describe.each([
  [
    "Back",
    async (at: MountedEditor) => {
      back(at);
      await settleEditor();
    },
  ],
  ["a close", reopened],
])("a connector's screen opened again while it is written, after %s", (_, leave) => {
  const toggle = (at: MountedEditor) => at.part("connector-toggle").textContent;
  const search = (at: MountedEditor) => at.part<HTMLInputElement>("connector-tool-input");
  const bodies = () =>
    vi
      .mocked(fetch)
      .mock.calls.filter(([, init]) => init?.method === "PUT")
      .map(([, init]) => JSON.parse(init?.body as string));

  /** Open GitHub's screen, press, leave while the answer is held, and open it again. */
  async function left(key: string, press: (at: MountedEditor) => void): Promise<MountedEditor> {
    const at = await mounted();
    await open(at, "1");
    hold(key);
    press(at);
    await leave(at);
    await open(at, "1");
    return at;
  }

  it("holds the tool choices, then shows what was saved and sends the same again", async () => {
    reviewedOnce = true;
    rows = [{ ...GITHUB, allowedTools: [], alwaysAllowedTools: [] }, LINEAR];
    const at = await left("PUT /c/1/", (before) => {
      search(before).click();
      before.part("connector-save").click();
    });
    for (const part of ["connector-tool-input", "connector-turn-all-on"]) {
      expect(dimmed(at, part)).toBe(true);
    }
    expect(search(at).checked).toBe(false);
    await release("PUT /c/1/");
    expect(at.title()).toBe("GitHub");
    expect(dimmed(at, "connector-tool-input")).toBe(false);
    expect(search(at).checked).toBe(true);
    at.part("connector-save").click();
    await settleEditor();
    expect(bodies()).toHaveLength(2);
    expect(bodies()[1]).toEqual(bodies()[0]);
  });

  it("keeps the choices of a refused Save, free again", async () => {
    reviewedOnce = true;
    refused.set("PUT /c/1/", 403);
    const at = await left("PUT /c/1/", (before) => before.part("connector-save").click());
    const field = search(at);
    await release("PUT /c/1/");
    expect(at.status()).toBe("GitHub: No.");
    expect(search(at)).toBe(field);
    expect(dimmed(at, "connector-tool-input")).toBe(false);
  });

  it.each([
    [false, "Turn on", "Turn off"],
    [true, "Turn off", "Turn on"],
  ])("draws it as it was turned, from enabled %s", async (enabled, was, now) => {
    rows = [{ ...GITHUB, enabled }, LINEAR];
    const at = await left("PATCH /c/1/", (before) => before.part("connector-toggle").click());
    expect(toggle(at)).toBe(was);
    await release("PATCH /c/1/");
    expect(at.title()).toBe("GitHub");
    expect(toggle(at)).toBe(now);
  });

  it("draws it signed out", async () => {
    const at = await left("DELETE /c/1/authorize/", (before) =>
      before.part("connector-sign-out").click(),
    );
    await release("DELETE /c/1/authorize/");
    expect(at.parts("connector-sign-out")).toHaveLength(0);
    expect(at.part("connector-action").textContent).toBe("Connect");
  });
});

describe("a write answered after the view was closed and opened again", () => {
  it("draws a member's screen as signed out", async () => {
    const member = { editable: false, tools: [], appTools: [], unavailableReason: null };
    rows = [{ ...GITHUB, ...member }, LINEAR];
    const at = await mounted();
    hold("DELETE /c/1/authorize/");
    at.inRow("1", "connector-action").click();
    await reopened(at);
    await open(at, "1");
    await release("DELETE /c/1/authorize/");
    expect(at.part("connector-action").textContent).toBe("Connect");
  });

  it("names a refused Sign out on the connector's screen opened again", async () => {
    const DELETE = "DELETE /c/1/authorize/";
    refused.set(DELETE, 403);
    const at = await mounted();
    await open(at, "1");
    hold(DELETE);
    at.part("connector-sign-out").click();
    await reopened(at);
    await open(at, "1");
    await release(DELETE);
    expect(at.title()).toBe("GitHub");
    expect(at.status()).toBe("GitHub: No.");
  });

  it("says nothing of an accepted one on the list, and reads it again", async () => {
    rows = [{ ...GITHUB, enabled: false }, LINEAR];
    const at = await mounted();
    hold("PATCH /c/1/");
    at.inRow("1", "connector-action").click();
    await reopened(at);
    await release("PATCH /c/1/");
    expect(at.status()).toBe("");
    expect(action(at, "1")).not.toBe("Turn on");
  });

  it("takes a removed connector off the list, and says nothing", async () => {
    const at = await mounted();
    await open(at, "1");
    hold("DELETE /c/1/");
    at.part("connector-remove").click();
    at.part("connector-remove-agree").click();
    await reopened(at);
    await release("DELETE /c/1/");
    expect(at.names()).toEqual(["Linear"]);
    expect(at.status()).toBe("");
  });

  it("sends no token for a preset made before the close", async () => {
    const at = await mounted();
    at.el.setAttribute(
      "data-connector-presets",
      JSON.stringify([{ name: "Sentry", url: "https://mcp.sentry.example/mcp", token: true }]),
    );
    at.part("new-connector-button").click();
    const select = at.part<HTMLSelectElement>("connector-preset-input");
    select.value = "0";
    select.dispatchEvent(new Event("change"));
    at.part<HTMLInputElement>("connector-token-input").value = "t0ken";
    hold("POST /c/");
    at.part("connector-save").click();
    await reopened(at);
    await release("POST /c/");
    expect(times("POST /c/9/authorize/")).toBe(0);
  });
});
