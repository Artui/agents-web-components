import type { Message } from "@ag-ui/core";
import { expect } from "vitest";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import fixture from "../fixtures/report_frame.json";
import { chat, type Options, store, type Tokens } from "./chat_controls.js";
import { all, one } from "./control_looks.js";
import { makeFakeAgent } from "./fake_agent.js";

/** A chat whose transcript holds each thing that is drawn from the side its text starts at. */

export interface Said {
  readonly question: string;
  readonly markdown: string;
  readonly source: string;
  readonly excerpt: string;
  readonly thought: string;
}

export const PLAIN: Said = {
  question: "What changed?",
  markdown:
    "Two things:\n\n- the rate\n- the date\n\n> Rates may change.\n\n" +
    "| Month | Total |\n| --- | --- |\n| January and February | 120 |\n\n```\nnpm run build\n```",
  source: "The rates page",
  excerpt: "Rates may change without notice.",
  thought: "Look at the rates first.",
};

/** An answer with its sources, a child's report, then a run that thinks and takes two steps. */
export async function sidedChat(
  options: Options = {},
  said: Said = PLAIN,
  set: Tokens = {},
): Promise<AgUiChat> {
  const source = {
    kind: "web",
    url: "https://example.com/rates",
    title: said.source,
    excerpts: [said.excerpt],
  };
  const citations = [{ sources: [source] }];
  const kept = [
    { id: "u1", role: "user", content: said.question },
    { id: "a1", role: "assistant", content: said.markdown, metadata: { citations } },
    ...fixture.delivered.stored,
  ] as unknown as Message[];
  const conversationStore = { ...store, loadMessages: () => Promise.resolve(kept) };
  const el = chat(options, { endpoint: "/agent/", ...set }, { conversationStore });
  el.agentFactory = () =>
    makeFakeAgent({
      script: (emit) => {
        emit.runStart();
        emit.reasoningStart();
        emit.reasoning(said.thought);
        emit.reasoningEnd();
        for (const id of ["c1", "c2"]) {
          emit.toolCall(id, "read_rates", { month: "January" });
          emit.toolResult(id, "{}");
        }
        emit.runEnd();
      },
    }).agent;
  await expect.poll(() => all(el, ".citations").length).toBe(1);
  one(el, ".citations-summary").click();
  await el.sendMessage(said.question);
  // Each folds away as the run goes on, so they are opened once it is over.
  for (const shut of all(el, ".thoughts-toggle, .tool-group-head")) {
    if (shut.getAttribute("aria-expanded") === "false") {
      shut.click();
    }
  }
  return el;
}
