import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AgUiAnswer } from "../src/answer/ag_ui_answer.js";
import { defineAnswer } from "../src/answer/define_answer.js";
import { ANSWER_TAG } from "../src/constants.js";
import recorded from "./fixtures/answers.json";
import ended from "./fixtures/cancelled_outcome_answer.json";

interface Recorded {
  readonly status: number;
  readonly content_type: string;
  readonly body: string;
}

function reply(captured: Recorded): Response {
  return new Response(captured.body, {
    status: captured.status,
    headers: { "Content-Type": captured.content_type },
  });
}

/** A mount that answers each request with the next of its route's replies. */
function serve(routes: {
  readonly get?: Recorded[];
  readonly post?: Recorded[];
  readonly events?: Recorded[];
}): string[] {
  const calls: string[] = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    const route = url.includes("/events/") ? "events" : init.method === "POST" ? "post" : "get";
    calls.push(route);
    return reply(routes[route]?.shift() as Recorded);
  });
  return calls;
}

function mount(): { element: AgUiAnswer; heard: string[] } {
  defineAnswer();
  const element = document.createElement(ANSWER_TAG) as AgUiAnswer;
  const attributes = { src: "/answers/", skill: "explain-event", subject: "42" };
  for (const [name, value] of Object.entries(attributes)) {
    element.setAttribute(name, value);
  }
  const heard: string[] = [];
  for (const type of ["loaded", "streaming", "done", "regenerated", "stored", "error"]) {
    element.addEventListener(`ag-ui-answer-${type}`, () => heard.push(type));
  }
  document.body.append(element);
  return { element, heard };
}

function part(element: AgUiAnswer, name: string): HTMLElement | null {
  return element.shadowRoot?.querySelector(`[part~="${name}"]`) ?? null;
}

/** Long enough for every request the element would send to have left. */
function settled(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 10));
}

beforeEach(() => {
  document.body.replaceChildren();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("<ag-ui-answer> on a run that finished with a cancelled outcome", () => {
  it.each<[string, Parameters<typeof serve>[0], (element: AgUiAnswer) => void, string[]]>([
    [
      "followed from elsewhere",
      { get: [recorded.getRunning], events: [ended.cancelledFollow] },
      (element) => {
        element.open = true;
      },
      ["get", "events"],
    ],
    [
      "written by its own POST",
      { get: [ended.get404], post: [ended.cancelledStream] },
      (element) => element.generate(),
      ["post"],
    ],
  ])("fails an answer %s, with none of its text drawn", async (_name, routes, ask, asked) => {
    const calls = serve(routes);
    const { element, heard } = mount();
    ask(element);
    await vi.waitFor(() => expect(heard).toContain("error"));
    await settled();
    expect(heard).toEqual(["streaming", "error"]);
    expect(element.state).toBe("failed");
    expect(part(element, "body")?.textContent).toBe("");
    expect(part(element, "retry")?.hidden).toBe(false);
    expect(calls).toEqual(asked);
  });

  it.each<[string, Parameters<typeof serve>[0]]>([
    ["of its own", { get: [ended.getKept], post: [ended.regenerateStream] }],
    [
      "it follows after a 409",
      { get: [ended.getKept], post: [ended.post409], events: [ended.regenerateFollow] },
    ],
  ])("keeps the stored answer when a regenerate %s is cancelled", async (_name, routes) => {
    routes.get?.push(ended.getKept);
    serve(routes);
    const { element, heard } = mount();
    element.open = true;
    await vi.waitFor(() => expect(element.state).toBe("done"));
    element.generate();
    await vi.waitFor(() => expect(heard).toContain("error"));
    await settled();
    expect(heard).toEqual(["loaded", "streaming", "error"]);
    expect(element.state).toBe("failed");
    expect(part(element, "body")?.textContent).toContain("created by the importer");
    expect(part(element, "status")?.textContent).toBe("Could not regenerate the answer.");
    expect(part(element, "regenerate")?.hidden).toBe(false);
  });
});
