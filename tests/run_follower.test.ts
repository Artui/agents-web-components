import { afterEach, describe, expect, it, type Mock, vi } from "vitest";
import type { ThreadMeta } from "../src/core/conversation_store.js";
import type { DetachedRuns, RunProbe } from "../src/core/detached_runs.js";
import { PollClock } from "../src/core/poll_clock.js";
import { RunFollower, type RunFollowerHost } from "../src/core/run_follower.js";

afterEach(() => {
  vi.useRealTimers();
});

function follower(overrides: Partial<RunFollowerHost> = {}): {
  follow: RunFollower;
  probes: string[];
  join: ReturnType<typeof vi.fn>;
} {
  const probes: string[] = [];
  const runs = {
    probe: (threadId: string): Promise<RunProbe | null> => {
      probes.push(threadId);
      return Promise.resolve({ runId: "r1", status: "running" });
    },
  } as unknown as DetachedRuns;
  const join = vi.fn();
  const host: RunFollowerHost = {
    threadId: () => "t1",
    runs: () => runs,
    idle: () => true,
    offering: () => false,
    answeredElsewhere: () => Promise.resolve(false),
    leftOpen: () => false,
    join,
    ...overrides,
  };
  return { follow: new RunFollower(host), probes, join };
}

function row(status: string): ThreadMeta {
  return { threadId: "t1", title: "", updatedAt: 0, preview: "", status } as ThreadMeta;
}

async function flush(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 0));
}

