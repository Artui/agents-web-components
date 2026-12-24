// @vitest-environment node
import { afterEach, describe, expect, it } from "vitest";
import { probe } from "../src/conformance/run_probe.js";
import type { ProbeReport } from "../src/conformance/types.js";
import {
  djangoAgUiRecordings,
  mutated,
  type Recorded,
  type Replay,
  recordedRun,
  startReplay,
  widgetsRecordings,
} from "./conformance/replay_server.js";

let replay: Replay | undefined;

afterEach(async () => {
  await replay?.close();
  replay = undefined;
});

async function run(served: Map<string, Recorded>, extra: object = {}): Promise<ProbeReport> {
  replay = await startReplay(served);
  return probe({ urls: replay.urls, params: replay.params, ...extra });
}

function widgets(report: ProbeReport) {
  const found = report.surfaces.find((each) => each.name === "widgets");
  return found as NonNullable<typeof found>;
}

const WRITES = { writes: true, params: { message: "message-3" } };

describe("the widgets surface under the probe", () => {
  it("is listed at level null, gated by its own URL", async () => {
    const report = await run(new Map());
    expect(widgets(report)).toMatchObject({ level: null, state: "unconfigured", routes: [] });
  });

  it("passes the three reads without writes, and skips what needs a widget", async () => {
    const report = await run(widgetsRecordings());
    const states = widgets(report).routes.map(
      (route) => `${route.method} ${route.path} ${route.state}`,
    );
    expect(states).toEqual([
      "GET  pass",
      "GET ?scope=personal pass",
      "GET ?pinned=1 pass",
      "POST  skipped",
      "GET {widget}/ skipped",
      "PATCH {widget}/ skipped",
      "PUT {widget}/pin/ skipped",
      "POST {widget}/refresh/ skipped",
      "POST {widget}/actions/ skipped",
      "DELETE {widget}/pin/ skipped",
      "DELETE {widget}/ skipped",
    ]);
    expect(widgets(report).state).toBe("pass");
    expect(widgets(report).routes[0]?.pointer).toBe("widgets.schema.json#/$defs/list");
    expect(report.ok).toBe(true);
  });

  it("holds the optional keys of a row to their shape, and asks for neither", async () => {
    const plain = widgetsRecordings();
    const listed = plain.get("widgets GET ") as Recorded;
    const [row] = (listed.body as { widgets: object[] }).widgets;
    expect(row).not.toHaveProperty("deletable");
    expect(row).not.toHaveProperty("shareRefused");
    expect(widgets(await run(plain)).state).toBe("pass");
    for (const [keys, state] of [
      [{ deletable: false, shareRefused: "frozen_path" }, "pass"],
      [{ deletable: "no" }, "fail"],
      [{ shareRefused: true }, "fail"],
    ] as const) {
      await replay?.close();
      const served = widgetsRecordings();
      served.set("widgets GET ", { status: 200, body: { widgets: [{ ...row, ...keys }] } });
      const list = widgets(await run(served)).routes[0];
      expect(list?.state, JSON.stringify(keys)).toBe(state);
    }
  });

  it("reads one existing widget given by param, and writes nothing", async () => {
    replay = await startReplay(widgetsRecordings());
    const report = await probe({ urls: replay.urls, params: { widget: "widget-1" } });
    const detail = widgets(report).routes.find((route) => route.path === "{widget}/");
    expect(detail).toMatchObject({ state: "pass", pointer: "widgets.schema.json#/$defs/detail" });
    expect(replay.requests.map((request) => request.method)).toEqual(["GET", "GET", "GET", "GET"]);
  });

  it("walks save to delete under writes on the kit's own thread, with the saved id", async () => {
    const served = widgetsRecordings();
    served.set("run POST ", recordedRun("ordinary"));
    const report = await run(served, WRITES);
    const states = widgets(report).routes.map(
      (route) => `${route.method} ${route.path} ${route.state}`,
    );
    expect(states.filter((state) => !state.endsWith(" pass"))).toEqual(["PATCH {widget}/ absent"]);
    expect(states).toHaveLength(11);
    const sent = (replay as Replay).requests.filter((request) =>
      request.path.startsWith("/widgets/"),
    );
    expect(sent.map((request) => `${request.method} ${request.path}`)).toEqual([
      "GET /widgets/",
      "GET /widgets/?scope=personal",
      "GET /widgets/?pinned=1",
      "POST /widgets/",
      "GET /widgets/widget-1/",
      "PATCH /widgets/widget-1/",
      "PUT /widgets/widget-1/pin/",
      "POST /widgets/widget-1/refresh/",
      "POST /widgets/widget-1/actions/",
      "DELETE /widgets/widget-1/pin/",
      "DELETE /widgets/widget-1/",
    ]);
    const save = JSON.parse(sent[3]?.body ?? "") as Record<string, unknown>;
    expect(save).toMatchObject({ threadId: (replay as Replay).thread(), messageId: "message-3" });
  });

  it("writes only to the widget it saved, not one the params name", async () => {
    const served = widgetsRecordings();
    served.set("run POST ", recordedRun("ordinary"));
    replay = await startReplay(served);
    await probe({
      urls: replay.urls,
      params: { widget: "theirs", message: "message-3" },
      writes: true,
    });
    const sent = replay.requests.filter((request) => request.path.startsWith("/widgets/"));
    expect(sent.filter((request) => request.path.includes("theirs"))).toEqual([]);
    const last = sent[sent.length - 1];
    expect(`${last?.method} ${last?.path}`).toBe("DELETE /widgets/widget-1/");
  });

  it("sends no write to a widget the params name when there is no message to save from", async () => {
    const served = widgetsRecordings();
    served.set("run POST ", recordedRun("ordinary"));
    replay = await startReplay(served);
    await probe({ urls: replay.urls, params: { widget: "theirs" }, writes: true });
    const sent = replay.requests.filter((request) => request.path.startsWith("/widgets/"));
    expect(sent.filter((request) => request.method !== "GET")).toEqual([]);
    expect(sent.filter((request) => request.path.includes("theirs"))).toEqual([]);
  });

  it("skips the save without a run's thread: it writes only to what the kit started", async () => {
    const report = await run(widgetsRecordings(), WRITES);
    expect(widgets(report).routes.find((route) => route.method === "POST")).toMatchObject({
      state: "skipped",
      reason: "a write to {thread}, which the kit's own run did not start",
    });
  });

  it("fails a refresh whose refused path carries a value, naming the schema", async () => {
    const served = widgetsRecordings();
    served.set("run POST ", recordedRun("ordinary"));
    served.set(
      "widgets POST {widget}/refresh/",
      mutated(
        served.get("widgets POST {widget}/refresh/"),
        (body: { paths: { status: string; value?: unknown }[] }) => {
          const refused = body.paths.find((path) => path.status === "refused");
          Object.assign(refused ?? {}, { value: [{ number: 7 }] });
        },
      ),
    );
    const report = await run(served, WRITES);
    const refresh = widgets(report).routes.find((route) => route.path === "{widget}/refresh/");
    expect(refresh).toMatchObject({ state: "fail", pointer: "widgets.schema.json#/$defs/refresh" });
    expect(refresh?.errors.join(" ")).toContain("/paths/0/value");
    expect(report.ok).toBe(false);
  });

  describe("the move to another scope, an optional route", () => {
    function moved(answer: Recorded): Map<string, Recorded> {
      const served = widgetsRecordings();
      served.set("run POST ", recordedRun("ordinary"));
      served.set("widgets PATCH {widget}/", answer);
      return served;
    }

    function move(report: ProbeReport) {
      return widgets(report).routes.find((route) => route.method === "PATCH");
    }

    it("reads absent on a server without the route, which still passes", async () => {
      const report = await run(
        widgetsRecordings().set("run POST ", recordedRun("ordinary")),
        WRITES,
      );
      expect(move(report)).toMatchObject({ state: "absent", status: 404 });
      expect(widgets(report).state).toBe("pass");
      expect(report.ok).toBe(true);
    });

    it("reads a 405, django-ag-ui's answer before the route, as absent", async () => {
      const report = await run(
        moved({ status: 405, body: { error: "method not allowed" } }),
        WRITES,
      );
      expect(move(report)).toMatchObject({ state: "absent", status: 405 });
      expect(widgets(report).state).toBe("pass");
      expect(report.ok).toBe(true);
    });

    it("asks for the scope the kit saved in, and passes the saved widget it answers", async () => {
      const saved = widgetsRecordings().get("widgets POST ") as Recorded;
      const report = await run(moved({ status: 200, body: saved.body }), WRITES);
      expect(move(report)).toMatchObject({
        state: "pass",
        pointer: "widgets.schema.json#/$defs/saved",
      });
      const sent = (replay as Replay).requests.find((request) => request.method === "PATCH");
      expect(sent?.path).toBe("/widgets/widget-1/");
      expect(JSON.parse(sent?.body ?? "")).toEqual({ scope: "personal" });
    });

    it("fails a 200 that is not the saved widget, and any refusal", async () => {
      const saved = widgetsRecordings().get("widgets POST ");
      const broken = mutated(saved, (body: { paths?: unknown }) => {
        delete body.paths;
      });
      const report = await run(moved({ ...broken, status: 200 }), WRITES);
      expect(move(report)).toMatchObject({
        state: "fail",
        pointer: "widgets.schema.json#/$defs/saved",
      });
      expect(report.ok).toBe(false);
      await replay?.close();
      const refused = await run(moved({ status: 403, body: { error: "no" } }), WRITES);
      expect(move(refused)).toMatchObject({ state: "fail", reason: "answered 403" });
    });

    it("sends no move without writes", async () => {
      const report = await run(widgetsRecordings(), { params: { widget: "widget-1" } });
      expect(move(report)).toMatchObject({
        state: "skipped",
        reason: "a write: run with --writes",
      });
      expect((replay as Replay).requests.some((request) => request.method === "PATCH")).toBe(false);
    });
  });

  it("changes no existing server's level, whether or not the surface is served", async () => {
    const without = await run(djangoAgUiRecordings());
    const served = djangoAgUiRecordings();
    for (const [key, value] of widgetsRecordings()) {
      served.set(key, value);
    }
    const withWidgets = await run(served);
    expect(without.level).toBe(2);
    expect(withWidgets.level).toBe(without.level);
    expect(withWidgets.warnings).toEqual(without.warnings);
    expect(widgets(withWidgets).state).toBe("pass");
    const broken = djangoAgUiRecordings();
    broken.set("widgets GET ", { status: 200, body: {} });
    const failing = await run(broken);
    expect(widgets(failing).state).toBe("fail");
    expect(failing.level).toBe(without.level);
  });
});
