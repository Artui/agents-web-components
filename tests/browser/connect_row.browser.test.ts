import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ELEMENT_TAG } from "../../src/constants.js";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import { defineChat } from "../../src/core/define_chat.js";
import recorded from "../fixtures/connectors_need_connect.json";
import detached from "../fixtures/detached_runs.json";

const HOSTILE = '<img src="x" onerror="window.__connectRowPwned = 1">';

/** The agent answering each turn with `events` after RUN_STARTED, then a line of text. */
function agent(...events: unknown[]): void {
  const frames = [
    { type: "RUN_STARTED", threadId: "t1", runId: "r1" },
    ...(events.length === 0 ? [recorded.needConnect] : events),
    { type: "TEXT_MESSAGE_START", messageId: "a1", role: "assistant" },
    { type: "TEXT_MESSAGE_CONTENT", messageId: "a1", delta: "Here is what I found." },
    { type: "TEXT_MESSAGE_END", messageId: "a1" },
    { type: "RUN_FINISHED", threadId: "t1", runId: "r1" },
  ];
  const body = frames.map((frame) => `data: ${JSON.stringify(frame)}\n\n`).join("");
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(body, { headers: { "content-type": "text/event-stream" } })),
  );
}

/** A server whose run of t1 names the connectors, and whose threads route lets a reload rejoin it. */
function rejoinable(running: { value: boolean }): void {
  const question = { id: "u1", role: "user", content: "What is on my calendar?" };
  const run = [
    recorded.needConnect,
    { type: "TEXT_MESSAGE_START", messageId: "a1", role: "assistant" },
    { type: "TEXT_MESSAGE_CONTENT", messageId: "a1", delta: "Here is what I found." },
    { type: "TEXT_MESSAGE_END", messageId: "a1" },
    { type: "RUN_FINISHED", threadId: "t1", runId: "r1" },
  ];
  const sse = (frames: readonly unknown[]): Response =>
    new Response(frames.map((frame) => `data: ${JSON.stringify(frame)}\n\n`).join(""), {
      headers: { "content-type": "text/event-stream" },
    });
  const json = (status: number, body: unknown): Response =>
    new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === "/agent/") {
        return sse([{ type: "RUN_STARTED", threadId: "t1", runId: "r1" }, ...run]);
      }
      if (url.startsWith("/agent/threads/t1/events/") && url.includes("limit=1")) {
        return running.value
          ? json(200, detached.probeRunning.body)
          : json(404, detached.probeNeverRan.body);
      }
      if (url.startsWith("/agent/threads/t1/events/")) {
        running.value = false;
        return sse([
          { type: "RUN_STARTED", threadId: "t1", runId: "r1" },
          { type: "MESSAGES_SNAPSHOT", messages: [question] },
          ...run,
        ]);
      }
      if (url.startsWith("/agent/threads/t1/")) {
        return json(200, { thread_id: "t1", messages: [question] });
      }
      if (url === "/agent/threads/") {
        return json(200, { threads: [] });
      }
      return json(200, { connectors: [] });
    }),
  );
}

function mount(width: string, extra: Record<string, string> = {}): AgUiChat {
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  el.setAttribute("endpoint", "/agent/");
  el.setAttribute("placement", "floating");
  el.setAttribute("data-start-open", "");
  for (const [name, value] of Object.entries(extra)) {
    el.setAttribute(name, value);
  }
  el.style.setProperty("--ag-ui-width", width);
  document.body.appendChild(el);
  return el;
}

function rows(el: AgUiChat): HTMLElement[] {
  return [
    ...(el.shadowRoot as ShadowRoot).querySelectorAll<HTMLElement>('[part~="connector-connect"]'),
  ];
}

