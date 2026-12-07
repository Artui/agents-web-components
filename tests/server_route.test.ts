import { describe, expect, it, vi } from "vitest";
import { MCP_APPS_ROUTE_ERROR } from "../src/constants.js";
import { serverRoute } from "../src/mcp_apps/server_route.js";
import views from "./fixtures/connector_views.json" with { type: "json" };
import recorded from "./fixtures/mcp_apps_route_errors.json" with { type: "json" };

function host(response: Response) {
  return { request: vi.fn((_url: string, _init?: RequestInit) => Promise.resolve(response)) };
}

/**
 * django-ag-ui's answer, as its docs/mcp-apps.md "The answer" documents it: a
 * relayed call is `{"result": ...}` at 200, anything it cannot relay
 * `{"error": {"code", "message"}}` at 200 with a JSON-RPC code.
 */
function answer(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

const READ = {
  serverId: "weather",
  method: "resources/read",
  params: { uri: "ui://weather/view.html" },
} as const;

describe("serverRoute", () => {
  it("POSTs the request as JSON through chat.request and resolves to the result", async () => {
    const chat = host(answer({ result: { contents: [] } }));

    await expect(serverRoute(chat, "/agent/mcp-apps/")(READ)).resolves.toEqual({ contents: [] });

    const [url, init] = chat.request.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("/agent/mcp-apps/");
    expect(init.method).toBe("POST");
    expect(new Headers(init.headers).get("Content-Type")).toBe("application/json");
    expect(JSON.parse(String(init.body))).toEqual(READ);
  });

  it("resolves a tool result with isError to that result, which django-ag-ui still relays", async () => {
    const failed = { content: [{ type: "text", text: "denied by policy" }], isError: true };
    const chat = host(answer({ result: failed }));

    await expect(serverRoute(chat, "/r/")(READ)).resolves.toEqual(failed);
  });

  it.each([[-32700], [-32602], [-32601]])(
    "rejects django-ag-ui's coded error at 200 with its code %i and message",
    async (code) => {
      const chat = host(answer({ error: { code, message: "Unknown resource: ui://nope" } }));

      const error = await serverRoute(chat, "/r/")(READ).catch((caught: unknown) => caught);

      expect(error).toBeInstanceOf(Error);
      expect(error).toMatchObject({
        name: MCP_APPS_ROUTE_ERROR,
        code,
        message: "Unknown resource: ui://nope",
      });
    },
  );

  it.each([
    ["401", -32001, "authentication required"],
    ["403", -32006, "forbidden"],
    ["429", -32005, "rate limited"],
  ] as const)(
    "carries django-ag-ui's coded %s answer, recorded from its view, into the error",
    async (key, code, message) => {
      const { status, body } = recorded[key];
      const chat = host(answer(body, status));

      const error = await serverRoute(chat, "/r/")(READ).catch((caught: unknown) => caught);

      expect(status).toBe(Number(key));
      expect(error).toMatchObject({ name: MCP_APPS_ROUTE_ERROR, code, message });
    },
  );

  it.each([["not json"], ["[]"], ['{"error": {"message": "no code"}}'], ["{}"]])(
    "keeps the generic status error for a non-2xx body that is not the envelope: %s",
    async (body) => {
      const chat = host(new Response(body, { status: 502 }));

      const error = await serverRoute(chat, "/r/")(READ).catch((caught: unknown) => caught);

      expect(error).toMatchObject({ message: expect.stringContaining("with 502") });
      expect(error).not.toHaveProperty("code");
    },
  );

  it("rejects a refused request with its status", async () => {
    const chat = host(new Response("no", { status: 403 }));

    await expect(serverRoute(chat, "/r/")(READ)).rejects.toThrow("resources/read with 403");
  });

  it.each([
    ["null"],
    ["[]"],
    ['"text"'],
    ['{"contents": []}'],
    ['{"result": null}'],
    ['{"result": []}'],
    ['{"error": {"message": "no code"}}'],
    ['{"error": {"code": 1.5, "message": "m"}}'],
    ['{"error": {"code": -32602}}'],
  ])("rejects a body that is neither a result nor a coded error: %s", async (body) => {
    const chat = host(new Response(body));

    await expect(serverRoute(chat, "/r/")(READ)).rejects.toThrow("no result object");
  });

  it("tells a connector view's refused read at 200 from an unauthenticated page at 401, both -32001", async () => {
    const read = async (status: number, body: unknown): Promise<unknown> =>
      serverRoute(host(answer(body, status)), "/r/")(READ).catch((caught: unknown) => caught);

    const notConnected = await read(views.viewNotConnected.status, views.viewNotConnected.body);
    const signIn = await read(views.viewSignInAgain.status, views.viewSignInAgain.body);
    const unauthenticated = await read(recorded["401"].status, recorded["401"].body);

    expect(notConnected).toMatchObject({ code: -32001, status: 200 });
    expect(signIn).toMatchObject({ code: -32001, status: 200 });
    expect(unauthenticated).toMatchObject({ code: -32001, status: 401 });
  });
});
