/**
 * Saving a drawn surface as a widget (`docs/contract/widgets.md`, "Saving").
 *
 * Every list, save and refusal body here is one django-ag-ui's own widgets tests
 * recorded, title and names included. The chat is a stand-in holding the members
 * the control reaches; `tests/browser/a2ui_save.browser.test.ts` runs a real one.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import schema from "../docs/contract/widgets.schema.json";
import { A2UI_CATALOG } from "../src/a2ui/a2ui_catalog.js";
import type { A2uiHost } from "../src/a2ui/a2ui_host.js";
import type { A2uiOptions } from "../src/a2ui/a2ui_options.js";
import { registerA2ui } from "../src/a2ui.js";
import { RUN_FINISHED_EVENT } from "../src/constants.js";
import type { ActivityRegistration } from "../src/core/activity_registration.js";
import sharing from "./fixtures/widget_sharing.json";
import { validatorFor } from "./helpers/contract_schema.js";

const URL = "/ag-ui/widgets/";
const MESSAGE = "a2ui-surface-draw-1";

const PERSONAL_BOTH = {
  widgets: [],
  modes: { personal: ["live", "snapshot"], shared: ["live"] },
};
const EVERYTHING = {
  widgets: [],
  modes: { personal: ["live", "snapshot"], shared: ["live", "snapshot"] },
};
const NOTHING = { widgets: [], modes: { personal: [], shared: [] } };

const SAVED_LIVE = {
  id: "22",
  title: "Orders",
  scope: "personal",
  mode: "live",
  paths: [
    { path: "/total", binding: "bound" },
    { path: "/title", binding: "frozen" },
  ],
  actions: [
    { name: "mark_paid", binding: "bound" },
    { name: "archive", binding: "unbound" },
  ],
};
const SAVED_SNAPSHOT = {
  id: "27",
  title: "Orders",
  scope: "personal",
  mode: "snapshot",
  savedAt: "2026-12-14T11:48:12.848344+00:00",
  savedBy: "ana",
  paths: [{ path: "", binding: "frozen" }],
  actions: [
    { name: "mark_paid", binding: "unbound" },
    { name: "archive", binding: "unbound" },
  ],
};
const NOTHING_LIVE = {
  error: "nothing in this widget can be refreshed or acted on",
  field: "mode",
};
const CANNOT_FREEZE = { error: 'A shared live widget cannot freeze "/title".', field: "scope" };

const STILL_SAVING = { error: "this save is still running", reason: "still_saving" };
const BODY_CHANGED = { error: "this key saved another body", reason: "body_changed" };

type Reply = Response | Error | Promise<Response>;

function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers });
}

interface Call {
  readonly url: string;
  readonly init: RequestInit;
}

/** A chat whose widgets route answers `lists` and `saves` in turn. */
class Chat extends EventTarget {
  readonly attributes: Record<string, string> = { "data-widgets-url": URL };
  readonly calls: Call[] = [];
  readonly saved: Event[] = [];
  registration: ActivityRegistration | undefined;
  threadId: string | null = "t1";
  running = false;
  document: unknown = undefined;
  capabilitiesReads = 0;
  lists: (() => Reply)[] = [() => json(PERSONAL_BOTH)];
  saves: (() => Reply)[] = [() => json(SAVED_LIVE, 201)];

  constructor() {
    super();
    this.addEventListener("ag-ui-widget-saved", (event) => this.saved.push(event));
  }

  getAttribute(name: string): string | null {
    return this.attributes[name] ?? null;
  }

  async getCapabilities(): Promise<unknown> {
    this.capabilitiesReads += 1;
    if (this.document instanceof Error) {
      throw this.document;
    }
    return this.document;
  }

  async request(url: string, init: RequestInit): Promise<Response> {
    this.calls.push({ url, init });
    const replies = init.method === "GET" ? this.lists : this.saves;
    const reply = replies.length > 1 ? replies.shift() : replies[0];
    const answer = await reply?.();
    if (answer instanceof Error || answer === undefined) {
      throw answer;
    }
    return answer;
  }

  registerActivityRenderer(registration: ActivityRegistration): void {
    this.registration = registration;
  }

  registerContext(): () => void {
    return () => {};
  }

  run(): Promise<boolean> {
    return Promise.resolve(true);
  }

  get posts(): Record<string, unknown>[] {
    return this.calls
      .filter(({ init }) => init.method === "POST")
      .map(({ init }) => JSON.parse(String(init.body)));
  }
}

function surface(text: string, root = "Text"): unknown {
  return {
    a2ui_operations: [
      {
        version: "1.0",
        createSurface: {
          surfaceId: "orders",
          catalogId: A2UI_CATALOG.catalogId,
          components: [{ id: "root", component: root, text }],
        },
      },
    ],
  };
}

