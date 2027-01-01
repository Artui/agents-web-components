import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AgUiAnswer } from "../src/answer/ag_ui_answer.js";
import { defineAnswer } from "../src/answer/define_answer.js";
import { ANSWER_TAG } from "../src/constants.js";
import recorded from "./fixtures/answers.json";

interface Recorded {
  readonly status: number;
  readonly content_type: string;
  readonly body: string;
}

const ANSWER = "/answers/answers/explain-event/";
const EVENTS = `${ANSWER}events/?subject=42&after=0`;

function reply(captured: Recorded): Response {
  return new Response(captured.body, {
    status: captured.status,
    headers: { "Content-Type": captured.content_type },
  });
}

type Route = (url: string, init: RequestInit) => Response | Promise<Response>;

let fetchMock: ReturnType<typeof vi.fn<(url: string, init: RequestInit) => Promise<Response>>>;

function serve(route: Route): void {
  fetchMock = vi.fn(async (url: string, init: RequestInit) => route(url, init));
  vi.stubGlobal("fetch", fetchMock);
}

function calls(): { url: string; method: string; body: unknown; headers: Headers }[] {
  return fetchMock.mock.calls.map(([url, init]) => ({
    url,
    method: String(init.method),
    body: init.body === undefined ? undefined : JSON.parse(String(init.body)),
    headers: new Headers(init.headers),
  }));
}

function threadCalls(): string[] {
  return calls()
    .map((call) => call.url)
    .filter((url) => url.includes("/threads/"));
}

/** A recorded JSON body with its keys changed, `undefined` dropping one. */
function edited(captured: Recorded, keys: Record<string, unknown>): Recorded {
  return { ...captured, body: JSON.stringify({ ...JSON.parse(captured.body), ...keys }) };
}

function posts(): unknown[] {
  return calls()
    .filter((call) => call.method === "POST")
    .map((call) => call.body);
}

function mount(attributes: Record<string, string> = {}): AgUiAnswer {
  defineAnswer();
  const element = document.createElement(ANSWER_TAG) as AgUiAnswer;
  const all = { src: "/answers/", skill: "explain-event", subject: "42", version: "v1" };
  for (const [name, value] of Object.entries({ ...all, ...attributes })) {
    element.setAttribute(name, value);
  }
  document.body.append(element);
  return element;
}

function part(element: AgUiAnswer, name: string): HTMLElement {
  return element.shadowRoot?.querySelector(`[part="${name}"]`) as HTMLElement;
}

async function settled(element: AgUiAnswer): Promise<void> {
  await vi.waitFor(() => {
    expect(["done", "failed"]).toContain(element.state);
  });
}

function cutStream(frames: number, tail = ""): Response {
  const parts = recorded.postStream.body.split("\n\n").slice(0, frames);
  return new Response(`${parts.join("\n\n")}\n\n${tail}`, {
    headers: { "Content-Type": recorded.postStream.content_type },
  });
}

const RUN_ERROR_FRAME = `data: ${JSON.stringify({ type: "RUN_ERROR", message: "the model is down" })}\n\n`;

