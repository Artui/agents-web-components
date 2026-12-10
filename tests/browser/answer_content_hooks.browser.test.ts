import { afterEach, describe, expect, it, vi } from "vitest";
import { type AgUiAnswer, ANSWER_TAG, defineAnswer } from "../../src/answer.js";
import recorded from "../fixtures/answers.json";

const AVATAR =
  '<span slot="assistant-avatar" style="display:block;width:100%;height:100%">A</span>';

function mount(inner = "", note = false): AgUiAnswer {
  vi.stubGlobal(
    "fetch",
    vi.fn(
      async () =>
        new Response(recorded.getDone.body, {
          status: recorded.getDone.status,
          headers: { "Content-Type": recorded.getDone.content_type },
        }),
    ),
  );
  defineAnswer();
  const element = document.createElement(ANSWER_TAG) as AgUiAnswer;
  element.setAttribute("src", "/answers/");
  element.setAttribute("skill", "explain-event");
  element.setAttribute("subject", "42");
  element.style.width = "360px";
  if (note) {
    element.setAttribute("data-answer-note", "Answered from your records");
  }
  element.innerHTML = inner;
  document.body.append(element);
  return element;
}

function part(element: AgUiAnswer, name: string): HTMLElement {
  return element.shadowRoot?.querySelector(`[part~="${name}"]`) as HTMLElement;
}

async function opened(element: AgUiAnswer): Promise<void> {
  element.open = true;
  await vi.waitFor(() => expect(element.state).toBe("done"));
}

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

describe("<ag-ui-answer> content hooks (real browser)", () => {
  it("shows a subtitle a host slots after connect, above the answer", async () => {
    const element = mount();
    await opened(element);
    expect(part(element, "subtitle").getBoundingClientRect().height).toBe(0);
    const subtitle = document.createElement("span");
    subtitle.slot = "subtitle";
    subtitle.textContent = "Answers about this account";
    element.append(subtitle);
    await vi.waitFor(() => expect(part(element, "subtitle").hidden).toBe(false));
    const box = part(element, "subtitle").getBoundingClientRect();
    expect(box.height).toBeGreaterThan(0);
    expect(box.bottom).toBeLessThanOrEqual(part(element, "body").getBoundingClientRect().top);
  });

  it("stands the avatar beside the answer, with the text and footer to its right", async () => {
    const element = mount(AVATAR, true);
    await opened(element);
    const avatar = part(element, "avatar-assistant").getBoundingClientRect();
    const body = part(element, "body").getBoundingClientRect();
    const footer = part(element, "message-footer").getBoundingClientRect();
    expect(avatar.width).toBe(28);
    expect(avatar.height).toBe(28);
    expect(avatar.top).toBe(body.top);
    expect(body.left).toBe(avatar.right + 8);
    expect(footer.left).toBe(body.left);
    expect(footer.top).toBeGreaterThanOrEqual(body.bottom);
  });

  it("adds nothing and moves nothing without an avatar", async () => {
    const element = mount();
    await opened(element);
    const panel = part(element, "panel");
    const body = part(element, "body").getBoundingClientRect();
    const inner = panel.getBoundingClientRect();
    const style = getComputedStyle(panel);
    expect(part(element, "avatar")).toBeNull();
    expect(body.left).toBe(
      inner.left + parseFloat(style.borderLeftWidth) + parseFloat(style.paddingLeft),
    );
    expect(body.width).toBe(
      inner.width -
        parseFloat(style.borderLeftWidth) -
        parseFloat(style.borderRightWidth) -
        parseFloat(style.paddingLeft) -
        parseFloat(style.paddingRight),
    );
    expect(
      getComputedStyle(element.shadowRoot?.querySelector(".answer-row") as Element).display,
    ).toBe("contents");
  });

  it("sizes the avatar from the public tokens", async () => {
    const element = mount(AVATAR);
    element.style.setProperty("--ag-ui-avatar-size", "40px");
    element.style.setProperty("--ag-ui-avatar-radius", "4px");
    await opened(element);
    const avatar = part(element, "avatar-assistant");
    expect(avatar.getBoundingClientRect().width).toBe(40);
    expect(getComputedStyle(avatar).borderTopLeftRadius).toBe("4px");
  });
});