function drawIn(chat: Chat, content: unknown, previous: Node | null = null, live = true): Node {
  const node = chat.registration?.render(content, { messageId: MESSAGE, previous, live });
  if (node === null || node === undefined) {
    throw new Error("nothing drawn");
  }
  if (node !== previous) {
    (previous as HTMLElement | null)?.remove();
    document.body.append(node);
  }
  return node;
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

function parts(node: Node) {
  const find = <T extends HTMLElement>(part: string) =>
    (node as HTMLElement).querySelector<T>(`[part~="a2ui-save${part}"]`);
  const must = <T extends HTMLElement>(part: string): T => {
    const found = find<T>(part);
    if (found === null) {
      throw new Error(`no a2ui-save${part}`);
    }
    return found;
  };
  const options = (name: string) =>
    [...(node as HTMLElement).querySelectorAll<HTMLInputElement>(`input[name="${name}"]`)].map(
      (radio) => ({ radio, text: radio.parentElement?.textContent ?? "" }),
    );
  const pick = (text: string) => {
    const option = [...options("scope"), ...options("mode")].find((each) => each.text === text);
    if (option === undefined) {
      throw new Error(`no option ${text}`);
    }
    option.radio.checked = true;
    option.radio.dispatchEvent(new Event("change", { bubbles: true }));
  };
  return {
    find,
    must,
    options,
    pick,
    texts: (name: string) => options(name).map(({ text }) => text),
    checked: (name: string) => options(name).find(({ radio }) => radio.checked)?.text,
    status: () => must("-status").textContent,
    errors: () =>
      [...(node as HTMLElement).querySelectorAll('[part~="a2ui-save-error"]')].map(
        (line) => line.textContent,
      ),
    type: (value: string) => {
      const input = must<HTMLInputElement>("-input");
      input.value = value;
      input.dispatchEvent(new Event("input", { bubbles: true }));
    },
    submit: async () => {
      must("-form").dispatchEvent(new Event("submit", { cancelable: true }));
      await flush();
    },
    open: async () => {
      must("-button").click();
      await flush();
    },
  };
}

async function opened(
  setUp: (chat: Chat) => void = () => {},
  options: A2uiOptions = {},
  content: unknown = surface("# Orders"),
) {
  const chat = new Chat();
  setUp(chat);
  registerA2ui(chat as unknown as A2uiHost, options);
  const node = drawIn(chat, content);
  await flush();
  const save = parts(node);
  await save.open();
  return { chat, node, ...save };
}

afterEach(() => {
  document.body.replaceChildren();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("a request that is never answered", () => {
  const never = () => new Promise<Response>(() => {});

  it("gives up on what may be saved after a minute, and asks again on the next press", async () => {
    vi.useFakeTimers();
    const chat = new Chat();
    chat.lists = [never, () => json(PERSONAL_BOTH)];
    registerA2ui(chat as unknown as A2uiHost, {});
    const save = parts(drawIn(chat, surface("# Orders")));
    await vi.advanceTimersByTimeAsync(0);
    save.must("-button").click();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(save.status()).toBe("Saving is not available.");
    save.must("-button").click();
    await vi.advanceTimersByTimeAsync(0);
    expect(save.find("-form")).not.toBeNull();
  });

  it("gives the form back when a save has no answer after two minutes", async () => {
    const save = await opened((chat) => {
      chat.saves = [never];
    });
    save.type("Orders");
    vi.useFakeTimers();
    save.must("-form").dispatchEvent(new Event("submit", { cancelable: true }));
    await vi.advanceTimersByTimeAsync(119_999);
    expect(save.must("-submit").getAttribute("aria-disabled")).toBe("true");
    await vi.advanceTimersByTimeAsync(1);
    expect(save.must("-submit").getAttribute("aria-disabled")).toBe("false");
    expect(save.status()).toBe(
      "No answer came back, so it may have been saved. Check before you try again.",
    );
  });
});

const PERSONAL = "Only me";
const SHARED = "Everyone who can see shared widgets";
const LIVE = "Keeps up to date";
const SNAPSHOT = "Stays as it is now";

describe("where a surface can be saved", () => {
  async function shown(setUp: (chat: Chat) => void, content = surface("# Orders"), live = true) {
    const chat = new Chat();
    setUp(chat);
    registerA2ui(chat as unknown as A2uiHost);
    const node = drawIn(chat, content, null, live);
    await flush();
    const control = parts(node).find("");
    return { chat, node, control, offered: control !== null && !control.hidden };
  }

  it("is under a surface of a chat that has a widgets URL, and reads nothing until it is opened", async () => {
    const { chat, node, offered } = await shown(() => {});
    expect(offered).toBe(true);
    expect((node.lastChild as HTMLElement).getAttribute("part")).toBe("a2ui-save");
    expect(
      (node as HTMLElement).querySelector('[part~="a2ui-surface"] [part~="a2ui-save"]'),
    ).toBeNull();
    // Only a saved widget prints: what is not saved yet offers no such button.
    expect((node as HTMLElement).querySelector('[part~="print"]')).toBeNull();
    expect(chat.calls).toEqual([]);
  });

  it.each([
    ["absent", undefined],
    ["empty", ""],
    ["only whitespace", " \n "],
  ])("is nowhere with the widgets URL %s, and asks the server nothing", async (_name, url) => {
    const { chat, control } = await shown((host) => {
      delete host.attributes["data-widgets-url"];
      if (url !== undefined) {
        host.attributes["data-widgets-url"] = url;
      }
      host.attributes["data-capabilities-url"] = "/capabilities/";
    });
    expect(control).toBeNull();
    expect([chat.calls, chat.capabilitiesReads]).toEqual([[], 0]);
  });

  it("is nowhere before the chat has a thread", async () => {
    const { control } = await shown((chat) => {
      chat.threadId = null;
    });
    expect(control).toBeNull();
  });

  it.each([
    ["lists widgets", { surfaces: ["threads", "widgets"] }, true],
    ["does not list them", { surfaces: ["threads"] }, false],
    ["lists nothing", {}, false],
    ["has words for a list", { surfaces: "widgets" }, false],
    ["could not be read", undefined, false],
    ["failed", new Error("down"), false],
  ])("follows a capabilities document that %s", async (_name, document, expected) => {
    const { offered } = await shown((chat) => {
      chat.attributes["data-capabilities-url"] = "/capabilities/";
      chat.document = document;
    });
    expect(offered).toBe(expected);
  });

  it.each([
    ["an empty", ""],
    ["a whitespace", " \n "],
  ])("takes %s capabilities URL as none", async (_name, url) => {
    const { chat, offered } = await shown((host) => {
      host.attributes["data-capabilities-url"] = url;
    });
    expect([offered, chat.capabilitiesReads]).toEqual([true, 0]);
  });

  it.each([
    "addEventListener",
    "dispatchEvent",
    "getAttribute",
    "getCapabilities",
    "request",
    "running",
    "threadId",
  ])("is nowhere for a host object without %s", (member) => {
    const chat = new Chat();
    const host = new Proxy(chat, {
      has: (target, key) => key !== member && Reflect.has(target, key),
      get: (target, key) => {
        const value: unknown = Reflect.get(target, key, target);
        return typeof value === "function" ? value.bind(target) : value;
      },
    });
    registerA2ui(host as unknown as A2uiHost);
    const node = drawIn(chat, surface("# Orders"));
    expect(parts(node).find("")).toBeNull();
    expect(() => chat.registration?.dispose?.(node)).not.toThrow();
  });

  it.each([
    ["a component of no catalog here", surface("", "Hologram")],
    ["no component yet", { a2ui_operations: [] }],
    [
      "a catalog not held here",
      {
        a2ui_operations: [
          { version: "1.0", createSurface: { surfaceId: "s", catalogId: "https://example.test/" } },
        ],
      },
    ],
  ])("is not under %s", async (_name, content) => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    expect((await shown(() => {}, content)).control).toBeNull();
  });

  it("is under a restored surface, which stays inert", async () => {
    const { offered } = await shown(() => {}, surface("# Orders"), false);
    expect(offered).toBe(true);
  });

  it("waits for the run that draws the surface, and not for another thread's", async () => {
    const { chat, node } = await shown((host) => {
      host.running = true;
    });
    const button = parts(node).must("-button");
    expect(button.hidden).toBe(true);
    chat.dispatchEvent(new Event(RUN_FINISHED_EVENT));
    expect(button.hidden).toBe(true);
    chat.running = false;
    chat.dispatchEvent(new Event(RUN_FINISHED_EVENT));
    expect(button.hidden).toBe(false);
  });
});

describe("opening the form", () => {
  it("reads the list once, for its modes, and puts the focus in the title", async () => {
    const { chat, must, open, status, texts, checked } = await opened();
    expect(chat.calls.map(({ url, init }) => [init.method, url])).toEqual([["GET", URL]]);
    expect(must<HTMLInputElement>("-input").value).toBe("Orders");
    expect(document.activeElement).toBe(must("-input"));
    expect(must("-button").getAttribute("aria-expanded")).toBe("true");
    expect(status()).toBe("");
    expect([texts("scope"), texts("mode")]).toEqual([
      [PERSONAL, SHARED],
      [LIVE, SNAPSHOT],
    ]);
    expect([checked("scope"), checked("mode")]).toEqual([PERSONAL, LIVE]);

    await open();
    expect(must("-button").getAttribute("aria-expanded")).toBe("false");
    await open();
    expect(chat.calls).toHaveLength(1);
    expect(document.activeElement).toBe(must("-input"));
  });

  it("says it is looking, reads once however often it is pressed, and leaves the focus where it went", async () => {
    let answer: (response: Response) => void = () => {};
    const { chat, must, find, open, status } = await opened((host) => {
      host.lists = [
        () =>
          new Promise<Response>((resolve) => {
            answer = resolve;
          }),
      ];
    });
    expect(status()).toBe("");
    await vi.waitFor(() => expect(status()).toBe("Checking what can be saved..."));
    expect(document.activeElement).toBe(must("-button"));
    await open();
    await open();
    expect(chat.calls).toHaveLength(1);

    const elsewhere = document.createElement("input");
    document.body.append(elsewhere);
    elsewhere.focus();
    answer(json(PERSONAL_BOTH));
    await flush();
    expect(find("-form")).not.toBeNull();
    expect(document.activeElement).toBe(elsewhere);
  });

  it("stays closed, with the focus on its button, when it was closed before the list came", async () => {
    let answer: (response: Response) => void = () => {};
    const { must, open } = await opened((host) => {
      host.lists = [
        () =>
          new Promise<Response>((resolve) => {
            answer = resolve;
          }),
      ];
    });
    await open();
    answer(json(PERSONAL_BOTH));
    await flush();
    expect(must("-button").getAttribute("aria-expanded")).toBe("false");
    expect(must("-form").parentElement?.hidden).toBe(true);
    expect(document.activeElement).toBe(must("-button"));
  });

  it("opens where the transcript was drawn again while the list was read", async () => {
    let answer: (response: Response) => void = () => {};
    const { chat, node } = await opened((host) => {
      host.lists = [
        () =>
          new Promise<Response>((resolve) => {
            answer = resolve;
          }),
      ];
    });
    chat.registration?.dispose?.(node);
    parts(node).must("").remove();
    answer(json(PERSONAL_BOTH));
    await flush();
    const again = parts(drawIn(chat, surface("# Orders"), null));
    expect(again.must("-form").parentElement?.hidden).toBe(false);
    expect(again.must<HTMLInputElement>("-input").value).toBe("Widget");
  });

  it.each([
    ["no modes", { widgets: [] }, [PERSONAL, SHARED], [LIVE]],
    ["modes that are no object", { widgets: [], modes: "live" }, [PERSONAL, SHARED], [LIVE]],
    ["one scope", { widgets: [], modes: { shared: ["live"] } }, [SHARED], [LIVE]],
    [
      "a mode of its own",
      { widgets: [], modes: { personal: ["frozen", "snapshot"], shared: 1 } },
      [PERSONAL],
      [SNAPSHOT],
    ],
  ])("offers what a list with %s offers", async (_name, list, scopes, modes) => {
    const { texts, checked } = await opened((chat) => {
      chat.lists = [() => json(list)];
    });
    expect([texts("scope"), texts("mode")]).toEqual([scopes, modes]);
    expect([checked("scope"), checked("mode")]).toEqual([scopes[0], modes[0]]);
  });

  it.each([
    ["offers nothing", () => json(NOTHING)],
    ["is refused", () => json({ error: "authentication required" }, 401)],
    ["is no object", () => json([])],
    ["is not JSON", () => new Response("<html>")],
    ["cannot be reached", () => new Error("down")],
  ])("says saving is not available when the list %s, and asks again later", async (_name, list) => {
    const { must, find, open, status } = await opened((chat) => {
      chat.lists = [list, () => json(PERSONAL_BOTH)];
    });
    expect(status()).toBe("Saving is not available.");
    expect(find("-form")).toBeNull();
    expect(must("-button").getAttribute("aria-expanded")).toBe("false");
    await open();
    expect(status()).toBe("");
    expect(find("-form")).not.toBeNull();
  });

  it("starts from the surface's heading, else its first text, else a word", async () => {
    const title = async (text: string) => {
      const { must } = await opened(undefined, {}, surface(text));
      return must<HTMLInputElement>("-input").value;
    };
    expect(await title("First\n\n## Open   orders\n\nmore")).toBe("Open orders");
    expect(await title("Just words")).toBe("Just words");
    expect(await title("")).toBe("Widget");
    // 79 letters, then pairs of code units: none may be cut in half.
    expect(await title(`${"a".repeat(79)}\u{1F600}\u{1F600}`)).toBe(`${"a".repeat(79)}\u{1F600}`);
  });
});

describe("choosing who sees it and what it shows", () => {
  it("never leaves a mode the scope does not offer, and returns to the one picked", async () => {
    const { chat, pick, texts, checked, submit } = await opened();
    pick(SNAPSHOT);
    pick(SHARED);
    expect([texts("mode"), checked("mode")]).toEqual([[LIVE], LIVE]);
    pick(PERSONAL);
    expect(checked("mode")).toBe(SNAPSHOT);
    pick(SHARED);
    await submit();
    expect(chat.posts[0]).toMatchObject({ scope: "shared", mode: "live" });
  });

  it("says a shared snapshot shows everyone this data, and only there", async () => {
    const { must, pick } = await opened((chat) => {
      chat.lists = [() => json(EVERYTHING)];
    });
    const note = () => must("-note").textContent;
    expect(note()).toBe("");
    pick(SNAPSHOT);
    expect(note()).toBe("");
    pick(SHARED);
    expect(note()).toBe("Everyone will see this data as you see it now.");
    pick(LIVE);
    expect(note()).toBe("");
  });
});

describe("saving", () => {
  const zone = (timeZone: string | undefined) =>
    vi
      .spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions")
      .mockReturnValue({ timeZone } as Intl.ResolvedDateTimeFormatOptions);

  it("posts what the contract asks for, under the message and thread that drew it", async () => {
    zone("Europe/Lisbon");
    const { chat, type, submit } = await opened((host) => {
      host.attributes["data-widgets-url"] = "/ag-ui/widgets";
    });
    chat.threadId = "t2";
    type("  Open orders ");
    await submit();
    expect(chat.posts).toEqual([
      {
        threadId: "t1",
        messageId: MESSAGE,
        title: "Open orders",
        scope: "personal",
        mode: "live",
        timezone: "Europe/Lisbon",
        saveKey: expect.stringMatching(/^[0-9a-f-]{36}$/),
      },
    ]);
    expect(validatorFor(schema as never)("saveRequest", chat.posts[0])).toBeNull();
    const { url, init } = chat.calls[1] as Call;
    expect(url).toBe(URL);
    expect(new Headers(init.headers).get("Content-Type")).toBe("application/json");
  });

  it.each([undefined, "", "Etc/Unknown"])(
    "asks for UTC where the browser says %s",
    async (name) => {
      zone(name);
      const { chat, submit } = await opened();
      await submit();
      expect(chat.posts[0]).toMatchObject({ timezone: "UTC" });
    },
  );

  it("posts once however often it is pressed, says it may take a while, and holds the form still", async () => {
    let answer: (response: Response) => void = () => {};
    const { chat, must, open, submit, status } = await opened((host) => {
      host.saves = [
        () =>
          new Promise<Response>((resolve) => {
            answer = resolve;
          }),
      ];
    });
    await submit();
    expect(status()).toBe("Saving. This can take up to a minute.");
    expect(must("-submit").getAttribute("aria-disabled")).toBe("true");
    expect(must<HTMLFieldSetElement>("-fields").disabled).toBe(true);
    await submit();
    await open();
    await open();
    await submit();
    expect(chat.posts).toHaveLength(1);

    answer(json(NOTHING_LIVE, 400));
    await flush();
    expect(must("-submit").getAttribute("aria-disabled")).toBe("false");
    expect(must<HTMLFieldSetElement>("-fields").disabled).toBe(false);
    await submit();
    expect(chat.posts).toHaveLength(2);
  });

  it("says which parts stay frozen and which buttons do nothing, and tells the page", async () => {
    const { chat, find, must, submit, status, open } = await opened();
    must("-submit").focus();
    await submit();
    const lines = [...must("-status").querySelectorAll("p, li")].map((line) => line.textContent);
    expect(lines).toEqual([
      "Saved.",
      "These parts stay as they are now and will not update:",
      "title",
      "These buttons will not work in the saved widget:",
      "Archive",
    ]);
    expect(find("-form")).toBeNull();
    expect(document.activeElement).toBe(must("-button"));
    expect(chat.saved).toHaveLength(1);
    const [event] = chat.saved as CustomEvent[];
    expect(event?.detail).toEqual({ id: "22", scope: "personal", mode: "live" });
    expect([event?.bubbles, event?.composed]).toEqual([true, true]);

    await open();
    expect(status()).toBe("");
    expect(chat.calls.filter(({ init }) => init.method === "GET")).toHaveLength(2);
  });

  it("names a nested path, and the whole of the data", async () => {
    const { must, submit } = await opened((chat) => {
      chat.saves = [
        () =>
          json(
            {
              ...SAVED_LIVE,
              paths: [
                { path: "/form/a~1b", binding: "frozen" },
                { path: "", binding: "frozen" },
                { path: 7, binding: "frozen" },
                null,
              ],
              actions: undefined,
            },
            201,
          ),
      ];
    });
    await submit();
    expect([...must("-status").querySelectorAll("li")].map((line) => line.textContent)).toEqual([
      "form / a/b",
      "all of the data",
    ]);
  });

  it("says a snapshot keeps the data of now, and nothing of refreshing", async () => {
    const { chat, pick, submit, must } = await opened((host) => {
      host.saves = [() => json(SAVED_SNAPSHOT, 201)];
    });
    pick(SNAPSHOT);
    await submit();
    expect(chat.posts[0]).toMatchObject({ mode: "snapshot" });
    const lines = [...must("-status").querySelectorAll("p, li")].map((line) => line.textContent);
    expect(lines).toEqual([
      "Saved. It keeps the data as it is now.",
      "These buttons will not work in the saved widget:",
      "Mark paid",
      "Archive",
    ]);
    expect((chat.saved[0] as CustomEvent).detail).toEqual({
      id: "27",
      scope: "personal",
      mode: "snapshot",
    });
  });

  it("says a snapshot is on its way without promising a wait", async () => {
    const { pick, submit, status } = await opened((chat) => {
      chat.saves = [() => new Promise<Response>(() => {})];
    });
    pick(SNAPSHOT);
    await submit();
    expect(status()).toBe("Saving...");
  });

  it("leaves the focus where the person went meanwhile", async () => {
    const { must, submit } = await opened();
    const elsewhere = document.createElement("input");
    document.body.append(elsewhere);
    elsewhere.focus();
    await submit();
    expect(must("-status").textContent).toContain("Saved.");
    expect(document.activeElement).toBe(elsewhere);
  });
});

describe("a save that is refused", () => {
  async function refusedWith(reply: () => Reply, list: unknown = PERSONAL_BOTH) {
    const save = await opened((chat) => {
      chat.lists = [() => json(list)];
      chat.saves = [reply];
    });
    save.type("My orders");
    await save.submit();
    expect(save.must<HTMLInputElement>("-input").value).toBe("My orders");
    expect(save.must("-form").parentElement?.hidden).toBe(false);
    expect(save.chat.saved).toEqual([]);
    return save;
  }

  it("offers a snapshot when nothing can be live, and switches only when asked", async () => {
    const save = await refusedWith(() => json(NOTHING_LIVE, 400));
    expect(save.errors()).toEqual([
      "",
      "",
      "Nothing here can be kept up to date. Keep it as it is now instead",
    ]);
    expect(save.checked("mode")).toBe(LIVE);
    await save.submit();
    expect(save.chat.posts.map(({ mode }) => mode)).toEqual(["live", "live"]);

    save.must("-offer").click();
    expect([save.checked("mode"), save.errors()[2]]).toEqual([SNAPSHOT, ""]);
    expect(save.chat.posts).toHaveLength(2);
    await save.submit();
    expect(save.chat.posts[2]).toMatchObject({ mode: "snapshot" });
  });

  it("offers no snapshot in a scope that allows none", async () => {
    const save = await opened((chat) => {
      chat.saves = [() => json(NOTHING_LIVE, 400)];
    });
    save.pick(SHARED);
    await save.submit();
    expect(save.errors()[2]).toBe("Nothing here can be kept up to date.");
    expect(save.find("-offer")).toBeNull();
    save.pick(PERSONAL);
    expect(save.errors()[2]).toBe("");
  });

  it("offers a snapshot no snapshot, whatever the server blames", async () => {
    const save = await opened((chat) => {
      chat.saves = [() => json(NOTHING_LIVE, 400)];
    });
    save.pick(SNAPSHOT);
    await save.submit();
    expect(save.find("-offer")).toBeNull();
    expect(save.status()).toBe(NOTHING_LIVE.error);
  });

  it("says a scope's refusal beside the scope, and a title's beside the title", async () => {
    const scope = await refusedWith(() => json(CANNOT_FREEZE, 400));
    expect(scope.errors()).toEqual(["", CANNOT_FREEZE.error, ""]);
    expect(scope.status()).toBe("");
    scope.pick(SHARED);
    expect(scope.errors()).toEqual(["", "", ""]);

    const error = "title must be a non-empty string";
    const title = await refusedWith(() => json({ error, field: "title" }, 400));
    expect(title.errors()).toEqual([error, "", ""]);
    expect(title.must("-input").getAttribute("aria-invalid")).toBe("true");
    title.type("Orders");
    expect(title.errors()).toEqual(["", "", ""]);
    expect(title.must("-input").hasAttribute("aria-invalid")).toBe(false);
  });

  it("says in the host's words that a frozen path keeps it from being shared", async () => {
    const refused = sharing.answers.saveFrozenRefused;
    const reply = () => json(refused.body, refused.status);
    const plain = await refusedWith(reply);
    expect(plain.errors()).toEqual([
      "",
      "It cannot be shared: some of its data would stay as it is now.",
      "",
    ]);
    const translated = await opened(
      (chat) => {
        chat.saves = [reply];
      },
      { strings: { saveFrozenPath: "Tem dados fixos." } },
    );
    await translated.submit();
    expect(translated.errors()[1]).toBe("Tem dados fixos.");
  });

  it("keeps the server's text for a scope refused for any other reason", async () => {
    const error = "The button would stop working once shared.";
    for (const reason of ["unavailable_button", "new_reason", 7]) {
      const save = await refusedWith(() => json({ error, field: "scope", reason }, 400));
      expect(save.errors()[1]).toBe(error);
    }
  });

  it("has words of its own where the server sends none", async () => {
    const scope = await refusedWith(() => json({ field: "scope" }, 400));
    expect(scope.errors()[1]).toBe("It cannot be saved for these people.");
    const title = await refusedWith(() => json({ field: "title" }, 400));
    expect(title.errors()[0]).toBe("It could not be saved.");
  });

  it("puts the focus on what was refused, unless the person has left the form", async () => {
    const focusAfter = async (body: unknown, leave = false) => {
      const save = await opened((chat) => {
        chat.saves = [() => json(body, 400)];
      });
      const elsewhere = document.createElement("input");
      document.body.append(elsewhere);
      (leave ? elsewhere : save.must("-submit")).focus();
      await save.submit();
      const focused = document.activeElement as HTMLElement;
      return focused === elsewhere ? "elsewhere" : focused.parentElement?.textContent;
    };
    expect(await focusAfter({ error: "no", field: "title" })).toContain("Title");
    expect(await focusAfter(CANNOT_FREEZE)).toBe(PERSONAL);
    expect(await focusAfter(NOTHING_LIVE)).toContain("Nothing here can be kept up to date.");
    expect(await focusAfter(NOTHING_LIVE, true)).toBe("elsewhere");
  });

  const FAILED = "It could not be saved.";
  const UNANSWERED = "No answer came back, so it may have been saved. Check before you try again.";

  it.each<[string, () => Reply, string]>([
    ["401", () => json({ error: "authentication required" }, 401), "You may not save it this way."],
    [
      "403",
      () => json({ error: "this caller may not save a widget here" }, 403),
      "You may not save it this way.",
    ],
    [
      "404",
      () => json({ error: "no stored run drew that surface" }, 404),
      "The server does not hold this surface, so it cannot be saved.",
    ],
    [
      "503",
      () => json({ error: "the widget could not be made live now; try again" }, 503),
      "It could not be saved just now. Try again.",
    ],
    [
      "400 with no field",
      () => json({ error: "only a surface drawn in A2UI 1.0 can be saved" }, 400),
      "only a surface drawn in A2UI 1.0 can be saved",
    ],
    ["400 with no body", () => new Response("", { status: 400 }), "It could not be saved."],
    ["500", () => json({ error: "boom", field: "title" }, 500), "It could not be saved."],
    ["502", () => new Response("", { status: 502 }), UNANSWERED],
    ["504", () => new Response("", { status: 504 }), UNANSWERED],
    [
      "409 while the first still runs",
      () => json(STILL_SAVING, 409),
      "It is still being saved. Try again in a moment: that does not save it twice.",
    ],
    [
      "409 for a changed form",
      () => json(BODY_CHANGED, 409),
      "It was already saved, as it was before you changed the form. Save again to make another widget.",
    ],
    ["409 with a reason of its own", () => json({ error: "no", reason: "other" }, 409), FAILED],
    ["409 with no reason", () => json({ error: "no" }, 409), FAILED],
    ["no network", () => new Error("down"), UNANSWERED],
    ["a 201 that names no widget", () => json({}, 201), UNANSWERED],
    ["a 201 that is not JSON", () => new Response("", { status: 201 }), UNANSWERED],
    ["a 201 of no scope", () => json({ ...SAVED_LIVE, scope: "team" }, 201), UNANSWERED],
    ["a 201 of no mode", () => json({ ...SAVED_LIVE, mode: undefined }, 201), UNANSWERED],
  ])("says what a %s means", async (_name, reply, said) => {
    const save = await refusedWith(reply);
    expect(save.status()).toBe(said);
    expect(save.must("-status").hasAttribute("data-failed")).toBe(true);
    expect(save.errors()).toEqual(["", "", ""]);
  });

  it.each([
    ["1", 1],
    ["60", 1],
    ["61", 2],
    ["3600", 60],
  ])("says when to try again after a 429 of %s seconds", async (after, minutes) => {
    const body = { error: "too many live saves; try again later" };
    const save = await refusedWith(() => json(body, 429, { "Retry-After": after }));
    expect(save.status()).toBe(`Too many saves. Try again in ${minutes} min.`);
  });

  it.each([{}, { "Retry-After": "Mon, 14 Dec 2026 12:00:00 GMT" }])(
    "gives no time after a 429 that states none in seconds",
    async (headers) => {
      const save = await refusedWith(() => json({ error: "later" }, 429, headers));
      expect(save.status()).toBe("Too many saves. Try again later.");
    },
  );

  it("asks for a title before it asks the server", async () => {
    const { chat, type, submit, errors, must } = await opened();
    type("   ");
    await submit();
    expect(errors()[0]).toBe("Give it a title.");
    expect(document.activeElement).toBe(must("-input"));
    expect(chat.posts).toEqual([]);
  });

  it("opens again to say so, when it was closed while it worked", async () => {
    let answer: (response: Response) => void = () => {};
    const { must, submit, errors } = await opened((chat) => {
      chat.saves = [
        () =>
          new Promise<Response>((resolve) => {
            answer = resolve;
          }),
      ];
    });
    await submit();
    must("-close").click();
    expect(must("-form").parentElement?.hidden).toBe(true);
    answer(json(NOTHING_LIVE, 400));
    await flush();
    expect(must("-form").parentElement?.hidden).toBe(false);
    expect(errors()[2]).toContain("Nothing here");
    expect(document.activeElement).toBe(must("-button"));
  });
});

describe("the key of a save", () => {
  const lost = () => new Response("", { status: 504 });
  const saved = () => json(SAVED_LIVE, 201);
  const keys = (chat: Chat) => chat.posts.map(({ saveKey }) => saveKey);

  async function answered(...saves: (() => Reply)[]) {
    return opened((chat) => {
      chat.saves = saves;
    });
  }

  it.each<[string, () => Reply]>([
    ["no network", () => new Error("down")],
    ["a 504", lost],
    ["a 500", () => json({ error: "boom" }, 500)],
    ["a 201 that names no widget", () => json({}, 201)],
    ["a 409 while it still runs", () => json(STILL_SAVING, 409)],
  ])("is sent again, with the same body, after %s", async (_name, reply) => {
    const { chat, submit, status } = await answered(reply, () => json(SAVED_LIVE, 200));
    await submit();
    vi.spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions").mockReturnValue({
      timeZone: "Asia/Tokyo",
    } as Intl.ResolvedDateTimeFormatOptions);
    await submit();
    expect(chat.posts[0]).toHaveProperty("saveKey");
    expect(chat.posts[1]).toEqual(chat.posts[0]);
    expect(status()).toContain("Saved.");
    expect(chat.saved).toHaveLength(1);
  });

  it("is new for another widget, saved on purpose", async () => {
    const { chat, submit, open } = await answered(lost, saved);
    await submit();
    await submit();
    await open();
    await submit();
    const [first, repeat, another] = keys(chat);
    expect(repeat).toBe(first);
    expect(another).toEqual(expect.any(String));
    expect(another).not.toBe(first);
  });

  it("is new after a refusal, which stored nothing", async () => {
    const { chat, submit, must } = await answered(() => json(NOTHING_LIVE, 400), saved);
    await submit();
    must("-offer").click();
    await submit();
    expect(new Set(keys(chat)).size).toBe(2);
  });

  it("outlives a refusal of the repeat, which says nothing of the save that was lost", async () => {
    const { chat, submit } = await answered(lost, () => json({ error: "sign in" }, 401), saved);
    await submit();
    await submit();
    await submit();
    expect(keys(chat)).toEqual(Array(3).fill(expect.any(String)));
    expect(new Set(keys(chat)).size).toBe(1);
  });

  it("stays with a form changed after a lost answer, and is new once the first is known saved", async () => {
    const { chat, submit, type } = await answered(lost, () => json(BODY_CHANGED, 409), saved);
    await submit();
    type("Other orders");
    await submit();
    await submit();
    const [first, changed, another] = keys(chat);
    expect(changed).toBe(first);
    expect(another).not.toBe(first);
    expect(chat.posts[2]).toMatchObject({ title: "Other orders" });
  });

  it("is kept with the closed form when the transcript is drawn again", async () => {
    const { chat, node, submit, must } = await answered(lost, saved);
    await submit();
    must("-close").click();
    chat.registration?.dispose?.(node);
    const again = parts(drawIn(chat, surface("# Orders"), null));
    await again.open();
    await again.submit();
    expect(keys(chat)).toEqual(Array(2).fill(expect.any(String)));
    expect(new Set(keys(chat)).size).toBe(1);
  });

  it("is new for a surface that was drawn differently since", async () => {
    const { chat, node, submit } = await answered(lost, saved);
    await submit();
    drawIn(chat, surface("# Orders today"), node);
    await submit();
    expect(new Set(keys(chat)).size).toBe(2);
  });
});

