import { afterEach, describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { type AgUiAnswer, ANSWER_TAG, defineAnswer } from "../../src/answer.js";
import recorded from "../fixtures/answers.json";

/**
 * The answer in a real engine, where DOMPurify sanitises: a stored answer's
 * markdown is drawn as HTML, and markup the model wrote never runs. Also the
 * keyboard, which a native button turns into a click only in a browser.
 */

const MARKUP =
  '**bold** <img src=x onerror="window.__answerXss = true"><script>window.__answerXss = true</script>';

function stored(text: string): Response {
  const body = { ...JSON.parse(recorded.getDone.body), text };
  return new Response(JSON.stringify(body), {
    status: recorded.getDone.status,
    headers: { "Content-Type": recorded.getDone.content_type },
  });
}

function mount(): AgUiAnswer {
  defineAnswer();
  const element = document.createElement(ANSWER_TAG) as AgUiAnswer;
  element.setAttribute("src", "/answers/");
  element.setAttribute("skill", "explain-event");
  element.setAttribute("subject", "42");
  document.body.append(element);
  return element;
}

function part(element: AgUiAnswer, name: string): HTMLElement {
  return element.shadowRoot?.querySelector(`[part="${name}"]`) as HTMLElement;
}

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

describe("<ag-ui-answer> in a browser", () => {
  it("draws the recorded answer as sanitised markdown", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => stored(JSON.parse(recorded.getDone.body).text)),
    );
    const element = mount();
    part(element, "trigger").click();
    await vi.waitFor(() => expect(element.state).toBe("done"));
    expect(part(element, "body").innerHTML).toBe(
      "<p><strong>Event 42</strong> was <em>created</em> by the importer.</p>",
    );
  });

  it("strips script and event handlers from an answer", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => stored(MARKUP)),
    );
    const element = mount();
    part(element, "trigger").click();
    await vi.waitFor(() => expect(element.state).toBe("done"));
    const body = part(element, "body");
    expect(body.querySelector("script")).toBeNull();
    expect(body.querySelector("img")).toBeNull();
    expect(body.innerHTML).not.toContain("onerror");
    expect(body.querySelector("strong")?.textContent).toBe("bold");
    expect((window as { __answerXss?: boolean }).__answerXss).toBeUndefined();
  });

  it("opens on Enter and on Space, and sends nothing on hover", async () => {
    const fetchMock = vi.fn(async () => stored("answered"));
    vi.stubGlobal("fetch", fetchMock);
    const element = mount();
    const trigger = part(element, "trigger");
    await userEvent.hover(trigger);
    expect(fetchMock).not.toHaveBeenCalled();
    trigger.focus();
    await userEvent.keyboard("{Enter}");
    expect(element.open).toBe(true);
    await vi.waitFor(() => expect(element.state).toBe("done"));
    await userEvent.keyboard(" ");
    expect(element.open).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("hides the panel until it is opened", () => {
    const element = mount();
    expect(getComputedStyle(part(element, "panel")).display).toBe("none");
    expect(getComputedStyle(part(element, "trigger")).display).not.toBe("none");
  });
});
