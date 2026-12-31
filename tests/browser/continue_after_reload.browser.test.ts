/** Continue after a reload, over the `sessionStorage` and the layout of a real browser. */

import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import { defineChat } from "../../src/core/define_chat.js";
import {
  pageCall,
  type Round,
  type ScriptedRounds,
  says,
  scriptedRounds,
} from "../helpers/scripted_rounds.js";

let ran = 0;

function page(round: Round): ScriptedRounds {
  return scriptedRounds(
    (fetch) => vi.stubGlobal("fetch", fetch),
    round,
    { "data-max-tool-rounds": "2", id: "help", "user-key": "ada" },
    (el) => {
      el.style.cssText = "width: 320px; --ag-ui-height: 400px";
      el.registerTool({
        name: "fill_field",
        description: "Fill a field",
        parameters: { type: "object" },
        handler: () => {
          ran += 1;
          return "Ada's address";
        },
      });
    },
  );
}

const notice = (el: AgUiChat): HTMLElement | null =>
  el.shadowRoot?.querySelector<HTMLElement>(".run-notice--round-limit") ?? null;

const shown = (el: AgUiChat): Promise<HTMLElement> =>
  vi.waitFor(() => {
    const found = notice(el);
    expect(found).not.toBeNull();
    expect(el.running).toBe(false);
    return found as HTMLElement;
  });

const stored = (): string => JSON.stringify({ ...sessionStorage });

async function atTheLimit(): Promise<AgUiChat> {
  const { el } = page((at) => pageCall(`c${at + 1}`));
  await el.sendMessage("Fill the form.");
  await shown(el);
  return el;
}

beforeAll(() => {
  defineChat();
});

afterEach(() => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
  ran = 0;
});

describe("the round limit's notice after a reload", () => {
  it("stands where it stood, and goes on from the stored results", async () => {
    const before = await atTheLimit();
    const cards = (el: AgUiChat): number =>
      [...(el.shadowRoot?.querySelectorAll(".tool-call") ?? [])].at(-1)?.getBoundingClientRect()
        .bottom ?? 0;
    const { width, height } = (notice(before) as HTMLElement).getBoundingClientRect();
    before.remove();
    const { el, asked } = page(() => says("All filled."));
    const again = await shown(el);

    expect(again.getBoundingClientRect().width).toBeCloseTo(width, 0);
    expect(again.getBoundingClientRect().height).toBeCloseTo(height, 0);
    expect(again.getBoundingClientRect().top).toBeGreaterThanOrEqual(cards(el));
    again.querySelector("button")?.click();
    await vi.waitFor(() => {
      expect(el.shadowRoot?.textContent).toContain("All filled.");
      expect(el.running).toBe(false);
    });

    const results = asked[0]?.input.messages.filter(({ role }) => role === "tool");
    expect(results?.map(({ content }) => content)).toEqual([
      '"Ada\'s address"',
      '"Ada\'s address"',
    ]);
    expect(ran).toBe(2);
    expect(notice(el)).toBeNull();
  });

  it("is not there for the next person, and neither are the results", async () => {
    const el = await atTheLimit();
    expect(stored()).toContain("Ada's address");
    el.setAttribute("user-key", "bob");
    await vi.waitFor(() => expect(notice(el)).toBeNull());

    expect(stored()).not.toContain("Ada's address");
    el.remove();
    const next = page(() => says("Hello."));
    next.el.setAttribute("user-key", "bob");
    await vi.waitFor(() => expect(next.el.shadowRoot).not.toBeNull());
    expect(notice(next.el)).toBeNull();
    expect(stored()).not.toContain("Ada's address");
  });
});
