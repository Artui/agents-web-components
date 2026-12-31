import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { ELEMENT_TAG, TOOL_DISPLAY } from "../../src/constants.js";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import { defineChat } from "../../src/core/define_chat.js";
import { THEMES } from "../helpers/control_looks.js";
import { type Emit, makeFakeAgent } from "../helpers/fake_agent.js";
import { forceColours, PALETTES, system } from "../helpers/forced_colours.js";

/**
 * The cards of calls that wait: one with a question or a confirmation open on it, and one that was
 * approved while another approval is still open. Neither works, so neither may move.
 */

const MODES = Object.values(TOOL_DISPLAY).filter((mode) => mode !== TOOL_DISPLAY.GROUPED);

/** A chat whose first run makes the calls of `ask`, and whose next one ends. */
async function mount(
  ask: (emit: Emit) => void,
  attributes: Readonly<Record<string, string>> = {},
): Promise<AgUiChat> {
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  el.setAttribute("endpoint", "/agent/");
  el.setAttribute("placement", "embedded");
  for (const [name, value] of Object.entries(attributes)) {
    el.setAttribute(name, value);
  }
  el.style.width = "375px";
  el.style.height = "640px";
  el.askUser = true;
  el.registerTool({
    name: "wipe",
    description: "Wipe it",
    parameters: { type: "object", "x-destructive": true },
    handler: () => "wiped",
  });
  let round = 0;
  el.agentFactory = () =>
    makeFakeAgent({
      script: (emit) => {
        emit.runStart();
        round += 1;
        if (round === 1) {
          ask(emit);
          return;
        }
        emit.runEnd();
      },
    }).agent;
  document.body.append(el);
  void el.sendMessage("go");
  await vi.waitFor(() => expect(el.asking).toBe(true));
  return el;
}

const question = (emit: Emit): void => {
  emit.toolCall("q1", "ask_user", { question: "Which day?", options: ["Mon", "Tue"] });
  emit.runEnd();
};
const confirmation = (emit: Emit): void => {
  emit.toolCall("w1", "wipe", {});
  emit.runEnd();
};
const approvals = (emit: Emit): void => {
  emit.toolCall("e1", "create_event", { title: "Design sync" });
  emit.toolCall("e2", "create_event", { title: "Retro" });
  emit.interrupt([
    { id: "int-1", reason: "tool_call", toolCallId: "e1", message: "Create the first?" },
    { id: "int-2", reason: "tool_call", toolCallId: "e2", message: "Create the second?" },
  ]);
};

const all = (el: AgUiChat, selector: string): HTMLElement[] => [
  ...(el.shadowRoot as ShadowRoot).querySelectorAll<HTMLElement>(selector),
];
const at = (el: AgUiChat, selector: string, index = 0): HTMLElement =>
  all(el, selector)[index] as HTMLElement;
const focused = (el: AgUiChat): Element | null => (el.shadowRoot as ShadowRoot).activeElement;

/** How a card's state is drawn. */
function drawn(card: HTMLElement): Record<string, string | null> {
  const icon = getComputedStyle(card.querySelector(".tool-call-icon") as HTMLElement);
  const pill = card.querySelector(".tool-call-status") as HTMLElement;
  return {
    moves: icon.animationName,
    fill: icon.backgroundColor,
    line: icon.borderTopWidth,
    ink: getComputedStyle(pill).color,
    says: pill.textContent,
  };
}

beforeAll(defineChat);

afterEach(async () => {
  document.body.replaceChildren();
  await forceColours();
});

describe.each(MODES)("under data-tool-display=%s", (mode) => {
  it.each([
    ["question", question],
    ["confirmation", confirmation],
  ])("a card with a %s open is drawn as a gated call is", async (_kind, ask) => {
    const gated = drawn(at(await mount(approvals, { "data-tool-display": mode }), ".tool-call"));
    const el = await mount(ask, { "data-tool-display": mode });
    expect(drawn(at(el, ".tool-call"))).toEqual(gated);
    expect(gated).toMatchObject({ moves: "none", says: "waiting for you" });
  });

  it("an approved card is still until the other is answered", async () => {
    const el = await mount(approvals, { "data-tool-display": mode });
    at(el, ".approval-btn--approve").click();
    await vi.waitFor(() =>
      expect(drawn(at(el, ".tool-call"))).toMatchObject({
        moves: "none",
        says: "waiting for the others",
      }),
    );
    const icon = getComputedStyle(at(el, ".tool-call-icon"));
    // The ring is closed: the gap is what tells a spinner that stands still.
    expect(icon.borderTopColor).toBe(icon.borderBottomColor);
    expect(at(el, ".tool-call-decision").textContent).toBe("approved by you");
    expect(drawn(at(el, ".tool-call", 1))["says"]).toBe("waiting for you");
  });
});

