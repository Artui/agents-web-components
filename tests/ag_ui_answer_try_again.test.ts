import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AgUiAnswer } from "../src/answer/ag_ui_answer.js";
import { defineAnswer } from "../src/answer/define_answer.js";
import { ANSWER_TAG } from "../src/constants.js";
import recorded from "./fixtures/answers.json";

type Answer = () => Response | Promise<Response>;

/** Answered in turn, each `METHOD body` noted; one more request than there are answers fails. */
let answers: Answer[];
let sent: string[];

const failure: Answer = () => new Response("{}", { status: 500 });
const missing: Answer = () => new Response("{}", { status: 404 });
const json =
  (captured: { status: number; body: string }, change: Record<string, unknown> = {}): Answer =>
  () =>
    new Response(JSON.stringify({ ...JSON.parse(captured.body), ...change }), {
      status: captured.status,
      headers: { "Content-Type": "application/json" },
    });
const stored = json(recorded.getDone);
const written: Answer = () =>
  new Response(recorded.postStream.body, {
    headers: { "Content-Type": recorded.postStream.content_type },
  });
const WRITE = 'POST {"subject":"42"}';
const REWRITE = 'POST {"subject":"42","regenerate":true}';

function mount(attributes: Record<string, string> = {}): AgUiAnswer {
  const element = document.createElement(ANSWER_TAG) as AgUiAnswer;
  const all = { src: "/answers/", skill: "explain-event", subject: "42", ...attributes };
  for (const [name, value] of Object.entries(all)) {
    element.setAttribute(name, value);
  }
  document.body.append(element);
  return element;
}

function part(element: AgUiAnswer, name: string): HTMLElement {
  return element.shadowRoot?.querySelector(`[part="${name}"]`) as HTMLElement;
}

const controls = (element: AgUiAnswer) =>
  ["retry", "regenerate", "generate", "stop"].filter((name) => !part(element, name).hidden);

async function reaches(element: AgUiAnswer, state: string): Promise<void> {
  await vi.waitFor(() => expect(element.state).toBe(state));
}

/** An answer whose first request failed, opened by a press or from code. */
async function failed(opened: "press" | "code", ...first: Answer[]): Promise<AgUiAnswer> {
  answers = first;
  const element = mount(opened === "code" ? { open: "" } : {});
  if (opened === "press") {
    part(element, "trigger").click();
  }
  await reaches(element, "failed");
  sent = [];
  return element;
}

beforeEach(() => {
  defineAnswer();
  sent = [];
  vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
    sent.push([init.method, init.body].filter(Boolean).join(" "));
    return (answers.shift() ?? failure)();
  });
});

afterEach(() => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

describe("Try again on a failed answer", () => {
  it("is the one control there, and sends the read that failed once", async () => {
    const element = await failed("press", failure);
    expect(controls(element)).toEqual(["retry"]);
    expect(part(element, "retry").textContent).toBe("Try again");
    answers = [stored];
    part(element, "retry").click();
    expect(element.state).toBe("loading");
    expect(controls(element)).toEqual([]);
    // The button is gone, so the focus waits on the panel; a second press finds nothing to press.
    expect(element.shadowRoot?.activeElement).toBe(part(element, "panel"));
    part(element, "retry").click();
    await reaches(element, "done");
    expect(sent).toEqual(["GET"]);
    expect(controls(element)).toEqual(["regenerate"]);
  });

  it("writes the answer where a pressed open would have, once the read finds none", async () => {
    const element = await failed("press", failure);
    answers = [missing, written];
    part(element, "retry").click();
    await reaches(element, "done");
    expect(sent.slice(0, 2)).toEqual(["GET", WRITE]);
  });

  it("never writes one for an open from code, which offers to", async () => {
    const element = await failed("code", failure);
    answers = [missing];
    part(element, "retry").click();
    await reaches(element, "empty");
    expect(sent).toEqual(["GET"]);
    expect(controls(element)).toEqual(["generate"]);
  });

  it("sends the write that failed, and not the read before it", async () => {
    const element = await failed("press", missing, failure);
    part(element, "retry").click();
    expect(element.state).toBe("generating");
    await reaches(element, "failed");
    expect(sent).toEqual([WRITE]);
    answers = [written];
    part(element, "retry").click();
    await reaches(element, "done");
    expect(sent.slice(0, 2)).toEqual([WRITE, WRITE]);
  });

  it("regenerates again where a regenerate failed and the server kept nothing", async () => {
    answers = [stored, failure, missing];
    const element = mount();
    part(element, "trigger").click();
    await reaches(element, "done");
    part(element, "regenerate").click();
    await reaches(element, "failed");
    await vi.waitFor(() => expect(controls(element)).toEqual(["retry"]));
    sent = [];
    answers = [json(recorded.getDone)];
    part(element, "retry").click();
    await reaches(element, "done");
    expect(sent).toEqual([REWRITE]);
  });

  it("writes rather than regenerates once the server said this reader may not", async () => {
    const running = { status: "running", thread_id: "t", can_regenerate: false };
    answers = [stored, () => new Response(JSON.stringify(running), { status: 409 }), failure];
    const element = mount();
    part(element, "trigger").click();
    await reaches(element, "done");
    part(element, "regenerate").click();
    await reaches(element, "failed");
    await vi.waitFor(() => expect(controls(element)).toEqual(["retry"]));
    sent = [];
    answers = [stored];
    part(element, "retry").click();
    await reaches(element, "done");
    expect(sent).toEqual([WRITE]);
  });

  it("leaves it to Regenerate where the kept answer is shown", async () => {
    answers = [stored, failure, stored];
    const element = mount();
    part(element, "trigger").click();
    await reaches(element, "done");
    part(element, "regenerate").click();
    await vi.waitFor(() => expect(controls(element)).toEqual(["regenerate"]));
    expect(element.state).toBe("failed");
  });

  it("does nothing for a script's click in any other state, and is in the host's words", async () => {
    answers = [];
    const element = mount();
    element.strings = { retry: "Tentar outra vez" };
    part(element, "retry").click();
    expect([element.state, sent]).toEqual(["idle", []]);
    expect(part(element, "retry").textContent).toBe("Tentar outra vez");
  });
});

describe("what an answer shows while it works", () => {
  const spinners = (element: AgUiAnswer) =>
    part(element, "status").querySelectorAll('[part="spinner"]').length;

  it("has the spinner beside the loading line, once it is late, and beside the writing line", async () => {
    let come: (response: Response) => void = () => undefined;
    answers = [() => new Promise((resolve) => (come = resolve)), () => new Promise(() => {})];
    const element = mount();
    part(element, "trigger").click();
    expect(part(element, "status").hidden).toBe(false);
    await vi.waitFor(() =>
      expect(part(element, "status").textContent).toBe("Loading the answer..."),
    );
    expect(spinners(element)).toBe(1);
    come(await missing());
    await reaches(element, "generating");
    expect(part(element, "status").textContent).toBe("Writing the answer...");
    expect(spinners(element)).toBe(1);
    element.stop();
    expect(spinners(element)).toBe(0);
  });
});