describe("the key of a save, across a redraw in another key order", () => {
  const lost = () => new Response("", { status: 504 });
  const saved = () => json(SAVED_LIVE, 201);
  const keys = (chat: Chat) => chat.posts.map(({ saveKey }) => saveKey);

  const reversed = (value: unknown): unknown =>
    Array.isArray(value)
      ? value.map(reversed)
      : typeof value === "object" && value !== null
        ? Object.fromEntries(
            Object.entries(value)
              .reverse()
              .map(([key, member]) => [key, reversed(member)]),
          )
        : value;

  const two = (first: string, second: string): unknown => ({
    a2ui_operations: [
      {
        version: "1.0",
        createSurface: {
          surfaceId: "orders",
          catalogId: A2UI_CATALOG.catalogId,
          components: [
            { id: "root", component: "Column", children: ["a", "b"] },
            { id: "a", component: "Text", text: first },
            { id: "b", component: "Text", text: second },
          ],
        },
      },
    ],
  });

  async function drawn(content: unknown) {
    return opened(
      (chat) => {
        chat.saves = [lost, saved];
      },
      {},
      content,
    );
  }

  it("is kept for the same surface drawn again with its object keys in another order", async () => {
    const { chat, node, submit } = await drawn(two("One", "Two"));
    await submit();
    drawIn(chat, reversed(two("One", "Two")), node);
    await submit();
    expect(keys(chat)).toHaveLength(2);
    expect(new Set(keys(chat)).size).toBe(1);
  });

  it("is new once an array is in another order, which is another surface", async () => {
    const { chat, node, submit } = await drawn(two("One", "Two"));
    await submit();
    drawIn(chat, two("Two", "One"), node);
    await submit();
    expect(new Set(keys(chat)).size).toBe(2);
  });
});

