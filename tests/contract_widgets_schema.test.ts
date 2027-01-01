// @vitest-environment node
import { readdirSync, readFileSync } from "node:fs";
import { Ajv2020 } from "ajv/dist/2020.js";
import { describe, expect, it } from "vitest";
import schema from "../docs/contract/widgets.schema.json";
import type { RouteMap } from "../src/conformance/types.js";
import { pageExamples } from "./conformance/widget_examples.js";

const SURFACES = JSON.parse(readFileSync("docs/contract/surfaces.json", "utf8")) as RouteMap;
const ajv = new Ajv2020({ allErrors: true });
ajv.addSchema(schema);

function check(def: string, body: unknown): string | null {
  const validate = ajv.getSchema(`${schema.$id}#/$defs/${def}`);
  if (validate === undefined) {
    throw new Error(`no $defs/${def}`);
  }
  return validate(body) ? null : ajv.errorsText(validate.errors);
}

const PATH = { path: "/invoices", binding: "bound" };
const SAVE = { threadId: "t", messageId: "m", title: "T", scope: "personal", timezone: "UTC" };
const SNAPSHOT = { id: "w", title: "T", scope: "shared", mode: "snapshot", savedAt: "t" };
const UNDATED = { id: "w", title: "T", scope: "shared", mode: "snapshot" };
const CONSENT = { token: "5f0c", tool: "pay", arguments: {} };
const GOOD: Record<string, unknown[]> = {
  scope: ["personal", "shared"],
  mode: ["live", "snapshot"],
  modes: [{}, { personal: ["live", "snapshot"], shared: [] }],
  path: [PATH, { path: "/currency", binding: "frozen", note: "extra keys are allowed" }],
  action: [
    { name: "mark_paid", binding: "bound" },
    { name: "archive", binding: "unbound" },
  ],
  saveRequest: [
    { threadId: "t", messageId: "m", title: "Open invoices", scope: "shared", timezone: "UTC" },
    { ...SAVE, mode: "snapshot" },
    { ...SAVE, saveKey: "save-1" },
    { ...SAVE, saveKey: "a".repeat(128) },
  ],
  saved: [
    { id: "w", title: "T", scope: "personal", mode: "live", paths: [] },
    { ...SNAPSHOT, paths: [], actions: [] },
    { ...SNAPSHOT, paths: [], pinned: false, createdAt: "t", updatedAt: "t" },
  ],
  row: [
    { id: "w", title: "T", scope: "shared", mode: "live" },
    SNAPSHOT,
    { ...SNAPSHOT, savedBy: "Ana" },
    { id: "w", title: "T", scope: "shared", mode: "live", scopes: ["personal"] },
    { id: "w", title: "T", scope: "personal", mode: "live", scopes: [] },
    { ...SNAPSHOT, scopes: ["personal", "shared"] },
    { ...SNAPSHOT, deletable: false },
    { id: "w", title: "T", scope: "personal", mode: "live", shareRefused: "frozen_path" },
    // A reason added later must not fail an older kit.
    { id: "w", title: "T", scope: "personal", mode: "live", shareRefused: "another" },
  ],
  list: [
    { widgets: [] },
    { widgets: [{ id: "w", title: "T", scope: "personal", mode: "live", pinned: false }] },
  ],
  detail: [
    {
      id: "w",
      title: "T",
      scope: "personal",
      mode: "live",
      catalogId: "c",
      operations: [{ version: "1.0" }],
      paths: [PATH],
      minRefreshSeconds: 0,
    },
  ],
  refreshRequest: [{}, { clientResults: { "call-1": null } }],
  clientCall: [{ id: "c", tool: "t", args: {} }],
  refreshPath: [
    { path: "/a", status: "ok", value: null },
    { path: "/a", status: "ok", value: [1] },
    ...["refused", "unavailable", "failed", "client"].map((status) => ({ path: "/a", status })),
  ],
  refresh: [{ paths: [] }, { paths: [{ path: "/a", status: "client" }], clientCalls: [] }],
  actionRequest: [
    { name: "n", surfaceId: "s", sourceComponentId: "c", timestamp: "t", context: {} },
    {
      name: "n",
      surfaceId: "s",
      sourceComponentId: "c",
      timestamp: "t",
      context: {},
      userMessage: "",
      consent: "5f0c",
    },
  ],
  consent: [CONSENT, { ...CONSENT, prompt: "Pay?" }],
  actioned: [
    { status: "ok" },
    { status: "unavailable", operations: [] },
    { status: "consent", consent: CONSENT },
  ],
  error: [{ error: "no" }, { error: "no", field: "mode" }, { error: "no", reason: "still_saving" }],
};

