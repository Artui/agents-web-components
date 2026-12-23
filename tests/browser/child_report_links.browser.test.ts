/**
 * The links in and under a child's report, against a link in an answer.
 *
 * The report's three links took the raw accent while a theme gave an answer's
 * links a colour of their own, so a light host accent left them unreadable
 * beside an answer that was fine. Colours are normalised through a canvas,
 * because Chromium serialises a resolved color-mix() in its own space.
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
import fixture from "../fixtures/report_frame.json";

/** A light host accent, as an admin's primary often is. */
const ACCENT = "#79aec8";
const LINK = "[the source](https://example.com/source)";
const LONG = Array.from({ length: 30 }, (_, i) => `Paragraph ${i}.`).join("\n\n");

const ANSWER_LINK = ".message--assistant a";
const REPORT_LINKS = [".child-report-body a", ".child-report-toggle", ".child-report-link"];

const THEMES = ["", "soft", "ledger", "classic", "code"].flatMap((theme) =>
  ["light", "dark"].map((scheme) => `${theme} ${scheme}`.trim()),
);

type Rgb = readonly [number, number, number];

/** The recorded thread, with a link and a long body in the report and a link in the answer. */
const THREAD: readonly Message[] = [
  { id: "u1", role: "user", content: "hi" },
  ...(JSON.parse(
    JSON.stringify(fixture.delivered.stored)
      .replaceAll('"body":"all done"', () => `"body":${JSON.stringify(`${LINK}\n\n${LONG}`)}`)
      .replaceAll('"content":"noted"', () => `"content":${JSON.stringify(LINK)}`),
  ) as Message[]),
];

const STORE: ClientConversationStore = {
  threadId: () => "t1",
  setActiveThread: () => {},
  loadMessages: () => Promise.resolve(THREAD),
  saveMessages: () => {},
  loadCheckpoint: (): NavigationCheckpoint | null => null,
  saveCheckpoint: () => {},
  clear: () => {},
  listThreads: (): Promise<readonly ThreadMeta[]> => Promise.resolve([]),
  renameThread: () => {},
};

async function mount(theme: string): Promise<AgUiChat> {
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  el.setAttribute("endpoint", "/agent/");
  el.setAttribute("placement", "embedded");
  el.setAttribute("theme", theme);
  el.style.setProperty("--ag-ui-accent", ACCENT);
  el.conversationStore = STORE;
  document.body.appendChild(el);
  await expect.poll(() => el.shadowRoot?.querySelector(ANSWER_LINK)).toBeTruthy();
  await expect
    .poll(() => el.shadowRoot?.querySelector<HTMLElement>(".child-report-toggle")?.hidden)
    .toBe(false);
  return el;
}

function link(el: AgUiChat, selector: string): HTMLElement {
  const found = el.shadowRoot?.querySelector<HTMLElement>(selector);
  if (!found) {
    throw new Error(`no ${selector} in the shadow root`);
  }
  return found;
}

function rgb(color: string): Rgb {
  const context = document.createElement("canvas").getContext("2d");
  if (context === null) {
    throw new Error("expected a 2d context");
  }
  context.fillStyle = color;
  context.fillRect(0, 0, 1, 1);
  const [r = 0, g = 0, b = 0] = context.getImageData(0, 0, 1, 1).data;
  return [r, g, b];
}

function luminance(color: Rgb): number {
  const [r, g, b] = color.map((channel) => {
    const c = channel / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: Rgb, b: Rgb): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

function panel(el: AgUiChat): Rgb {
  const probe = document.createElement("span");
  probe.style.color = "var(--_bg)";
  el.shadowRoot?.appendChild(probe);
  const color = rgb(getComputedStyle(probe).color);
  probe.remove();
  return color;
}

describe("the links of a child's report (real browser)", () => {
  beforeAll(() => {
    defineChat();
  });

  afterEach(() => {
    document.body.replaceChildren();
  });

  it.each(THEMES)("are drawn as a link in an answer under theme %j", async (theme) => {
    const el = await mount(theme);
    const drawn = (selector: string) => {
      const style = getComputedStyle(link(el, selector));
      return [style.color, style.textDecorationColor, style.textDecorationLine];
    };
    const answer = drawn(ANSWER_LINK);

    expect(answer[2]).toBe("underline");
    for (const selector of REPORT_LINKS) {
      expect(drawn(selector), selector).toEqual(answer);
    }
  });

  it.each(["light", "dark"])(
    "hold 4.5:1 on the default %s panel with a light host accent",
    async (scheme) => {
      const el = await mount(scheme);

      for (const selector of REPORT_LINKS) {
        const ratio = contrast(rgb(getComputedStyle(link(el, selector)).color), panel(el));
        expect(ratio, selector).toBeGreaterThanOrEqual(4.5);
      }
    },
  );

  it.each([".child-report-toggle", ".child-report-link"])(
    "thickens the underline of %s on hover in the default theme",
    async (selector) => {
      const el = await mount("light");
      const target = link(el, selector);
      target.scrollIntoView();
      // The pointer stays where the last test left it, which can be on this link.
      await userEvent.hover(link(el, ".child-report-title"));
      expect(getComputedStyle(target).textDecorationThickness).toBe("auto");

      await userEvent.hover(target);

      expect(getComputedStyle(target).textDecorationThickness).toBe("2px");
    },
  );
});