describe("RunFollower", () => {
  it("asks nothing without the run routes, nor of a list naming nothing it follows", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const plain = follower({ runs: () => null });
    plain.follow.listed([row("running")]);
    warn.mockRestore();
    const quiet = follower();
    quiet.follow.listed([row("a status of a later server")]);
    quiet.follow.listed([{ ...row("idle"), status: undefined } as unknown as ThreadMeta]);
    quiet.follow.listed([{ ...row("running"), threadId: "t9" }]);
    quiet.follow.idled();
    await flush();

    expect(plain.join).not.toHaveBeenCalled();
    expect(quiet.probes).toEqual([]);
  });

  it("joins nothing when the run log has nothing to say", async () => {
    const { follow, join } = follower({
      runs: () => ({ probe: () => Promise.resolve(null) }) as unknown as DetachedRuns,
    });
    follow.listed([row("running")]);
    await flush();

    expect(join).not.toHaveBeenCalled();
  });

  it("never joins the run the chat's own stream declared", async () => {
    const { follow, join } = follower();
    follow.ran("t1", "r1");
    follow.listed([row("running")]);
    await flush();

    expect(join).not.toHaveBeenCalled();
  });

  it("asks again about a run a restore failed to draw, and not about one drawn before", async () => {
    let runId = "r1";
    const forgets: (() => void)[] = [];
    const join = vi.fn((_status: string, forget: () => void) => {
      forgets.push(forget);
    });
    const { follow } = follower({
      runs: () =>
        ({
          probe: () => Promise.resolve({ runId, status: "idle" }),
        }) as unknown as DetachedRuns,
      join,
    });
    const listedAt = async (updatedAt: number): Promise<void> => {
      follow.listed([{ ...row("idle"), updatedAt }]);
      await flush();
    };
    follow.drew("t1", "r0");
    await listedAt(0);
    // As the restore's own probe does, of a run that ended since the check's.
    follow.drew("t1", "r2");
    forgets[0]?.();

    await listedAt(0);
    expect(join).toHaveBeenCalledTimes(2);
    runId = "r2";
    await listedAt(1);
    expect(join).toHaveBeenCalledTimes(3);
    runId = "r0";
    await listedAt(2);
    expect(join).toHaveBeenCalledTimes(3);
  });

  it.each([
    ["had not declared yet", undefined],
    ["declared", "r9"],
  ])("offers a parked run again after a run of the chat's own it %s", async (_, ran) => {
    const page = { runId: "r3", status: "waiting" };
    const { follow, join } = follower({
      runs: () => ({ probe: () => Promise.resolve({ ...page }) }) as unknown as DetachedRuns,
    });
    const listed = async (): Promise<void> => {
      follow.listed([row(page.status)]);
      await flush();
    };
    await listed();
    if (ran !== undefined) {
      follow.ran("t1", ran);
    }
    join.mock.lastCall?.[1](true);

    if (ran !== undefined) {
      page.runId = ran;
      for (const status of ["running", "idle"]) {
        page.status = status;
        await listed();
      }
      expect(join).toHaveBeenCalledTimes(1);
    }
    Object.assign(page, { runId: "r3", status: "waiting" });
    await listed();
    expect(join).toHaveBeenCalledTimes(2);
  });

  it("offers a parked run, but not the one a restore found", async () => {
    const page = { runId: "r3", status: "waiting" };
    const { follow, join } = follower({
      runs: () => ({ probe: () => Promise.resolve(page) }) as unknown as DetachedRuns,
    });
    follow.ran("t1", "r3");
    follow.listed([row("waiting")]);
    await flush();
    expect(join).not.toHaveBeenCalled();

    page.runId = "r5";
    follow.listed([row("waiting")]);
    await flush();
    expect(join).toHaveBeenCalledWith("waiting", expect.any(Function), "news");
  });

  describe("a run that is over", () => {
    /** A follower whose run log answers `page`, which a test moves on. */
    function over(overrides: Partial<RunFollowerHost> = {}): ReturnType<typeof follower> & {
      page: { runId: string; status: string };
    } {
      const page = { runId: "r7", status: "idle" };
      const probes: string[] = [];
      const made = follower({
        runs: () =>
          ({
            probe: (threadId: string) => {
              probes.push(threadId);
              return Promise.resolve({ ...page });
            },
          }) as unknown as DetachedRuns,
        ...overrides,
      });
      return { ...made, probes, page };
    }

    it.each(["idle", "failed"])("is drawn once when it is %s and not on screen", async (status) => {
      const { follow, join, page } = over();
      page.status = status;
      follow.restored("t1", { runId: "r6", status: "idle" });
      follow.listed([row(status)]);
      await flush();
      follow.listed([{ ...row(status), updatedAt: 1 }]);
      await flush();

      const followed = status === "idle" ? "ended" : status;
      expect(join.mock.calls).toEqual([[followed, expect.any(Function), "news"]]);
    });

    it.each([
      ["the log had no run as the thread opened", null, "news"],
      [
        "the log named a run going as the thread opened",
        { runId: "r6", status: "running" },
        "news",
      ],
      ["the log did not answer as the thread opened", undefined, "before"],
    ])("is news or not: %s", async (_, page, news) => {
      const { follow, join } = over();
      follow.restored("t1", page);
      follow.listed([row("idle")]);
      await flush();

      expect(join.mock.lastCall?.[2]).toBe(news);
    });

    it.each([
      ["no run of the chat's own came meanwhile", false, "before"],
      ["one did", true, "news"],
    ])("is as much news as before a join that drew nothing, when %s", async (_, ranSince, news) => {
      const { follow, join, page } = over();
      follow.listed([row("idle")]);
      await flush();
      follow.restored("t1", null);
      if (ranSince) {
        follow.ran("t1", "r8");
      }
      join.mock.lastCall?.[1](ranSince);
      page.runId = "r9";
      follow.listed([{ ...row("idle"), updatedAt: 1 }]);
      await flush();

      expect(join.mock.calls.map(([, , was]) => was)).toEqual(["before", news]);
    });

    it("is still news when a late answer is for a thread left since", async () => {
      const { follow, join } = over();
      follow.restored("t1", null);
      follow.restored("t9", null);
      follow.listed([row("idle")]);
      await flush();

      expect(join.mock.lastCall?.[2]).toBe("news");
    });

    it.each([
      ["did not connect to it", false, "news"],
      ["connected to it", true, "lost"],
    ])("found going first is news when the chat %s", async (_, connects, news) => {
      const { follow, join, page } = over();
      follow.restored("t1", null);
      page.status = "running";
      follow.listed([row("running")]);
      await flush();
      if (connects) {
        follow.connecting();
      }
      page.status = "idle";
      follow.listed([row("idle")]);
      await flush();

      expect(join.mock.lastCall).toEqual(["ended", expect.any(Function), news]);
    });

    it("is news once a join drew the thread", async () => {
      const { follow, join, page } = over();
      follow.listed([row("idle")]);
      await flush();
      follow.joined("t1", false);
      page.runId = "r8";
      follow.listed([{ ...row("idle"), updatedAt: 1 }]);
      await flush();

      expect(join.mock.calls.map(([, , heard]) => heard)).toEqual(["before", "news"]);
    });

    it("is not drawn when the chat's stream declared it, a restore drew it or the chat asked for it", async () => {
      const { follow, join, page } = over();
      follow.ran("t1", "r7");
      follow.listed([row("idle")]);
      await flush();
      page.runId = "r8";
      follow.drew("t1", "r8");
      follow.listed([{ ...row("idle"), updatedAt: 1 }]);
      await flush();

      expect(join).not.toHaveBeenCalled();
    });

    it("is not drawn again when the server goes back to the run before a start it let go of", async () => {
      const { follow, join, page } = over();
      follow.ran("t1", "r7");
      follow.ran("t1", "r8");
      page.runId = "r7";
      follow.listed([row("idle")]);
      await flush();

      expect(join).not.toHaveBeenCalled();
    });

    it("is another thread's own, though the two runs share an id", async () => {
      const { follow, join } = over();
      follow.drew("t2", "r7");
      follow.listed([row("idle")]);
      await flush();

      expect(join).toHaveBeenCalledOnce();
    });

    it("is drawn when it was found going and never declared, by an agent that cannot connect", async () => {
      const { follow, join, page } = over();
      page.status = "running";
      follow.listed([row("running")]);
      await flush();
      page.status = "idle";
      follow.listed([row("idle")]);
      await flush();

      expect(join.mock.calls.map(([status]) => status)).toEqual(["running", "ended"]);
    });

    it("is not looked for again until the open thread's row moves, or where a row has no date", async () => {
      const { follow, probes } = over();
      follow.listed([row("idle")]);
      await flush();
      follow.listed([row("idle")]);
      await flush();
      expect(probes.length).toBe(1);
      follow.listed([{ ...row("idle"), updatedAt: 1 }]);
      await flush();
      expect(probes.length).toBe(2);
      follow.listed([{ ...row("idle"), updatedAt: Number.NaN }]);
      await flush();
      follow.listed([{ ...row("idle"), updatedAt: Number.NaN }]);
      await flush();
      expect(probes.length).toBe(4);
    });

    it("is looked for on another thread whose row has the same date", async () => {
      let open = "t1";
      const { follow, probes } = over({ threadId: () => open });
      follow.listed([row("idle")]);
      await flush();
      open = "t2";
      follow.listed([{ ...row("idle"), threadId: "t2" }]);
      await flush();

      expect(probes).toEqual(["t1", "t2"]);
    });

    it("is looked for again by the same row when the server could not say", async () => {
      const answers: (RunProbe | null)[] = [null, { runId: "r7", status: "idle" }];
      const { follow, join } = over({
        runs: () =>
          ({ probe: () => Promise.resolve(answers.shift() ?? null) }) as unknown as DetachedRuns,
      });
      follow.listed([row("idle")]);
      await flush();
      follow.listed([row("idle")]);
      await flush();

      expect(join).toHaveBeenCalledOnce();
    });

    it("waits for the chat to be idle", async () => {
      let idle = false;
      const { follow, join } = over({ idle: () => idle });
      follow.listed([row("idle")]);
      await flush();
      expect(join).not.toHaveBeenCalled();
      idle = true;
      follow.idled();
      await flush();

      expect(join).toHaveBeenCalledOnce();
    });
  });

  it("asks again once idle when the chat became busy while the server was asked", async () => {
    let idle = true;
    const { follow, probes, join } = follower({
      idle: () => idle,
      runs: () =>
        ({
          probe: (threadId: string) => {
            probes.push(threadId);
            idle = probes.length > 1;
            return Promise.resolve({ runId: "r7", status: "running" });
          },
        }) as unknown as DetachedRuns,
    });
    follow.listed([row("running")]);
    await flush();
    expect(join).not.toHaveBeenCalled();

    idle = true;
    follow.idled();
    await flush();
    follow.idled();
    await flush();
    expect(probes).toEqual(["t1", "t1"]);
    expect(join).toHaveBeenCalledOnce();
  });

  it("polls only while the chat is idle on a thread something was sent in", async () => {
    vi.useFakeTimers();
    let idle = true;
    let threadId: string | null = null;
    const { follow, probes } = follower({ idle: () => idle, threadId: () => threadId });
    const stop = follow.start(new PollClock().wait);
    await vi.advanceTimersByTimeAsync(5000);
    expect(probes).toEqual([]);
    idle = false;
    threadId = "t1";
    await vi.advanceTimersByTimeAsync(5000);
    expect(probes).toEqual([]);
    idle = true;
    await vi.advanceTimersByTimeAsync(5000);
    stop();
    await vi.advanceTimersByTimeAsync(5000);

    expect(probes).toEqual(["t1"]);
  });

  /** A follower whose run log answers when told to, oldest request first. */
  function slow(overrides: Partial<RunFollowerHost> = {}): {
    follow: RunFollower;
    asked: string[];
    answer: () => Promise<void>;
  } {
    const asked: string[] = [];
    const waiting: (() => void)[] = [];
    const runs = {
      probe: (threadId: string): Promise<undefined> => {
        asked.push(threadId);
        return new Promise((resolve) => waiting.push(() => resolve(undefined)));
      },
    } as unknown as DetachedRuns;
    const answer = async (): Promise<void> => {
      waiting.shift()?.();
      await vi.advanceTimersByTimeAsync(0);
    };
    return { follow: follower({ runs: () => runs, ...overrides }).follow, asked, answer };
  }

  it("polls once more, not once per interval, after an answer slower than the interval", async () => {
    vi.useFakeTimers();
    const { follow, asked, answer } = slow();
    const stop = follow.start(new PollClock().wait);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(asked).toEqual(["t1"]);
    await answer();
    expect(asked).toEqual(["t1"]);
    await vi.advanceTimersByTimeAsync(5000);
    stop();
    expect(asked).toEqual(["t1", "t1"]);
  });

  it("answers a check with the one a list or a poll already makes of the thread", async () => {
    vi.useFakeTimers();
    const { follow, asked, answer } = slow();
    follow.listed([row("running")]);
    const checked = follow.check();
    await vi.advanceTimersByTimeAsync(0);
    await answer();
    expect(await checked).toBe(true);
    expect(asked).toEqual(["t1"]);
  });

  it("checks another thread after the one being checked, and that one once", async () => {
    vi.useFakeTimers();
    let threadId = "t1";
    const { follow, asked, answer } = slow({ threadId: () => threadId });
    const first = follow.check();
    threadId = "t2";
    const second = follow.check();
    await vi.advanceTimersByTimeAsync(0);
    expect(asked).toEqual(["t1"]);
    await answer();
    expect(asked).toEqual(["t1", "t2"]);
    const third = follow.check();
    await answer();
    expect(await Promise.all([first, second, third])).toEqual([true, true, true]);
    expect(asked).toEqual(["t1", "t2"]);
  });

  describe("with no run routes", () => {
    it("warns once at the poll's start, naming data-detach-runs, and not with routes", async () => {
      vi.useFakeTimers();
      const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
      const bare = follower({ runs: () => null });
      const stop = bare.follow.start(new PollClock().wait);
      await vi.advanceTimersByTimeAsync(5000);
      stop();
      expect(bare.join).not.toHaveBeenCalled();
      bare.follow.start(new PollClock().wait)();
      follower().follow.start(new PollClock().wait)();

      expect(warn).toHaveBeenCalledOnce();
      expect(String(warn.mock.calls[0]?.[0])).toContain("data-detach-runs");
      warn.mockRestore();
    });

    it("warns once of a list naming a run nobody here started", () => {
      const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
      const { follow } = follower({ runs: () => null });
      follow.listed([row("idle")]);
      expect(warn).not.toHaveBeenCalled();
      follow.listed([row("running")]);
      follow.listed([row("waiting")]);

      expect(warn).toHaveBeenCalledOnce();
      expect(String(warn.mock.calls[0]?.[0])).toContain("data-detach-runs");
      warn.mockRestore();
    });

    it("stays silent while the chat is busy, once it ran, and until a list clears its thread", () => {
      const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
      let idle = false;
      const { follow } = follower({ runs: () => null, idle: () => idle });
      follow.listed([row("running")]);
      follow.idled();
      idle = true;
      follow.listed([row("running")]);
      follow.ran("t1", "r1");
      follow.listed([row("running")]);
      expect(warn).not.toHaveBeenCalled();

      follow.listed([row("idle")]);
      follow.listed([row("running")]);
      expect(warn).toHaveBeenCalledOnce();
      warn.mockRestore();
    });

    it("stays silent of a list still echoing a run the chat's own stream declared", () => {
      const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
      const { follow } = follower({ runs: () => null });
      follow.ran("t1", "r1");
      follow.listed([row("running")]);

      expect(warn).not.toHaveBeenCalled();
      warn.mockRestore();
    });

    it("forgets what it ran once the open thread is another", () => {
      const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
      let open = "t1";
      const { follow } = follower({ runs: () => null, threadId: () => open });
      follow.ran("t1", "r1");
      open = "t2";
      follow.listed([]);
      open = "t1";
      follow.listed([row("running")]);

      expect(warn).toHaveBeenCalledOnce();
      warn.mockRestore();
    });
  });
});

