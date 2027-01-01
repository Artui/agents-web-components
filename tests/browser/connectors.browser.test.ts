import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ELEMENT_TAG } from "../../src/constants.js";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import { defineChat } from "../../src/core/define_chat.js";
import recorded from "../fixtures/connectors.json";

/**
 * The connectors entry in the header and the connectors panel at the narrow
 * end, in Chromium: each assertion is a used width, a computed display or what
 * HTML actually landed, which happy-dom answers agreeably whatever the CSS says.
 */

const URL_BASE = "/agent/connectors/";
const HOSTILE = '<img src="x" onerror="window.__connectorPwned = 1">';
const [SEARCH, DELETE] = recorded.answers.firstTest.body.tools;
const TOOLS = {
  tools: [
    { ...SEARCH, status: "approved", allowed: true },
    { ...DELETE, status: "approved", allowed: false },
    { ...SEARCH, name: "a_tool_whose_name_runs_past_a_narrow_panel", description: HOSTILE },
  ],
  removed: [],
};

/** Every header control the fullest header carries, the connectors button included. */
const EVERY = [
  "skills",
  "routines",
  "connectors",
  "history",
  "checkpoints",
  "new",
  "theme",
  "maximize",
  "collapse",
];

function json(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
}

function mount(width: string, extra: Record<string, string> = {}): AgUiChat {
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  el.setAttribute("endpoint", "/agent/");
  el.setAttribute("placement", "floating");
  el.setAttribute("title-text", "Admin Copilot");
  el.setAttribute("data-start-open", "");
  el.setAttribute("data-connectors-url", URL_BASE);
  for (const [name, value] of Object.entries(extra)) {
    el.setAttribute(name, value);
  }
  el.style.setProperty("--ag-ui-width", width);
  document.body.appendChild(el);
  return el;
}

/** The fullest header: every optional control, the connectors button among them. */
function fullest(width: string): AgUiChat {
  return mount(width, {
    "data-theme-toggle": "",
    "data-runs-url": "/runs/",
    "data-skill-editor-url": "/skills/editor/",
    "data-skill-editor-button": "",
    "data-routines-url": "/routines/",
    "data-connectors-button": "",
  });
}

function root(el: AgUiChat): ShadowRoot {
  return el.shadowRoot as ShadowRoot;
}

function q(el: AgUiChat, selector: string): HTMLElement {
  const found = root(el).querySelector<HTMLElement>(selector);
  if (found === null) {
    throw new Error(`no ${selector} in the shadow root`);
  }
  return found;
}

function inline(el: AgUiChat): HTMLElement[] {
  return [...root(el).querySelectorAll<HTMLElement>(".header-controls > .header-btn")];
}

