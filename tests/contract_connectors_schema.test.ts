import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import schema from "../docs/contract/connectors.schema.json";
import { defineConnectors } from "../src/connectors/define_connectors.js";
import { CONNECTORS_TAG } from "../src/constants.js";
import views from "./fixtures/connector_views.json";
import recorded from "./fixtures/connectors.json";
import needConnect from "./fixtures/connectors_need_connect.json";
import { type Case, validatorFor, withRequired } from "./helpers/contract_schema.js";

type Answer = { status: number; body: unknown };
const answers = recorded.answers as unknown as Record<string, Answer>;
const viewAnswers = views as unknown as Record<string, Answer>;
const check = validatorFor(schema);

const DEFS: Record<string, string | null> = {
  listEmpty: "list",
  list: "list",
  created: "entry",
  reviewed: "entry",
  off: "entry",
  sharedCreated: "entry",
  available: "available",
  availableSignedOut: "available",
  firstTest: "test",
  changedTest: "test",
  authorizePosted: "authorized",
  refusedUrl: "error",
  missingName: "error",
  alwaysRefused: "error",
  badPatch: "error",
  notFound: "error",
  unreachableTest: "error",
  refusedTest: "error",
  unauthenticated: "error",
  sharedRefused: "error",
  sharedAuthorizeRefused: "error",
  authorizeRedirect: null,
  removed: null,
  signedOut: null,
};
const VIEW_DEFS: Record<string, string> = {
  viewTest: "test",
  appToolsTest: "test",
  viewApproved: "test",
  appToolsApproved: "test",
  viewSaved: "entry",
  appToolsSaved: "entry",
  needsSignInTest: "error",
  staleReview: "error",
};

const cases: Case[] = [
  ...Object.entries(DEFS).flatMap(([key, def]) =>
    def === null ? [] : [{ key, def, body: (answers[key] as Answer).body }],
  ),
  ...Object.entries(VIEW_DEFS).map(([key, def]) => ({
    key,
    def,
    body: (viewAnswers[key] as Answer).body,
  })),
  { key: "viewSavedRequest", def: "save", body: views.viewSavedRequest },
  { key: "appToolsSavedRequest", def: "save", body: views.appToolsSavedRequest },
  { key: "availableReadOnly", def: "readOnly", body: views.availableReadOnly },
  { key: "callbackOk", def: "authorizedMessage", body: recorded.pages.callbackOk.message },
  { key: "callbackFailed", def: "authorizedMessage", body: recorded.pages.callbackFailed.message },
  { key: "connectorsChanged", def: "connectorsChanged", body: recorded.connectorsChanged },
  { key: "needConnect", def: "needConnect", body: needConnect.needConnect },
  {
    key: "toolCallStart",
    def: "connectorRef",
    body: recorded.toolCallStart.metadata.connector,
  },
  {
    key: "readOnlyToolCallStart",
    def: "connectorRef",
    body: recorded.readOnly.toolCallStart.metadata.connector,
  },
  {
    key: "approvalInterrupt",
    def: "connectorRef",
    body: recorded.approvalFinished.outcome.interrupts[0]?.metadata.connector,
  },
];

describe("connectors.schema.json against the recorded django-ag-ui bodies", () => {
  it("names every recorded answer, so a newly recorded body cannot go unchecked", () => {
    expect(Object.keys(DEFS).sort()).toEqual(Object.keys(answers).sort());
  });

  it.each(cases)("$key validates as $def", ({ def, body }) => {
    expect(check(def, body)).toBeNull();
  });

  it("validates each read-only row of available/ as read only and no editor row as one", () => {
    const rows = (answers["available"] as { body: { connectors: { editable?: boolean }[] } }).body
      .connectors;
    for (const row of rows) {
      expect(check("readOnly", row) === null).toBe(row.editable === false);
    }
  });

  it("takes a call's canAlwaysAllow, which no recorded body has yet, as a boolean only", () => {
    const { connector } = recorded.toolCallStart.metadata;
    expect(connector).not.toHaveProperty("canAlwaysAllow");
    expect(check("connectorRef", { ...connector, canAlwaysAllow: false })).toBeNull();
    expect(check("connectorRef", { ...connector, canAlwaysAllow: true })).toBeNull();
    expect(check("connectorRef", { ...connector, canAlwaysAllow: "false" })).not.toBeNull();
  });

  it("holds the stale-review and sign-in refusals apart by field and status word", () => {
    const stale = (viewAnswers["staleReview"] as { body: Record<string, unknown> }).body;
    const signIn = (viewAnswers["needsSignInTest"] as { body: Record<string, unknown> }).body;
    expect([stale["field"], stale["status"]]).toEqual(["tools", undefined]);
    expect([signIn["field"], signIn["status"]]).toEqual([undefined, "needs_sign_in"]);
  });

  it.each([
    ["entry", "editable"],
    ["error", "status"],
  ] as const)("a schema requiring the optional %s key %s fails a recorded body", (def, key) => {
    const strict = validatorFor(withRequired(schema, def, key));
    expect(cases.some((entry) => entry.def === def && strict(def, entry.body) !== null)).toBe(true);
  });
});

describe("the component's parser accepts the recorded bodies", () => {
  beforeAll(() => {
    defineConnectors();
  });
  beforeEach(() => {
    document.body.replaceChildren();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  async function rowsOf(body: unknown): Promise<string[]> {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify(body), { status: 200 })),
    );
    const element = document.createElement(CONNECTORS_TAG);
    element.setAttribute("data-connectors-url", "/c/");
    document.body.append(element);
    for (let i = 0; i < 40; i += 1) {
      await Promise.resolve();
    }
    await new Promise((resolve) => setTimeout(resolve, 0));
    const root = element.shadowRoot as ShadowRoot;
    return [...root.querySelectorAll<HTMLElement>("[part~='connector-row']")].map(
      (row) => row.dataset["connectorId"] ?? row.textContent ?? "",
    );
  }

  it.each(cases.filter((entry) => entry.def === "available"))(
    "$key draws one row per connector",
    async ({ body }) => {
      const sent = (body as { connectors: unknown[] }).connectors;
      expect(await rowsOf(body)).toHaveLength(sent.length);
    },
  );
});