describe("RunFollower.approvalsUnknown", () => {
  /** A follower whose run log answers `page`, or that has no run routes for `null`. */
  function following(page: { current: RunProbe | null | undefined } | null) {
    const state = { idle: true, threadId: "t1" };
    const runs = { probe: () => Promise.resolve(page?.current) } as unknown as DetachedRuns;
    const made = follower({
      runs: () => (page === null ? null : runs),
      idle: () => state.idle,
      threadId: () => state.threadId,
    });
    const listed = async (status: string): Promise<void> => {
      made.follow.listed([row(status)]);
      await flush();
    };
    return { ...made, state, listed };
  }

  /** What a restore of `t1` tells the follower: the run log's answer, then that it could not ask. */
  function restore(follow: RunFollower, page: RunProbe | null | undefined): boolean {
    follow.restoring();
    follow.restored("t1", page);
    return follow.approvalsUnknown("t1");
  }

  it.each([
    [{ runId: "r3", status: "waiting" }, true],
    [undefined, true],
    [{ runId: "r3", status: "a status of a later server" }, true],
    [{ runId: "r3", status: "running" }, false],
    [{ runId: "r3", status: "idle" }, false],
    [{ runId: "r3", status: "failed" }, false],
    [null, false],
  ])("reads a run the log answered %o of as one that may wait: %s", (page, may) => {
    const { follow } = following({ current: page });
    expect(restore(follow, page)).toBe(may);
  });

  it("forgets what the log said of the restore before", () => {
    const { follow } = following({ current: null });
    restore(follow, { runId: "r3", status: "idle" });
    follow.restoring();

    expect(follow.approvalsUnknown("t1")).toBe(true);
  });

  it("joins the parked run it knows once more, and again when that join drew nothing", async () => {
    const page = { runId: "r3", status: "waiting" };
    const { follow, join, listed } = following({ current: page });
    restore(follow, page);
    await listed("waiting");
    expect(join.mock.lastCall?.[0]).toBe("waiting");
    join.mock.lastCall?.[1]();
    await listed("waiting");
    expect(join).toHaveBeenCalledTimes(2);
    await listed("waiting");
    expect(join).toHaveBeenCalledTimes(2);
  });

  it("asks of an idle row it asked about before", async () => {
    const page: { current: RunProbe | undefined } = { current: { runId: "r3", status: "idle" } };
    const { follow, join, listed } = following(page);
    await listed("idle");
    restore(follow, undefined);
    await listed("idle");

    expect(join).toHaveBeenCalledTimes(2);
  });

  it("joins a run going once, though the approvals were unknown", async () => {
    const page = { current: { runId: "r3", status: "running" } };
    const { follow, join, listed } = following(page);
    restore(follow, undefined);
    await listed("running");
    await listed("running");

    expect(join).toHaveBeenCalledOnce();
  });

  it.each(["waiting", "idle", "failed"])(
    "restores on a list alone that says %s",
    async (status) => {
      const { follow, join, listed } = following(null);
      follow.restoring();
      follow.approvalsUnknown("t1");
      await listed(status);
      const joined = status === "idle" ? "ended" : status;
      expect(join.mock.calls).toEqual([[joined, expect.any(Function), "before"]]);

      join.mock.lastCall?.[1](true);
      await listed(status);
      expect(join).toHaveBeenCalledOnce();
    },
  );

  it("restores on a list alone that does not name the thread, as one whose run is over", async () => {
    const { follow, join } = following(null);
    follow.restoring();
    follow.approvalsUnknown("t1");
    follow.listed([]);

    expect(join.mock.calls).toEqual([["ended", expect.any(Function), "before"]]);
  });

  it("restores again on a list alone when the join drew nothing", async () => {
    const { follow, join, listed } = following(null);
    follow.restoring();
    follow.approvalsUnknown("t1");
    await listed("waiting");
    join.mock.lastCall?.[1]();
    await listed("waiting");

    expect(join).toHaveBeenCalledTimes(2);
  });

  it.each([
    ["one parked", ["waiting"], ["waiting"]],
    ["one over", ["idle"], ["ended"]],
    ["one parked that then went on", ["waiting", "running"], []],
  ])(
    "restores once idle on a list alone that came before the approvals were unknown: %s",
    async (_name, lists, joins) => {
      const { follow, join, state, listed } = following(null);
      follow.restoring();
      state.idle = false;
      for (const status of lists) {
        await listed(status);
      }
      follow.approvalsUnknown("t1");
      state.idle = true;
      follow.idled();
      follow.idled();

      expect(join.mock.calls.map(([status]) => status)).toEqual(joins);
    },
  );

  it("restores nothing of a list that came before a restore that learned the approvals", async () => {
    const { follow, join, state, listed } = following(null);
    follow.restoring();
    state.idle = false;
    await listed("waiting");
    state.idle = true;
    follow.idled();
    follow.approvalsUnknown("t1");
    follow.idled();

    expect(join).not.toHaveBeenCalled();
  });

  it("leaves a list that came before the restore began to the next check", async () => {
    const { follow, join, state, listed } = following(null);
    await listed("waiting");
    state.idle = false;
    follow.restoring();
    follow.approvalsUnknown("t1");
    state.idle = true;
    follow.idled();

    expect(join).not.toHaveBeenCalled();
  });

  it("joins once of a list that came while busy when there is a run log to ask", async () => {
    const { follow, join, state, listed } = following({
      current: { runId: "r3", status: "waiting" },
    });
    state.idle = false;
    await listed("waiting");
    follow.approvalsUnknown("t1");
    state.idle = true;
    follow.idled();
    await flush();

    expect(join).toHaveBeenCalledOnce();
  });

  it("forgets a list that came during a restore the person left", async () => {
    const { follow, join, state, listed } = following(null);
    follow.restoring();
    state.idle = false;
    await listed("waiting");
    follow.restoring();
    follow.approvalsUnknown("t1");
    state.idle = true;
    follow.idled();

    expect(join).not.toHaveBeenCalled();
  });

  it("leaves a list that came during a restore that drew nothing to the next one", async () => {
    const { follow, join, state, listed } = following(null);
    follow.restoring();
    follow.approvalsUnknown("t1");
    await listed("waiting");
    state.idle = false;
    await listed("waiting");
    join.mock.lastCall?.[1]();
    state.idle = true;
    follow.idled();
    expect(join).toHaveBeenCalledOnce();

    await listed("waiting");
    expect(join).toHaveBeenCalledTimes(2);
  });

  it("restores nothing of a list that came for another thread", async () => {
    const { follow, join, state, listed } = following(null);
    follow.restoring();
    state.idle = false;
    await listed("waiting");
    state.threadId = "t2";
    follow.approvalsUnknown("t2");
    state.idle = true;
    follow.idled();

    expect(join).not.toHaveBeenCalled();
  });

  it("restores once more when the run log does not answer a check", async () => {
    const page: { current: RunProbe | undefined } = { current: undefined };
    const { follow, join, listed } = following(page);
    restore(follow, undefined);
    await listed("waiting");

    expect(join.mock.calls).toEqual([["ended", expect.any(Function), "before"]]);
  });

  it("restores nothing on a list alone once a later restore learned what the run waits on", async () => {
    const { follow, join, listed } = following(null);
    follow.restoring();
    follow.approvalsUnknown("t1");
    follow.restoring();
    await listed("waiting");

    expect(join).not.toHaveBeenCalled();
  });

  it("restores nothing on a list alone in a chat nothing was sent in", async () => {
    const { follow, join } = follower({ runs: () => null, threadId: () => null });
    follow.listed([row("waiting")]);
    await flush();

    expect(join).not.toHaveBeenCalled();
  });

  it("restores nothing on a list alone while the run goes on, the chat is busy or shows another", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const { follow, join, state, listed } = following(null);
    follow.restoring();
    follow.approvalsUnknown("t1");
    await listed("running");
    state.idle = false;
    await listed("waiting");
    state.idle = true;
    state.threadId = "t2";
    await listed("waiting");
    expect(join).not.toHaveBeenCalled();

    state.threadId = "t1";
    await listed("waiting");
    expect(join).toHaveBeenCalledOnce();
    warn.mockRestore();
  });

  it("restores nothing for a log with no run once the person moved on while it was asked", async () => {
    const { follow, join, state } = following({ current: null });
    restore(follow, undefined);
    follow.listed([row("waiting")]);
    state.threadId = "t2";
    await flush();

    expect(join).not.toHaveBeenCalled();
  });

  it("looks no more once the chat asked for a run of its own", async () => {
    const page = { runId: "r3", status: "waiting" };
    const { follow, join, listed } = following({ current: page });
    restore(follow, page);
    follow.drew("t1", "r4");
    await listed("waiting");

    expect(join).not.toHaveBeenCalled();
  });
});

