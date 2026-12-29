import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AgUiAnswer } from "../src/answer/ag_ui_answer.js";
import { defineAnswer } from "../src/answer/define_answer.js";
import { ANSWER_TAG } from "../src/constants.js";
import type { FooterMessage } from "../src/core/footer_message.js";
import recorded from "./fixtures/answers.json";

interface Recorded {
  readonly status: number;
  readonly content_type: string;
  readonly body: string;
}

const STORED = JSON.parse(recorded.getDone.body) as { text: string; message_id: string };
const NOTE = "Answered from your records";

function reply(captured: Recorded): Response {
  return new Response(captured.body, {
    status: captured.status,
    headers: { "Content-Type": captured.content_type },
  });
}

function serve(route: (url: string, init: RequestInit) => Response): void {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init: RequestInit) => route(url, init)),
  );
}

function storedAnswer(): void {
  serve(() => reply(recorded.getDone));
}

function hold(method: string, held: Recorded, rest: Recorded): { release: () => void } {
  let release = (): void => undefined;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, init: RequestInit) => {
      if (init.method !== method) {
        return reply(rest);
      }
      await gate;
      return reply(held);
    }),
  );
  return { release };
}

const AVATAR = '<span slot="assistant-avatar">A</span>';

function mount(attributes: Record<string, string> = {}, inner = ""): AgUiAnswer {
  defineAnswer();
  const element = document.createElement(ANSWER_TAG) as AgUiAnswer;
  const all = { src: "/answers/", skill: "explain-event", subject: "42" };
  for (const [name, value] of Object.entries({ ...all, ...attributes })) {
    element.setAttribute(name, value);
  }
  element.innerHTML = inner;
  document.body.append(element);
  return element;
}

function shadow(element: AgUiAnswer, selector: string): HTMLElement | null {
  return element.shadowRoot?.querySelector(selector) as HTMLElement | null;
}

function part(element: AgUiAnswer, name: string): HTMLElement | null {
  return shadow(element, `[part~="${name}"]`);
}

async function opened(element: AgUiAnswer, state = "done"): Promise<void> {
  element.open = true;
  await vi.waitFor(() => expect(element.state).toBe(state));
}

function marker(text: string): HTMLElement {
  const node = document.createElement("em");
  node.className = "host-footer";
  node.textContent = text;
  return node;
}