async function settle(): Promise<void> {
  for (let i = 0; i < 8; i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
}

describe("the connect row (real browser)", () => {
  beforeAll(() => {
    defineChat();
  });

  beforeEach(() => {
    agent();
  });

  afterEach(() => {
    for (const el of document.querySelectorAll(ELEMENT_TAG)) {
      el.remove();
    }
    vi.unstubAllGlobals();
  });

  it("draws one row per connector, and a second identical event in the same run draws none", async () => {
    agent(recorded.needConnect, recorded.needConnect);
    const el = mount("320px", { "data-connectors-url": "/agent/connectors/" });
    await el.sendMessage("What is on my calendar?");
    await settle();
    expect(rows(el).map((row) => row.dataset["connectorId"])).toEqual(["7", "6", "2"]);
  });

  it("draws the row again on each run of the thread whose event names the connector", async () => {
    const el = mount("320px", { "data-connectors-url": "/agent/connectors/" });
    await el.sendMessage("What is on my calendar?");
    await settle();
    await el.sendMessage("And tomorrow?");
    await settle();
    const answers = [...(el.shadowRoot as ShadowRoot).querySelectorAll(".answer")];
    expect(answers).toHaveLength(2);
    for (const answer of answers) {
      const ids = [...answer.querySelectorAll<HTMLElement>('[part~="connector-connect"]')];
      expect(ids.map((row) => row.dataset["connectorId"])).toEqual(["7", "6", "2"]);
      expect(answer.querySelector('[part~="connector-connect-button"]')).not.toBeNull();
    }
  });

  it("offers Connect, or asks for an editor when the credential is shared and not the viewer's", async () => {
    const el = mount("320px", { "data-connectors-url": "/agent/connectors/" });
    await el.sendMessage("What is on my calendar?");
    await settle();
    const [calendar, team, down] = rows(el) as [HTMLElement, HTMLElement, HTMLElement];
    expect(calendar.textContent).toContain(
      "Calendar (mcp.calendar.example) is not connected, so its tools were left out of this answer.",
    );
    expect(calendar.querySelector("button")?.textContent).toBe("Connect");
    expect(down.querySelector("button")?.textContent).toBe("Connect");
    expect(team.textContent).toBe("Ask an editor to connect Team chat.");
    expect(team.querySelector("button")).toBeNull();
  });

  it("draws its text alone without data-connectors-url", async () => {
    const el = mount("320px");
    await el.sendMessage("What is on my calendar?");
    await settle();
    expect(rows(el)).toHaveLength(3);
    for (const row of rows(el)) {
      expect(row.querySelector("button")).toBeNull();
    }
    expect(rows(el)[0]?.textContent).toContain("Calendar (mcp.calendar.example) is not connected");
  });

  it("puts Connect beside the text at 320px and under it at 240px, at the same width", async () => {
    const widths: number[] = [];
    for (const [width, below] of [
      ["320px", false],
      ["240px", true],
    ] as const) {
      const el = mount(width, { "data-connectors-url": "/agent/connectors/" });
      await el.sendMessage("What is on my calendar?");
      await settle();
      const row = rows(el)[0] as HTMLElement;
      const text = (row.querySelector(".connect-row-text") as HTMLElement).getBoundingClientRect();
      const button = row.querySelector("button") as HTMLButtonElement;
      expect(button.getBoundingClientRect().top >= text.bottom - 1, width).toBe(below);
      widths.push(button.offsetWidth);
      el.remove();
    }
    expect(widths[0]).toBeGreaterThan(0);
    expect(widths[1]).toBe(widths[0]);
  });

  it("keeps the text and its Connect inside the row, and the row inside the answer, at 240px", async () => {
    const el = mount("240px", { "data-connectors-url": "/agent/connectors/" });
    await el.sendMessage("What is on my calendar?");
    await settle();
    expect(rows(el)).toHaveLength(3);
    for (const row of rows(el)) {
      const answer = (row.closest(".answer") as HTMLElement).getBoundingClientRect();
      const box = row.getBoundingClientRect();
      expect(getComputedStyle(row).display).not.toBe("none");
      expect(box.left).toBeGreaterThanOrEqual(answer.left - 1);
      expect(box.right).toBeLessThanOrEqual(answer.right + 1);
      expect(row.scrollWidth).toBeLessThanOrEqual(row.clientWidth + 1);
      for (const part of row.querySelectorAll<HTMLElement>("span, button")) {
        const rect = part.getBoundingClientRect();
        expect(rect.width, part.className).toBeGreaterThan(0);
        expect(rect.left, part.className).toBeGreaterThanOrEqual(box.left - 1);
        expect(rect.right, part.className).toBeLessThanOrEqual(box.right + 1);
        expect(rect.bottom, part.className).toBeLessThanOrEqual(box.bottom + 1);
      }
    }
  });

  it("draws a connector name and host that carry markup as text", async () => {
    agent({
      type: "CUSTOM",
      name: recorded.needConnect.name,
      value: {
        connectors: [
          {
            id: "1",
            name: HOSTILE,
            host: `x.example${HOSTILE}`,
            editable: true,
            sharedCredential: false,
          },
        ],
      },
    });
    const el = mount("320px", { "data-connectors-url": "/agent/connectors/" });
    await el.sendMessage("Hello");
    await settle();
    expect(rows(el)[0]?.textContent).toContain(`${HOSTILE} (x.example${HOSTILE}) is not connected`);
    expect(
      (el.shadowRoot as ShadowRoot).querySelector('[part~="connector-connect"] img'),
    ).toBeNull();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect((window as unknown as Record<string, unknown>)["__connectRowPwned"]).toBeUndefined();
  });
  it("draws the rows once when a reload rejoins the run whose log names the connectors", async () => {
    const running = { value: false };
    rejoinable(running);
    const attrs = {
      "data-connectors-url": "/agent/connectors/",
      "data-threads-url": "/agent/threads/",
      "data-detach-runs": "",
    };
    const el = mount("320px", attrs);
    await el.switchThread("t1");
    await settle();
    await el.sendMessage("What is on my calendar?");
    await settle();
    expect(rows(el).map((row) => row.dataset["connectorId"])).toEqual(["7", "6", "2"]);

    running.value = true;
    el.remove();
    const again = mount("320px", attrs);
    await settle();
    await again.switchThread("t1");
    await settle();
    expect(running.value, "the reload rejoined the run").toBe(false);
    expect(rows(again).map((row) => row.dataset["connectorId"])).toEqual(["7", "6", "2"]);
  });
});
