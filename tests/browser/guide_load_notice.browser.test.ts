import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ELEMENT_TAG, GUIDES_OFFERED_CUSTOM_NAME } from "../../src/constants.js";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import { defineChat } from "../../src/core/define_chat.js";
import detached from "../fixtures/detached_runs.json";

const THREADS = "/agent/threads/";

const OFFERED = {
  type: "CUSTOM",
  name: GUIDES_OFFERED_CUSTOM_NAME,
  value: { names: ["refund-policy"] },
};

/** A `load_capability` call as pydantic-ai streams it, naming the capability `id`. */
function loadCall(callId: string, id: string): unknown[] {
  return [
    { type: "TOOL_CALL_START", toolCallId: callId, toolCallName: "load_capability" },
    { type: "TOOL_CALL_ARGS", toolCallId: callId, delta: JSON.stringify({ id }) },
    { type: "TOOL_CALL_END", toolCallId: callId },
    {
      type: "TOOL_CALL_RESULT",
      messageId: `r-${callId}`,
      toolCallId: callId,
      content: "loaded",
      role: "tool",
    },
  ];
}

/** The run's events after its start: the guides it offered (when given), a guide load, a skill load, text. */
function runBody(offered: unknown): unknown[] {
  return [
    ...(offered === undefined ? [] : [offered]),
    ...loadCall("c1", "refund-policy"),
    ...loadCall("c2", "summarise"),
    { type: "TEXT_MESSAGE_START", messageId: "a1", role: "assistant" },
    { type: "TEXT_MESSAGE_CONTENT", messageId: "a1", delta: "Refunds take five days." },
    { type: "TEXT_MESSAGE_END", messageId: "a1" },
    { type: "RUN_FINISHED", threadId: "t1", runId: "r1" },
  ];
}

function sse(frames: readonly unknown[]): Response {
  const body = frames.map((frame) => `data: ${JSON.stringify(frame)}\n\n`).join("");
  return new Response(body, { headers: { "content-type": "text/event-stream" } });
}

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

const QUESTION = { id: "u1", role: "user", content: "How long do refunds take?" };

/** The thread's stored messages, where the guides event never appears. */
const STORED = [
  QUESTION,
  {
    id: "a0",
    role: "assistant",
    content: "",
    toolCalls: ["refund-policy", "summarise"].map((id, index) => ({
      id: `c${index + 1}`,
      type: "function",
      function: { name: "load_capability", arguments: JSON.stringify({ id }) },
    })),
  },
  { id: "r-c1", role: "tool", toolCallId: "c1", content: "loaded" },
  { id: "r-c2", role: "tool", toolCallId: "c2", content: "loaded" },
  { id: "a1", role: "assistant", content: "Refunds take five days." },
];

/**
 * A server with a threads route: `running` decides whether a reload reconnects to the run's log,
 * and `stored` is the thread history's `guides_offered` (absent when `undefined`).
 */
function serve(
  offered: unknown,
  running: { value: boolean },
  stored: readonly unknown[] | undefined = undefined,
): void {
  let ran = false;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === "/agent/") {
        ran = true;
        return sse([{ type: "RUN_STARTED", threadId: "t1", runId: "r1" }, ...runBody(offered)]);
      }
      if (url === THREADS) {
        return json(200, { threads: [] });
      }
      if (url.startsWith(`${THREADS}t1/events/`) && url.includes("limit=1")) {
        return running.value
          ? json(200, detached.probeRunning.body)
          : json(404, detached.probeNeverRan.body);
      }
      if (url.startsWith(`${THREADS}t1/events/`)) {
        // The run's log replayed: its start, the conversation as it stood, then every logged event.
        running.value = false;
        return sse([
          { type: "RUN_STARTED", threadId: "t1", runId: "r1" },
          { type: "MESSAGES_SNAPSHOT", messages: [QUESTION] },
          ...runBody(offered),
        ]);
      }
      if (url.startsWith(`${THREADS}t1/`)) {
        return json(200, {
          thread_id: "t1",
          messages: ran ? STORED : [],
          ...(stored === undefined ? {} : { guides_offered: ran ? stored : [] }),
        });
      }
      return json(404, {});
    }),
  );
}