const BAD: Record<string, [string, unknown][]> = {
  scope: [["a scope outside the two", "public"]],
  mode: [["a mode outside the two", "frozen"]],
  modes: [
    ["a mode outside the two", { shared: ["frozen"] }],
    ["a scope that is no list", { personal: "live" }],
  ],
  path: [
    ["no binding", { path: "/a" }],
    ["no path", { binding: "bound" }],
    ["a binding outside bound and frozen", { path: "/a", binding: "live" }],
  ],
  saveRequest: [
    ...Object.keys(SAVE).map(
      (key) =>
        [
          `no ${key}`,
          Object.fromEntries(Object.entries(SAVE).filter(([name]) => name !== key)),
        ] as [string, unknown],
    ),
    ["a scope outside the two", { ...SAVE, scope: "public" }],
    ["a mode outside the two", { ...SAVE, mode: "frozen" }],
    ["an empty saveKey", { ...SAVE, saveKey: "" }],
    ["a saveKey over 128 characters", { ...SAVE, saveKey: "a".repeat(129) }],
    ["a saveKey with a space", { ...SAVE, saveKey: "a key" }],
    ["a saveKey that is not a string", { ...SAVE, saveKey: 7 }],
  ],
  saved: [
    ["no mode", { id: "w", title: "T", scope: "personal", paths: [] }],
    ["a snapshot with no date", { ...UNDATED, paths: [] }],
    ["no paths", { id: "w", title: "T", scope: "personal", mode: "live" }],
    [
      "a path without its binding",
      { id: "w", title: "T", scope: "personal", mode: "live", paths: [{ path: "/a" }] },
    ],
  ],
  row: [
    ["no mode", { id: "w", title: "T", scope: "shared" }],
    ["a snapshot with no date", UNDATED],
    ["no id", { title: "T", scope: "shared", mode: "live" }],
    [
      "a pinned that is not a boolean",
      { id: "w", title: "T", scope: "shared", mode: "live", pinned: "yes" },
    ],
    [
      "a scopes naming no scope",
      { id: "w", title: "T", scope: "shared", mode: "live", scopes: ["public"] },
    ],
    [
      "a scopes that is not a list",
      { id: "w", title: "T", scope: "shared", mode: "live", scopes: "personal" },
    ],
    [
      "a scopes naming one scope twice",
      { id: "w", title: "T", scope: "shared", mode: "live", scopes: ["personal", "personal"] },
    ],
    [
      "a deletable that is not a boolean",
      { id: "w", title: "T", scope: "shared", mode: "live", deletable: "no" },
    ],
    [
      "a shareRefused that is not a string",
      { id: "w", title: "T", scope: "personal", mode: "live", shareRefused: true },
    ],
  ],
  list: [
    ["no widgets", {}],
    ["a row without its title", { widgets: [{ id: "w", scope: "shared", mode: "live" }] }],
  ],
  detail: [
    [
      "no mode",
      {
        id: "w",
        title: "T",
        scope: "personal",
        catalogId: "c",
        operations: [],
        paths: [],
        minRefreshSeconds: 1,
      },
    ],
    [
      "a snapshot with no date",
      { ...UNDATED, catalogId: "c", operations: [], paths: [], minRefreshSeconds: 60 },
    ],
    [
      "no minRefreshSeconds",
      {
        id: "w",
        title: "T",
        scope: "personal",
        mode: "live",
        catalogId: "c",
        operations: [],
        paths: [],
      },
    ],
    [
      "a negative minRefreshSeconds",
      {
        id: "w",
        title: "T",
        scope: "personal",
        mode: "live",
        catalogId: "c",
        operations: [],
        paths: [],
        minRefreshSeconds: -1,
      },
    ],
    [
      "no catalogId",
      {
        id: "w",
        title: "T",
        scope: "personal",
        mode: "live",
        operations: [],
        paths: [],
        minRefreshSeconds: 1,
      },
    ],
    [
      "an operation that is not an object",
      {
        id: "w",
        title: "T",
        scope: "personal",
        mode: "live",
        catalogId: "c",
        operations: ["x"],
        paths: [],
        minRefreshSeconds: 1,
      },
    ],
  ],
  refreshRequest: [["a clientResults that is not an object", { clientResults: [] }]],
  clientCall: [
    ["no id", { tool: "t", args: {} }],
    ["no args", { id: "c", tool: "t" }],
  ],
  refreshPath: [
    ["a status outside the five", { path: "/a", status: "stale" }],
    ["an ok without a value", { path: "/a", status: "ok" }],
    ["a refused path that carries a value", { path: "/a", status: "refused", value: [1] }],
    ["a failed path that carries a value", { path: "/a", status: "failed", value: null }],
    ["a client path that carries a value", { path: "/a", status: "client", value: 1 }],
    ["no path", { status: "refused" }],
  ],
  refresh: [
    ["no paths", { clientCalls: [] }],
    ["a client call without its tool", { paths: [], clientCalls: [{ id: "c", args: {} }] }],
  ],
  actionRequest: [
    ["no context", { name: "n", surfaceId: "s", sourceComponentId: "c", timestamp: "t" }],
    ["no name", { surfaceId: "s", sourceComponentId: "c", timestamp: "t", context: {} }],
    [
      "a consent that is not a token",
      {
        name: "n",
        surfaceId: "s",
        sourceComponentId: "c",
        timestamp: "t",
        context: {},
        consent: true,
      },
    ],
  ],
  action: [
    ["no name", { binding: "bound" }],
    ["a binding outside bound and unbound", { name: "n", binding: "frozen" }],
  ],
  consent: [
    ["no token", { tool: "pay", arguments: {} }],
    ["no tool", { token: "5f0c", arguments: {} }],
    ["no arguments", { token: "5f0c", tool: "pay" }],
    ["a prompt that is no text", { ...CONSENT, prompt: null }],
  ],
  actioned: [
    ["no status", { operations: [] }],
    ["a consent status with no card", { status: "consent" }],
    ["a card under another status", { status: "ok", consent: CONSENT }],
    ["a status of client", { status: "client" }],
  ],
  error: [
    ["no error", {}],
    ["a field that is not a key", { error: "no", field: 1 }],
    ["a reason that is not a string", { error: "no", reason: 409 }],
  ],
};

