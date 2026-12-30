import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { A2UI_CATALOG } from "../../src/a2ui/a2ui_catalog.js";
import { registerA2ui } from "../../src/a2ui.js";
import { ELEMENT_TAG } from "../../src/constants.js";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import { defineChat } from "../../src/core/define_chat.js";
import { looks } from "../helpers/control_looks.js";
import { type Emit, makeFakeAgent } from "../helpers/fake_agent.js";
import {
  expectHover,
  expectToldApart,
  forceColours,
  isClear,
  PALETTES,
  system,
} from "../helpers/forced_colours.js";

/**
 * Saving a surface from a real chat: its own requests, its focus, its layout.
 * The bodies are the ones django-ag-ui's widgets tests recorded.
 */
const WIDGETS = "/ag-ui/widgets/";
const MESSAGE = "a2ui-surface-draw-1";

const PERSONAL_BOTH = { personal: ["live", "snapshot"], shared: ["live"] };
const EVERYTHING = { personal: ["live", "snapshot"], shared: ["live", "snapshot"] };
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
  id: "177",
  title: "Orders",
  scope: "shared",
  mode: "snapshot",
  savedAt: "2026-12-14T11:48:18.178795+00:00",
  savedBy: "press",
  paths: [{ path: "", binding: "frozen" }],
  actions: [],
};

function orders(text: string) {
  return {
    a2ui_operations: [
      {
        version: "1.0",
        createSurface: {
          surfaceId: "orders",
          catalogId: A2UI_CATALOG.catalogId,
          dataModel: { title: text },
          components: [{ id: "root", component: "Text", text: { "@path": "/title" } }],
        },
      },
    ],
  };
}

beforeAll(() => {
  defineChat();
});

afterEach(() => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

interface Setup {
  readonly modes?: object;
  readonly saved?: object;
  readonly status?: number;
  readonly width?: number;
  readonly height?: number;
  /** Leaves a save unanswered, so the line that says it is under way stays up. */
  readonly unanswered?: boolean;
  /** How long the list of what may be saved takes. */
  readonly checking?: Promise<void>;
  readonly attributes?: Record<string, string>;
}

async function drawn({
  modes = PERSONAL_BOTH,
  saved = SAVED_LIVE,
  status = 201,
  width = 375,
  height = 640,
  unanswered = false,
  checking,
  attributes = {},
}: Setup = {}) {
  const posts: { body: Record<string, unknown>; headers: Headers }[] = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit = {}) => {
    if (url !== WIDGETS) {
      return new Response("{}", { status: 404 });
    }
    if (init.method === "GET") {
      await checking;
      return new Response(JSON.stringify({ widgets: [], modes }));
    }
    posts.push({ body: JSON.parse(String(init.body)), headers: new Headers(init.headers) });
    if (unanswered) {
      await new Promise<never>(() => {});
    }
    return new Response(JSON.stringify(saved), { status });
  });
  let text = "## Orders";
  let release: () => void = () => {};
  const handle = makeFakeAgent({
    script: async (emit: Emit) => {
      emit.runStart();
      emit.activity("a2ui-surface", orders(text), MESSAGE);
      await new Promise<void>((resolve) => {
        release = resolve;
      });
      emit.runEnd();
    },
  });
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  for (const [name, value] of Object.entries({
    endpoint: "/agent/",
    placement: "embedded",
    "data-widgets-url": WIDGETS,
    ...attributes,
  })) {
    el.setAttribute(name, value);
  }
  el.style.cssText = `width: ${width}px; height: ${height}px`;
  el.headers = { "X-CSRFToken": "token" };
  el.agentFactory = () => handle.agent;
  registerA2ui(el);
  document.body.append(el);
  const root = el.shadowRoot as ShadowRoot;
  const find = <T extends HTMLElement>(part: string) =>
    root.querySelector<T>(`[part~="a2ui-save${part}"]`) as T;
  const option = (words: string) =>
    [...root.querySelectorAll<HTMLElement>('[part~="a2ui-save-option"]')].find(
      (label) => label.textContent === words,
    );
  const run = async (again = "## Orders") => {
    text = again;
    void el.sendMessage("draw the orders");
    await vi.waitUntil(() =>
      root.querySelector('[part~="a2ui-text"]')?.textContent?.includes(again.slice(3)),
    );
  };
  const finish = async () => {
    release();
    await vi.waitUntil(() => !el.running);
  };
  const open = async () => {
    await userEvent.click(find("-button"));
    await vi.waitUntil(() => find("-form") !== null);
  };
  const lines = () =>
    [...find("-status").querySelectorAll("p, li")].map((line) => line.textContent);
  await run();
  return { el, root, posts, find, option, run, finish, open, lines };
}

