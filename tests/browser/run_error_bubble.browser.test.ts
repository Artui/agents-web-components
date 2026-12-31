import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { ELEMENT_TAG } from "../../src/constants.js";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import { defineChat } from "../../src/core/define_chat.js";
import { copyPayload } from "../../src/ui/excerpts/copy_payload.js";

function sse(events: readonly Record<string, unknown>[]): Response {
  const body = events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join("");
  return new Response(body, { status: 200, headers: { "Content-Type": "text/event-stream" } });
}

function stubFailingRun(): void {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, init?: RequestInit) =>
      init?.body === undefined
        ? new Response(JSON.stringify({ runs: [] }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          })
        : sse([
            { type: "RUN_STARTED", threadId: "t1", runId: "r1" },
            { type: "RUN_ERROR", message: "boom", code: "timed_out" },
          ]),
    ),
  );
}

async function fail(setUp: (el: AgUiChat) => void = () => {}): Promise<HTMLElement> {
  stubFailingRun();
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  el.setAttribute("endpoint", "/agent/");
  el.setAttribute("placement", "embedded");
  el.style.width = "320px";
  el.style.height = "480px";
  setUp(el);
  document.body.appendChild(el);
  await el.sendMessage("go");
  await vi.waitFor(() => {
    expect(el.shadowRoot?.querySelector(".message--failed")).not.toBeNull();
  });
  return el.shadowRoot?.querySelector(".message--failed") as HTMLElement;
}

beforeAll(() => {
  defineChat();
});

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.replaceChildren();
  Reflect.deleteProperty(window, "__runErrorPwned");
});

describe("the failed bubble in a browser", () => {
  it("sanitises a string formatRunError returns, as the bubble's markdown", async () => {
    const bubble = await fail((el) => {
      el.formatRunError = () =>
        '**Signed out.** <img src="x" onerror="window.__runErrorPwned = 1"><script>window.__runErrorPwned = 1</script><a href="javascript:window.__runErrorPwned = 1">here</a>';
    });
    await new Promise((resolve) => setTimeout(resolve, 50));

    const text = bubble.querySelector(".message-failed-text") as HTMLElement;
    expect(text.querySelector("strong")?.textContent).toBe("Signed out.");
    expect(text.querySelector("img, script, [onerror]")).toBeNull();
    expect(text.querySelector("a")?.getAttribute("href") ?? null).toBeNull();
    expect(Reflect.get(window, "__runErrorPwned")).toBeUndefined();
  });

  it("keeps the icon out of both of Copy's flavours", async () => {
    const bubble = await fail();

    const copied = copyPayload(bubble);
    expect(copied.text).toBe(bubble.querySelector(".message-failed-text")?.textContent?.trim());
    expect(copied.html).not.toContain("<svg");
    expect(copied.html).not.toContain("message-failed-icon");
  });

  it("sets the icon on the first line of the words, beside them", async () => {
    const bubble = await fail();

    const icon = (
      bubble.querySelector(".message-failed-icon") as HTMLElement
    ).getBoundingClientRect();
    const words = (
      bubble.querySelector(".message-failed-text") as HTMLElement
    ).getBoundingClientRect();
    expect(icon.width).toBeGreaterThan(0);
    expect(icon.right).toBeLessThanOrEqual(words.left);
    expect(icon.top).toBeLessThan(words.top + words.height / 2);
    expect(bubble.getBoundingClientRect().right).toBeGreaterThanOrEqual(words.right);
  });
});

describe("a send to a server nothing listens on", () => {
  it("is worded by the chat, from the browser's own rejection", async () => {
    const el = document.createElement(ELEMENT_TAG) as AgUiChat;
    // No stub: the fetch is the browser's, to a port on this machine with no server.
    el.setAttribute("endpoint", "http://127.0.0.1:59999/agent/");
    el.setAttribute("placement", "embedded");
    el.trustedOrigins = ["http://127.0.0.1:59999"];
    const errors: unknown[] = [];
    el.addEventListener("ag-ui-run-finished", (event) => {
      errors.push((event as CustomEvent).detail.error);
    });
    document.body.appendChild(el);

    await el.sendMessage("go");
    await vi.waitFor(() => {
      expect(errors).toHaveLength(1);
    });

    expect(errors).toEqual([{ message: "Failed to fetch", code: "unreachable" }]);
    expect(el.shadowRoot?.querySelector(".message--failed")?.textContent?.trim()).toBe(
      "Could not reach the server. Check your connection and try again.",
    );
  });
});