describe("widgets.schema.json", () => {
  const defs = Object.keys(schema.$defs).sort();

  it("is tested for every $defs entry, and no other", () => {
    expect(Object.keys(GOOD).sort()).toEqual(defs);
    expect(Object.keys(BAD).sort()).toEqual(defs);
  });

  for (const def of defs) {
    it(`takes the good $defs/${def} bodies`, () => {
      for (const body of GOOD[def] ?? []) {
        expect(check(def, body), JSON.stringify(body)).toBeNull();
      }
    });

    it(`refuses the bad $defs/${def} bodies, each for its own reason`, () => {
      for (const [why, body] of BAD[def] ?? []) {
        expect(check(def, body), why).not.toBeNull();
      }
    });
  }

  it("carries the value rule in refreshPath's then and else, each alone", () => {
    const without = (part: "then" | "else") => {
      const copy = structuredClone(schema) as { $defs: { refreshPath: Record<string, unknown> } };
      delete copy.$defs.refreshPath[part];
      const other = new Ajv2020({ allErrors: true });
      other.addSchema(copy);
      return other.getSchema(`${schema.$id}#/$defs/refreshPath`);
    };
    const bare = { path: "/a", status: "ok" };
    const leaked = { path: "/a", status: "refused", value: [1] };
    expect(without("then")?.(bare)).toBe(true);
    expect(without("else")?.(leaked)).toBe(true);
    expect(check("refreshPath", bare)).not.toBeNull();
    expect(check("refreshPath", leaked)).not.toBeNull();
  });

  it("takes each example on the contract page under the $defs entry it is marked with", () => {
    const examples = pageExamples();
    for (const { def, body } of examples) {
      expect(check(def, body), def).toBeNull();
    }
    const shown = new Set(examples.map((each) => each.def));
    for (const def of ["saveRequest", "saved", "row", "detail", "refresh", "refreshRequest"]) {
      expect(shown, def).toContain(def);
    }
    for (const def of ["actionRequest", "actioned", "error"]) {
      expect(shown, def).toContain(def);
    }
  });

  it("keeps the bound and frozen paths of the page's save and fetch the same", () => {
    const [saved, detail] = ["saved", "detail"].map(
      (def) => pageExamples().find((each) => each.def === def)?.body as { paths: unknown },
    );
    expect(saved?.paths).toEqual(detail?.paths);
  });
});