function mount(): AgUiChat {
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  el.setAttribute("endpoint", "/agent/");
  el.setAttribute("data-threads-url", THREADS);
  el.setAttribute("data-detach-runs", "");
  el.setAttribute("placement", "floating");
  el.setAttribute("data-start-open", "");
  document.body.appendChild(el);
  return el;
}

/** Drop the element and mount a fresh one on the same thread, as a page reload does. */
async function reload(el: AgUiChat): Promise<AgUiChat> {
  el.remove();
  const next = mount();
  await settle();
  await next.switchThread("t1");
  await settle();
  return next;
}

function notices(el: AgUiChat): string[][] {
  return [
    ...(el.shadowRoot as ShadowRoot).querySelectorAll<HTMLElement>('[part~="run-notice"]'),
  ].map((notice) => [
    notice.getAttribute("part") ?? "",
    notice.querySelector(".run-notice-text")?.textContent ?? "",
  ]);
}

async function settle(): Promise<void> {
  for (let i = 0; i < 10; i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
}

const GUIDE_AND_SKILL = [
  ["run-notice run-notice-guide", "Reading the guide refund-policy"],
  ["run-notice run-notice-skill", "Using skill summarise"],
];

const BOTH_SKILLS = [
  ["run-notice run-notice-skill", "Using skill refund-policy"],
  ["run-notice run-notice-skill", "Using skill summarise"],
];

describe("the guide load notice (real browser)", () => {
  beforeAll(() => {
    defineChat();
  });

  beforeEach(() => {
    sessionStorage.clear();
  });

  afterEach(() => {
    for (const el of document.querySelectorAll(ELEMENT_TAG)) {
      el.remove();
    }
    vi.unstubAllGlobals();
  });

  it("draws a guide and a stored skill alike live and after a reload that rejoins the run", async () => {
    const running = { value: false };
    serve(OFFERED, running);
    const el = mount();
    await el.switchThread("t1");
    await settle();
    await el.sendMessage("How long do refunds take?");
    await settle();
    expect(notices(el)).toEqual(GUIDE_AND_SKILL);
    expect((el.shadowRoot as ShadowRoot).querySelector(".tool-call")).toBeNull();

    running.value = true;
    const again = await reload(el);
    expect(notices(again)).toEqual(GUIDE_AND_SKILL);
    expect((again.shadowRoot as ShadowRoot).textContent).toContain("Refunds take five days.");
  });

  it("draws a guide and a stored skill alike after a reload rebuilt from the stored thread", async () => {
    serve(OFFERED, { value: false }, ["refund-policy"]);
    const el = mount();
    await el.switchThread("t1");
    await settle();
    await el.sendMessage("How long do refunds take?");
    await settle();
    expect(notices(el)).toEqual(GUIDE_AND_SKILL);

    const again = await reload(el);
    expect(notices(again)).toEqual(GUIDE_AND_SKILL);
    expect((again.shadowRoot as ShadowRoot).querySelector(".tool-call")).toBeNull();
  });

  it.each([
    ["an older server, with no guides_offered key", undefined],
    ["a thread that offered no guides", []],
    ["a list with no names in it", [7, null]],
  ])("draws every stored load as a skill from %s", async (_, stored) => {
    serve(OFFERED, { value: false }, stored);
    const el = mount();
    await el.switchThread("t1");
    await settle();
    await el.sendMessage("How long do refunds take?");
    await settle();
    expect(notices(await reload(el))).toEqual(BOTH_SKILLS);
  });

  it("draws every load as a skill from a server that never offers guides", async () => {
    const running = { value: false };
    serve(undefined, running);
    const el = mount();
    await el.switchThread("t1");
    await settle();
    await el.sendMessage("How long do refunds take?");
    await settle();
    expect(notices(el)).toEqual(BOTH_SKILLS);

    running.value = true;
    expect(notices(await reload(el))).toEqual(BOTH_SKILLS);
  });
});
