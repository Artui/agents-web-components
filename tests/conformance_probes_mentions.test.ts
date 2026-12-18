// @vitest-environment node
import { afterEach, describe, expect, it } from "vitest";
import { main } from "../src/conformance/cli.js";
import { probe } from "../src/conformance/run_probe.js";
import type { ProbeReport } from "../src/conformance/types.js";
import {
  djangoAgUiRecordings,
  type Recorded,
  type Replay,
  type Responder,
  startReplay,
} from "./conformance/replay_server.js";

let replay: Replay | undefined;

afterEach(async () => {
  await replay?.close();
  replay = undefined;
});

type Trigger = { name: string; trigger: string; label: string };

const PEOPLE: Trigger = { name: "people", trigger: "@", label: "People" };
const THREADS: Trigger = { name: "threads", trigger: "#", label: "Conversations" };
const ANA = { id: "42", kind: "person", label: "Ana Silva", description: "Sales" };

/** A small mentions server as the page describes it: the list, and a search by trigger name. */
function mentions(triggers: unknown, matches: unknown = [ANA]): Responder {
  return (request) => {
    const query = new URL(request.path, "http://mentions.test").searchParams;
    const name = query.get("trigger");
    if (name === null) {
      return { status: 200, body: triggers };
    }
    const known = Array.isArray(triggers) && triggers.some((each) => each.name === name);
    return known ? { status: 200, body: matches } : { status: 404, body: { error: "no trigger" } };
  };
}

async function run(
  served: Responder | Recorded,
  params: Record<string, string> = {},
): Promise<ProbeReport> {
  replay = await startReplay(new Map([["mentions GET ", served]]));
  return probe({ urls: replay.urls, params });
}

function surface(report: ProbeReport) {
  const found = report.surfaces.find((each) => each.name === "mentions");
  return found as NonNullable<typeof found>;
}

function searches(): string[] {
  return (replay as Replay).requests.map((request) => request.path).filter((p) => p.includes("?"));
}