it.each(THEMES)("theme '%s' colours both kinds of waiting alike", async (theme) => {
  const look = { theme, "data-tool-display": "full" };
  const gated = drawn(at(await mount(approvals, look), ".tool-call"));
  expect(drawn(at(await mount(question, look), ".tool-call"))).toEqual(gated);
});

it.each(PALETTES)("a waiting card keeps its marks in forced %s colours", async (palette) => {
  const el = await mount(question, { "data-tool-display": "full" });
  const pair = await mount(approvals, { "data-tool-display": "full" });
  at(pair, ".approval-btn--approve").click();
  await vi.waitFor(() => expect(at(pair, ".tool-call").hasAttribute("data-held")).toBe(true));
  await forceColours(palette);
  expect(drawn(at(el, ".tool-call"))["fill"]).toBe(system("CanvasText"));
  const ring = getComputedStyle(at(pair, ".tool-call-icon"));
  expect(ring.borderTopColor).toBe(ring.borderBottomColor);
  expect(ring.borderTopColor).not.toBe(system("Canvas"));
});

it("the step group counts who is left, as each approval is answered", async () => {
  const el = await mount(approvals);
  const note = (): string | null => at(el, ".tool-group-meta").textContent;
  expect(note()).toBe("2 waiting for you");
  at(el, ".approval-btn--approve").click();
  await vi.waitFor(() => expect(note()).toBe("1 waiting for you"));
  expect(at(el, ".tool-group").dataset["state"]).toBe("waiting");
  at(el, ".approval-btn--approve").click();
  await vi.waitFor(() => expect(el.running).toBe(false));
  expect(note()).not.toContain("waiting");
});

describe("an approval answered from the keyboard", () => {
  it("keeps the focus on its card, one Tab from the next call's card", async () => {
    const el = await mount(approvals);
    at(el, ".approval-btn--approve").focus();
    await userEvent.keyboard("{Enter}");
    await vi.waitFor(() => expect(all(el, ".approval-btn")).toHaveLength(2));

    expect(focused(el)).toBe(at(el, ".approval"));
    await userEvent.keyboard("{Tab}");
    expect(at(el, ".tool-call", 1).contains(focused(el))).toBe(true);
  });

  it("leaves focus where it is when something else on the page has it", async () => {
    const el = await mount(approvals);
    const composer = at(el, ".input");
    composer.focus();
    // A press from a script moves no focus.
    at(el, ".approval-btn--deny").click();
    expect(focused(el)).toBe(composer);
  });

  it("puts only the decision where the buttons were, inside the card", async () => {
    const el = await mount(approvals);
    at(el, ".approval-btn--deny").click();
    const card = at(el, ".approval");
    expect(card.querySelector("button")).toBeNull();
    const line = card.querySelector(".approval-decision") as HTMLElement;
    expect(line.textContent).toBe("declined by you");
    expect(line.getBoundingClientRect().right).toBeLessThanOrEqual(
      card.getBoundingClientRect().right,
    );
  });
});

it("a second question does not clear what was picked in the first", async () => {
  const el = await mount((emit) => {
    emit.toolCall("q1", "ask_user", { question: "Which day?", options: ["Mon", "Tue"] });
    emit.toolCall("q2", "ask_user", { question: "Which way?", options: ["Up", "Dn"] });
    emit.runEnd();
  });
  at(el, ".question-choice input").click();
  at(el, ".question-btn").click();
  await vi.waitFor(() => expect(all(el, ".question")).toHaveLength(2));
  at(el, ".question-choice input", 3).click();
  expect(all(el, ".question-choice input").map((radio) => radio.matches(":checked"))).toEqual([
    true,
    false,
    false,
    true,
  ]);
});
