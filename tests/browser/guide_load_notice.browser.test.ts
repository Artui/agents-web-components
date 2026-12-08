import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ELEMENT_TAG } from "../../src/constants.js";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import { defineChat } from "../../src/core/define_chat.js";
import detached from "../fixtures/detached_runs.json";
import recorded from "../fixtures/guides_offered.json";

const THREADS = "/agent/threads/";

/** The event the released server sent right after RUN_STARTED, and the thread reads it recorded. */
const OFFERED = recorded.firstRunOffered;
const REFUND = OFFERED.value.names[0] as string;
const SKILL = "summarise";
const SHIPPING = recorded.secondRunOffered.value.names[0] as string;
const THREAD = recorded.threadAfterFirstRun.body;
const QUESTION = THREAD.messages[0] as { id: string; role: string; content: string };
const ANSWER = THREAD.messages.at(-1)?.content as string;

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
    ...loadCall("c1", REFUND),
    ...loadCall("c2", SKILL),
    { type: "TEXT_MESSAGE_START", messageId: "a1", role: "assistant" },
    { type: "TEXT_MESSAGE_CONTENT", messageId: "a1", delta: ANSWER },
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

/**
 * A server with a threads route: `running` decides whether a reload reconnects to the run's log,
 * and `thread` is the stored thread's body once a run has happened (it is unknown before).
 */
function serve(
  offered: unknown,
  running: { value: boolean },
  thread: Record<string, unknown> = withoutKey(THREAD, "guides_offered"),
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
        return ran
          ? json(200, thread)
          : json(recorded.threadNeverRun.status, recorded.threadNeverRun.body);
      }
      return json(404, {});
    }),
  );
}

/** The recorded body with `key` dropped, as an older server sends it. */
function withoutKey(body: Record<string, unknown>, key: string): Record<string, unknown> {
  const { [key]: _dropped, ...rest } = body;
  return rest;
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
  ["run-notice run-notice-guide", `Reading the guide ${REFUND}`],
  ["run-notice run-notice-skill", `Using skill ${SKILL}`],
];

const BOTH_SKILLS = [
  ["run-notice run-notice-skill", `Using skill ${REFUND}`],
  ["run-notice run-notice-skill", `Using skill ${SKILL}`],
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
    await el.sendMessage(QUESTION.content);
    await settle();
    expect(notices(el)).toEqual(GUIDE_AND_SKILL);
    expect((el.shadowRoot as ShadowRoot).querySelector(".tool-call")).toBeNull();

    running.value = true;
    const again = await reload(el);
    expect(notices(again)).toEqual(GUIDE_AND_SKILL);
    expect((again.shadowRoot as ShadowRoot).textContent).toContain("Refunds take five days.");
  });

  it("draws a guide and a stored skill alike after a reload rebuilt from the stored thread", async () => {
    serve(OFFERED, { value: false }, THREAD);
    const el = mount();
    await el.switchThread("t1");
    await settle();
    await el.sendMessage(QUESTION.content);
    await settle();
    expect(notices(el)).toEqual(GUIDE_AND_SKILL);

    const again = await reload(el);
    expect(notices(again)).toEqual(GUIDE_AND_SKILL);
    expect((again.shadowRoot as ShadowRoot).querySelector(".tool-call")).toBeNull();
  });

  it("draws the guides of every run the thread's history names", async () => {
    serve(OFFERED, { value: false }, recorded.threadAfterSecondRun.body);
    const el = mount();
    await el.switchThread("t1");
    await settle();
    await el.sendMessage(QUESTION.content);
    await settle();

    expect(notices(await reload(el))).toEqual([
      ...GUIDE_AND_SKILL,
      ["run-notice run-notice-guide", `Reading the guide ${SHIPPING}`],
    ]);
  });

  it.each([
    ["an older server, with no guides_offered key", withoutKey(THREAD, "guides_offered")],
    [
      "a thread that offered no guides",
      { ...THREAD, guides_offered: recorded.threadOfferingNoGuide.body.guides_offered },
    ],
    ["a list with no names in it", { ...THREAD, guides_offered: [7, null] }],
  ])("draws every stored load as a skill from %s", async (_, stored) => {
    serve(OFFERED, { value: false }, stored);
    const el = mount();
    await el.switchThread("t1");
    await settle();
    await el.sendMessage(QUESTION.content);
    await settle();
    expect(notices(await reload(el))).toEqual(BOTH_SKILLS);
  });

  it("draws every load as a skill from a server that never offers guides", async () => {
    const running = { value: false };
    serve(undefined, running);
    const el = mount();
    await el.switchThread("t1");
    await settle();
    await el.sendMessage(QUESTION.content);
    await settle();
    expect(notices(el)).toEqual(BOTH_SKILLS);

    running.value = true;
    expect(notices(await reload(el))).toEqual(BOTH_SKILLS);
  });
});