describe("closing the form", () => {
  function pressEscape(
    target: Element,
    init: KeyboardEventInit = {},
  ): { heard: boolean; kept: boolean } {
    let heard = false;
    const hear = () => {
      heard = true;
    };
    document.body.addEventListener("keydown", hear);
    const kept = target.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true, ...init }),
    );
    document.body.removeEventListener("keydown", hear);
    return { heard, kept };
  }

  it("closes on Escape and on Close, back to its button, with what was typed kept", async () => {
    const { must, type, open } = await opened();
    type("My orders");
    expect(pressEscape(must("-input"), { key: "a" })).toEqual({ heard: true, kept: true });
    expect(must("-button").getAttribute("aria-expanded")).toBe("true");
    expect(pressEscape(must("-input"))).toEqual({ heard: false, kept: false });
    expect(must("-button").getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(must("-button"));
    // Closed, an Escape is the chat's.
    expect(pressEscape(must("-button"))).toEqual({ heard: true, kept: true });

    await open();
    expect(must<HTMLInputElement>("-input").value).toBe("My orders");
    must("-close").click();
    expect(document.activeElement).toBe(must("-button"));
  });

  it("leaves an Escape that ends a composition to the input method", async () => {
    const { must } = await opened();
    pressEscape(must("-input"), { isComposing: true });
    expect(must("-button").getAttribute("aria-expanded")).toBe("true");
  });
});

