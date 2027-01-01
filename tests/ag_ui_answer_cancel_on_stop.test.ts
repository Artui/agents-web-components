import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AgUiAnswer } from "../src/answer/ag_ui_answer.js";
import { defineAnswer } from "../src/answer/define_answer.js";
import { ANSWER_ERROR_EVENT, ANSWER_STOPPED_EVENT, ANSWER_TAG } from "../src/constants.js";
import recorded from "./fixtures/answers.json";
import cut from "./fixtures/cancelled_answer.json";

interface Recorded {
  readonly status: number;
  readonly content_type: string;
  readonly body: string;
}

interface Call {
  readonly url: string;
  readonly init: RequestInit;
}

const CANCEL = "/answers/answers/explain-event/cancel/";
const OPTED = { "data-cancel-on-stop": "" };
const ACCEPTED = JSON.stringify({ thread_id: "ans-1", cancel_requested: true });

let calls: Call[] = [];

function reply(captured: Recorded): Response {
  return new Response(captured.body, {
    status: captured.status,
    headers: { "Content-Type": captured.content_type },
  });
}

/** The recorded run's first two words, then a stream that stays open until the reader aborts. */
function openStream(signal: AbortSignal): Response {
  const frames = recorded.postStream.body.split("\n\n").slice(0, 4).join("\n\n");
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(new TextEncoder().encode(`${frames}\n\n`));
      signal.addEventListener("abort", () => controller.error(signal.reason));
    },
  });
  return new Response(body, { headers: { "Content-Type": recorded.postStream.content_type } });
}

/** A mount with nothing stored, whose runs never end; `cancel` answers the cancel route. */
function serve(
  cancel: (init: RequestInit) => Response | Promise<Response> = () =>
    new Response(ACCEPTED, { status: 202 }),
): void {
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    if (url.endsWith("/cancel/")) {
      return cancel(init);
    }
    return init.method === "POST" ? openStream(init.signal as AbortSignal) : reply(recorded.get404);
  });
}

function cancels(): Call[] {
  return calls.filter(({ url }) => url.endsWith("/cancel/"));
}

/** The bodies POSTed to write an answer. */
function runs(): unknown[] {
  return calls
    .filter(({ url, init }) => init.method === "POST" && !url.endsWith("/cancel/"))
    .map(({ init }) => JSON.parse(String(init.body)));
}

function mount(attributes: Record<string, string> = OPTED): AgUiAnswer {
  defineAnswer();
  const element = document.createElement(ANSWER_TAG) as AgUiAnswer;
  const all = { src: "/answers/", skill: "explain-event", subject: "42", version: "v1" };
  for (const [name, value] of Object.entries({ ...all, ...attributes })) {
    element.setAttribute(name, value);
  }
  document.body.append(element);
  return element;
}

function part(element: AgUiAnswer, name: string): HTMLElement | null {
  return element.shadowRoot?.querySelector(`[part~="${name}"]`) ?? null;
}

/** Ask for the answer, and wait until its first words are drawn. */
async function writing(element: AgUiAnswer): Promise<void> {
  element.generate();
  await vi.waitFor(() => expect(part(element, "body")?.textContent).toContain("Event 42"));
}

/** Long enough for every request the element would send to have left. */
function settled(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 10));
}