describe("sharing, on the contract page", () => {
  const page = readFileSync("docs/contract/widgets.md", "utf8");
  const section = /## Sharing\n([\s\S]*?)\n## /.exec(page)?.[1] ?? "";

  it("names the route, its body, each answer and the row key, and says the route is optional", () => {
    expect(section).toContain('`PATCH <url><id>/` with `{"scope": "shared"}`');
    expect(section).toContain('`{"scope": "personal"}`');
    expect(section).toContain("**The route is optional**");
    expect(section).toContain("answers `404` or `405` and still conforms");
    for (const answer of [
      "**`200`**",
      '**`400`** `{"error", "field": "scope"}`',
      "**`403`**",
      "**`404`**",
    ]) {
      expect(section, answer).toContain(answer);
    }
    expect(section).toContain("`$defs/saved`");
    expect(section).toContain("as `scopes`");
    expect(page).toContain('| `PATCH <url><id>/` with `{"scope"}`, [optional](#sharing) |');
  });
});

describe("what a row says of its viewer's rights, on the contract page", () => {
  const page = readFileSync("docs/contract/widgets.md", "utf8");
  const section = /### Why a scope is refused\n([\s\S]*?)\n##/.exec(page)?.[1] ?? "";

  it("names each reason of the scope 400, and the row key that says one beforehand", () => {
    for (const reason of ["frozen_path", "unavailable_button", "no_viewer"]) {
      expect(section).toContain(`| \`${reason}\` |`);
      expect(schema.$defs.error.properties.reason.description).toContain(reason);
    }
    expect(section).toContain("as `shareRefused`");
    expect(page).toContain("as `deletable`");
  });

  it("leaves both row keys optional, and takes the recorded answers of a server that sends them", () => {
    expect(schema.$defs.row.required).not.toContain("deletable");
    expect(schema.$defs.row.required).not.toContain("shareRefused");
    const { answers } = JSON.parse(readFileSync("tests/fixtures/widget_sharing.json", "utf8"));
    expect(check("list", answers.list.body)).toBeNull();
    expect(check("error", answers.saveFrozenRefused.body)).toBeNull();
  });
});

describe("saving once, on the contract page", () => {
  const page = readFileSync("docs/contract/widgets.md", "utf8");
  const section = /### Saving once\n([\s\S]*?)\n##/.exec(page)?.[1] ?? "";

  it("states the key, how long it is kept, and both 409s by the reasons the chat reads", () => {
    expect(section).toContain("`saveKey`");
    expect(section).toContain("24 hours");
    const control = readFileSync("src/a2ui/save_control.ts", "utf8");
    for (const reason of ["still_saving", "body_changed"]) {
      expect(section).toContain(`\`${reason}\``);
      expect(control).toContain(`"${reason}"`);
      expect(schema.$defs.error.properties.reason.description).toContain(reason);
    }
  });

  it("leaves the key optional", () => {
    expect(schema.$defs.saveRequest.properties).toHaveProperty("saveKey");
    expect(schema.$defs.saveRequest.required).not.toContain("saveKey");
  });
});