beforeEach(() => {
  document.body.replaceChildren();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("<ag-ui-answer> subtitle slot", () => {
  it("draws a slotted subtitle at the top of the panel", async () => {
    storedAnswer();
    const element = mount({}, '<span slot="subtitle">Answers about this account</span>');
    await opened(element);
    const subtitle = part(element, "subtitle") as HTMLElement;
    expect(subtitle.hidden).toBe(false);
    expect(subtitle.querySelector("slot")?.name).toBe("subtitle");
    expect(part(element, "panel")?.firstElementChild).toBe(subtitle);
  });

  it("hides the subtitle box without one, and keeps the trigger's label", async () => {
    storedAnswer();
    const element = mount();
    await opened(element);
    expect(part(element, "subtitle")?.hidden).toBe(true);
    expect(shadow(element, ".label")?.hidden).toBe(false);
  });

  it("does not take the subtitle as the trigger's label", () => {
    const element = mount({}, '<span slot="subtitle">Scoped</span>');
    expect(shadow(element, ".label")?.hidden).toBe(false);
  });
});

describe("<ag-ui-answer> data-answer-note", () => {
  it("draws the attribute's text under a finished answer, after Regenerate", async () => {
    storedAnswer();
    const element = mount({ "data-answer-note": ` ${NOTE} ` });
    await opened(element);
    const note = part(element, "answer-note") as HTMLElement;
    expect(note.textContent).toBe(NOTE);
    const footer = part(element, "message-footer") as HTMLElement;
    expect(footer.contains(note)).toBe(true);
    expect(part(element, "regenerate")?.nextElementSibling).toBe(footer);
  });

  it("takes a non-empty strings.answerNote over the attribute's text", async () => {
    storedAnswer();
    const element = mount({ "data-answer-note": NOTE });
    element.strings = { answerNote: "Beantwortet aus Ihren Daten" };
    await opened(element);
    expect(part(element, "answer-note")?.textContent).toBe("Beantwortet aus Ihren Daten");
    expect(element.strings.answerNote).toBe("Beantwortet aus Ihren Daten");
  });

  it("draws no note without the attribute, even with strings.answerNote", async () => {
    storedAnswer();
    const element = mount();
    element.strings = { answerNote: "ignored" };
    await opened(element);
    expect(part(element, "answer-note")).toBeNull();
    expect(part(element, "message-footer")).toBeNull();
  });

  it("draws no note for a blank attribute", async () => {
    storedAnswer();
    const element = mount({ "data-answer-note": "  " });
    await opened(element);
    expect(part(element, "message-footer")).toBeNull();
  });

  it("draws no note while loading, on a failure, or with no stored answer", async () => {
    serve(() => new Response("down", { status: 500 }));
    const failed = mount({ "data-answer-note": NOTE });
    await opened(failed, "failed");
    expect(part(failed, "message-footer")).toBeNull();
    serve(() => reply(recorded.get404));
    const empty = mount({ "data-answer-note": NOTE });
    await opened(empty, "empty");
    expect(part(empty, "message-footer")).toBeNull();
  });

  it("takes the note away when a new answer is asked for", async () => {
    let release: (() => void) | null = null;
    storedAnswer();
    const element = mount({ "data-answer-note": NOTE });
    await opened(element);
    vi.stubGlobal(
      "fetch",
      vi.fn(
        () =>
          new Promise<Response>((resolve) => {
            release = () => resolve(reply(recorded.postCurrent));
          }),
      ),
    );
    element.generate();
    expect(element.state).toBe("generating");
    expect(part(element, "message-footer")).toBeNull();
    await vi.waitFor(() => expect(release).not.toBeNull());
    (release as unknown as () => void)();
    await vi.waitFor(() => expect(element.state).toBe("done"));
    expect(part(element, "answer-note")?.textContent).toBe(NOTE);
  });
});

describe("<ag-ui-answer> renderMessageFooter", () => {
  it("draws the hook's node for a stored answer, as restored, with its id and text", async () => {
    storedAnswer();
    const element = mount({ "data-answer-note": NOTE });
    const seen: FooterMessage[] = [];
    element.renderMessageFooter = (message) => {
      seen.push(message);
      return marker(`about ${message.id}`);
    };
    await opened(element);
    expect(seen).toEqual([
      { id: STORED.message_id, content: STORED.text, metadata: undefined, restored: true },
    ]);
    const footer = part(element, "message-footer") as HTMLElement;
    expect([...footer.children].map((child) => child.className)).toEqual([
      "answer-note",
      "host-footer",
    ]);
  });

  it("names a streamed answer's message as a later GET does, and marks it not restored", async () => {
    serve((_url, init) =>
      init.method === "POST" ? reply(recorded.postStream) : reply(recorded.get404),
    );
    const element = mount();
    const seen: FooterMessage[] = [];
    element.renderMessageFooter = (message) => {
      seen.push(message);
      return null;
    };
    part(element, "trigger")?.click();
    await vi.waitFor(() => expect(element.state).toBe("done"));
    expect(seen).toHaveLength(1);
    expect(seen[0]?.restored).toBe(false);
    expect(seen[0]?.id).toBe(STORED.message_id);
    expect(seen[0]?.content).toContain("Event 42");
    expect(part(element, "message-footer")).toBeNull();
    element.remove();
    document.body.append(element);
    expect(seen.map((message) => [message.id, message.restored])).toEqual([
      [STORED.message_id, false],
      [STORED.message_id, true],
    ]);
  });

  it("gives the hook no id for a run that wrote no message", async () => {
    const frames = '{"type":"RUN_STARTED"}\n\ndata: {"type":"RUN_FINISHED"}';
    const silent = { status: 200, content_type: "text/event-stream", body: `data: ${frames}\n\n` };
    serve((_url, init) => reply(init.method === "POST" ? silent : recorded.get404));
    const element = mount();
    const seen: FooterMessage[] = [];
    element.renderMessageFooter = (message) => {
      seen.push(message);
      return null;
    };
    part(element, "trigger")?.click();
    await vi.waitFor(() => expect(element.state).toBe("done"));
    expect(seen).toEqual([{ id: undefined, content: "", metadata: undefined, restored: false }]);
    expect(element.messageId).toBeNull();
  });

  it("logs a throwing hook and still draws the answer and its note", async () => {
    storedAnswer();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const element = mount({ "data-answer-note": NOTE });
    element.renderMessageFooter = () => {
      throw new Error("host bug");
    };
    await opened(element);
    expect(part(element, "body")?.textContent).toContain("Event 42");
    expect(part(element, "answer-note")?.textContent).toBe(NOTE);
    expect(warn).toHaveBeenCalledWith(
      "ag-ui-answer: render failed for message footer",
      expect.any(Error),
    );
  });

  it("disposes the footer node once when the subject changes", async () => {
    storedAnswer();
    const element = mount();
    const drawn = marker("one");
    element.renderMessageFooter = () => drawn;
    const disposed: Node[] = [];
    element.disposeMessageFooter = (node) => disposed.push(node);
    await opened(element);
    element.setAttribute("subject", "43");
    expect(disposed).toEqual([drawn]);
    await vi.waitFor(() => expect(element.state).toBe("done"));
    element.removeAttribute("open");
    element.setAttribute("subject", "44");
    expect(disposed).toHaveLength(2);
  });

  it("disposes the old footer when a regenerate begins", async () => {
    serve((_url, init) =>
      init.method === "POST" ? reply(recorded.postCurrent) : reply(recorded.getDone),
    );
    const element = mount();
    const nodes = [marker("first"), marker("second")];
    let next = 0;
    element.renderMessageFooter = () => nodes[next++] ?? null;
    const disposed: Node[] = [];
    element.disposeMessageFooter = (node) => disposed.push(node);
    await opened(element);
    element.generate();
    expect(disposed).toEqual([nodes[0]]);
    await vi.waitFor(() => expect(element.state).toBe("done"));
    expect(part(element, "message-footer")?.contains(nodes[1] as Node)).toBe(true);
  });

  it("disposes on disconnect and draws the footer again on reconnect", async () => {
    storedAnswer();
    const element = mount();
    const seen: FooterMessage[] = [];
    element.renderMessageFooter = (message) => {
      seen.push(message);
      return marker(String(seen.length));
    };
    const disposed: Node[] = [];
    element.disposeMessageFooter = (node) => disposed.push(node);
    await opened(element);
    element.remove();
    expect(disposed).toHaveLength(1);
    expect(part(element, "message-footer")).toBeNull();
    document.body.append(element);
    expect(seen).toHaveLength(2);
    expect(seen[1]?.restored).toBe(true);
    expect(part(element, "message-footer")?.textContent).toBe("2");
  });

  it("draws no footer for an answer that arrives while detached, and one on reconnect", async () => {
    const gate = hold("GET", recorded.getDone, recorded.getDone);
    const element = mount();
    const seen: FooterMessage[] = [];
    element.renderMessageFooter = (message) => {
      seen.push(message);
      return marker(String(seen.length));
    };
    const disposed: Node[] = [];
    element.disposeMessageFooter = (node) => disposed.push(node);
    element.open = true;
    element.remove();
    gate.release();
    await vi.waitFor(() => expect(element.state).toBe("done"));
    expect(seen).toHaveLength(0);
    expect(part(element, "message-footer")).toBeNull();
    document.body.append(element);
    expect(seen).toHaveLength(1);
    expect(seen[0]?.restored).toBe(true);
    expect(seen[0]?.content).toBe(STORED.text);
    expect(part(element, "message-footer")?.textContent).toBe("1");
    expect(disposed).toHaveLength(0);
    element.remove();
    expect(disposed).toHaveLength(1);
    expect(seen).toHaveLength(1);
  });

  it("disposes the footer drawn on reconnect when the answer is replaced", async () => {
    const gate = hold("GET", recorded.getDone, recorded.getDone);
    const element = mount({ "data-answer-note": NOTE });
    const drawn = [marker("one"), marker("two")];
    let next = 0;
    element.renderMessageFooter = () => drawn[next++] ?? null;
    const disposed: Node[] = [];
    element.disposeMessageFooter = (node) => disposed.push(node);
    element.open = true;
    element.remove();
    gate.release();
    await vi.waitFor(() => expect(element.state).toBe("done"));
    document.body.append(element);
    element.setAttribute("subject", "43");
    expect(disposed).toEqual([drawn[0]]);
    expect(element.shadowRoot?.querySelectorAll('[part~="message-footer"]')).toHaveLength(0);
  });

  it("draws no footer on reconnect after a regenerate failed with no answer kept", async () => {
    let gets = 0;
    serve((_url, init) => {
      if (init.method === "POST") {
        return new Response("down", { status: 500 });
      }
      gets += 1;
      return reply(gets === 1 ? recorded.getDone : recorded.get404);
    });
    const element = mount({ "data-answer-note": NOTE });
    const render = vi.fn(() => marker("x"));
    element.renderMessageFooter = render;
    await opened(element);
    expect(render).toHaveBeenCalledTimes(1);
    element.generate();
    await vi.waitFor(() => expect(element.state).toBe("failed"));
    element.remove();
    document.body.append(element);
    expect(render).toHaveBeenCalledTimes(1);
    expect(part(element, "message-footer")).toBeNull();
    expect(part(element, "answer-note")).toBeNull();
  });

  it("logs a throwing dispose and still clears the footer", async () => {
    storedAnswer();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const element = mount();
    element.renderMessageFooter = () => marker("x");
    element.disposeMessageFooter = () => {
      throw new Error("host bug");
    };
    await opened(element);
    element.setAttribute("subject", "43");
    expect(warn).toHaveBeenCalledWith(
      "ag-ui-answer: dispose failed for message footer",
      expect.any(Error),
    );
    expect(part(element, "message-footer")).toBeNull();
  });

  it("draws nothing and disposes nothing without a hook", async () => {
    storedAnswer();
    const element = mount();
    const dispose = vi.fn();
    element.disposeMessageFooter = dispose;
    await opened(element);
    element.setAttribute("subject", "43");
    expect(dispose).not.toHaveBeenCalled();
    expect(element.renderMessageFooter).toBeNull();
  });
});

describe("<ag-ui-answer> assistant-avatar slot", () => {
  it("stands a copy of the host's avatar before the answer", async () => {
    storedAnswer();
    const element = mount(
      {},
      '<img slot="assistant-avatar" id="bot" alt="" src="data:image/gif;base64,R0lGODlhAQABAAAAACw=">',
    );
    await opened(element);
    const avatar = part(element, "avatar-assistant") as HTMLElement;
    expect(avatar.getAttribute("part")).toBe("avatar avatar-assistant");
    expect(avatar.getAttribute("aria-hidden")).toBe("true");
    expect(avatar.nextElementSibling).toBe(part(element, "body"));
    const copy = avatar.firstElementChild as HTMLElement;
    expect(copy.tagName).toBe("IMG");
    expect(copy.hasAttribute("slot")).toBe(false);
    expect(copy.hasAttribute("id")).toBe(false);
    expect(element.querySelector("#bot")?.getAttribute("slot")).toBe("assistant-avatar");
    expect(shadow(element, ".answer-row")?.hasAttribute("data-avatar")).toBe(true);
  });

  it("shows the avatar while a regenerate is written, and after", async () => {
    const gate = hold("POST", recorded.postCurrent, recorded.getDone);
    const element = mount({}, AVATAR);
    await opened(element);
    element.generate();
    expect(element.state).toBe("generating");
    expect(part(element, "avatar-assistant")?.textContent).toBe("A");
    expect(shadow(element, ".answer-row")?.hasAttribute("data-avatar")).toBe(true);
    gate.release();
    await vi.waitFor(() => expect(element.state).toBe("done"));
    expect(part(element, "avatar-assistant")?.textContent).toBe("A");
  });

  it("shows the avatar on reconnect for an answer that arrived while detached", async () => {
    const gate = hold("GET", recorded.getDone, recorded.getDone);
    const element = mount({}, AVATAR);
    element.open = true;
    element.remove();
    gate.release();
    await vi.waitFor(() => expect(element.state).toBe("done"));
    expect(part(element, "avatar")).toBeNull();
    document.body.append(element);
    expect(part(element, "avatar-assistant")?.textContent).toBe("A");
    expect(shadow(element, ".answer-row")?.hasAttribute("data-avatar")).toBe(true);
  });

  it("shows no avatar before an answer, or after a failure", async () => {
    serve(() => new Response("down", { status: 500 }));
    const element = mount({}, '<span slot="assistant-avatar">A</span>');
    expect(part(element, "avatar")).toBeNull();
    await opened(element, "failed");
    expect(part(element, "avatar")).toBeNull();
    expect(shadow(element, ".answer-row")?.hasAttribute("data-avatar")).toBe(false);
  });

  it("adds nothing without an avatar, and never draws user-avatar", async () => {
    storedAnswer();
    const element = mount({}, '<span slot="user-avatar">U</span>');
    await opened(element);
    expect(part(element, "avatar")).toBeNull();
    expect(shadow(element, ".answer-row")?.hasAttribute("data-avatar")).toBe(false);
    expect(part(element, "body")?.parentElement?.className).toBe("answer-row");
  });
});
