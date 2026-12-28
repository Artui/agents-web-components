import { afterEach, describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { type AgUiAnswer, ANSWER_TAG, defineAnswer } from "../../src/answer.js";
import recorded from "../fixtures/answers.json";

/**
 * The Stop control while an answer streams, and the copy and rating row after
 * it, in a real engine. Both are laid out by the shadow stylesheet alone, which
 * happy-dom never reads, so every assertion here reads a computed style or a
 * measured box. Mutate the rule each assertion names and it fails.
 */

const WIDTH_PX = 320;
/** One unbreakable token wider than the column, which the panel must wrap. */
const LONG_WORD = "x".repeat(120);
const FRAME_START = 'data: {"type":"RUN_STARTED","threadId":"t","runId":"r"}\n\n';
const FRAME_MESSAGE =
  'data: {"type":"TEXT_MESSAGE_START","messageId":"m","role":"assistant"}\n\n' +
  `data: {"type":"TEXT_MESSAGE_CONTENT","messageId":"m","delta":"Event 42 was created by the importer ${LONG_WORD}"}\n\n`;

interface Mounted {
  readonly element: AgUiAnswer;
  readonly column: HTMLElement;
}

function openStream(signal: AbortSignal): Response {
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(encoder.encode(FRAME_START + FRAME_MESSAGE));
      signal.addEventListener("abort", () => controller.error(signal.reason));
    },
  });
  return new Response(body, { headers: { "Content-Type": "text/event-stream" } });
}

/** A streaming answer in a 320px column, under a 28px avatar when asked. */
async function streaming(avatar: boolean): Promise<Mounted> {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, init: RequestInit) =>
      init.method === "POST"
        ? openStream(init.signal as AbortSignal)
        : new Response(recorded.get404.body, {
            status: recorded.get404.status,
            headers: { "Content-Type": recorded.get404.content_type },
          }),
    ),
  );
  defineAnswer();
  const column = document.createElement("div");
  column.style.width = `${WIDTH_PX}px`;
  const element = document.createElement(ANSWER_TAG) as AgUiAnswer;
  element.setAttribute("src", "/answers/");
  element.setAttribute("skill", "explain-event");
  element.setAttribute("subject", "42");
  element.setAttribute("data-message-actions", "copy,feedback");
  if (avatar) {
    const picture = document.createElement("span");
    picture.slot = "assistant-avatar";
    picture.textContent = "A";
    element.append(picture);
  }
  column.append(element);
  document.body.append(column);
  part(element, "trigger").click();
  await vi.waitFor(() => expect(element.state).toBe("generating"));
  await vi.waitFor(() => expect(part(element, "body").textContent).toContain("importer"));
  return { element, column };
}

function part(element: AgUiAnswer, name: string): HTMLElement {
  return element.shadowRoot?.querySelector(`[part~="${name}"]`) as HTMLElement;
}

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

describe("<ag-ui-answer> Stop and the action row in a browser", () => {
  it("lays the Stop control out inside the column while the answer streams", async () => {
    const { element, column } = await streaming(false);
    const stop = part(element, "stop");
    const style = getComputedStyle(stop);
    expect(stop.hidden).toBe(false);
    expect(style.display).not.toBe("none");
    expect(style.borderTopWidth).toBe("1px");
    expect(style.paddingLeft).toBe("12px");
    const box = stop.getBoundingClientRect();
    const frame = column.getBoundingClientRect();
    expect(box.width).toBeGreaterThan(0);
    expect(box.height).toBeGreaterThan(0);
    expect(box.left).toBeGreaterThanOrEqual(frame.left);
    expect(box.right).toBeLessThanOrEqual(frame.right);
    expect(getComputedStyle(part(element, "regenerate")).display).toBe("none");
  });

  it("keeps the Stop control on the answer's text under an avatar", async () => {
    const { element } = await streaming(true);
    const avatar = part(element, "avatar").getBoundingClientRect();
    const stop = part(element, "stop").getBoundingClientRect();
    expect(avatar.width).toBeGreaterThan(0);
    expect(stop.left).toBeGreaterThanOrEqual(avatar.right);
    expect(stop.left).toBeCloseTo(part(element, "body").getBoundingClientRect().left, 0);
  });

  it("focuses the Stop control and rings it for a keyboard reader", async () => {
    const { element } = await streaming(false);
    const stop = part(element, "stop");
    stop.focus();
    expect(element.shadowRoot?.activeElement).toBe(stop);
    await userEvent.keyboard("{Shift>}{Tab}{/Shift}");
    await userEvent.keyboard("{Tab}");
    expect(element.shadowRoot?.activeElement).toBe(stop);
    const style = getComputedStyle(stop);
    expect(style.outlineStyle).toBe("solid");
    expect(style.outlineWidth).toBe("2px");
    expect(style.outlineOffset).toBe("2px");
  });

  it("stops on Enter from the keyboard and takes Stop off the page", async () => {
    const { element } = await streaming(false);
    part(element, "stop").focus();
    await userEvent.keyboard("{Enter}");
    await vi.waitFor(() => expect(element.state).toBe("stopped"));
    expect(getComputedStyle(part(element, "stop")).display).toBe("none");
    expect(part(element, "stop").getBoundingClientRect().height).toBe(0);
  });

  it("lays the action row out at 320px with no horizontal overflow after stop", async () => {
    const { element, column } = await streaming(true);
    part(element, "stop").click();
    await vi.waitFor(() => expect(element.state).toBe("stopped"));
    const row = part(element, "message-actions");
    const rowStyle = getComputedStyle(row);
    expect(rowStyle.display).toBe("flex");
    expect(rowStyle.flexWrap).toBe("wrap");
    expect(rowStyle.columnGap).toBe("4px");
    const buttons = [...row.querySelectorAll<HTMLElement>(".message-action")];
    expect(buttons).toHaveLength(3);
    const frame = column.getBoundingClientRect();
    const bounds = row.getBoundingClientRect();
    let previous = Number.NEGATIVE_INFINITY;
    for (const button of buttons) {
      const box = button.getBoundingClientRect();
      expect(box.width).toBeGreaterThanOrEqual(28);
      expect(box.height).toBeGreaterThanOrEqual(28);
      expect(box.left).toBeGreaterThanOrEqual(bounds.left);
      expect(box.right).toBeLessThanOrEqual(bounds.right);
      expect(box.left).toBeGreaterThanOrEqual(previous + 4);
      previous = box.right;
    }
    const avatar = part(element, "avatar").getBoundingClientRect();
    expect(bounds.left).toBeGreaterThanOrEqual(avatar.right);
    expect(bounds.right).toBeLessThanOrEqual(frame.right);
    for (const node of [column, element, row]) {
      expect(node.scrollWidth).toBe(node.offsetWidth);
    }
    const panel = part(element, "panel");
    expect(panel.scrollWidth).toBe(panel.clientWidth);
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  });
});
