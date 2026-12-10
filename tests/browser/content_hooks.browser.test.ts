import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { ELEMENT_TAG, MESSAGE_ROLE } from "../../src/constants.js";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import { defineChat } from "../../src/core/define_chat.js";

/**
 * The host's content surfaces: the subtitle under the title and the avatars
 * beside each message. Chromium because each assertion is a used box: happy-dom
 * lays nothing out.
 */

function mount(width: string, children: readonly Element[] = []): AgUiChat {
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  el.setAttribute("endpoint", "/agent/");
  el.setAttribute("placement", "floating");
  el.setAttribute("title-text", "Admin Copilot");
  el.setAttribute("data-start-open", "");
  // The fullest header, so the subtitle is measured against six controls.
  el.setAttribute("data-theme-toggle", "");
  el.setAttribute("data-runs-url", "/runs/");
  el.setAttribute("data-skill-editor-url", "/skills/editor/");
  el.setAttribute("data-skill-editor-button", "");
  el.setAttribute("data-routines-url", "/routines/");
  el.style.setProperty("--ag-ui-width", width);
  el.append(...children);
  document.body.appendChild(el);
  return el;
}

function slotted(tag: string, slot: string, text = ""): HTMLElement {
  const node = document.createElement(tag);
  node.slot = slot;
  node.textContent = text;
  return node;
}

function q<T extends Element>(el: AgUiChat, selector: string): T {
  return (el.shadowRoot as ShadowRoot).querySelector(selector) as T;
}

async function settle(): Promise<void> {
  await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
}

const LONG = "Answers scoped to a company with a very long name indeed, far past the row";

