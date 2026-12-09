import { describe, expect, it } from "vitest";
import schema from "../docs/contract/mcp-apps.schema.json";
import { readActivity } from "../src/mcp_apps/read_activity.js";
import { serverRoute } from "../src/mcp_apps/server_route.js";
import views from "./fixtures/connector_views.json";
import route from "./fixtures/mcp_apps_route.json";
import errors from "./fixtures/mcp_apps_route_errors.json";
import { validatorFor, withRequired } from "./helpers/contract_schema.js";

type Answer = { status: number; body: unknown };
const routed = route.answers as Record<string, Answer>;
const check = validatorFor(schema);

const refused: [string, Answer][] = [
  ...Object.entries(errors as Record<string, Answer>),
  ...["badParams", "unknownMethod", "unknownServer"].map((key): [string, Answer] => [
    key,
    routed[key] as Answer,
  ]),
  ...["viewNotConnected", "viewSignInAgain", "viewToolsCallRefused", "appToolCallRefused"].map(
    (key): [string, Answer] => [key, (views as unknown as Record<string, Answer>)[key] as Answer],
  ),
];
const succeeded: [string, Answer][] = [
  ["toolsCall", routed["toolsCall"] as Answer],
  ["resourcesRead", routed["resourcesRead"] as Answer],
  ["appToolCall", views.appToolCall as Answer],
];

function host(answer: Answer) {
  return {
    request: async () => new Response(JSON.stringify(answer.body), { status: answer.status }),
  };
}

describe("mcp-apps.schema.json against the recorded django-ag-ui bodies", () => {
  it.each(Object.entries(route.requests))("the sent %s validates as a request", (_key, body) => {
    expect(check("request", body)).toBeNull();
  });

  it.each(succeeded)("%s validates as a result", (_key, answer) => {
    expect(check("result", answer.body)).toBeNull();
  });

  it.each(refused)("%s validates as an error", (_key, answer) => {
    expect(check("error", answer.body)).toBeNull();
  });

  it.each([
    ["stampedActivity", views.stampedActivity],
    ["stampedActivityShared", views.stampedActivityShared],
    ["unstampedActivity", views.unstampedActivity],
  ])("%s validates as an activity", (_key, activity) => {
    expect(check("activity", activity.content)).toBeNull();
  });

  it("fails a recorded request once an optional key is required, and an unstamped view once connector is", () => {
    const stamped = validatorFor(withRequired(schema, "activity", "connector"));
    expect(stamped("activity", views.unstampedActivity.content)).not.toBeNull();
    expect(stamped("activity", views.stampedActivity.content)).toBeNull();
  });

  it("refuses a result that is not an object", () => {
    expect(check("result", { result: "ok" })).not.toBeNull();
  });
});

describe("the component's parser accepts the recorded bodies", () => {
  it.each(succeeded)("%s resolves to the result object", async (_key, answer) => {
    const result = await serverRoute(
      host(answer),
      "/m/",
    )({
      serverId: "charts",
      method: "tools/call",
      params: {},
    });
    expect(result).toEqual((answer.body as { result: unknown }).result);
  });

  it.each(refused)("%s rejects with its code and status", async (_key, answer) => {
    const sent = (answer.body as { error: { code: number; message: string } }).error;
    const rejected = await serverRoute(
      host(answer),
      "/m/",
    )({
      serverId: "charts",
      method: "tools/call",
      params: {},
    }).catch((error: Error & { code: number; status: number }) => error);
    expect(rejected).toMatchObject({
      message: sent.message,
      code: sent.code,
      status: answer.status,
    });
  });

  it.each([
    ["stampedActivity", views.stampedActivity],
    ["stampedActivityShared", views.stampedActivityShared],
  ])("%s keeps its connector", (_key, activity) => {
    expect(readActivity(activity.content)?.connector?.id).toBe(activity.content.connector.id);
  });

  it("reads an unstamped view without a connector", () => {
    expect(readActivity(views.unstampedActivity.content)?.connector).toBeUndefined();
  });
});