describe("the mentions surface under the probe", () => {
  it("is listed at level null, gated by its own URL, and the command takes that URL", async () => {
    replay = await startReplay(new Map());
    const report = await probe({ urls: replay.urls });
    expect(surface(report)).toMatchObject({ level: null, state: "unconfigured", routes: [] });
    const out: string[] = [];
    await main(["--help"], { stdout: (text) => out.push(text), stderr: () => undefined });
    expect(out.join("")).toContain("  --data-mentions-url\n");
  });

  it("passes a server that follows the page, searching its first trigger by name with an empty q", async () => {
    const report = await run(mentions([PEOPLE, THREADS]));
    expect(surface(report).routes).toMatchObject([
      { path: "", state: "pass", pointer: "mentions.schema.json#/$defs/triggers" },
      {
        path: "?trigger={trigger}&q=",
        state: "pass",
        pointer: "mentions.schema.json#/$defs/matches",
      },
    ]);
    expect(searches()).toEqual(["/mentions/?trigger=people&q="]);
    expect(surface(report).state).toBe("pass");
    expect(report.ok).toBe(true);
  });

  it("names the trigger in the query by its name, encoded, never by its character", async () => {
    await run(mentions([{ ...THREADS, name: "my threads&more" }, PEOPLE]));
    expect(searches()).toEqual(["/mentions/?trigger=my%20threads%26more&q="]);
  });

  it.each([
    ["two characters", "@@"],
    ["the skills' slash", "/"],
    ["a letter", "a"],
    ["a letter beyond ASCII", "\u00e9"],
    ["a digit beyond ASCII", "\u0663"],
    ["a digit", "7"],
    ["whitespace", " "],
    ["nothing", ""],
  ])("fails a list whose trigger is %s", async (_, trigger) => {
    const report = await run(mentions([PEOPLE, { ...THREADS, trigger }]));
    expect(surface(report).routes[0]).toMatchObject({ state: "fail" });
    expect(surface(report).routes[0]?.errors.join(" ")).toContain("/1/trigger");
    expect(surface(report).state).toBe("fail");
    expect(report.ok).toBe(false);
  });

  it.each([
    ["a vulgar fraction", "\u00bd"],
    ["a superscript", "\u00b2"],
    ["a roman numeral", "\u216b"],
  ])("accepts %s as a trigger, which is a number but no digit", async (_, trigger) => {
    const report = await run(mentions([PEOPLE, { ...THREADS, trigger }]));
    expect(surface(report).routes[0]).toMatchObject({ state: "pass" });
  });

  it("fails a list where two entries share a trigger, or a name", async () => {
    const shared = await run(mentions([PEOPLE, { ...THREADS, trigger: "@" }]));
    expect(surface(shared).routes[0]).toMatchObject({
      state: "fail",
      errors: ['/1/trigger repeats /0/trigger, "@"'],
    });
    await replay?.close();
    const named = await run(mentions([PEOPLE, { ...THREADS, name: "people" }]));
    expect(surface(named).routes[0]?.errors).toEqual(['/1/name repeats /0/name, "people"']);
    expect(named.ok).toBe(false);
  });

  it("fails a search whose match has no id", async () => {
    const { id: _, ...anonymous } = ANA;
    const report = await run(mentions([PEOPLE], [anonymous]));
    expect(surface(report).routes[1]).toMatchObject({
      state: "fail",
      pointer: "mentions.schema.json#/$defs/matches",
    });
    expect(surface(report).routes[1]?.errors.join(" ")).toContain(
      "/0 must have required property 'id'",
    );
    expect(report.ok).toBe(false);
  });

  it("reports the search skipped, not failed, for a server that offers no trigger", async () => {
    const report = await run(mentions([]));
    expect(surface(report).routes).toMatchObject([
      { state: "pass", warnings: ['listed zero rows at "": nothing was checked'] },
      { state: "skipped", reason: "the list names no trigger to search" },
    ]);
    expect(searches()).toEqual([]);
    expect(surface(report).state).toBe("pass");
    expect(report.ok).toBe(true);
  });

  it("searches the trigger a --param names, whatever the list says", async () => {
    const report = await run(mentions([PEOPLE, THREADS]), { trigger: "threads" });
    expect(searches()).toEqual(["/mentions/?trigger=threads&q="]);
    expect(surface(report).state).toBe("pass");
  });

  it("skips the search when the list fails, having nothing to search by", async () => {
    const report = await run({ status: 200, body: { triggers: [PEOPLE] } });
    expect(surface(report).routes).toMatchObject([
      { state: "fail" },
      { state: "skipped", reason: "no value for {trigger}" },
    ]);
  });

  it("fails the list with what was thrown when the server cannot be reached", async () => {
    const report = await probe({
      urls: { "data-mentions-url": "http://mentions.test/" },
      fetch: () => Promise.reject(new Error("connection refused")),
    });
    expect(surface(report).routes[0]).toMatchObject({
      state: "fail",
      reason: "connection refused",
    });
  });

  it("changes no existing server's level, whether the surface is served, passes or fails", async () => {
    replay = await startReplay(djangoAgUiRecordings());
    const without = await probe({ urls: replay.urls, params: replay.params });
    await replay.close();
    const served = new Map<string, Recorded | Responder>(djangoAgUiRecordings());
    served.set("mentions GET ", mentions([PEOPLE]));
    replay = await startReplay(served);
    const withMentions = await probe({ urls: replay.urls, params: replay.params });
    expect(without.level).toBe(2);
    expect(withMentions.level).toBe(without.level);
    expect(surface(withMentions).state).toBe("pass");
    replay.set("mentions GET ", mentions([{ ...PEOPLE, trigger: "/" }]));
    const failing = await probe({ urls: replay.urls, params: replay.params });
    expect(surface(failing).state).toBe("fail");
    expect(failing.level).toBe(without.level);
  });
});