async function settle(): Promise<void> {
  for (let i = 0; i < 8; i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
}

/** The row fits its header, keeps at most four beside More and leaves the title readable. */
function expectRowFits(el: AgUiChat): void {
  const header = q(el, ".header");
  expect(header.scrollWidth).toBeLessThanOrEqual(header.clientWidth + 1);
  expect(inline(el).filter((b) => !b.matches(".header-btn--more")).length).toBeLessThanOrEqual(4);
  expect(q(el, ".header-title").clientWidth).toBeGreaterThanOrEqual(64);
  const box = header.getBoundingClientRect();
  for (const button of inline(el)) {
    const rect = button.getBoundingClientRect();
    expect(rect.left).toBeGreaterThanOrEqual(box.left - 1);
    expect(rect.right).toBeLessThanOrEqual(box.right + 1);
  }
}

/** Wait for what the panel draws once the server has answered, however slow the machine. */
async function drawn(el: AgUiChat, selector: string): Promise<void> {
  await expect.poll(() => root(el).querySelector(selector), { message: selector }).not.toBeNull();
}

/** Open the panel on its list, its rows drawn: it shows as open before they are. */
async function openList(el: AgUiChat): Promise<void> {
  el.openConnectors();
  await settle();
  await drawn(el, ".skill-row");
}

/** Open the panel on Linear's tools screen, its tools drawn. */
async function toolsScreen(el: AgUiChat): Promise<void> {
  await openList(el);
  q(el, ".skill-row-open").click();
  await settle();
  await drawn(el, ".connector-tool");
}

describe("connectors (real browser)", () => {
  beforeAll(() => {
    defineChat();
  });

  beforeEach(() => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) =>
        url.endsWith("/test/")
          ? json(TOOLS)
          : json({
              connectors: [
                { ...recorded.answers.list.body.connectors[0], allowedTools: [SEARCH?.name] },
              ],
            }),
      ),
    );
  });

  afterEach(() => {
    for (const el of document.querySelectorAll(ELEMENT_TAG)) {
      el.remove();
    }
    vi.unstubAllGlobals();
  });

  it("keeps a read-only row's state, sign-in and its one button inside the row at 240px", async () => {
    const rows = recorded.answers.available.body.connectors.map((one) =>
      one.id === "7" ? { ...one, enabled: false } : one,
    );
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => json({ connectors: rows })),
    );
    const el = mount("240px");
    await settle();
    await openList(el);
    const panel = q(el, ".chat").getBoundingClientRect();
    const readOnly = [...root(el).querySelectorAll<HTMLElement>(".skill-row[data-read-only]")];
    expect(readOnly).toHaveLength(4);
    for (const row of readOnly) {
      const name = row.querySelector(".skill-row-name")?.textContent ?? "";
      const box = row.getBoundingClientRect();
      expect(box.left, name).toBeGreaterThanOrEqual(panel.left);
      expect(box.right, name).toBeLessThanOrEqual(panel.right + 1);
      const parts = [
        ...row.querySelectorAll<HTMLElement>(".connector-state, .connector-status, button"),
      ];
      for (const part of parts) {
        const rect = part.getBoundingClientRect();
        expect(rect.width, `${name} ${part.className}`).toBeGreaterThan(0);
        expect(rect.left, `${name} ${part.className}`).toBeGreaterThanOrEqual(box.left - 1);
        expect(rect.right, `${name} ${part.className}`).toBeLessThanOrEqual(box.right + 1);
        expect(rect.bottom, `${name} ${part.className}`).toBeLessThanOrEqual(box.bottom + 1);
      }
    }
    const status = (name: string): HTMLElement =>
      readOnly.find((one) => one.textContent?.startsWith(name)) as HTMLElement;
    const muted = getComputedStyle(q(el, ".skill-row-meta")).color;
    const off = status("Calendar");
    const name = getComputedStyle(off.querySelector(".skill-row-name") as HTMLElement);
    expect([name.color, name.opacity]).toEqual([muted, "1"]);
    const asks = off.querySelector(".connector-status") as HTMLElement;
    expect(getComputedStyle(asks).color).not.toBe(muted);
    const missing = status("Team chat").querySelector(".connector-status") as HTMLElement;
    expect(getComputedStyle(missing).color).toBe(muted);
  });

  it("draws a read-only connector's sign-in as a line, not a box, set apart from its notice", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => json(recorded.answers.available.body)),
    );
    const el = mount("240px");
    await settle();
    await openList(el);
    const wiki = [...root(el).querySelectorAll<HTMLElement>(".skill-row[data-read-only]")].find(
      (one) => one.textContent?.startsWith("Shared wiki"),
    ) as HTMLElement;
    (wiki.querySelector(".skill-row-open") as HTMLElement).click();
    await settle();
    const line = q(el, ".connector-detail-status");
    expect(getComputedStyle(line).backgroundColor).toBe("rgba(0, 0, 0, 0)");
    expect(getComputedStyle(line).display).toBe("flex");
    const state = q(el, ".connector-detail-status .connector-state").getBoundingClientRect();
    const sign = q(el, ".connector-detail-status .connector-status").getBoundingClientRect();
    expect(sign.left).toBeGreaterThanOrEqual(state.right + 4);
    const notice = q(el, ".connector-notice").getBoundingClientRect();
    expect(notice.top).toBeGreaterThanOrEqual(line.getBoundingClientRect().bottom + 6);
    const head = q(el, ".connector-tools-head").getBoundingClientRect();
    expect(head.top).toBeGreaterThanOrEqual(notice.bottom + 10);
    const weight = (): string =>
      getComputedStyle(q(el, ".connector-detail-status .connector-status")).fontWeight;
    expect(weight()).toBe("500");
    await openList(el);
    const calendar = [...root(el).querySelectorAll<HTMLElement>(".skill-row[data-read-only]")].find(
      (one) => one.textContent?.startsWith("Calendar"),
    ) as HTMLElement;
    (calendar.querySelector(".skill-row-open") as HTMLElement).click();
    await settle();
    expect(q(el, ".connector-detail-status").dataset["status"]).toBe("auth");
    expect(weight()).toBe("600");
  });

  it("sets an editable connector's notices apart from its URL and from each other", async () => {
    const el = mount("240px");
    await toolsScreen(el);
    const stack = [...root(el).querySelectorAll<HTMLElement>(".connector-url, .connector-notice")];
    expect(stack.length).toBeGreaterThanOrEqual(2);
    for (let i = 1; i < stack.length; i += 1) {
      const above = (stack[i - 1] as HTMLElement).getBoundingClientRect();
      const below = (stack[i] as HTMLElement).getBoundingClientRect();
      expect(below.top, stack[i]?.textContent ?? "").toBeGreaterThanOrEqual(above.bottom + 6);
    }
  });

  it("fits the fullest header with the connectors button at 240px, every control reachable", async () => {
    const el = fullest("240px");
    await settle();
    expectRowFits(el);
    q(el, ".header-btn--more").dispatchEvent(new MouseEvent("click", { detail: 1 }));
    const panel = q(el, ".chat").getBoundingClientRect();
    for (const name of EVERY) {
      const button = q(el, `.header-btn--${name}`);
      expect(button.closest(".header-controls, .header-menu"), name).not.toBeNull();
      const rect = button.getBoundingClientRect();
      expect(rect.width, name).toBeGreaterThan(20);
      expect(rect.left, name).toBeGreaterThanOrEqual(panel.left);
      expect(rect.right, name).toBeLessThanOrEqual(panel.right);
      expect(rect.bottom, name).toBeLessThanOrEqual(panel.bottom);
    }
  });

  it.each(["480px", "240px"])(
    "puts Connectors last in the More menu by default, named, inside the panel at %s",
    async (width) => {
      const el = mount(width, { "data-runs-url": "/runs/" });
      await settle();
      expectRowFits(el);
      q(el, ".header-btn--more").dispatchEvent(new MouseEvent("click", { detail: 1 }));
      const row = q(el, ".header-menu > .header-btn--connectors:last-child");
      expect(getComputedStyle(row, "::after").content).toBe('"Connectors"');
      const rect = row.getBoundingClientRect();
      const panel = q(el, ".chat").getBoundingClientRect();
      expect(rect.width).toBeGreaterThan(20);
      expect(rect.left).toBeGreaterThanOrEqual(panel.left);
      expect(rect.right).toBeLessThanOrEqual(panel.right);
    },
  );

  it("keeps each tool row's switch and its Ask and Always allow inside the row at 240px", async () => {
    const el = mount("240px");
    await toolsScreen(el);
    const rows = [...root(el).querySelectorAll<HTMLElement>(".connector-tool")];
    expect(rows).toHaveLength(3);
    for (const row of rows) {
      const box = row.getBoundingClientRect();
      const inside = (node: Element, name: string): void => {
        const rect = node.getBoundingClientRect();
        expect(rect.width, name).toBeGreaterThan(0);
        expect(rect.left, name).toBeGreaterThanOrEqual(box.left - 1);
        expect(rect.right, name).toBeLessThanOrEqual(box.right + 1);
      };
      inside(row.querySelector("input[type=checkbox]") as Element, "switch");
      const ask = row.querySelector(".connector-ask") as HTMLElement;
      if (!ask.hidden) {
        for (const segment of ask.querySelectorAll(".connector-seg-btn")) {
          inside(segment, segment.textContent ?? "");
        }
      }
    }
    expect(rows[0]?.querySelectorAll(".connector-seg-btn")).toHaveLength(2);
    expect(q(el, ".connector-tools").scrollWidth).toBeLessThanOrEqual(
      q(el, ".connector-tools").clientWidth + 1,
    );
  });

  it("keeps the view's own tools apart below the model's, each switch and its Asks every time inside its row at 240px", async () => {
    const forView = {
      ...SEARCH,
      name: "close_issue_for_a_view_whose_name_runs_long",
      status: "new",
    };
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) =>
        url.endsWith("/test/")
          ? json({ ...TOOLS, appTools: [forView] })
          : json({ connectors: [recorded.answers.list.body.connectors[0]] }),
      ),
    );
    const el = mount("240px");
    await toolsScreen(el);
    const section = q(el, ".connector-app-tools");
    const tools = q(el, ".connector-tools").getBoundingClientRect();
    const box = section.getBoundingClientRect();
    expect(box.top).toBeGreaterThanOrEqual(tools.bottom - 1);
    expect(box.width).toBeGreaterThan(0);
    expect(section.scrollWidth).toBeLessThanOrEqual(section.clientWidth + 1);
    const row = section.querySelector(".connector-tool") as HTMLElement;
    const toggle = row.querySelector("input[type=checkbox]") as HTMLInputElement;
    expect(toggle.checked).toBe(false);
    expect((row.querySelector(".connector-ask") as HTMLElement).hidden).toBe(true);
    toggle.click();
    await settle();
    const rowBox = row.getBoundingClientRect();
    for (const node of [
      row.querySelector("input[type=checkbox]"),
      row.querySelector(".connector-tool-name"),
      row.querySelector(".connector-locked"),
    ]) {
      const rect = (node as Element).getBoundingClientRect();
      expect(rect.width).toBeGreaterThan(0);
      expect(rect.left).toBeGreaterThanOrEqual(rowBox.left - 1);
      expect(rect.right).toBeLessThanOrEqual(rowBox.right + 1);
    }
    expect(row.querySelector(".connector-seg")).toBeNull();
    expect(q(el, ".connector-app-tools-title").textContent).toBe("Used by this connector's view");
  });

  it("keeps a View changed and a Sign in again row's status and action, a View changed tag and a sign-in screen's footer inside their boxes at 240px", async () => {
    const reviewed = recorded.answers.reviewed.body;
    const view = (tool: object | undefined, viewChanged: boolean) => ({
      ...tool,
      status: "approved",
      allowed: true,
      viewUri: viewChanged ? "ui://linear/search.html" : null,
      viewChanged,
    });
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (url.endsWith("/1/test/")) {
          return json({ tools: [view(SEARCH, true), view(DELETE, false)], removed: [] });
        }
        if (url.endsWith("/2/test/")) {
          return new Response(
            JSON.stringify({ error: "Sign in to this connector again.", status: "needs_sign_in" }),
            { status: 409, headers: { "content-type": "application/json" } },
          );
        }
        return json({
          connectors: [
            { ...reviewed, name: "A connector whose name runs past a narrow panel" },
            { ...reviewed, id: "2", name: "Notion", host: "mcp.notion.example" },
          ],
        });
      }),
    );
    const el = mount("240px");
    await openList(el);
    const inside = (node: Element | null, box: DOMRect, name: string): void => {
      const rect = (node as Element).getBoundingClientRect();
      expect(rect.width, name).toBeGreaterThan(0);
      expect(rect.left, name).toBeGreaterThanOrEqual(box.left - 1);
      expect(rect.right, name).toBeLessThanOrEqual(box.right + 1);
    };
    const listed = () => [...root(el).querySelectorAll<HTMLElement>(".skill-row")];
    await expect
      .poll(() => listed().map((row) => row.dataset["status"]))
      .toEqual(["view-changed", "sign-in"]);
    const rows = listed();
    for (const row of rows) {
      const box = row.getBoundingClientRect();
      inside(row.querySelector(".connector-status"), box, `${row.dataset["status"]} status`);
      inside(
        row.querySelector(":scope > .skill-editor-btn"),
        box,
        `${row.dataset["status"]} action`,
      );
      expect(getComputedStyle(row.querySelector(".connector-status") as Element).fontWeight).toBe(
        "600",
      );
    }

    ((rows[0] as HTMLElement).querySelector(".skill-row-open") as HTMLElement).click();
    await settle();
    await drawn(el, ".connector-tool[data-view-changed]");
    const tool = q(el, ".connector-tool[data-view-changed]");
    inside(tool.querySelector(".connector-tag"), tool.getBoundingClientRect(), "tag");
    expect(tool.querySelector(".connector-tag")?.textContent).toBe("View changed");

    q(el, ".header-btn--back").click();
    await settle();
    await drawn(el, ".skill-row");
    (root(el).querySelectorAll<HTMLElement>(".skill-row-open")[1] as HTMLElement).click();
    await settle();
    const footer = q(el, ".panel-view-footer");
    const footerButtons = () => [...footer.querySelectorAll<HTMLElement>("button")];
    await expect
      .poll(() => footerButtons().map((button) => button.textContent))
      .toEqual(["Remove", "Turn off", "Sign out", "Test again", "Connect"]);
    const buttons = footerButtons();
    for (const button of buttons) {
      inside(button, footer.getBoundingClientRect(), button.textContent ?? "");
    }
  });

  it.each(["380px", "240px"])(
    "keeps every footer button of a connector's screen inside the panel at %s",
    async (width) => {
      const el = mount(width);
      await toolsScreen(el);
      const footer = q(el, ".panel-view-footer");
      const box = footer.getBoundingClientRect();
      const buttons = [...footer.querySelectorAll<HTMLElement>("button")];
      expect(buttons.map((button) => button.textContent)).toEqual([
        "Remove",
        "Turn off",
        "Sign out",
        "Test again",
        "Approve changes",
      ]);
      for (const button of buttons) {
        const rect = button.getBoundingClientRect();
        const name = button.textContent ?? "";
        expect(rect.width, name).toBeGreaterThan(20);
        expect(button.scrollWidth, name).toBeLessThanOrEqual(button.clientWidth);
        expect(rect.left, name).toBeGreaterThanOrEqual(box.left - 1);
        expect(rect.right, name).toBeLessThanOrEqual(box.right + 1);
      }
    },
  );

  it("dims the tool choices and takes no press on them while a Save is unanswered", async () => {
    const real = globalThis.fetch;
    vi.stubGlobal("fetch", (url: string, init?: RequestInit) =>
      init?.method === "PUT" ? new Promise<Response>(() => {}) : real(url, init),
    );
    const el = mount("380px");
    await toolsScreen(el);
    const held = [".connector-tools-head", ".connector-tools"];
    const seen = () => held.map((one) => getComputedStyle(q(el, one)).opacity);
    expect(seen()).toEqual(["1", "1"]);
    q(el, '[part~="connector-save"]').click();
    expect(seen()).toEqual(["0.5", "0.5"]);
    const box = q(el, '[part~="connector-tool-input"]');
    box.focus();
    expect(root(el).activeElement).not.toBe(box);
  });

  it("dims every other write while Sign out is unanswered, each still focusable", async () => {
    let answer = (): void => {};
    const gate = new Promise<void>((resolve) => {
      answer = resolve;
    });
    const real = globalThis.fetch;
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
      if (init?.method === "DELETE") {
        await gate;
        return new Response(null, { status: 204 });
      }
      return real(url, init);
    });
    const el = mount("380px");
    await toolsScreen(el);
    const buttons = [...q(el, ".panel-view-footer").querySelectorAll<HTMLElement>("button")];
    expect(buttons).toHaveLength(5);
    q(el, ".connector-sign-out").click();
    for (const button of buttons) {
      const name = button.textContent ?? "";
      const ink = name === "Sign out" ? "1" : "0.5";
      await expect.poll(() => getComputedStyle(button).opacity, { message: name }).toBe(ink);
      const cursor = name === "Sign out" ? "progress" : "default";
      expect(getComputedStyle(button).cursor, name).toBe(cursor);
      button.focus();
      expect(root(el).activeElement, name).toBe(button);
    }
    answer();
    await settle();
  });

  it.each(
    ["sign-out", "remove"].flatMap((kind) => [
      [kind, "380px", "640px", "system-ui"],
      [kind, "240px", "640px", "system-ui"],
      [kind, "240px", "420px", "system-ui"],
      // As wide as the fonts CI's Linux falls back to.
      [kind, "240px", "420px", "Verdana"],
    ]),
  )(
    "asks before a shared connector's %s, all of the question in sight over the footer at %s by %s in %s",
    async (kind, width, height, font) => {
      const linear = recorded.answers.reviewed.body;
      vi.stubGlobal(
        "fetch",
        vi.fn(async (url: string) =>
          url.endsWith("/test/")
            ? json(TOOLS)
            : json({
                connectors: [
                  {
                    ...linear,
                    name: `Linear_${"for_everyone_".repeat(4)}`,
                    sharedCredential: true,
                  },
                ],
              }),
        ),
      );
      const el = mount(width);
      el.style.setProperty("--ag-ui-height", height);
      el.style.setProperty("--ag-ui-font", font);
      await toolsScreen(el);
      const question = q(el, `[part="connector-${kind}-question"]`);
      const opener = q(el, `[part~="connector-${kind}"]`);
      expect(getComputedStyle(question).display).toBe("none");
      opener.click();
      await settle();
      expect(root(el).activeElement).toBe(question);

      const body = q(el, ".panel-view-body").getBoundingClientRect();
      const box = question.getBoundingClientRect();
      const parts = [...question.children] as HTMLElement[];
      expect(parts.map((part) => part.getAttribute("part"))).toEqual([
        `connector-${kind}-prompt`,
        `connector-${kind}-note`,
        `editor-button connector-${kind}-agree`,
        "editor-button connector-cancel",
      ]);
      for (const part of parts) {
        const rect = part.getBoundingClientRect();
        const name = part.textContent ?? "";
        // What is read and pressed, since the shortest panel may cut the box's own padding.
        expect(rect.top, name).toBeGreaterThanOrEqual(body.top);
        expect(rect.bottom, name).toBeLessThanOrEqual(body.bottom);
        expect(part.scrollWidth, name).toBeLessThanOrEqual(part.clientWidth);
        expect(rect.left, name).toBeGreaterThanOrEqual(box.left);
        expect(rect.right, name).toBeLessThanOrEqual(box.right);
      }

      (parts[3] as HTMLElement).click();
      expect(getComputedStyle(question).display).toBe("none");
      expect(root(el).activeElement).toBe(opener);
    },
  );

  it("lays out nothing that is hidden: the token field, an off tool's Ask, and every class with a display", async () => {
    const el = mount("320px");
    await toolsScreen(el);
    const offAsk = root(el).querySelectorAll<HTMLElement>(".connector-ask")[1] as HTMLElement;
    expect(offAsk.hidden).toBe(true);
    expect(getComputedStyle(offAsk).display).toBe("none");

    const body = q(el, ".connector-tools");
    for (const name of [
      "connector-question",
      "connector-reason",
      "connector-wait",
      "connector-wait-actions",
      "connector-tools-head",
      "connector-tools",
      "connector-app-tools",
      "connector-tool",
      "connector-ask",
      "connector-seg",
      "connector-locked",
    ]) {
      const probe = document.createElement("div");
      probe.className = name;
      probe.hidden = true;
      body.append(probe);
      expect(getComputedStyle(probe).display, name).toBe("none");
      probe.remove();
    }

    el.closeConnectors();
    await openList(el);
    const add = [...root(el).querySelectorAll<HTMLButtonElement>("button")].find(
      (button) => button.textContent === "Add a connector",
    ) as HTMLButtonElement;
    add.click();
    await settle();
    const token = (q(el, "#connector-field-token").closest(".skill-field") as HTMLElement) ?? null;
    expect(token.hidden).toBe(true);
    expect(getComputedStyle(token).display).toBe("none");
  });

  it("draws a tool description that carries markup as text", async () => {
    const el = mount("320px");
    await toolsScreen(el);
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(root(el).querySelector(".connector-tools img")).toBeNull();
    const last = root(el).querySelectorAll(".connector-tool")[2] as HTMLElement;
    expect(last.textContent).toContain(HOSTILE);
    expect((window as unknown as Record<string, unknown>)["__connectorPwned"]).toBeUndefined();
  });

  describe("a connector's tool-call card", () => {
    /** A run calling a connector's tool, its start as django-ag-ui stamps it. */
    function run(connector: Record<string, unknown>): void {
      const start = { ...recorded.toolCallStart, metadata: { connector } };
      const frames = [
        { type: "RUN_STARTED", threadId: "t1", runId: "r1" },
        start,
        { type: "TOOL_CALL_ARGS", toolCallId: start.toolCallId, delta: '{"query": "bugs"}' },
        { type: "TOOL_CALL_END", toolCallId: start.toolCallId },
        { type: "TOOL_CALL_RESULT", messageId: "res", toolCallId: start.toolCallId, content: "3" },
        { type: "RUN_FINISHED", threadId: "t1", runId: "r1" },
      ];
      const body = frames.map((event) => `data: ${JSON.stringify(event)}\n\n`).join("");
      vi.stubGlobal(
        "fetch",
        vi.fn(async () => new Response(body, { headers: { "content-type": "text/event-stream" } })),
      );
    }

    it("draws a connector name and host that carry markup as text", async () => {
      run({ id: "1", name: HOSTILE, host: `x.example${HOSTILE}`, editable: true });
      const el = mount("320px", { "data-tool-display": "full" });
      await el.sendMessage("Find my bugs");
      await settle();
      const line = q(el, ".tool-call .connector-provenance");
      expect(line.textContent).toBe(`From ${HOSTILE} (x.example${HOSTILE}), your connector`);
      expect(root(el).querySelector(".tool-call img")).toBeNull();
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect((window as unknown as Record<string, unknown>)["__connectorPwned"]).toBeUndefined();
    });

    it.each(["grouped", "full", "compact", "minimal", "inline"])(
      "shows the line inside its card at 240px in the %s display",
      async (display) => {
        run(recorded.toolCallStart.metadata.connector);
        // A short line, so only its own rule, not its length, can put it on a row of its own.
        const el = mount("240px", {
          "data-tool-display": display,
          "data-strings": JSON.stringify({ connectorProvenance: "{name}" }),
        });
        await el.sendMessage("Find my bugs");
        await settle();
        root(el).querySelector<HTMLElement>(".tool-group-head")?.click();
        await settle();
        const line = q(el, ".tool-call .connector-provenance");
        const card = (line.closest(".tool-call") as HTMLElement).getBoundingClientRect();
        const box = line.getBoundingClientRect();
        expect(getComputedStyle(line).display).not.toBe("none");
        // A row of its own, as wide as the card's content, beside nothing.
        expect(box.width).toBeGreaterThanOrEqual(card.width - 24);
        expect(box.left).toBeGreaterThanOrEqual(card.left - 1);
        expect(box.right).toBeLessThanOrEqual(card.right + 1);
        expect(line.scrollWidth).toBeLessThanOrEqual(line.clientWidth + 1);
      },
    );
  });
});