const visible = (element: Element) => element.getClientRects().length > 0;

const shown = (root: ShadowRoot, element: Element) => {
  const box = element.getBoundingClientRect();
  const frame = (root.querySelector(".messages") as HTMLElement).getBoundingClientRect();
  return box.top >= frame.top - 0.5 && box.bottom <= frame.bottom + 0.5;
};
const spacer = (transcript: HTMLElement, where: "prepend" | "append") => {
  const filler = document.createElement("div");
  filler.style.cssText = "flex: none; height: 400px";
  transcript[where](filler);
};

describe("saving a surface from the chat", () => {
  it("names its last line while it says that a save failed, and not once it is empty", async () => {
    const { root, find, finish, open } = await drawn({ status: 403, saved: { error: "No." } });
    const sheet = document.createElement("style");
    sheet.textContent = `
      ag-ui-chat::part(a2ui-save-status) { scroll-margin-top: 41px; }
      ag-ui-chat::part(a2ui-save-status-failed) { border-top: 3px solid; }`;
    document.body.append(sheet);
    const status = () => getComputedStyle(find("-status"));
    await finish();
    await open();
    expect([status().scrollMarginTop, status().borderTopWidth]).toEqual(["41px", "0px"]);
    await userEvent.click(find("-submit"));
    await vi.waitUntil(() => find("-status").hasAttribute("data-failed"));
    expect([status().scrollMarginTop, status().borderTopWidth]).toEqual(["41px", "3px"]);

    const title = root.querySelector('[part~="a2ui-save-input"]') as HTMLInputElement;
    await userEvent.clear(title);
    await userEvent.click(find("-submit"));
    expect(find("-status").textContent).toBe("");
    expect([status().scrollMarginTop, status().borderTopWidth]).toEqual(["41px", "0px"]);
  });

  it("centres each radio on the first line of its words, wrapped or not", async () => {
    const { root, finish, open } = await drawn();
    await finish();
    await open();
    const options = [...root.querySelectorAll<HTMLElement>('[part~="a2ui-save-option"]')];
    expect(options).toHaveLength(4);
    const words = (options[0] as HTMLElement).querySelector("span") as HTMLElement;
    words.textContent = "Only me, and a label long enough to wrap over more than one line here";
    const lines = (option: HTMLElement) => {
      const range = document.createRange();
      range.selectNodeContents(option.querySelector("span") as HTMLElement);
      return [...range.getClientRects()];
    };
    expect(lines(options[0] as HTMLElement).length).toBeGreaterThan(1);
    for (const option of options) {
      const radio = (option.querySelector("input") as HTMLElement).getBoundingClientRect();
      const line = lines(option)[0] as DOMRect;
      const off = radio.top + radio.height / 2 - (line.top + line.height / 2);
      expect(Math.abs(off), option.textContent ?? "").toBeLessThan(1);
    }
  });

  it("appears when the run ends, saves it live, and shows the parts that stay frozen", async () => {
    const { el, find, finish, open, lines, posts } = await drawn();
    expect(visible(find("-button"))).toBe(false);
    await finish();
    expect(visible(find("-button"))).toBe(true);
    const heard: Event[] = [];
    document.addEventListener("ag-ui-widget-saved", (event) => heard.push(event), { once: true });

    await open();
    expect(el.shadowRoot?.activeElement).toBe(find("-input"));
    await userEvent.keyboard("{Enter}");
    await vi.waitUntil(() => lines()[0] === "Saved.");

    expect(lines()).toEqual([
      "Saved.",
      "These parts stay as they are now and will not update:",
      "title",
      "These buttons will not work in the saved widget:",
      "Archive",
    ]);
    expect(posts).toHaveLength(1);
    expect(posts[0]?.body).toEqual({
      threadId: el.threadId,
      messageId: MESSAGE,
      title: "Orders",
      scope: "personal",
      mode: "live",
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      saveKey: expect.any(String),
    });
    expect(posts[0]?.headers.get("X-CSRFToken")).toBe("token");
    expect((heard[0] as CustomEvent).detail).toEqual({
      id: "22",
      scope: "personal",
      mode: "live",
    });
    expect(heard[0]?.target).toBe(el);
    expect(el.shadowRoot?.activeElement).toBe(find("-button"));
  });

  it("lets the saver pick live or a snapshot, and offers a shared snapshot only where it is listed", async () => {
    const here = await drawn();
    await here.finish();
    await here.open();
    const words = () =>
      [...here.root.querySelectorAll('[part~="a2ui-save-option"]')]
        .filter(visible)
        .map((label) => label.textContent);
    const scopes = ["Only me", "Everyone who can see shared widgets"];
    expect(words()).toEqual([...scopes, "Keeps up to date", "Stays as it is now"]);
    await userEvent.click(here.option("Stays as it is now") as HTMLElement);
    await userEvent.click(here.option("Everyone who can see shared widgets") as HTMLElement);
    expect(words()).toEqual([...scopes, "Keeps up to date"]);
    expect(visible(here.find("-note"))).toBe(false);
    await userEvent.click(here.option("Only me") as HTMLElement);
    await userEvent.click(here.find("-submit"));
    await vi.waitUntil(() => here.posts.length === 1);
    expect(here.posts[0]?.body).toMatchObject({ scope: "personal", mode: "snapshot" });
  });

  it("shares a snapshot where the server lists it, and says whose data that shows", async () => {
    const { finish, open, option, find, posts, lines } = await drawn({
      modes: EVERYTHING,
      saved: SAVED_SNAPSHOT,
    });
    await finish();
    await open();
    await userEvent.click(option("Everyone who can see shared widgets") as HTMLElement);
    await userEvent.click(option("Stays as it is now") as HTMLElement);
    expect(visible(find("-note"))).toBe(true);
    expect(find("-note").textContent).toContain("as you see it now");
    await userEvent.click(find("-submit"));
    await vi.waitUntil(() => lines().length > 0 && lines()[0] !== "Saving...");
    expect(posts[0]?.body).toMatchObject({ scope: "shared", mode: "snapshot" });
    expect(lines()).toEqual(["Saved. It keeps the data as it is now."]);
  });

  it("keeps the caret and the words when a later run draws the surface again", async () => {
    const { el, root, find, run, finish, open } = await drawn();
    await finish();
    await open();
    const input = find<HTMLInputElement>("-input");
    await userEvent.keyboard("!");
    input.setSelectionRange(2, 2);
    const typed = input.value;
    await run("## Orders today");
    expect(find("-input")).toBe(input);
    expect([input.value, input.selectionStart]).toEqual([typed, 2]);
    expect(root.querySelectorAll('[part~="a2ui-surface"]')).toHaveLength(1);
    await finish();
    expect(el.running).toBe(false);
  });

  it("closes on Escape, which the chat does not hear", async () => {
    const { el, find, finish, open } = await drawn();
    await finish();
    await open();
    const heard = vi.fn();
    el.addEventListener("keydown", heard);
    await userEvent.keyboard("{Escape}");
    expect(visible(find("-form"))).toBe(false);
    expect(el.shadowRoot?.activeElement).toBe(find("-button"));
    expect(heard).not.toHaveBeenCalled();
  });

  it.each(["light", "dark"])("fits a chat 280 pixels wide in the %s theme", async (theme) => {
    const { root, find, option, finish, open, lines } = await drawn({
      modes: EVERYTHING,
      width: 280,
      attributes: { theme },
      status: 400,
      saved: { error: "nothing in this widget can be refreshed or acted on", field: "mode" },
    });
    await finish();
    await open();
    const inside = () => {
      const box = find("").getBoundingClientRect();
      const all = [...find("").querySelectorAll("*")].filter(visible);
      expect(all.length).toBeGreaterThan(0);
      for (const child of all) {
        const { left, right } = child.getBoundingClientRect();
        expect(left).toBeGreaterThanOrEqual(box.left - 0.5);
        expect(right).toBeLessThanOrEqual(box.right + 0.5);
      }
      expect(box.right).toBeLessThanOrEqual(280);
      expect(find("").scrollWidth).toBeLessThanOrEqual(find("").clientWidth);
    };
    inside();
    expect(getComputedStyle(find("-form")).color).toBe(
      getComputedStyle(root.querySelector('[part~="a2ui-surface"]') as Element).color,
    );
    await userEvent.click(find("-submit"));
    await vi.waitUntil(() => find("-offer") !== null);
    expect(root.activeElement).toBe(find("-offer"));
    inside();
    // Inside a sentence it takes the smallest size.
    expect(find("-offer").offsetHeight).toBe(24);
    await userEvent.click(option("Everyone who can see shared widgets") as HTMLElement);
    await userEvent.click(option("Stays as it is now") as HTMLElement);
    inside();
    expect(lines()).toEqual([]);
  });

  it("wraps a frozen path longer than the chat is wide", async () => {
    const path = `/${"unbroken".repeat(12)}`;
    const { find, finish, open, lines } = await drawn({
      width: 280,
      saved: { ...SAVED_LIVE, paths: [{ path, binding: "frozen" }] },
    });
    await finish();
    await open();
    await userEvent.click(find("-submit"));
    await vi.waitUntil(() => lines().includes(path.slice(1)));
    expect(find("").scrollWidth).toBeLessThanOrEqual(find("").clientWidth);
  });

  it.each([
    ["the result", 201, SAVED_LIVE],
    ["a refusal", 500, { error: "boom" }],
  ])(
    "brings %s into view in a phone-sized chat whose transcript was scrolled up",
    async (_, status, saved) => {
      const { root, find, finish, open } = await drawn({ width: 375, height: 360, status, saved });
      await finish();
      await open();
      const transcript = root.querySelector<HTMLElement>(".messages") as HTMLElement;
      transcript.scrollTop = 0;
      expect(transcript.scrollHeight).toBeGreaterThan(transcript.clientHeight);
      await userEvent.click(find("-submit"));
      await vi.waitUntil(() => find("-status").textContent !== "");
      const shown = find("-status").getBoundingClientRect();
      const frame = transcript.getBoundingClientRect();
      expect(shown.top).toBeGreaterThanOrEqual(frame.top - 0.5);
      expect(shown.bottom).toBeLessThanOrEqual(frame.bottom + 0.5);
    },
  );

  describe("opening the form", () => {
    it("shows its submit button in a chat scrolled to its end, with the focus on the title", async () => {
      const { el, root, find, finish } = await drawn({ width: 375, height: 460 });
      await finish();
      const transcript = root.querySelector<HTMLElement>(".messages") as HTMLElement;
      spacer(transcript, "prepend");
      transcript.scrollTop = transcript.scrollHeight;
      expect(transcript.scrollTop).toBeGreaterThan(0);
      await userEvent.click(find("-button"));
      await vi.waitUntil(() => find("-form") !== null);
      expect(shown(root, find("-submit"))).toBe(true);
      expect(shown(root, find("-input"))).toBe(true);
      expect(el.shadowRoot?.activeElement).toBe(find("-input"));
    });

    it("shows the whole form again when it is opened a second time", async () => {
      const { root, find, finish, open } = await drawn({ width: 375, height: 460 });
      await finish();
      const transcript = root.querySelector<HTMLElement>(".messages") as HTMLElement;
      spacer(transcript, "prepend");
      await open();
      await userEvent.click(find("-close"));
      transcript.scrollTop = transcript.scrollHeight;
      await userEvent.click(find("-button"));
      await vi.waitUntil(() => visible(find("-submit")));
      expect(shown(root, find("-submit"))).toBe(true);
    });

    it("does not move a chat whose form is already in view", async () => {
      const { el, root, find, finish } = await drawn({ width: 375, height: 800 });
      await finish();
      const transcript = root.querySelector<HTMLElement>(".messages") as HTMLElement;
      spacer(transcript, "append");
      spacer(transcript, "prepend");
      transcript.scrollTop = 200;
      expect(transcript.scrollTop).toBe(200);
      const page = window.scrollY;
      await userEvent.click(find("-button"));
      await vi.waitUntil(() => find("-form") !== null);
      expect(shown(root, find("-submit"))).toBe(true);
      expect(transcript.scrollTop).toBe(200);
      expect(window.scrollY).toBe(page);
      expect(el.shadowRoot?.activeElement).toBe(find("-input"));
    });

    it("keeps the title in view when the form is taller than the chat", async () => {
      const { el, root, find, finish } = await drawn({ width: 375, height: 300 });
      await finish();
      const transcript = root.querySelector<HTMLElement>(".messages") as HTMLElement;
      spacer(transcript, "prepend");
      transcript.scrollTop = transcript.scrollHeight;
      await userEvent.click(find("-button"));
      await vi.waitUntil(() => find("-form") !== null);
      expect(find("-form").getBoundingClientRect().height).toBeGreaterThan(transcript.clientHeight);
      expect(shown(root, find("-input"))).toBe(true);
      expect(el.shadowRoot?.activeElement).toBe(find("-input"));
    });
  });

  describe("while it works", () => {
    const turning = (place: HTMLElement) =>
      place.getAnimations({ subtree: true }).map((animation) => animation.playState);

    it("says what it checks beside a turning spinner, once that takes a moment", async () => {
      let answer: () => void = () => {};
      const { find, finish, lines } = await drawn({
        checking: new Promise((resolve) => {
          answer = resolve;
        }),
      });
      await finish();
      await userEvent.click(find("-button"));
      expect(find("-status").childElementCount).toBe(0);
      await vi.waitUntil(() => lines().length > 0);
      expect(lines()).toEqual(["Checking what can be saved..."]);
      expect(turning(find("-status"))).toEqual(["running"]);
      answer();
      await vi.waitUntil(() => find("-form") !== null);
      expect(find("-status").childElementCount).toBe(0);
    });

    it("draws no line for a check that is answered at once", async () => {
      const { find, finish, open } = await drawn();
      await finish();
      const seen: string[] = [];
      new MutationObserver(() => seen.push(find("-status").textContent ?? "")).observe(
        find("-status"),
        { childList: true },
      );
      await open();
      await new Promise((resolve) => setTimeout(resolve, 400));
      expect(seen.filter((text) => text !== "")).toEqual([]);
    });

    it("turns a spinner in its line and in Save, which keeps its width and focus and posts once", async () => {
      const { root, find, finish, open, posts, lines } = await drawn({ unanswered: true });
      await finish();
      await open();
      const save = find("-submit");
      const width = save.offsetWidth;
      await userEvent.click(save);
      expect(lines()).toEqual(["Saving. This can take up to a minute."]);
      expect(turning(find("-status"))).toEqual(["running"]);
      expect(turning(save)).toEqual(["running"]);
      expect([save.getAttribute("aria-busy"), save.textContent]).toEqual(["true", "Save"]);
      expect(save.offsetWidth).toBe(width);
      expect(getComputedStyle(save).opacity).toBe("1");
      // By force, as the driver waits for a button that is not aria-disabled.
      await userEvent.click(save, { force: true });
      await userEvent.keyboard("{Enter}");
      expect(root.activeElement).toBe(save);
      expect(posts).toHaveLength(1);
    });
  });

  describe("pressing Save", () => {
    const painted = () =>
      new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));

    it.each([
      ["live", "Keeps up to date", "Saving. This can take up to a minute."],
      ["snapshot", "Stays as it is now", "Saving..."],
    ])(
      "brings the working line of a %s save into view from the foot of the chat",
      async (_, kind, words) => {
        const { root, find, option, finish, open, lines } = await drawn({
          width: 375,
          height: 460,
          unanswered: true,
        });
        await finish();
        const transcript = root.querySelector<HTMLElement>(".messages") as HTMLElement;
        spacer(transcript, "prepend");
        await open();
        await userEvent.click(option(kind) as HTMLElement);
        const gap = () =>
          find("-submit").getBoundingClientRect().bottom -
          transcript.getBoundingClientRect().bottom;
        transcript.scrollTop += Math.floor(gap());
        await painted();
        expect(Math.abs(gap())).toBeLessThanOrEqual(1);
        // A DOM click, which scrolls nothing by itself.
        find("-submit").click();
        await painted();
        expect(lines()).toEqual([words]);
        expect(shown(root, find("-status"))).toBe(true);
      },
    );

    it("brings the line that says to wait for the answer into view", async () => {
      const { root, posts, find, run, finish, open, lines } = await drawn({
        width: 375,
        height: 460,
      });
      await finish();
      const transcript = root.querySelector<HTMLElement>(".messages") as HTMLElement;
      spacer(transcript, "prepend");
      await open();
      await run("## Orders today");
      const gap = () =>
        find("-submit").getBoundingClientRect().bottom - transcript.getBoundingClientRect().bottom;
      transcript.scrollTop += Math.floor(gap());
      await painted();
      expect(Math.abs(gap())).toBeLessThanOrEqual(1);
      find("-submit").click();
      await painted();
      expect(lines()).toEqual(["You can save this once the answer is finished."]);
      expect(shown(root, find("-status"))).toBe(true);
      expect(posts).toEqual([]);
      await finish();
    });

    it.each([
      ["working line", false, "Saving. This can take up to a minute."],
      ["line that says to wait", true, "You can save this once the answer is finished."],
    ])("does not move a chat whose %s is already in view", async (_, held, words) => {
      const { root, find, run, finish, open, lines } = await drawn({
        width: 375,
        height: 800,
        unanswered: true,
      });
      await finish();
      const transcript = root.querySelector<HTMLElement>(".messages") as HTMLElement;
      spacer(transcript, "append");
      spacer(transcript, "prepend");
      await open();
      if (held) {
        await run("## Orders today");
      }
      transcript.scrollTop = 200;
      const page = window.scrollY;
      find("-submit").click();
      await painted();
      expect(lines()).toEqual([words]);
      expect(shown(root, find("-status"))).toBe(true);
      expect(transcript.scrollTop).toBe(200);
      expect(window.scrollY).toBe(page);
    });
  });

  describe("under forced colours", () => {
    afterEach(async () => {
      await forceColours();
    });

    it.each(PALETTES)("draws Save as the main button, beside Close, %s", async (palette) => {
      const { find, finish, open } = await drawn();
      await finish();
      await open();
      await forceColours(palette);
      expectToldApart(find("-submit"), find("-close"));
      await expectHover(find("-submit"));
    });

    it.each(PALETTES)(
      "keeps Save its pair while busy, with a gap in the spinner, %s",
      async (palette) => {
        const { find, finish, open } = await drawn({ unanswered: true });
        await finish();
        await open();
        await forceColours(palette);
        const save = find("-submit");
        await userEvent.click(save);
        expect(looks(save)).toMatchObject({
          fill: system("Highlight"),
          ink: system("HighlightText"),
        });
        const ring = getComputedStyle(save.querySelector(".busy-spinner") as HTMLElement);
        expect(isClear(ring.borderTopColor)).toBe(true);
        expect([ring.borderRightColor, ring.borderBottomColor, ring.borderLeftColor]).toEqual(
          Array(3).fill(system("HighlightText")),
        );
      },
    );
  });
});
