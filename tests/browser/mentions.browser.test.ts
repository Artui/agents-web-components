import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ELEMENT_TAG } from "../../src/constants.js";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import { defineChat } from "../../src/core/define_chat.js";
import type { MentionRef } from "../../src/core/mention.js";

const ANA: MentionRef = { id: "42", kind: "person", label: "Ana Silva", text: "@Ana Silva" };

beforeEach(() => {
  defineChat();
  const events = [
    { type: "RUN_STARTED", threadId: "t1", runId: "r1" },
    { type: "RUN_FINISHED", threadId: "t1", runId: "r1" },
  ];
  vi.stubGlobal("fetch", async () => {
    const body = events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join("");
    return new Response(body, { headers: { "Content-Type": "text/event-stream" } });
  });
});

afterEach(() => {
  document.body.replaceChildren();
  document.head.querySelector("style[data-test]")?.remove();
  vi.unstubAllGlobals();
});

async function mount(): Promise<{
  el: AgUiChat;
  bubble: () => HTMLElement;
  mark: () => HTMLElement;
}> {
  document.body.replaceChildren();
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  el.setAttribute("endpoint", "/agent/");
  document.body.appendChild(el);
  await new Promise((resolve) => setTimeout(resolve, 50));
  const bubble = () => el.shadowRoot?.querySelector(".message--user") as HTMLElement;
  return { el, bubble, mark: () => bubble().querySelector("[part=mention]") as HTMLElement };
}

/** Where the character at `index` of `node`'s text is drawn. */
function left(node: HTMLElement, index: number): number {
  const range = document.createRange();
  range.setStart(node.firstChild as Text, index);
  range.setEnd(node.firstChild as Text, index + 1);
  return range.getBoundingClientRect().left;
}

it("shows a label holding HTML as the text it is, live and after a reload", async () => {
  const label = '<img src=x onerror="window.hit=1"><b>Ana</b>';
  const content = `Ask @${label} & <i>go</i>`;
  const live = await mount();
  await live.el.sendMessage(content, { mentions: [{ ...ANA, label, text: `@${label}` }] });
  // Mounting again takes the first element off the page and reads the stored conversation.
  for (const { bubble, mark } of [live, await mount()]) {
    expect(bubble().textContent).toBe(content);
    expect(mark().textContent).toBe(`@${label}`);
    expect(bubble().querySelectorAll("*")).toHaveLength(1);
  }
  expect("hit" in window).toBe(false);
});

it("is told apart from the text around it, and styled by a host through its part", async () => {
  const { el, bubble, mark } = await mount();
  await el.sendMessage("Ask @Ana Silva", { mentions: [ANA] });
  expect(getComputedStyle(bubble()).fontWeight).toBe("400");
  expect(getComputedStyle(mark()).fontWeight).toBe("600");

  const style = document.createElement("style");
  style.dataset["test"] = "";
  style.textContent = "ag-ui-chat::part(mention) { text-decoration-line: underline; }";
  document.head.append(style);
  expect(getComputedStyle(mark()).textDecorationLine).toBe("underline");
});

it("keeps the trigger character before a name that reads against the text around it", async () => {
  const { el, mark } = await mount();
  el.dir = "rtl";
  await el.sendMessage("שאל את @Ana Silva", { mentions: [ANA] });
  expect(left(mark(), 0)).toBeLessThan(left(mark(), 1));
});