beforeEach(() => {
  document.body.replaceChildren();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("<ag-ui-answer>", () => {
  it("sends nothing when hovered or focused", async () => {
    serve(() => reply(recorded.getDone));
    const element = mount();
    const trigger = part(element, "trigger");
    for (const type of ["mouseover", "mouseenter", "pointerenter", "pointerover"]) {
      trigger.dispatchEvent(new MouseEvent(type, { bubbles: true }));
      element.dispatchEvent(new MouseEvent(type, { bubbles: true }));
    }
    trigger.focus();
    trigger.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(fetchMock).not.toHaveBeenCalled();
    expect(element.open).toBe(false);
    expect(trigger.tagName).toBe("BUTTON");
  });

  it("draws a stored answer with no POST", async () => {
    serve(() => reply(recorded.getDone));
    const element = mount();
    part(element, "trigger").click();
    expect(element.open).toBe(true);
    expect(element.state).toBe("loading");
    // An answer that comes fast flashes no line.
    expect(part(element, "status").textContent).toBe("");
    await settled(element);
    expect(element.state).toBe("done");
    expect(part(element, "body").textContent).toContain("was created by the importer.");
    expect(calls().map((call) => [call.method, call.url])).toEqual([
      ["GET", `${ANSWER}?subject=42`],
    ]);
    expect(part(element, "regenerate").hidden).toBe(false);
    expect(part(element, "status").hidden).toBe(true);
  });

  it("POSTs once on a 404 and draws the streamed answer", async () => {
    serve((_url, init) =>
      init.method === "POST" ? reply(recorded.postStream) : reply(recorded.get404),
    );
    const element = mount();
    const trigger = part(element, "trigger");
    trigger.click();
    trigger.click();
    trigger.click();
    await settled(element);
    expect(element.state).toBe("done");
    expect(posts()).toEqual([{ subject: "42" }]);
    expect(calls()[1]?.url).toBe(ANSWER);
    expect(part(element, "body").textContent).toContain("was created by the importer.");
  });

  it("draws the stream as it grows", async () => {
    const body = recorded.postStream.body;
    const cut = body.indexOf("data:", body.indexOf('"was "'));
    let finish: () => void = () => undefined;
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode(body.slice(0, cut)));
        finish = () => {
          controller.enqueue(new TextEncoder().encode(body.slice(cut)));
          controller.close();
        };
      },
    });
    serve((_url, init) =>
      init.method === "POST"
        ? new Response(stream, { headers: { "Content-Type": recorded.postStream.content_type } })
        : reply(recorded.get404),
    );
    const element = mount();
    part(element, "trigger").click();
    await vi.waitFor(() => {
      expect(part(element, "body").textContent).toBe("Event 42 was");
    });
    expect(element.state).toBe("generating");
    expect(part(element, "status").textContent).toBe("Writing the answer...");
    expect(part(element, "panel").getAttribute("aria-busy")).toBe("true");
    finish();
    await settled(element);
    expect(part(element, "body").textContent).toContain("was created by the importer.");
    expect(part(element, "panel").getAttribute("aria-busy")).toBe("false");
  });

  it("follows a running answer through the run log", async () => {
    serve((url) => (url === EVENTS ? reply(recorded.eventsReplay) : reply(recorded.getRunning)));
    const element = mount();
    part(element, "trigger").click();
    await settled(element);
    expect(element.state).toBe("done");
    expect(posts()).toEqual([]);
    await vi.waitFor(() => expect(calls()).toHaveLength(3));
    expect(calls().map((call) => [call.method, call.url])).toEqual([
      ["GET", `${ANSWER}?subject=42`],
      ["GET", EVENTS],
      ["GET", `${ANSWER}?subject=42`],
    ]);
    expect(calls()[1]?.headers.get("Accept")).toBe("text/event-stream");
    expect(part(element, "body").textContent).toBe("Event 42 was regenerated.");
    expect(threadCalls()).toEqual([]);
    expect(part(element, "regenerate").hidden).toBe(false);
  });

  it("fails on a running answer when the mount has no events route, as before 0.95.0", async () => {
    serve((url) =>
      url === EVENTS
        ? new Response("<h1>Not Found</h1>", {
            status: 404,
            headers: { "Content-Type": "text/html" },
          })
        : reply(recorded.getRunning),
    );
    const element = mount();
    part(element, "trigger").click();
    await settled(element);
    expect(element.state).toBe("failed");
    expect(calls().at(-1)?.url).toBe(EVENTS);
  });

  it("follows a running shared answer, and hides the Regenerate its body refuses", async () => {
    serve((url) =>
      url === EVENTS ? reply(recorded.sharedEventsReplay) : reply(recorded.sharedGetRunning),
    );
    const element = mount();
    part(element, "trigger").click();
    await settled(element);
    expect(element.state).toBe("done");
    await vi.waitFor(() => expect(calls()).toHaveLength(3));
    expect(calls().map((call) => [call.method, call.url])).toEqual([
      ["GET", `${ANSWER}?subject=42`],
      ["GET", EVENTS],
      ["GET", `${ANSWER}?subject=42`],
    ]);
    expect(threadCalls()).toEqual([]);
    expect(part(element, "body").textContent).toBe("Event 42 was explained for everyone.");
    expect(part(element, "regenerate").hidden).toBe(true);
  });

  it("hides Regenerate when a done body says can_regenerate false, not when true or absent", async () => {
    const bodies: [Recorded, boolean][] = [
      [recorded.sharedGetDone, true],
      [recorded.getDone, false],
      [edited(recorded.getDone, { can_regenerate: undefined }), false],
      [edited(recorded.sharedGetDone, { can_regenerate: "no" }), false],
    ];
    for (const [captured, hidden] of bodies) {
      serve(() => reply(captured));
      const element = mount();
      part(element, "trigger").click();
      await settled(element);
      expect(element.state).toBe("done");
      expect(part(element, "regenerate").hidden).toBe(hidden);
    }
  });

  it("draws no Generate on a done answer that cannot regenerate", async () => {
    serve(() => reply(recorded.sharedGetDone));
    const element = mount();
    part(element, "trigger").click();
    await settled(element);
    expect(element.state).toBe("done");
    expect(element.canRegenerate).toBe(false);
    expect(part(element, "regenerate").hidden).toBe(true);
    expect(part(element, "generate").hidden).toBe(true);
  });

  it("shows the failed state, over the kept answer, when the server refuses Regenerate with a 403", async () => {
    serve((_url, init) =>
      init.method === "POST" ? reply(recorded.sharedPost403) : reply(recorded.getDone),
    );
    const element = mount();
    part(element, "trigger").click();
    await settled(element);
    part(element, "regenerate").click();
    await vi.waitFor(() => expect(element.state).toBe("failed"));
    expect(posts()).toEqual([{ subject: "42", regenerate: true }]);
    await vi.waitFor(() =>
      expect(part(element, "status").textContent).toBe("Could not regenerate the answer."),
    );
    expect(part(element, "body").textContent).toContain("was created by the importer.");
  });

  it("asks afresh whether the next subject may regenerate", async () => {
    serve((url, init) =>
      init.method === "POST"
        ? reply(recorded.postStream)
        : url.endsWith("subject=42")
          ? reply(recorded.sharedGetDone)
          : reply(recorded.get404),
    );
    const element = mount();
    part(element, "trigger").click();
    await settled(element);
    expect(part(element, "regenerate").hidden).toBe(true);
    element.setAttribute("subject", "43");
    await vi.waitFor(() => expect(element.state).toBe("empty"));
    expect(posts()).toEqual([]);
    part(element, "generate").click();
    await settled(element);
    expect(posts()).toEqual([{ subject: "43" }]);
    expect(part(element, "regenerate").hidden).toBe(false);
  });

  it("never takes can_regenerate from a body that arrives after a discard", async () => {
    let stale: (response: Response) => void = () => undefined;
    let stream: (response: Response) => void = () => undefined;
    serve((_url, init) =>
      init.method === "POST"
        ? new Promise<Response>((resolve) => {
            stream = resolve;
          })
        : fetchMock.mock.calls.length === 1
          ? new Promise<Response>((resolve) => {
              stale = resolve;
            })
          : reply(recorded.get404),
    );
    const element = mount();
    part(element, "trigger").click();
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    element.setAttribute("subject", "43");
    await vi.waitFor(() => expect(element.state).toBe("empty"));
    part(element, "generate").click();
    await vi.waitFor(() => expect(posts()).toEqual([{ subject: "43" }]));
    stale(reply(recorded.sharedGetDone));
    await new Promise((resolve) => setTimeout(resolve, 20));
    stream(reply(recorded.postStream));
    await settled(element);
    expect(element.state).toBe("done");
    expect(part(element, "regenerate").hidden).toBe(false);
  });

  it("follows the run a 409 names", async () => {
    serve((url, init) =>
      init.method === "POST"
        ? reply(recorded.post409)
        : url === EVENTS
          ? reply(recorded.eventsReplay)
          : reply(recorded.get404),
    );
    const element = mount();
    part(element, "trigger").click();
    await settled(element);
    expect(element.state).toBe("done");
    expect(posts()).toEqual([{ subject: "42" }]);
    expect(calls()[2]?.url).toBe(EVENTS);
    expect(threadCalls()).toEqual([]);
    expect(part(element, "regenerate").hidden).toBe(false);
  });

  it("draws a current answer a POST returns as JSON", async () => {
    serve((_url, init) =>
      init.method === "POST" ? reply(recorded.postCurrent) : reply(recorded.get404),
    );
    const element = mount();
    part(element, "trigger").click();
    await settled(element);
    expect(element.state).toBe("done");
    expect(part(element, "body").textContent).toContain("was created by the importer.");
  });

  it("regenerates with regenerate true", async () => {
    serve((_url, init) =>
      init.method === "POST" ? reply(recorded.postRegenerate) : reply(recorded.getDone),
    );
    const element = mount();
    part(element, "trigger").click();
    await settled(element);
    part(element, "regenerate").click();
    expect(element.state).toBe("generating");
    expect(part(element, "regenerate").hidden).toBe(true);
    part(element, "regenerate").click();
    await settled(element);
    expect(posts()).toEqual([{ subject: "42", regenerate: true }]);
    expect(part(element, "body").textContent).toBe("Event 42 was regenerated again.");
  });

  it("sends no tools, messages or context in any body", async () => {
    serve((_url, init) =>
      init.method === "POST" ? reply(recorded.postStream) : reply(recorded.get404),
    );
    const element = mount();
    part(element, "trigger").click();
    await settled(element);
    part(element, "regenerate").click();
    await settled(element);
    expect(posts().length).toBe(2);
    for (const body of posts()) {
      expect(Object.keys(body as object).sort()).not.toContain("tools");
      expect(["regenerate", "subject"]).toEqual(
        expect.arrayContaining(Object.keys(body as object)),
      );
    }
    for (const call of calls()) {
      expect(call.url).not.toContain("version");
    }
  });

  it("reloads the open answer on a version change, and not for the value it already has", async () => {
    serve(() => reply(recorded.getDone));
    const element = mount();
    part(element, "trigger").click();
    await settled(element);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    element.setAttribute("version", "v2");
    expect(element.state).toBe("loading");
    expect(element.open).toBe(true);
    expect(part(element, "body").textContent).toBe("");
    await settled(element);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    element.setAttribute("version", "v2");
    expect(element.state).toBe("done");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("never draws a stream that finishes after a discard", async () => {
    let release: (response: Response) => void = () => undefined;
    serve((_url, init) =>
      init.method === "POST"
        ? new Promise<Response>((resolve) => {
            release = resolve;
          })
        : reply(recorded.get404),
    );
    const element = mount();
    part(element, "trigger").click();
    await vi.waitFor(() => expect(posts().length).toBe(1));
    const signal = fetchMock.mock.calls[1]?.[1].signal as AbortSignal;
    element.setAttribute("subject", "43");
    expect(signal.aborted).toBe(true);
    release(reply(recorded.postStream));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(element.state).toBe("empty");
    expect(posts()).toHaveLength(1);
    expect(part(element, "body").textContent).toBe("");
  });

  it("never draws a stored answer that arrives after a discard", async () => {
    const releases: ((response: Response) => void)[] = [];
    serve(
      () =>
        new Promise<Response>((resolve) => {
          releases.push(resolve);
        }),
    );
    const element = mount();
    part(element, "trigger").click();
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    element.setAttribute("skill", "other");
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    releases[0]?.(reply(recorded.getRunning));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(element.state).toBe("loading");
    releases[1]?.(reply(recorded.getDone));
    await settled(element);
    expect(element.state).toBe("done");
  });

  it("never POSTs for a 404 that arrives after a discard", async () => {
    const releases: ((response: Response) => void)[] = [];
    serve(
      () =>
        new Promise<Response>((resolve) => {
          releases.push(resolve);
        }),
    );
    const element = mount();
    part(element, "trigger").click();
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    element.setAttribute("src", "/elsewhere/");
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    releases[0]?.(reply(recorded.get404));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(posts()).toEqual([]);
    expect(element.state).toBe("loading");
  });

  it("sends the host's headers and cookie policy, the request's own winning", async () => {
    serve((_url, init) =>
      init.method === "POST" ? reply(recorded.postStream) : reply(recorded.get404),
    );
    const element = mount();
    element.headers = { Authorization: "Bearer static", Accept: "x/ignored" };
    element.getHeaders = async () => ({ "X-CSRFToken": "csrf-1" });
    element.credentials = "include";
    part(element, "trigger").click();
    await settled(element);
    const [get, post] = calls();
    expect(post?.headers.get("X-CSRFToken")).toBe("csrf-1");
    expect(post?.headers.get("Authorization")).toBe("Bearer static");
    expect(post?.headers.get("Content-Type")).toBe("application/json");
    expect(get?.headers.get("Accept")).toBe("application/json");
    expect(fetchMock.mock.calls[1]?.[1].credentials).toBe("include");
  });

  it("warns once when the headers go to a foreign origin", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    serve(() => reply(recorded.getDone));
    const element = mount({ src: "https://answers.example.com/answers" });
    element.headers = { Authorization: "Bearer static" };
    part(element, "trigger").click();
    await settled(element);
    expect(calls()[0]?.url).toBe(
      "https://answers.example.com/answers/answers/explain-event/?subject=42",
    );
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });

  it("fails on a refusal, and asks again on the next open", async () => {
    serve(
      () => new Response("{}", { status: 500, headers: { "Content-Type": "application/json" } }),
    );
    const element = mount();
    const trigger = part(element, "trigger");
    trigger.click();
    await settled(element);
    expect(element.state).toBe("failed");
    expect(part(element, "status").textContent).toBe("Could not load the answer.");
    expect(part(element, "panel").dataset["state"]).toBe("failed");
    expect(part(element, "regenerate").hidden).toBe(true);
    trigger.click();
    expect(element.open).toBe(false);
    trigger.click();
    expect(element.state).toBe("loading");
    await settled(element);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("shows the failure, not half an answer, when the stream is cut", async () => {
    let gets = 0;
    serve((_url, init) => {
      if (init.method === "POST") {
        return cutStream(5);
      }
      gets += 1;
      return gets === 1 ? reply(recorded.get404) : new Promise<Response>(() => undefined);
    });
    const element = mount();
    const trigger = part(element, "trigger");
    trigger.click();
    await settled(element);
    expect(element.state).toBe("failed");
    expect(part(element, "body").textContent).toBe("");
    expect(part(element, "status").textContent).toBe("Could not load the answer.");
    trigger.click();
    trigger.click();
    expect(element.state).toBe("loading");
    expect(part(element, "body").textContent).toBe("");
  });

  it("shows the failure, not half an answer, on a RUN_ERROR mid-stream", async () => {
    serve((_url, init) =>
      init.method === "POST" ? cutStream(5, RUN_ERROR_FRAME) : reply(recorded.get404),
    );
    const element = mount();
    part(element, "trigger").click();
    await settled(element);
    expect(element.state).toBe("failed");
    expect(part(element, "body").textContent).toBe("");
  });

  it("leaves no half answer behind a failed Regenerate when the server kept no answer", async () => {
    let gets = 0;
    serve((_url, init) => {
      if (init.method === "POST") {
        return cutStream(5);
      }
      gets += 1;
      return reply(gets === 1 ? recorded.getDone : recorded.get404);
    });
    const element = mount();
    part(element, "trigger").click();
    await settled(element);
    expect(part(element, "body").textContent).toContain("was created by the importer.");
    part(element, "regenerate").click();
    await vi.waitFor(() => expect(element.state).toBe("failed"));
    expect(part(element, "body").textContent).toBe("");
    expect(part(element, "regenerate").hidden).toBe(true);
  });

  it("sends nothing when a failed answer's panel is closed", async () => {
    serve(
      () => new Response("{}", { status: 500, headers: { "Content-Type": "application/json" } }),
    );
    const element = mount();
    const trigger = part(element, "trigger");
    trigger.click();
    await settled(element);
    trigger.click();
    expect(element.open).toBe(false);
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(element.state).toBe("failed");
  });

  it("keeps the answer when an attribute is set to the value it already has", async () => {
    serve(() => reply(recorded.getDone));
    const element = mount();
    part(element, "trigger").click();
    await settled(element);
    element.setAttribute("version", "v1");
    element.setAttribute("subject", "42");
    expect(element.state).toBe("done");
    expect(element.open).toBe(true);
    expect(part(element, "body").textContent).toContain("was created by the importer.");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("keeps a closed panel's answer for the next open", async () => {
    serve(() => reply(recorded.getDone));
    const element = mount();
    const trigger = part(element, "trigger");
    trigger.click();
    await settled(element);
    trigger.click();
    trigger.click();
    expect(element.open).toBe(true);
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("fails on a JSON answer that names neither an answer nor a run", async () => {
    serve(
      () => new Response("{}", { status: 200, headers: { "Content-Type": "application/json" } }),
    );
    const element = mount();
    part(element, "trigger").click();
    await settled(element);
    expect(element.state).toBe("failed");
  });

  it("fails when a POST cannot be sent, and when its stream breaks", async () => {
    serve((_url, init) => {
      if (init.method === "POST") {
        throw new TypeError("offline");
      }
      return reply(recorded.get404);
    });
    const element = mount();
    part(element, "trigger").click();
    await settled(element);
    expect(element.state).toBe("failed");
    serve((url, init) =>
      init.method === "POST"
        ? reply(recorded.post409)
        : url === EVENTS
          ? new Response("not json\n\n", { headers: { "Content-Type": "text/event-stream" } })
          : reply(recorded.get404),
    );
    element.setAttribute("subject", "42b");
    await vi.waitFor(() => expect(element.state).toBe("empty"));
    part(element, "generate").click();
    await settled(element);
    expect(element.state).toBe("failed");
  });

  it("fails on a POST answer with no content type", async () => {
    serve((_url, init) =>
      init.method === "POST" ? new Response(null, { status: 204 }) : reply(recorded.get404),
    );
    const element = mount();
    part(element, "trigger").click();
    await settled(element);
    expect(element.state).toBe("failed");
  });

  it("never marks a failure that arrives after a discard", async () => {
    let refuse: (error: Error) => void = () => undefined;
    serve((_url, init) =>
      init.method === "POST"
        ? new Promise<Response>((_resolve, reject) => {
            refuse = reject;
          })
        : reply(recorded.get404),
    );
    const element = mount();
    part(element, "trigger").click();
    await vi.waitFor(() => expect(posts().length).toBe(1));
    element.setAttribute("version", "v2");
    refuse(new TypeError("offline"));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(element.state).toBe("empty");
  });

  it("reads a missing attribute as empty", async () => {
    serve(
      () => new Response("{}", { status: 400, headers: { "Content-Type": "application/json" } }),
    );
    defineAnswer();
    const element = document.createElement(ANSWER_TAG) as AgUiAnswer;
    document.body.append(element);
    part(element, "trigger").click();
    await settled(element);
    expect(calls()[0]?.url).toBe("/answers//?subject=");
    expect(posts()).toEqual([]);
  });

  it("merges a host's strings over the English default", () => {
    const element = mount();
    element.strings = { open: "Why?", regenerate: "Again" };
    expect(element.strings.loading).toBe("Loading the answer...");
    expect(part(element, "trigger").textContent).toBe("Why?");
    expect(part(element, "regenerate").textContent).toBe("Again");
  });
});

describe("defineAnswer", () => {
  it("is idempotent, and refuses a tag another class holds", () => {
    defineAnswer();
    defineAnswer();
    expect(customElements.get(ANSWER_TAG)).toBe(AgUiAnswer);
  });
});
