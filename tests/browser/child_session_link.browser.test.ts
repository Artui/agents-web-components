/**
 * The child-session link on a tool card, against a link in an answer.
 *
 * The link took the raw accent while a theme gave an answer's links a colour of
 * their own, so a light host accent left it unreadable beside an answer that was
 * fine. A child that waits on a person keeps the danger colour under every theme.
 * Colours are normalised through a canvas, because Chromium serialises a
 * resolved color-mix() in its own space.
 */

import type { Message } from "@ag-ui/core";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import { ELEMENT_TAG } from "../../src/constants.js";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import type {
  ClientConversationStore,
  NavigationCheckpoint,
  ThreadMeta,
} from "../../src/core/conversation_store.js";
import { defineChat } from "../../src/core/define_chat.js";
import { RECEIPT_CONTENT } from "../helpers/child_session_fixture.js";

/** A light host accent, as an admin's primary often is. */
const ACCENT = "#79aec8";
const DANGER = "rgb(200, 0, 0)";

const LINK = ".child-session-link";
const ANSWER_LINK = ".message--assistant a";

const THEMES = ["", "soft", "ledger", "classic", "code"].flatMap((theme) =>
  ["light", "dark"].map((scheme) => `${theme} ${scheme}`.trim()),
);

const THREAD = [
  { id: "u1", role: "user", content: "research the invoices" },
  {
    id: "a1",
    role: "assistant",
    content: "",
    toolCalls: [
      {
        id: "tc1",
        type: "function",
        function: { name: "start_session", arguments: '{"agent":"researcher"}' },
      },
    ],
  },
  { id: "r1", role: "tool", toolCallId: "tc1", content: RECEIPT_CONTENT },
  { id: "a2", role: "assistant", content: "[the source](https://example.com/source)" },
] as Message[];

const WAITING: readonly ThreadMeta[] = [
  {
    threadId: "child-thread-1",
    title: "Invoices research",
    updatedAt: Date.now(),
    preview: "",
    status: "waiting",
    parent: { threadId: "parent-thread", scope: null },
  },
];

function store(waiting: boolean): ClientConversationStore {
  return {
    threadId: () => "parent-thread",
    setActiveThread: () => {},
    loadMessages: () => Promise.resolve(THREAD),
    saveMessages: () => {},
    loadCheckpoint: (): NavigationCheckpoint | null => null,
    saveCheckpoint: () => {},
    clear: () => {},
    listThreads: () => Promise.resolve(waiting ? WAITING : []),
    renameThread: () => {},
    ...(waiting && {
      watchThreads: (listener: (threads: readonly ThreadMeta[]) => void) => {
        listener(WAITING);
        return () => {};
      },
    }),
  };
}

async function mount(theme: string, waiting = false): Promise<AgUiChat> {
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  el.setAttribute("endpoint", "/agent/");
  el.setAttribute("placement", "embedded");
  el.setAttribute("data-tool-display", "full");
  el.setAttribute("theme", theme);
  el.style.setProperty("--ag-ui-accent", ACCENT);
  el.style.setProperty("--ag-ui-danger", DANGER);
  if (waiting) {
    el.setAttribute("data-thread-status", "poll");
  }
  el.conversationStore = store(waiting);
  document.body.appendChild(el);
  await expect.poll(() => el.shadowRoot?.querySelector(ANSWER_LINK)).toBeTruthy();
  await expect.poll(() => el.shadowRoot?.querySelector(LINK)).toBeTruthy();
  if (waiting) {
    await expect.poll(() => find(el, LINK).getAttribute("data-status")).toBe("waiting");
  }
  return el;
}

function find(el: AgUiChat, selector: string): HTMLElement {
  const found = el.shadowRoot?.querySelector<HTMLElement>(selector);
  if (!found) {
    throw new Error(`no ${selector} in the shadow root`);
  }
  return found;
}

