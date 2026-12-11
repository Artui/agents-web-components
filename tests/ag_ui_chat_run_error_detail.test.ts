import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ELEMENT_TAG, RUN_FINISHED_EVENT } from "../src/constants.js";
import type { AgUiChat } from "../src/core/ag_ui_chat.js";
import { defineChat } from "../src/core/define_chat.js";
import type { RunFinishedDetail } from "../src/core/events/run_finished_detail.js";
import { DEFAULT_UI_STRINGS } from "../src/ui/ui_strings.js";

defineChat();

function shadow(el: AgUiChat): ShadowRoot {
  if (el.shadowRoot === null) {
    throw new Error("expected a shadow root");
  }
  return el.shadowRoot;
}

function sse(events: readonly Record<string, unknown>[]): Response {
  const body = events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join("");
  return new Response(body, { status: 200, headers: { "Content-Type": "text/event-stream" } });
}

function stubRuns(respond: () => Response): void {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, init?: RequestInit) =>
      init?.body === undefined
        ? new Response(JSON.stringify({ runs: [] }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          })
        : respond(),
    ),
  );
}

function failingRun(message: string, extra: Record<string, unknown> = {}): () => Response {
  return () =>
    sse([
      { type: "RUN_STARTED", threadId: "t1", runId: "r1" },
      { type: "RUN_ERROR", message, ...extra },
    ]);
}

function refused(status: number, body: unknown): () => Response {
  return () =>
    new Response(JSON.stringify(body), {
      status,
      headers: { "Content-Type": "application/json" },
    });
}

function mount(): AgUiChat {
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  el.setAttribute("endpoint", "/agent/");
  el.setAttribute("data-start-open", "");
  document.body.appendChild(el);
  return el;
}

async function settle(): Promise<void> {
  for (let i = 0; i < 20; i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
}

function finished(el: AgUiChat): RunFinishedDetail[] {
  const seen: RunFinishedDetail[] = [];
  el.addEventListener(RUN_FINISHED_EVENT, (event) => {
    seen.push((event as CustomEvent<RunFinishedDetail>).detail);
  });
  return seen;
}

function failed(el: AgUiChat): HTMLElement | null {
  return shadow(el).querySelector<HTMLElement>(".message--failed");
}

function failedText(el: AgUiChat): string | undefined {
  return shadow(el).querySelector(".message-failed-text")?.textContent?.trim();
}

describe("run-finished on a failed run", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("carries the RUN_ERROR's message and code", async () => {
    stubRuns(failingRun("The run took too long.", { code: "timed_out" }));
    const el = mount();
    const seen = finished(el);

    await el.sendMessage("go");
    await settle();

    expect(seen).toHaveLength(1);
    expect(seen[0]?.outcome).toBe("failed");
    expect(seen[0]?.error).toEqual({ message: "The run took too long.", code: "timed_out" });
  });

  it("carries only the message when the RUN_ERROR had no code", async () => {
    stubRuns(failingRun("overloaded"));
    const el = mount();
    const seen = finished(el);

    await el.sendMessage("go");
    await settle();

    expect(seen[0]?.error).toEqual({ message: "overloaded" });
  });

  it("omits error on a run that completed, and on the next run after a failure", async () => {
    let fail = true;
    stubRuns(() => {
      const respond = fail
        ? failingRun("boom", { code: "timed_out" })
        : () =>
            sse([
              { type: "RUN_STARTED", threadId: "t1", runId: "r2" },
              { type: "RUN_FINISHED", threadId: "t1", runId: "r2" },
            ]);
      fail = false;
      return respond();
    });
    const el = mount();
    const seen = finished(el);

    await el.sendMessage("one");
    await settle();
    await el.sendMessage("two");
    await settle();

    expect(seen.map((detail) => detail.outcome)).toEqual(["failed", "completed"]);
    expect(seen[1] !== undefined && "error" in seen[1]).toBe(false);
  });
});

describe("the failed bubble", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("has part message-failed and an icon element, with no glyph in its text", async () => {
    stubRuns(failingRun("boom", { code: "timed_out" }));
    const el = mount();

    await el.sendMessage("go");
    await settle();

    const bubble = failed(el);
    expect(bubble?.getAttribute("part")?.split(" ")).toContain("message-failed");
    expect(bubble?.textContent?.trim()).toBe(DEFAULT_UI_STRINGS.runErrorTimedOut);
    const icon = bubble?.querySelector(".message-failed-icon");
    expect(icon?.getAttribute("part")).toBe("message-failed-icon");
    expect(icon?.getAttribute("aria-hidden")).toBe("true");
    expect(icon?.textContent).toBe("");
  });
});

