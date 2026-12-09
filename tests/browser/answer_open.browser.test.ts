import { afterEach, describe, expect, it, vi } from "vitest";
import { type AgUiAnswer, ANSWER_TAG, defineAnswer } from "../../src/answer.js";
import recorded from "../fixtures/answers.json";

/**
 * The open attribute in a real engine's upgrade order: markup with open
 * written before src must still GET the right URL once, before and after
 * the element is defined. Also where the empty state's control lays out.
 */

const MARKUP =
  '<ag-ui-answer open src="/answers/" skill="explain-event" subject="42"></ag-ui-answer>';
const URL_42 = "/answers/answers/explain-event/?subject=42";

function serve(captured: { status: number; content_type: string; body: string }) {
  const fetchMock = vi.fn(
    async (_url: string, _init: RequestInit) =>
      new Response(captured.body, {
        status: captured.status,
        headers: { "Content-Type": captured.content_type },
      }),
  );
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function requests(fetchMock: ReturnType<typeof serve>): string[] {
  return fetchMock.mock.calls.map(([url, init]) => `${String(init.method)} ${url}`);
}

function part(element: AgUiAnswer, name: string): HTMLElement {
  return element.shadowRoot?.querySelector(`[part="${name}"]`) as HTMLElement;
}

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

describe("<ag-ui-answer open> in a browser", () => {
  it("GETs once when markup parsed before the definition is upgraded", async () => {
    expect(customElements.get(ANSWER_TAG)).toBeUndefined();
    const fetchMock = serve(recorded.get404);
    document.body.innerHTML = MARKUP;
    defineAnswer();
    const element = document.querySelector(ANSWER_TAG) as AgUiAnswer;
    await vi.waitFor(() => expect(element.state).toBe("empty"));
    expect(element.open).toBe(true);
    expect(part(element, "panel").hidden).toBe(false);
    expect(requests(fetchMock)).toEqual([`GET ${URL_42}`]);
  });

  it("GETs once when markup is parsed after the definition", async () => {
    defineAnswer();
    const fetchMock = serve(recorded.getDone);
    document.body.insertAdjacentHTML("beforeend", MARKUP);
    const element = document.querySelector(ANSWER_TAG) as AgUiAnswer;
    await vi.waitFor(() => expect(element.state).toBe("done"));
    expect(requests(fetchMock)).toEqual([`GET ${URL_42}`]);
  });

  it("GETs once when created with open set before src", async () => {
    defineAnswer();
    const fetchMock = serve(recorded.get404);
    const element = document.createElement(ANSWER_TAG) as AgUiAnswer;
    element.open = true;
    element.setAttribute("src", "/answers/");
    element.setAttribute("skill", "explain-event");
    element.setAttribute("subject", "42");
    document.body.append(element);
    await vi.waitFor(() => expect(element.state).toBe("empty"));
    expect(requests(fetchMock)).toEqual([`GET ${URL_42}`]);
  });

  it("lays the empty state's control inside the panel at a narrow width, and hides it after", async () => {
    defineAnswer();
    serve(recorded.get404);
    document.body.innerHTML = `<div style="width: 180px">${MARKUP}</div>`;
    const element = document.querySelector(ANSWER_TAG) as AgUiAnswer;
    await vi.waitFor(() => expect(element.state).toBe("empty"));
    const panel = part(element, "panel").getBoundingClientRect();
    const generate = part(element, "generate");
    const box = generate.getBoundingClientRect();
    expect(getComputedStyle(generate).display).toBe("inline-block");
    expect(box.height).toBeGreaterThan(0);
    expect(box.left).toBeGreaterThanOrEqual(panel.left);
    expect(box.right).toBeLessThanOrEqual(panel.right);
    expect(box.bottom).toBeLessThanOrEqual(panel.bottom);
    expect(box.top).toBeGreaterThanOrEqual(part(element, "status").getBoundingClientRect().bottom);

    serve(recorded.postCurrent);
    generate.click();
    await vi.waitFor(() => expect(element.state).toBe("done"));
    expect(getComputedStyle(generate).display).toBe("none");
    expect(generate.getBoundingClientRect().height).toBe(0);
  });
});
