/** A chat whose agent fills a form one page tool a round, which is how a run meets the round limit. */

import { vi } from "vitest";
import { RUN_FINISHED_EVENT } from "../../src/constants.js";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import type { RunFinishedDetail } from "../../src/core/events/run_finished_detail.js";
import {
  pageCall,
  type Round,
  type ScriptedRounds,
  says,
  scriptedRounds,
} from "./scripted_rounds.js";

export interface Filling extends ScriptedRounds {
  /** The ids of the calls the page's tool ran, in order. */
  readonly filled: string[];
  /** Everything the screen-reader status region said, in order. */
  readonly announced: string[];
  readonly finished: RunFinishedDetail[];
}

/** Every round calls the page's tool, until `rounds` of them have. */
export const fillsUntil =
  (rounds: number): Round =>
  (at) =>
    at < rounds ? pageCall(`c${at + 1}`) : says("All filled.");

/** Three results, as the requests carry them. */
export const FILLED = ['c1: "filled"', 'c2: "filled"', 'c3: "filled"'];

export const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 30));

export function shadow(el: AgUiChat): ShadowRoot {
  return el.shadowRoot as ShadowRoot;
}

export function mountFilling(
  round: Round,
  attributes: Readonly<Record<string, string>> = { "data-max-tool-rounds": "3" },
  prepare: (el: AgUiChat) => void = () => {},
): Filling {
  const filled: string[] = [];
  const announced: string[] = [];
  const finished: RunFinishedDetail[] = [];
  const mounted = scriptedRounds(
    (fetch) => vi.stubGlobal("fetch", fetch),
    round,
    attributes,
    (el) => {
      el.registerTool({
        name: "fill_field",
        description: "Fill a field",
        parameters: { type: "object" },
        handler: () => {
          filled.push(`c${filled.length + 1}`);
          return "filled";
        },
      });
      prepare(el);
    },
  );
  mounted.el.addEventListener(RUN_FINISHED_EVENT, (event) => {
    finished.push((event as CustomEvent<RunFinishedDetail>).detail);
  });
  const region = shadow(mounted.el).querySelector(".sr-only[role=status]") as HTMLElement;
  new MutationObserver(() => {
    announced.push(region.textContent as string);
  }).observe(region, { childList: true });
  return { ...mounted, filled, announced, finished };
}

export function notices(el: AgUiChat): Element[] {
  return [...shadow(el).querySelectorAll(".run-notice--round-limit")];
}

/** The results `asked` carries, as `id: content`. */
export function results({ asked }: Filling, at: number): string[] {
  return (asked[at]?.input.messages ?? []).flatMap((message) =>
    message.role === "tool" ? [`${message.toolCallId}: ${String(message.content)}`] : [],
  );
}