/** The colour the given layers paint, the first one underneath. */
function paint(...colors: readonly string[]): readonly number[] {
  const context = document.createElement("canvas").getContext("2d");
  if (context === null) {
    throw new Error("expected a 2d context");
  }
  for (const color of colors) {
    context.fillStyle = color;
    context.fillRect(0, 0, 1, 1);
  }
  return [...context.getImageData(0, 0, 1, 1).data].slice(0, 3);
}

function luminance(color: readonly number[]): number {
  const [r, g, b] = color.map((channel) => {
    const c = channel / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** The link's colour against what is painted behind it, the panel colour underneath. */
function contrast(el: AgUiChat, selector: string): number {
  const probe = document.createElement("span");
  probe.style.color = "var(--_bg)";
  el.shadowRoot?.appendChild(probe);
  const panel = getComputedStyle(probe).color;
  probe.remove();
  const target = find(el, selector);
  const layers: string[] = [];
  for (let node = target as HTMLElement | null; node !== null; node = node.parentElement) {
    layers.unshift(getComputedStyle(node).backgroundColor);
  }
  const under = paint(panel, ...layers);
  const ink = paint(getComputedStyle(target).color);
  const [hi, lo] = [luminance(ink), luminance(under)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

function drawn(el: AgUiChat, selector: string): readonly string[] {
  const style = getComputedStyle(find(el, selector));
  return [style.color, style.textDecorationColor, style.textDecorationLine];
}

describe("the child-session link's colour (real browser)", () => {
  beforeAll(() => {
    defineChat();
  });

  afterEach(() => {
    document.body.replaceChildren();
  });

  it.each(THEMES)("is drawn as a link in an answer under theme %j", async (theme) => {
    const el = await mount(theme);
    const answer = drawn(el, ANSWER_LINK);

    expect(answer[2]).toBe("underline");
    expect(drawn(el, LINK)).toEqual(answer);
  });

  it.each(THEMES)("has the contrast of a link in an answer under theme %j", async (theme) => {
    const el = await mount(theme);

    expect(contrast(el, LINK)).toBeCloseTo(contrast(el, ANSWER_LINK), 1);
  });

  it.each(["light", "dark"])("holds 4.5:1 on its card in the default %s theme", async (theme) => {
    const el = await mount(theme);

    expect(contrast(el, LINK)).toBeGreaterThanOrEqual(4.5);
  });

  it.each(THEMES)("keeps the danger colour for a waiting child under %j", async (theme) => {
    const el = await mount(theme, true);

    const [ink, line, decoration] = drawn(el, LINK) as [string, string, string];
    expect([line, decoration]).toEqual([ink, "underline"]);
    // The red reads on the light panels, and gets a lighter shade on the dark ones.
    const dark = getComputedStyle(el).colorScheme === "dark";
    expect(paint(ink)).toEqual(dark ? [215, 133, 133] : paint(DANGER));
    expect(contrast(el, LINK)).toBeGreaterThanOrEqual(4.5);
  });

  it("takes a page's colour, and for a waiting child the one of the later rule", async () => {
    const el = await mount("", true);
    const color = () => getComputedStyle(find(el, LINK)).color;
    const sheet = document.createElement("style");
    document.body.append(sheet);
    sheet.textContent = `ag-ui-chat::part(child-session-link) { color: rgb(1, 2, 3); }`;
    expect(color()).toBe("rgb(1, 2, 3)");
    sheet.textContent += `ag-ui-chat::part(child-session-link-waiting) { color: rgb(4, 5, 6); }`;
    expect(color()).toBe("rgb(4, 5, 6)");
  });

  it.each(THEMES)("thickens its underline on hover under %j", async (theme) => {
    const el = await mount(theme);
    const link = find(el, LINK);
    link.scrollIntoView();
    // The pointer stays where the last test left it, which can be on this link.
    await userEvent.hover(find(el, ".message--user"));
    expect(getComputedStyle(link).textDecorationThickness).toBe("auto");

    await userEvent.hover(link);

    expect(getComputedStyle(link).textDecorationThickness).toBe("2px");
  });
});
