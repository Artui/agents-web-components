// @vitest-environment node
import { afterEach, describe, expect, it } from "vitest";
import { attachmentsProbe } from "../src/conformance/probes/attachments.js";
import { probe } from "../src/conformance/run_probe.js";
import {
  djangoAgUiRecordings,
  mutated,
  type Recorded,
  type Replay,
  startReplay,
} from "./conformance/replay_server.js";

let replay: Replay | undefined;

afterEach(async () => {
  await replay?.close();
  replay = undefined;
});

function recordings(): Map<string, Recorded> {
  return new Map([...djangoAgUiRecordings()].filter(([key]) => key.startsWith("attachments ")));
}

async function run(served: Map<string, Recorded>, writes = false) {
  replay = await startReplay(served);
  const report = await probe(
    { urls: replay.urls, params: replay.params, writes },
    { attachments: attachmentsProbe },
  );
  const surface = report.surfaces.find((each) => each.name === "attachments");
  return surface as NonNullable<typeof surface>;
}

describe("attachmentsProbe", () => {
  it("passes the recorded upload under writes", async () => {
    const surface = await run(recordings(), true);

    expect(surface.routes.map((route) => route.state)).toEqual(["pass"]);
  });

  it("uploads nothing without writes", async () => {
    const surface = await run(recordings());

    expect(surface.routes.map((route) => route.state)).toEqual(["skipped"]);
  });

  it("fails a recorded body without id", async () => {
    const served = recordings();
    served.set(
      "attachments POST ",
      mutated(served.get("attachments POST "), (body: { id?: string }) => {
        delete body.id;
      }),
    );

    const surface = await run(served, true);

    expect(surface.state).toBe("fail");
    expect(surface.routes[0]).toMatchObject({
      state: "fail",
      pointer: "attachments.schema.json#/$defs/ref",
    });
    expect(surface.routes[0]?.errors.join(" ")).toContain("id");
  });
});

describe("attachmentsProbe: a type the server refuses", () => {
  const UPLOAD = "attachments POST ";

  async function refused(answer: Recorded) {
    const served = recordings();
    served.set(UPLOAD, answer);
    replay = await startReplay(served);
    const report = await probe({ urls: replay.urls, writes: true });
    const surface = report.surfaces.find((each) => each.name === "attachments");
    return { report, route: surface?.routes[0], state: surface?.state };
  }

  it("reads a 415 with the contract's error body as skipped, naming the type sent", async () => {
    const { route, state, report } = await refused({
      status: 415,
      body: { error: "content type 'text/plain' is not allowed" },
    });

    expect(route).toMatchObject({ state: "skipped", status: 415 });
    expect(route?.reason).toContain("text/plain");
    expect(state).toBe("skipped");
    expect(
      report.surfaces.some((each) => each.state === "fail" && each.name === "attachments"),
    ).toBe(false);
  });

  it("sends the type the reason names", async () => {
    await refused({ status: 415, body: { error: "no" } });

    const upload = replay?.requests.find((request) => request.path === "/attachments/");
    expect(upload?.body).toContain("Content-Type: text/plain");
  });

  it.each([
    ["a 415 without a body", { status: 415 }],
    ["a 415 whose body is not the contract's error", { status: 415, body: { detail: "no" } }],
    ["a 400 with an error body", { status: 400, body: { error: "no file" } }],
    ["a 413 with an error body", { status: 413, body: { error: "too big" } }],
    ["a 500 with an error body", { status: 500, body: { error: "boom" } }],
  ] as [string, Recorded][])("still fails %s", async (_label, answer) => {
    const { route, state } = await refused(answer);

    expect(route).toMatchObject({ state: "fail", status: answer.status });
    expect(route?.reason).toBe(`answered ${answer.status}`);
    expect(state).toBe("fail");
  });

  it("fails an upload that cannot be sent", async () => {
    replay = await startReplay(recordings());
    const report = await probe({
      urls: replay.urls,
      writes: true,
      fetch: () => Promise.reject(new Error("reset")),
    });

    const route = report.surfaces.find((each) => each.name === "attachments")?.routes[0];
    expect(route).toMatchObject({ state: "fail", reason: "reset" });
  });
});