describe("RunFollower.lost", () => {
  /** A follower on `t1`, whose log names `r1` over, once `during` its stream said something. */
  async function afterStream(during: (follow: RunFollower) => void): Promise<unknown[][]> {
    const { follow, join } = follower({
      runs: () =>
        ({
          probe: () => Promise.resolve({ runId: "r1", status: "idle" }),
        }) as unknown as DetachedRuns,
    });
    during(follow);
    await follow.check();
    await follow.check();
    return join.mock.calls.map(([status, , heard]) => [status, heard]);
  }

  it("draws a run once it is over whose stream was lost part way", async () => {
    const joined = await afterStream((follow) => {
      follow.streams("t1", "r1");
      follow.lost("t1");
    });

    expect(joined).toEqual([["ended", "lost"]]);
  });

  it("draws it too when another thread's run, left behind, failed first", async () => {
    const joined = await afterStream((follow) => {
      follow.streams("t1", "r1");
      follow.lost("t2");
      follow.lost("t1");
    });

    expect(joined).toEqual([["ended", "lost"]]);
  });

  it.each<[string, (follow: RunFollower) => void]>([
    ["is still read", (follow) => follow.streams("t1", "r1")],
    [
      "had said how the run ended",
      (follow) => {
        follow.streams("t1", "r1");
        follow.ended();
        follow.lost("t1");
      },
    ],
    [
      "was another thread's",
      (follow) => {
        follow.streams("t1", "r1");
        follow.lost("t2");
      },
    ],
    [
      "was for a run before the one a restore found waiting",
      (follow) => {
        follow.streams("t1", "r0");
        follow.ran("t1", "r1");
        follow.lost("t1");
      },
    ],
  ])("draws nothing over the chat's run when its stream %s", async (_, during) => {
    expect(await afterStream(during)).toEqual([]);
  });

  it("does not join a lost run while it goes on", async () => {
    const { follow, join } = follower();
    follow.streams("t1", "r1");
    follow.lost("t1");
    await follow.check();

    expect(join).not.toHaveBeenCalled();
  });
});