describe("content hooks (real browser)", () => {
  beforeAll(() => {
    defineChat();
  });

  afterEach(() => {
    for (const el of document.querySelectorAll(ELEMENT_TAG)) {
      el.remove();
    }
  });

  it.each(["480px", "240px"])(
    "puts a slotted subtitle under the title, clipped, with every control inside the header at %s",
    async (width) => {
      const el = mount(width, [slotted("span", "subtitle", LONG)]);
      await settle();
      const header = q<HTMLElement>(el, ".header");
      const title = q<HTMLElement>(el, ".header-title");
      const subtitle = q<HTMLElement>(el, ".header-subtitle");
      const box = header.getBoundingClientRect();
      const sub = subtitle.getBoundingClientRect();

      expect(sub.height).toBeGreaterThan(0);
      expect(sub.top).toBeGreaterThanOrEqual(title.getBoundingClientRect().bottom - 1);
      expect(sub.left).toBeCloseTo(title.getBoundingClientRect().left, 0);
      // Clipped to its column rather than widening the header.
      expect(subtitle.scrollWidth).toBeGreaterThan(subtitle.clientWidth);
      expect(getComputedStyle(subtitle).textOverflow).toBe("ellipsis");
      expect(header.scrollWidth).toBeLessThanOrEqual(header.clientWidth + 1);
      expect(sub.right).toBeLessThanOrEqual(box.right + 1);
      expect(title.clientWidth).toBeGreaterThanOrEqual(64);
      for (const button of (el.shadowRoot as ShadowRoot).querySelectorAll<HTMLElement>(
        ".header-controls > .header-btn",
      )) {
        const rect = button.getBoundingClientRect();
        expect(rect.left).toBeGreaterThanOrEqual(box.left - 1);
        expect(rect.right).toBeLessThanOrEqual(box.right + 1);
        expect(rect.bottom).toBeLessThanOrEqual(box.bottom + 1);
      }
    },
  );

  it("shows a subtitle a host slots after connect", async () => {
    const el = mount("480px");
    await settle();
    expect(q<HTMLElement>(el, ".header-subtitle").getBoundingClientRect().height).toBe(0);
    el.append(slotted("span", "subtitle", "Added late"));
    await settle();
    expect(q<HTMLElement>(el, ".header-subtitle").getBoundingClientRect().height).toBeGreaterThan(
      0,
    );
  });

  it("leaves the header as it was without a subtitle: the title is the row's own flex item", async () => {
    const el = mount("480px");
    await settle();
    const title = q<HTMLElement>(el, ".header-title");
    expect(getComputedStyle(q(el, ".header-heading")).display).toBe("contents");
    expect(getComputedStyle(q(el, ".header-subtitle")).display).toBe("none");
    expect(getComputedStyle(title).flexGrow).toBe("1");
    // One line tall: centred in the header the way it always was.
    const header = q<HTMLElement>(el, ".header").getBoundingClientRect();
    const rect = title.getBoundingClientRect();
    expect(Math.abs(rect.top - header.top - (header.bottom - rect.bottom))).toBeLessThanOrEqual(2);
  });

  it("stands a copy of each avatar beside every message, clear of the next row", async () => {
    const mark = document.createElement("img");
    mark.slot = "assistant-avatar";
    mark.id = "bot";
    mark.alt = "";
    mark.src = "data:image/gif;base64,R0lGODlhAQABAAAAACw=";
    const user = slotted("span", "user-avatar", "AV");
    const el = mount("480px", [mark, user]);
    await settle();
    const question = el.appendMessage(MESSAGE_ROLE.USER, "Hello");
    const answer = el.appendMessage(MESSAGE_ROLE.ASSISTANT, "Hi");
    const next = el.appendMessage(MESSAGE_ROLE.USER, "And?");
    await settle();

    const avatars = (el.shadowRoot as ShadowRoot).querySelectorAll<HTMLElement>(".message-avatar");
    expect(avatars).toHaveLength(3);
    const userAvatar = question.previousElementSibling as HTMLElement;
    const botAvatar = answer.previousElementSibling as HTMLElement;
    expect(userAvatar.matches(".message-avatar--user")).toBe(true);
    expect(botAvatar.matches(".message-avatar--assistant")).toBe(true);
    expect(botAvatar.querySelector("[id]")).toBeNull();
    expect(botAvatar.querySelector("img")?.hasAttribute("slot")).toBe(false);
    expect(botAvatar.getAttribute("aria-hidden")).toBe("true");
    // Not part of what the bubble says.
    expect(question.textContent).toBe("Hello");

    const a = botAvatar.getBoundingClientRect();
    const b = answer.getBoundingClientRect();
    expect(a.width).toBeCloseTo(28, 0);
    expect(b.top).toBeCloseTo(a.top, 0);
    expect(b.left).toBeGreaterThanOrEqual(a.right);
    const u = userAvatar.getBoundingClientRect();
    const q1 = question.getBoundingClientRect();
    expect(q1.top).toBeCloseTo(u.top, 0);
    expect(q1.right).toBeLessThanOrEqual(u.left);
    // The next row starts below the avatar, never over it.
    expect(
      (next.previousElementSibling as HTMLElement).getBoundingClientRect().top,
    ).toBeGreaterThan(a.bottom);
    // The host's own node is never drawn.
    expect(user.getBoundingClientRect().height).toBe(0);
  });

  it("adds nothing and moves nothing without avatars", async () => {
    const el = mount("480px");
    await settle();
    const question = el.appendMessage(MESSAGE_ROLE.USER, "Hello");
    const answer = el.appendMessage(MESSAGE_ROLE.ASSISTANT, "Hi");
    await settle();
    expect((el.shadowRoot as ShadowRoot).querySelector(".message-avatar")).toBeNull();
    for (const bubble of [question, answer]) {
      const style = getComputedStyle(bubble);
      expect([style.marginTop, style.marginLeft, style.marginRight]).toEqual(["0px", "0px", "0px"]);
    }
    const list = q<HTMLElement>(el, ".messages").getBoundingClientRect();
    const padding = Number.parseFloat(getComputedStyle(q(el, ".messages")).paddingLeft);
    expect(answer.getBoundingClientRect().left).toBeCloseTo(list.left + padding, 0);
  });
});