describe("the widgets entry in the route map", () => {
  const widgets = SURFACES.surfaces["widgets"];

  it("is a surface beside the levels, gated by data-widgets-url", () => {
    expect(widgets).toMatchObject({
      level: null,
      gate: "data-widgets-url",
      schema: "widgets.schema.json",
    });
    expect(SURFACES.contractVersion).toBe(1);
  });

  it("names a $defs entry that exists for each route it validates", () => {
    for (const route of widgets?.routes ?? []) {
      if (route.def !== null) {
        expect(schema.$defs, route.path).toHaveProperty(route.def);
      }
    }
  });

  it("sends the save, refresh and action bodies the schema takes", () => {
    const sent = (method: string, path: string) =>
      widgets?.routes.find((route) => route.method === method && route.path === path)?.request
        ?.json;
    expect(check("saveRequest", sent("POST", ""))).toBeNull();
    expect(check("refreshRequest", sent("POST", "{widget}/refresh/"))).toBeNull();
    expect(check("actionRequest", sent("POST", "{widget}/actions/"))).toBeNull();
  });

  it("holds the move to another scope as an optional write the saved widget answers", () => {
    const move = widgets?.routes.find(
      (route) => route.method === "PATCH" && route.path === "{widget}/",
    );
    expect(move).toMatchObject({ def: "saved", writes: true, optional: true, status: [200] });
    const scope = (move?.request?.json as { scope?: unknown } | undefined)?.scope;
    expect(Object.keys(move?.request?.json ?? {})).toEqual(["scope"]);
    expect(check("scope", scope)).toBeNull();
    // The kit asks for the scope its own widget was saved in, so it never shares anything.
    const save = widgets?.routes.find((route) => route.method === "POST" && route.path === "");
    expect(scope).toBe((save?.request?.json as { scope?: unknown } | undefined)?.scope);
    expect(schema.$defs.row.required).not.toContain("scopes");
  });

  it("is named by the two elements and the chat's save, so another file that reads its gate must pin its routes", () => {
    const files = readdirSync("src", { recursive: true, encoding: "utf8" }).filter((name) =>
      name.endsWith(".ts"),
    );
    expect(files.length).toBeGreaterThan(100);
    const naming = files.filter((name) =>
      /(?:getAttribute\(|readUrl\([^,]+, )"data-widgets-url"/.test(
        readFileSync(`src/${name}`, "utf8"),
      ),
    );
    expect(naming.sort()).toEqual([
      "a2ui.ts",
      // Only asks whether there is one, for the line in How this works.
      "core/ag_ui_chat.ts",
      "widget/ag_ui_widget.ts",
      "widget/ag_ui_widgets.ts",
      // Only compares the URL an event came from with another: it has no route to pin.
      "widget/utils.ts",
    ]);
  });

  it("pins the save control's gate, list and save to its source, and its body to the schema", () => {
    expect(readFileSync("src/a2ui.ts", "utf8")).toContain('readUrl(chat, "data-widgets-url")');
    const control = readFileSync("src/a2ui/save_control.ts", "utf8");
    expect(control).toContain('this.#options.request(this.#url, {\n        method: "GET",');
    expect(control).toContain('this.#options.request(this.#url, {\n        method: "POST",');
    const body = /this\.#post\(\{([^}]*)\}\)/.exec(control)?.[1] ?? "";
    const sent = [...body.matchAll(/^\s*(\w+)/gm)].map(([, key]) => key);
    expect(sent.sort()).toEqual(Object.keys(schema.$defs["saveRequest"].properties).sort());
  });
});
