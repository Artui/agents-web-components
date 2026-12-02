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

function mountWith(inner: string): AgUiAnswer {
  const element = mount();
  element.innerHTML = inner;
  return element;
}

function label(element: AgUiAnswer): HTMLElement {
  return element.shadowRoot?.querySelector(".label") as HTMLElement;
}

async function settle(): Promise<void> {
  await new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)));
}

function part(element: AgUiAnswer, name: string): HTMLElement {
  return element.shadowRoot?.querySelector(`[part="${name}"]`) as HTMLElement;
}

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

describe("<ag-ui-answer> in a browser", () => {
  it("takes a refused Regenerate off the page, and keeps an allowed one on it", async () => {
    for (const [captured, display] of [
      [recorded.sharedGetDone, "none"],
      [recorded.getDone, "inline-block"],
    ] as const) {
      vi.stubGlobal(
        "fetch",
        vi.fn(
          async () =>
            new Response(captured.body, {
              status: captured.status,
              headers: { "Content-Type": captured.content_type },
            }),
        ),
      );
      const element = mount();
      part(element, "trigger").click();
      await vi.waitFor(() => expect(element.state).toBe("done"));
      const regenerate = part(element, "regenerate");
      expect(getComputedStyle(regenerate).display).toBe(display);
      expect(regenerate.getBoundingClientRect().height > 0).toBe(display !== "none");
      element.remove();
    }
  });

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

  it("shows the default label when the markup is written over two lines with no label", async () => {
    const element = mountWith("\n");
    await settle();
    expect(label(element).hidden).toBe(false);
    expect(label(element).textContent).toBe("Explain");
    expect(label(element).getBoundingClientRect().width).toBeGreaterThan(20);
    expect(part(element, "trigger").getBoundingClientRect().width).toBeGreaterThan(40);
  });

  it("shows the default label with no children at all", async () => {
    const element = mount();
    await settle();
    expect(label(element).getBoundingClientRect().width).toBeGreaterThan(20);
  });

  it("replaces the default label with a slotted text label", async () => {
    const element = mountWith("  Why?  ");
    await settle();
    expect(label(element).hidden).toBe(true);
    expect(getComputedStyle(label(element)).display).toBe("none");
    expect(label(element).getBoundingClientRect().width).toBe(0);
    expect(part(element, "trigger").getBoundingClientRect().width).toBeGreaterThan(30);
  });

  it("replaces the default label with a slotted element label", async () => {
    const element = mountWith("<em>Why?</em>");
    await settle();
    expect(label(element).hidden).toBe(true);
    expect(getComputedStyle(label(element)).display).toBe("none");
  });

  it("brings the default label back when the slotted label is removed", async () => {
    const element = mountWith("<em>Why?</em>");
    await settle();
    expect(label(element).hidden).toBe(true);
    element.replaceChildren();
    await settle();
    expect(label(element).hidden).toBe(false);
    expect(label(element).getBoundingClientRect().width).toBeGreaterThan(20);
    element.textContent = "Why?";
    await settle();
    expect(label(element).hidden).toBe(true);
    element.textContent = "\n  ";
    await settle();
    expect(label(element).hidden).toBe(false);
  });

  it("keeps the label drawn from strings.open", async () => {
    const element = mountWith("\n");
    element.strings = { open: "Tell me more" };
    await settle();
    expect(label(element).textContent).toBe("Tell me more");
    expect(label(element).getBoundingClientRect().width).toBeGreaterThan(20);
  });
});
