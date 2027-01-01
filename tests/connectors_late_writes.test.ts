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
    return json(200, A.firstTest.body ?? A.firstTest);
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
  const { tools: _tools, ...written } = body;
  rows = rows.map((row) => (row["id"] === id ? { ...row, ...written } : row));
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