describe("RunFollower while the chat offers an approval", () => {
  /** A chat that offers what `r1` asked for, on a server that answers with `state`. */
  function offering(state: {
    threadId?: string;
    runs?: boolean;
    offering?: boolean;
    elsewhere?: boolean;
    leftOpen?: boolean;
    page?: RunProbe;
  }): ReturnType<typeof follower> & { asked: Mock<RunFollowerHost["answeredElsewhere"]> } {
    const asked = vi.fn((_: string) => Promise.resolve(state.elsewhere ?? true));
    const made = follower({
      threadId: () => state.threadId ?? "t1",
      runs: () =>
        state.runs === false
          ? null
          : ({
              probe: () => Promise.resolve(state.page ?? { runId: "r2", status: "running" }),
            } as unknown as DetachedRuns),
      idle: () => false,
      offering: () => state.offering ?? true,
      answeredElsewhere: asked,
      leftOpen: () => state.leftOpen ?? false,
    });
    made.follow.restored("t1", { runId: "r1", status: "waiting" });
    return { ...made, asked };
  }

  it("joins a later run once the server no longer waits on it", async () => {
    const { follow, join } = offering({});

    expect(await follow.check()).toBe(true);
    expect(join.mock.calls).toEqual([["running", expect.any(Function), "news"]]);
  });

  it("asks nothing more while the log names the run that asked", async () => {
    const { follow, join, asked } = offering({ page: { runId: "r1", status: "waiting" } });
    await follow.check();

    expect(asked).not.toHaveBeenCalled();
    expect(join).not.toHaveBeenCalled();
  });

  it("marks nothing while the server still waits on it, so the next look asks again", async () => {
    const state = { elsewhere: false };
    const { follow, join } = offering(state);
    await follow.check();
    expect(join).not.toHaveBeenCalled();
    state.elsewhere = true;
    await follow.check();

    expect(join).toHaveBeenCalledOnce();
  });

  it("does not ask about an approval once the chat is idle", async () => {
    const state = { offering: false };
    const { follow, asked, join } = offering(state);
    expect(await follow.check()).toBe(false);

    const idle = follower({ answeredElsewhere: asked });
    await idle.follow.check();
    expect(idle.join).toHaveBeenCalledOnce();
    expect(asked).not.toHaveBeenCalled();
    expect(join).not.toHaveBeenCalled();
  });

  it.each([
    ["running", 0],
    ["idle", 1],
  ])(
    "leaves a run found %s after a Stop left its approval open for %i joins",
    async (status, joins) => {
      const { follow, join } = offering({ leftOpen: true, page: { runId: "r2", status } });
      await follow.check();

      expect(join).toHaveBeenCalledTimes(joins);
    },
  );

  describe("with no run routes", () => {
    it.each([
      ["idle", "ended"],
      ["failed", "failed"],
      ["running", "running"],
      ["waiting", "waiting"],
    ])("asks on a list that says %s", async (status, joined) => {
      const { follow, join } = offering({ runs: false });
      follow.listed([row("waiting")]);
      await flush();
      join.mockClear();
      follow.listed([row(status)]);
      await flush();

      expect(join.mock.calls).toEqual([[joined, expect.any(Function), "news"]]);
    });

    it("asks nothing on a list without the thread, nor on one that may name the run that asked", async () => {
      const { follow, asked } = offering({ runs: false });
      follow.listed([]);
      follow.listed([row("running")]);
      await flush();
      expect(asked).not.toHaveBeenCalled();

      follow.listed([row("waiting")]);
      follow.listed([row("running")]);
      await flush();
      expect(asked).toHaveBeenCalledTimes(2);
    });

    it.each<[string, Parameters<typeof offering>[0], Parameters<typeof offering>[0]]>([
      ["the server still waits on it", { elsewhere: false }, {}],
      ["the person moved on meanwhile", {}, { threadId: "t2" }],
      ["the person answered it meanwhile", {}, { offering: false }],
    ])("joins nothing when %s", async (_, first, then) => {
      const state: Parameters<typeof offering>[0] = { runs: false, ...first };
      const { follow, join, asked } = offering(state);
      follow.listed([row("idle")]);
      Object.assign(state, then);
      await flush();

      expect(asked).toHaveBeenCalledOnce();
      expect(join).not.toHaveBeenCalled();
    });

    it("draws the run it went on with once a list says that is over", () => {
      const { follow, join } = follower({ runs: () => null });
      follow.joined("t1", true);
      follow.listed([row("idle")]);
      expect(join.mock.calls).toEqual([["ended", expect.any(Function), "news"]]);

      // The restore it set off drew nothing, so the next list sets off another.
      follow.restoring();
      join.mock.lastCall?.[1]();
      follow.listed([{ ...row("idle"), updatedAt: 1 }]);
      expect(join).toHaveBeenCalledTimes(2);
      expect(join.mock.lastCall?.[2]).toBe("news");
    });

    it("owes no news of a run on a thread opened again since", () => {
      const { follow, join } = follower({ runs: () => null });
      follow.joined("t1", true);
      follow.restoring();
      follow.approvalsUnknown("t1");
      follow.listed([row("idle")]);

      expect(join.mock.calls).toEqual([["ended", expect.any(Function), "before"]]);
    });

    it("restores nothing again after a join of one that is over", () => {
      const { follow, join } = follower({ runs: () => null });
      follow.joined("t1", false);
      follow.listed([row("idle")]);

      expect(join).not.toHaveBeenCalled();
    });
  });

  it("restores nothing again for a run that goes on, which the run routes follow", async () => {
    const { follow, join } = follower();
    follow.ran("t1", "r1");
    follow.joined("t1", true);
    await follow.check();

    expect(join).not.toHaveBeenCalled();
  });
});