describe("a surface drawn again", () => {
  it("keeps the open form, its focus and what was typed, around the new surface", async () => {
    const { chat, node, must, type, pick } = await opened();
    type("My orders");
    pick(SNAPSHOT);
    const form = must("-form");
    must("-input").focus();
    const again = drawIn(chat, surface("# Orders today"), node);
    expect(again).toBe(node);
    expect((node as HTMLElement).querySelectorAll('[part~="a2ui-surface"]')).toHaveLength(1);
    expect((node as HTMLElement).querySelector('[part~="a2ui-text"]')?.textContent).toContain(
      "Orders today",
    );
    expect((node.lastChild as HTMLElement).getAttribute("part")).toBe("a2ui-save");
    expect(must("-form")).toBe(form);
    expect(document.activeElement).toBe(must("-input"));
    expect(must<HTMLInputElement>("-input").value).toBe("My orders");
    expect(parts(node).checked("mode")).toBe(SNAPSHOT);
    expect(drawIn(chat, surface("# Orders today"), node)).toBe(node);
  });

  it("holds an open form's save back until the run that draws it again has ended", async () => {
    const { chat, node, must, submit, status } = await opened();
    chat.running = true;
    drawIn(chat, surface("# Orders today"), node);
    expect(must("-button").hidden).toBe(false);
    await submit();
    expect(chat.posts).toEqual([]);
    expect(status()).toBe("You can save this once the answer is finished.");
    chat.running = false;
    chat.dispatchEvent(new Event(RUN_FINISHED_EVENT));
    expect(status()).toBe("");
    await submit();
    expect(chat.posts).toHaveLength(1);
  });

  it("takes an open form along when the whole transcript is drawn again, and an unused one not", async () => {
    const { chat, node, type, must } = await opened();
    type("My orders");
    const control = must("");
    chat.registration?.dispose?.(node);
    const again = drawIn(chat, surface("# Orders"), null);
    expect(again).not.toBe(node);
    expect(parts(again).must("")).toBe(control);
    expect(parts(again).must<HTMLInputElement>("-input").value).toBe("My orders");

    parts(again).must("-close").click();
    // Another message's node leaving takes nothing of this one's.
    chat.registration?.dispose?.(document.createElement("div"));
    expect(parts(drawIn(chat, surface("# Orders"), null)).must("")).toBe(control);
    chat.registration?.dispose?.(control.parentNode as Node);
    const fresh = drawIn(chat, surface("# Orders"), null);
    expect(parts(fresh).must("")).not.toBe(control);
  });

  it("keeps a save under way, and what came of it, across the same", async () => {
    let answer: (response: Response) => void = () => {};
    const { chat, node, must, submit } = await opened((host) => {
      host.saves = [
        () =>
          new Promise<Response>((resolve) => {
            answer = resolve;
          }),
      ];
    });
    await submit();
    must("-close").click();
    const control = must("");
    chat.registration?.dispose?.(node);
    const again = drawIn(chat, surface("# Orders"), null);
    expect(parts(again).must("")).toBe(control);
    answer(json(SAVED_LIVE, 201));
    await flush();
    chat.registration?.dispose?.(again);
    const saved = parts(drawIn(chat, surface("# Orders"), null));
    expect(saved.status()).toContain("Saved.");
    expect(saved.must("-button").textContent).toBe("Save another widget");
  });

  it("is another thread's own, under the same message id", async () => {
    const { chat, must } = await opened();
    const control = must("");
    chat.threadId = "t2";
    expect(parts(drawIn(chat, surface("# Orders"), null)).must("")).not.toBe(control);
  });
});

describe("its words", () => {
  it("are the host's where it gives some", async () => {
    const { must, status, submit } = await opened(undefined, {
      strings: { saveOpen: "Guardar", saveDoneLive: "Guardado." },
    });
    expect(must("-button").textContent).toBe("Guardar");
    expect(must("-submit").textContent).toBe("Save");
    await submit();
    expect(status()).toContain("Guardado.");
  });
});
