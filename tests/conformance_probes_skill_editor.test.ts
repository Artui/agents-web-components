// @vitest-environment node
import { afterEach, describe, expect, it } from "vitest";
import { skillEditorProbe } from "../src/conformance/probes/skill_editor.js";
import { probe } from "../src/conformance/run_probe.js";
import {
  djangoAgUiRecordings,
  mutated,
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

function recordings(): Map<string, Recorded> {
  return new Map([...djangoAgUiRecordings()].filter(([key]) => key.startsWith("skill-editor ")));
}

async function run(served: Map<string, Recorded | Responder>, writes = false) {
  replay = await startReplay(served);
  const report = await probe(
    { urls: replay.urls, params: replay.params, writes },
    { "skill-editor": skillEditorProbe },
  );
  const surface = report.surfaces.find((each) => each.name === "skill-editor");
  return surface as NonNullable<typeof surface>;
}

describe("skillEditorProbe", () => {
  it("passes every recorded route under writes", async () => {
    const surface = await run(recordings(), true);

    expect(surface.routes.map((route) => route.state)).toEqual([
      "pass",
      "pass",
      "pass",
      "pass",
      "pass",
      "skipped",
    ]);
  });

  it("only lists without writes", async () => {
    const surface = await run(recordings());

    expect(surface.routes.map((route) => route.state)).toEqual([
      "pass",
      "pass",
      "skipped",
      "skipped",
      "skipped",
      "skipped",
    ]);
  });

  const sentNames = () =>
    (replay?.requests ?? [])
      .filter((request) => request.method === "POST" || request.method === "PUT")
      .map((request) => (JSON.parse(request.body) as { name: string }).name);

  it("creates and replaces under one name, new on each run", async () => {
    await run(recordings(), true);
    const first = sentNames();
    await replay?.close();
    await run(recordings(), true);
    const second = sentNames();

    expect(first[0]).toMatch(/^agui-conformance-[0-9a-f]{8}$/);
    expect(first).toEqual([first[0], first[0]]);
    expect(second[0]).not.toBe(first[0]);
  });

  it("writes only to the skill it created, not one the params name", async () => {
    replay = await startReplay(recordings());

    await probe(
      { urls: replay.urls, params: { skill: "someone-elses" }, writes: true },
      { "skill-editor": skillEditorProbe },
    );

    expect(replay.requests.filter((request) => request.path.includes("someone-elses"))).toEqual([]);
    expect(replay.requests).toHaveLength(5);
  });

  /** A server whose skill is `placed`, and whose PATCH is `toggle`'s answer or `move`'s. */
  function placing(
    placed: object,
    move: (scope: string) => Recorded,
    toggle: (toggled: Recorded) => Recorded = (toggled) => toggled,
  ) {
    const served = new Map<string, Recorded | Responder>(recordings());
    const created = recordings().get("skill-editor POST ");
    const toggled = mutated(recordings().get("skill-editor PATCH {skill}/"), (body: object) =>
      Object.assign(body, placed),
    );
    served.set(
      "skill-editor POST ",
      mutated(created, (body: object) => Object.assign(body, placed)),
    );
    served.set("skill-editor PATCH {skill}/", (request) => {
      const { scope } = JSON.parse(request.body) as { scope?: string };
      return scope === undefined ? toggle(toggled) : move(scope);
    });
    return served;
  }
  const older = () => ({ status: 400, body: { error: "enabled must be a boolean" } });
  const answering = (scope: string) =>
    mutated(recordings().get("skill-editor PATCH {skill}/"), (body: object) =>
      Object.assign(body, { scope }),
    );
  const patches = () =>
    (replay?.requests ?? [])
      .filter((request) => request.method === "PATCH")
      .map((request) => JSON.parse(request.body) as unknown);

  it.each([
    ["carry no scopes", {}],
    ["carry no scopes but a scope", { scope: "personal" }],
    ["may go nowhere", { scope: "personal", scopes: [] }],
    ["may go only where they are", { scope: "personal", scopes: ["personal"] }],
  ])("sends no move to a server whose skills %s, and passes it", async (_, placed) => {
    const surface = await run(placing(placed, older), true);

    expect(surface.state).toBe("pass");
    expect(surface.routes.at(-1)).toMatchObject({
      state: "skipped",
      reason: "no value for {scope}",
    });
    expect(patches()).toEqual([{ enabled: false }]);
  });

  it("moves the skill it turned off to the first scope that is not its own", async () => {
    const placed = { scope: "personal", scopes: ["personal", "shared", "team"] };
    const surface = await run(placing(placed, answering), true);

    expect(surface.routes.map((route) => route.state)).toEqual(Array(6).fill("pass"));
    expect(patches()).toEqual([{ enabled: false }, { scope: "shared" }]);
  });

  it.each<[string, (toggled: Recorded) => Recorded]>([
    ["answered 500", () => ({ status: 500, body: { error: "no" } })],
    ["answered with no body", () => ({ status: 500, body: undefined })],
    [
      "answered with the skill still on",
      (toggled) => mutated(toggled, (body: object) => Object.assign(body, { enabled: true })),
    ],
  ])("never moves a skill whose turning off was %s", async (_, toggle) => {
    const placed = { scope: "personal", scopes: ["shared"] };
    const surface = await run(placing(placed, answering, toggle), true);

    expect(surface.routes.at(-1)?.state).toBe("skipped");
    expect(patches()).toEqual([{ enabled: false }]);
  });

  it.each([
    ["refused", older, "answered 400"],
    ["answered where the skill was", () => answering("personal"), "asked for scope shared"],
  ])("fails a move that is offered and %s", async (_, move, reason) => {
    const surface = await run(placing({ scope: "personal", scopes: ["shared"] }, move), true);

    expect(surface.routes.at(-1)?.state).toBe("fail");
    expect(surface.routes.at(-1)?.reason).toContain(reason);
  });

  it("reads a move answered 404 as absent", async () => {
    const gone = () => ({ status: 404, body: { error: "not found" } });
    const surface = await run(placing({ scope: "personal", scopes: ["shared"] }, gone), true);

    expect(surface.routes.at(-1)?.state).toBe("absent");
    expect(surface.state).toBe("pass");
  });

  it("never moves to a scope the params name", async () => {
    replay = await startReplay(placing({}, answering));

    await probe(
      { urls: replay.urls, params: { scope: "shared" }, writes: true },
      { "skill-editor": skillEditorProbe },
    );

    expect(patches()).toEqual([{ enabled: false }]);
  });

  /** A server whose two lists answer what `lists` says, each given the recorded skills. */
  function listing(lists: (asked: boolean, skills: object[]) => Recorded) {
    const list = recordings().get("skill-editor GET ") as Recorded;
    const { skills } = list.body as { skills: object[] };
    return new Map<string, Recorded | Responder>([
      ["skill-editor GET ", (request) => lists(request.path.endsWith("?include=readonly"), skills)],
    ]);
  }
  const readOnly = (skills: object[]) => ({
    status: 200,
    body: { skills: [...skills, { ...skills[0], id: "102", editable: false }] },
  });

  it("passes a server that sends read-only skills to the request that asks for them", async () => {
    const surface = await run(
      listing((asked, skills) => (asked ? readOnly(skills) : { status: 200, body: { skills } })),
    );

    expect(replay?.requests.map((request) => request.path)).toEqual([
      "/skill-editor/",
      "/skill-editor/?include=readonly",
    ]);
    expect(surface.state).toBe("pass");
  });

  it("fails a server that sends them to a request that does not", async () => {
    const surface = await run(listing((_, skills) => readOnly(skills)));

    expect(surface.routes.slice(0, 2).map((route) => route.state)).toEqual(["fail", "pass"]);
    expect(surface.routes[0]?.reason).toContain("did not ask for: 102");
  });

  it.each([400, 404, 405])(
    "reads a list of read-only skills answered %i as absent",
    async (status) => {
      const surface = await run(
        listing((asked, skills) => (asked ? { status } : { status: 200, body: { skills } })),
      );

      expect(surface.routes.slice(0, 2).map((route) => route.state)).toEqual(["pass", "absent"]);
      expect(surface.state).toBe("pass");
    },
  );

  it("fails a list of read-only skills answered 500", async () => {
    const surface = await run(
      listing((asked, skills) => (asked ? { status: 500 } : { status: 200, body: { skills } })),
    );

    expect(surface.routes[1]).toMatchObject({ state: "fail", reason: "answered 500" });
  });

  it("passes a plain list whose skills say they may be edited", async () => {
    const surface = await run(
      listing((_, skills) => ({
        status: 200,
        body: { skills: skills.map((skill) => ({ ...skill, editable: true })) },
      })),
    );

    expect(surface.routes[0]?.state).toBe("pass");
  });

  it("keeps the schema error of a plain list that is malformed", async () => {
    const surface = await run(listing(() => ({ status: 200, body: {} })));

    expect(surface.routes[0]?.state).toBe("fail");
    expect(surface.routes[0]?.errors.join(" ")).toContain("skills");
    expect(surface.routes[0]?.reason).toBeUndefined();
  });

  it("fails a recorded body without body", async () => {
    const served = recordings();
    served.set(
      "skill-editor GET ",
      mutated(served.get("skill-editor GET "), (body: { skills: { body?: string }[] }) => {
        delete body.skills[0]?.body;
      }),
    );

    const surface = await run(served);

    expect(surface.state).toBe("fail");
    expect(surface.routes[0]).toMatchObject({
      state: "fail",
      pointer: "skill-editor.schema.json#/$defs/list",
    });
    expect(surface.routes[0]?.errors.join(" ")).toContain("body");
  });
});
