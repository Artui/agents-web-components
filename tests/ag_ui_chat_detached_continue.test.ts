/** A run Continue started that fails here while the server keeps it going (`data-detach-runs`). */

import { describe, expect, it } from "vitest";
import type { AgUiChat } from "../src/core/ag_ui_chat.js";
import recorded from "./fixtures/detached_runs.json";
import {
  mount,
  quietAgentErrors,
  settle,
  shadow,
  useDetachedChat,
} from "./helpers/detached_chat.js";
import { finishedRun, json, type Server, sse } from "./helpers/detached_server.js";
import { pageCall } from "./helpers/scripted_rounds.js";

useDetachedChat();

/** A run of `runId` on `t1` with `events` in it, and no end to its stream. */
const stream = (runId: string, events: readonly unknown[]): string =>
  [{ type: "RUN_STARTED", threadId: "t1", runId }, ...events]
    .map((event) => `data: ${JSON.stringify(event)}\n\n`)
    .join("");

const FAILS = { type: "RUN_ERROR", message: "Broke.", code: "error" };

const retries = (el: AgUiChat): number =>
  shadow(el).querySelectorAll(".message-action--retry").length;

const continueButton = (el: AgUiChat): HTMLButtonElement | null =>
  shadow(el).querySelector(".run-notice--round-limit button, [part=run-error-continue]");

/** A chat whose page tool ran in the one round allowed, and the results its latest request sent. */
async function atTheLimit(): Promise<{
  readonly el: AgUiChat;
  readonly server: Server;
  readonly ran: () => number;
  readonly sent: () => unknown[];
}> {
  quietAgentErrors();
  const { el, server } = mount({ "data-detach-runs": "", "data-max-tool-rounds": "1" });
  let ran = 0;
  el.registerTool({
    name: "fill_field",
    description: "Fill a field",
    parameters: { type: "object" },
    handler: () => {
      ran += 1;
      return "filled";
    },
  });
  await el.switchThread("t1");
  const finish = { type: "RUN_FINISHED", threadId: "t1", runId: "r0" };
  server.starts.push(() => sse(stream("r0", [...pageCall("c1"), finish])));
  await el.sendMessage("Fill the form.");
  await settle();
  const sent = (): unknown[] => {
    const messages = server.starts_().at(-1)?.["messages"] as { role: string; content: string }[];
    return messages.filter(({ role }) => role === "tool").map(({ content }) => content);
  };
  return { el, server, ran: () => ran, sent };
}

/** The chat finds a run it did not start on its thread and joins it, and that run fails. */
async function joins(el: AgUiChat, server: Server): Promise<void> {
  server.pages.set("t1", { ...recorded.probeRunning.body, run_id: "r9" });
  server.running.add("t1");
  server.replays.push(() => {
    server.running.delete("t1");
    return sse(stream("r9", [FAILS]));
  });
  await el.checkRuns();
  await settle();
}

describe("a run Continue started, under data-detach-runs", () => {
  it("joins the run it lost, when Continue is pressed while the server holds it", async () => {
    const { el, server, ran } = await atTheLimit();
    server.starts.push(
      () => sse(recorded.liveUntilDetach),
      () => json(409, recorded.busyStart.body),
    );
    server.replays.push(() => sse(finishedRun("r1", "All filled.")));
    continueButton(el)?.click();
    await settle();
    expect(retries(el)).toBe(0);
    continueButton(el)?.click();
    await settle();

    expect(ran()).toBe(1);
    expect(shadow(el).textContent).toContain("All filled.");
    expect(continueButton(el)).toBeNull();
    expect(shadow(el).querySelectorAll(".message--failed")).toHaveLength(0);
  });

  it("is still there to continue when another run, joined meanwhile, fails too", async () => {
    const { el, server, ran, sent } = await atTheLimit();
    server.starts.push(() => sse(recorded.liveUntilDetach));
    continueButton(el)?.click();
    await settle();
    await joins(el, server);
    expect(shadow(el).querySelectorAll(".message--failed")).toHaveLength(2);
    expect(retries(el)).toBe(0);

    server.starts.push(() => sse(finishedRun("r2", "All filled.")));
    continueButton(el)?.click();
    await settle();

    expect(sent()).toEqual(['"filled"']);
    expect(ran()).toBe(1);
    expect(shadow(el).textContent).toContain("All filled.");
  });

  it("is drawn with its answer once the server says it went on to its end", async () => {
    const { el, server } = await atTheLimit();
    server.starts.push(() => sse(recorded.liveUntilDetach));
    continueButton(el)?.click();
    await settle();
    server.stored.set("t1", [
      { id: "u0", role: "user", content: "Fill the form." },
      { id: "a0", role: "assistant", content: "All filled." },
    ]);
    server.pages.set("t1", { ...recorded.probeRunning.body, status: "idle" });
    server.running.add("t1");
    await el.checkRuns();
    await settle();

    expect(shadow(el).textContent).toContain("All filled.");
    expect(continueButton(el)).toBeNull();
    expect(shadow(el).querySelectorAll(".message--failed")).toHaveLength(0);
  });

  it("leaves Retry to the run of another thread, opened after it", async () => {
    const { el, server } = await atTheLimit();
    server.starts.push(() => sse(recorded.liveUntilDetach));
    continueButton(el)?.click();
    await settle();
    server.running.add("t2");
    server.replays.push(() => sse(stream("r9", [FAILS]).replaceAll('"t1"', '"t2"')));
    await el.switchThread("t2");
    await settle();

    expect(shadow(el).querySelectorAll(".message--failed")).toHaveLength(1);
    expect(continueButton(el)).toBeNull();
    expect(retries(el)).toBe(1);
  });

  it("leaves Retry to another run it joins once that one was answered", async () => {
    const { el, server } = await atTheLimit();
    server.starts.push(() => sse(finishedRun("r1", "All filled.")));
    continueButton(el)?.click();
    await settle();
    await joins(el, server);

    expect(shadow(el).querySelectorAll(".message--failed")).toHaveLength(1);
    expect(continueButton(el)).toBeNull();
    expect(retries(el)).toBe(1);
  });
});