describe("formatRunError", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("is handed the failure, and its string replaces the default words", async () => {
    stubRuns(failingRun("The run took too long.", { code: "timed_out" }));
    const el = mount();
    const calls: unknown[] = [];
    el.formatRunError = (info) => {
      calls.push(info);
      return "Try a shorter question.";
    };

    await el.sendMessage("go");
    await settle();

    expect(calls).toEqual([{ message: "The run took too long.", code: "timed_out" }]);
    expect(failedText(el)).toBe("Try a shorter question.");
    expect(failed(el)?.querySelector(".message-failed-icon")).not.toBeNull();
  });

  it("puts a node it returns in the bubble", async () => {
    stubRuns(failingRun("boom", { code: "timed_out" }));
    const el = mount();
    const link = document.createElement("a");
    link.href = "/login/";
    link.textContent = "Sign in again";
    el.formatRunError = () => link;

    await el.sendMessage("go");
    await settle();

    expect(failed(el)?.querySelector(".message-failed-text a")).toBe(link);
    expect(failedText(el)).toBe("Sign in again");
  });

  it("keeps the default words when it returns null", async () => {
    stubRuns(failingRun("boom", { code: "timed_out" }));
    const el = mount();
    el.formatRunError = () => null;

    await el.sendMessage("go");
    await settle();

    expect(failedText(el)).toBe(DEFAULT_UI_STRINGS.runErrorTimedOut);
  });

  it("keeps the default words and Retry when the hook throws, and warns", async () => {
    stubRuns(failingRun("boom", { code: "timed_out" }));
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const el = mount();
    el.formatRunError = () => {
      throw new Error("hook broke");
    };

    await el.sendMessage("go");
    await settle();

    expect(failedText(el)).toBe(DEFAULT_UI_STRINGS.runErrorTimedOut);
    expect(shadow(el).querySelectorAll(".message-action--retry")).toHaveLength(1);
    expect(warn).toHaveBeenCalledWith("ag-ui-chat: formatRunError threw", expect.any(Error));
    warn.mockRestore();
  });

  it("is read per failure, so a host that sets it late is asked from then on", async () => {
    stubRuns(failingRun("boom", { code: "timed_out" }));
    const el = mount();

    await el.sendMessage("one");
    await settle();
    el.formatRunError = () => "late";
    await el.sendMessage("two");
    await settle();

    const texts = [...shadow(el).querySelectorAll(".message-failed-text")].map((node) =>
      node.textContent?.trim(),
    );
    expect(texts).toEqual([DEFAULT_UI_STRINGS.runErrorTimedOut, "late"]);
  });

  it("keeps the new-chat offer for an over-long identifier whatever it returns", async () => {
    stubRuns(failingRun("too long", { code: "identifier_too_long" }));
    const el = mount();
    el.formatRunError = () => "Start over.";

    await el.sendMessage("go");
    await settle();

    expect(shadow(el).querySelector(".run-error-offer")).not.toBeNull();
    expect(failedText(el)).toBe("Start over.");
  });
});

describe("a refused run POST", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("reports the HTTP status, with no code when the body named none", async () => {
    stubRuns(refused(403, { detail: "forbidden" }));
    const el = mount();
    const seen = finished(el);
    const calls: unknown[] = [];
    el.formatRunError = (info) => {
      calls.push(info);
      return null;
    };

    await el.sendMessage("go");
    await settle();

    expect(seen[0]?.error?.status).toBe(403);
    expect(seen[0]?.error !== undefined && "code" in seen[0].error).toBe(false);
    expect(calls).toEqual([seen[0]?.error]);
  });

  it("reports the status beside a coded body's code and message", async () => {
    stubRuns(refused(400, { error: "thread_id too long", code: "identifier_too_long" }));
    const el = mount();
    const seen = finished(el);

    await el.sendMessage("go");
    await settle();

    expect(seen[0]?.error).toEqual({
      message: "thread_id too long",
      code: "identifier_too_long",
      status: 400,
    });
  });
});