beforeEach(() => {
  calls = [];
  document.body.replaceChildren();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("<ag-ui-answer data-cancel-on-stop>", () => {
  it("sends one cancel with the subject, the headers, the CSRF token and the cookie policy", async () => {
    serve();
    const element = mount();
    element.headers = { "X-Tenant": "t1" };
    element.getHeaders = async () => ({ "X-CSRFToken": "token" });
    element.credentials = "include";
    await writing(element);

    part(element, "stop")?.click();
    expect(element.state).toBe("stopped");
    expect(part(element, "status")?.textContent).toBe("Stopped.");
    element.stop();
    await settled();

    expect(cancels().map(({ url }) => url)).toEqual([CANCEL]);
    const init = cancels()[0]?.init as RequestInit;
    expect(init.method).toBe("POST");
    expect(JSON.parse(String(init.body))).toEqual({ subject: "42" });
    const headers = new Headers(init.headers);
    expect(headers.get("Content-Type")).toBe("application/json");
    expect(headers.get("X-CSRFToken")).toBe("token");
    expect(headers.get("X-Tenant")).toBe("t1");
    expect(init.credentials).toBe("include");
    expect(init.signal?.aborted).toBe(false);
    expect(element.state).toBe("stopped");
  });

  it("cancels a run it follows, as one it started", async () => {
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return url.includes("/events/")
        ? openStream(init.signal as AbortSignal)
        : reply(recorded.getRunning);
    });
    const element = mount();
    element.open = true;
    await vi.waitFor(() => expect(part(element, "body")?.textContent).toContain("Event 42"));
    element.stop();
    await settled();
    expect(cancels()).toHaveLength(1);
  });

  it.each([
    ["no attribute", {}],
    ["the attribute as false", { "data-cancel-on-stop": "false" }],
  ])("sends nothing on Stop with %s", async (_name, attributes) => {
    serve();
    const element = mount(attributes);
    await writing(element);
    const before = calls.length;
    element.stop();
    await settled();
    expect(element.state).toBe("stopped");
    expect(calls).toHaveLength(before);
  });

  it.each<[string, () => Response | Promise<Response>]>([
    ["a 403", () => new Response('{"error": "cancel is not allowed"}', { status: 403 })],
    ["a 404", () => new Response('{"error": "no such answer"}', { status: 404 })],
    ["a request that fails", () => Promise.reject(new TypeError("Failed to fetch"))],
  ])("stays stopped with no error drawn on %s", async (_name, answer) => {
    serve(answer);
    const element = mount();
    const errors = vi.fn();
    element.addEventListener(ANSWER_ERROR_EVENT, errors);
    await writing(element);
    element.stop();
    await settled();
    expect(cancels()).toHaveLength(1);
    expect(element.state).toBe("stopped");
    expect(part(element, "status")?.textContent).toBe("Stopped.");
    expect(part(element, "body")?.textContent).toBe("Event 42");
    expect(part(element, "regenerate")?.hidden).toBe(false);
    expect(errors).not.toHaveBeenCalled();
  });

  it("stays stopped when the headers for the cancel cannot be read", async () => {
    serve();
    const element = mount();
    await writing(element);
    const getHeaders = vi.fn(() => Promise.reject(new Error("signed out")));
    element.getHeaders = getHeaders;
    element.stop();
    await settled();
    expect(getHeaders).toHaveBeenCalledTimes(1);
    expect(cancels()).toHaveLength(0);
    expect(element.state).toBe("stopped");
  });

  it("sends no cancel when nothing is being written", async () => {
    serve();
    const element = mount();
    element.stop();
    element.open = true;
    expect(element.state).toBe("loading");
    element.stop();
    await vi.waitFor(() => expect(element.state).toBe("empty"));
    element.stop();
    await settled();
    expect(cancels()).toHaveLength(0);
  });

  it.each<[string, (element: AgUiAnswer) => void]>([
    ["leaves the page", (element) => element.remove()],
    ["is given another subject", (element) => element.setAttribute("subject", "43")],
  ])("sends no cancel when the element %s", async (_name, change) => {
    serve();
    const element = mount();
    await writing(element);
    change(element);
    await settled();
    expect(cancels()).toHaveLength(0);
  });

  it("keeps a cancel on its way, for the subject that was stopped, whatever the element does next", async () => {
    serve(() => new Promise(() => undefined));
    const element = mount();
    await writing(element);
    const reads: (() => void)[] = [];
    element.getHeaders = () => new Promise((resolve) => reads.push(() => resolve({})));
    element.addEventListener(ANSWER_STOPPED_EVENT, () => element.setAttribute("subject", "43"));
    element.stop();
    element.remove();
    reads[0]?.();
    await vi.waitFor(() => expect(cancels()).toHaveLength(1));
    expect(JSON.parse(String(cancels()[0]?.init.body))).toEqual({ subject: "42" });
    expect(cancels()[0]?.init.signal?.aborted).toBe(false);
  });

  it("starts a newer run only once the cancel is answered, and a stop meanwhile adds none", async () => {
    let answer = (): void => undefined;
    serve(
      () =>
        new Promise((resolve) => {
          answer = () => resolve(new Response(ACCEPTED, { status: 202 }));
        }),
    );
    const element = mount();
    await writing(element);
    element.stop();
    element.generate();
    await settled();
    expect(element.state).toBe("generating");
    expect(runs()).toEqual([{ subject: "42" }]);

    element.stop();
    element.generate();
    await settled();
    expect(cancels()).toHaveLength(1);
    expect(runs()).toHaveLength(1);

    answer();
    await vi.waitFor(() => expect(runs()).toHaveLength(2));
    expect(runs()[1]).toEqual({ subject: "42", regenerate: true });
    element.stop();
    await vi.waitFor(() => expect(cancels()).toHaveLength(2));
  });

  it("does not hold back another subject's answer", async () => {
    serve(() => new Promise(() => undefined));
    const element = mount();
    await writing(element);
    element.stop();
    element.setAttribute("subject", "43");
    element.generate();
    await vi.waitFor(() => expect(runs()).toEqual([{ subject: "42" }, { subject: "43" }]));
  });

  it("gives up a cancel that is never answered, and lets the newer run start", async () => {
    serve(() => new Promise(() => undefined));
    const element = mount();
    await writing(element);
    vi.useFakeTimers();
    element.stop();
    element.generate();
    await vi.advanceTimersByTimeAsync(59_000);
    expect(runs()).toHaveLength(1);
    expect(cancels()[0]?.init.signal?.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(cancels()[0]?.init.signal?.aborted).toBe(true);
    expect(runs()).toHaveLength(2);
  });

  describe("the run it cancelled, followed when the answer is asked for again", () => {
    /** A mount whose run goes on after Stop: it ends as `stream`, and then `stored` answers a GET. */
    function serveCancelled(stream: Recorded, stored: Recorded): void {
      let started = false;
      vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
        calls.push({ url, init });
        if (url.endsWith("/cancel/")) {
          return reply(cut.cancel202);
        }
        if (url.includes("/events/")) {
          return reply(stream);
        }
        if (init.method === "POST" && !started) {
          started = true;
          return openStream(init.signal as AbortSignal);
        }
        return reply(init.method === "POST" ? cut.post409 : stored);
      });
    }

    async function stopAndAskAgain(element: AgUiAnswer): Promise<string[]> {
      const heard: string[] = [];
      for (const type of ["done", "regenerated", "stored", "error"]) {
        element.addEventListener(`ag-ui-answer-${type}`, () => heard.push(type));
      }
      await writing(element);
      element.stop();
      element.generate();
      await vi.waitFor(() => expect(element.state).not.toBe("generating"));
      await settled();
      return heard;
    }

    it("fails where the run stored nothing, though the server ended it as a whole one", async () => {
      expect(cut.cancelledStream.body).toContain('"type":"RUN_FINISHED"');
      serveCancelled(cut.cancelledStream, cut.get404);
      const element = mount();
      expect(await stopAndAskAgain(element)).toEqual(["error"]);
      expect(element.state).toBe("failed");
      expect(part(element, "body")?.textContent).toBe("");
      expect(part(element, "retry")?.hidden).toBe(false);
    });

    it("keeps the answer that was stored before it", async () => {
      serveCancelled(cut.cancelledStream, recorded.getDone);
      const element = mount();
      expect(await stopAndAskAgain(element)).toEqual(["error"]);
      expect(part(element, "body")?.textContent).toContain("created by the importer");
      expect(part(element, "regenerate")?.hidden).toBe(false);
    });

    it("is the answer where it was stored before the cancel was acted on, and is read once", async () => {
      serveCancelled(recorded.postStream, recorded.getDone);
      const element = mount();
      expect(await stopAndAskAgain(element)).toEqual(["regenerated", "stored"]);
      expect(element.state).toBe("done");
      expect(part(element, "body")?.textContent).toContain("created by the importer");
      const reads = calls.filter(
        ({ url, init }) => init.method === "GET" && !url.includes("/events/"),
      );
      expect(reads).toHaveLength(1);
    });

    it("asks what is stored only once the run's stream has closed", async () => {
      let close = (): void => {};
      const open = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(new TextEncoder().encode(cut.cancelledStream.body));
          close = () => controller.close();
        },
      });
      serveCancelled(cut.cancelledStream, cut.get404);
      const served = globalThis.fetch;
      vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
        const response = await served(url, init);
        return url.includes("/events/") ? new Response(open, response) : response;
      });
      const element = mount();
      await writing(element);
      element.stop();
      element.generate();
      await vi.waitFor(() => expect(part(element, "body")?.textContent).toContain("cut short"));
      await settled();
      expect(element.state).toBe("generating");
      expect(calls.at(-1)?.url).toContain("/events/");
      close();
      await vi.waitFor(() => expect(element.state).toBe("failed"));
    });

    it("takes a later run as any other once it has written an answer since", async () => {
      const posts = [recorded.postRegenerate, cut.post409];
      serveCancelled(recorded.eventsReplay, cut.get404);
      const served = globalThis.fetch;
      vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
        const again = runs().length > 0 && init.method === "POST" && !url.endsWith("/cancel/");
        const response = await served(url, init);
        return again ? reply(posts.shift() as Recorded) : response;
      });
      const element = mount();
      expect(await stopAndAskAgain(element)).toEqual(["regenerated"]);
      element.generate();
      await vi.waitFor(() => expect(calls.at(-1)?.url).not.toContain("/cancel/"));
      await vi.waitFor(() => expect(element.state).not.toBe("generating"));
      expect(posts).toHaveLength(0);
      expect(element.state).toBe("done");
    });

    it("takes another answer's run as any other", async () => {
      serveCancelled(recorded.eventsReplay, cut.get404);
      const element = mount();
      await writing(element);
      element.stop();
      element.setAttribute("subject", "43");
      element.generate();
      await vi.waitFor(() => expect(element.state).not.toBe("generating"));
      await settled();
      expect(element.state).toBe("done");
    });
  });
});
