import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { hostBridge } from "../src/mcp_apps/host_bridge.js";
import type { McpAppsServices, McpAppView } from "../src/mcp_apps/types.js";
import {
  type McpAppViewChannel,
  type McpAppViewConnect,
  viewFrame,
} from "../src/mcp_apps/view_frame.js";
import { DEFAULT_UI_STRINGS } from "../src/ui/ui_strings.js";
import { FakeIntersectionObserver } from "./helpers/fake_intersection.js";

/** What stands for an MCP App view while it is read and boots: when it is there, and when it goes. */

const LOADING = "[part='mcp-app-loading']";
const TEXT = "Loading the app view...";
const ANSWER = { contents: [{ text: "<p>forecast</p>" }] };
const CONNECTOR = { id: "7", name: "Linear", host: "mcp.linear.app", editable: true };

interface Reading {
  readonly route: McpAppsServices["route"];
  /** Answers every read still waiting. */
  answer(): Promise<void>;
  refuse(error: unknown): Promise<void>;
}

/** A route whose reads wait for the test. */
function reading(): Reading {
  const waiting: {
    readonly resolve: (result: Readonly<Record<string, unknown>>) => void;
    readonly reject: (error: unknown) => void;
  }[] = [];
  return {
    route: () => new Promise((resolve, reject) => waiting.push({ resolve, reject })),
    async answer() {
      for (const read of waiting.splice(0)) {
        read.resolve(ANSWER);
      }
      await vi.advanceTimersByTimeAsync(0);
    },
    async refuse(error) {
      for (const read of waiting.splice(0)) {
        read.reject(error);
      }
      await vi.advanceTimersByTimeAsync(0);
    },
  };
}

function services(route: McpAppsServices["route"], sandboxProxyUrl?: string): McpAppsServices {
  return {
    host: {
      registerActivityRenderer: vi.fn(),
      request: vi.fn(),
      sendMessage: vi.fn(),
      uiStrings: DEFAULT_UI_STRINGS,
      colorScheme: "light",
      locale: "en",
      tokenValues: () => ({}),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    },
    route,
    sandboxProxyUrl,
    views: new WeakMap(),
    resources: new Map(),
    overlay: { exit: null },
  };
}

function view(serverId = "weather", connector?: typeof CONNECTOR): McpAppView {
  return {
    messageId: "m1",
    activity: {
      resourceUri: "ui://weather/view.html",
      toolInput: {},
      result: { content: [] },
      serverId,
      ...(connector === undefined ? {} : { connector }),
    },
    live: true,
  };
}

function shown(
  deps: McpAppsServices,
  drawn: McpAppView = view(),
  connect: McpAppViewConnect = () => () => undefined,
): HTMLElement {
  const node = viewFrame(connect)(drawn, deps);
  document.body.append(node);
  FakeIntersectionObserver.show(node);
  return node;
}

function box(node: HTMLElement): HTMLElement | null {
  return node.querySelector<HTMLElement>(LOADING);
}

/** No timer waits, past the animation frame in which happy-dom loads an iframe. */
async function expectNoTimer(): Promise<void> {
  await vi.advanceTimersByTimeAsync(16);
  expect(vi.getTimerCount()).toBe(0);
}

async function leave(node: HTMLElement): Promise<void> {
  node.remove();
  FakeIntersectionObserver.report(node, false);
  await vi.advanceTimersByTimeAsync(0);
}

beforeEach(() => {
  vi.useFakeTimers();
  FakeIntersectionObserver.install();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

describe("a view's loading box", () => {
  it("is there from the start of the read, and says so after 300 ms", async () => {
    const node = shown(services(reading().route));

    expect(box(node)?.getAttribute("role")).toBe("status");
    await vi.advanceTimersByTimeAsync(299);
    expect(box(node)?.textContent).toBe("");
    await vi.advanceTimersByTimeAsync(1);
    expect(box(node)?.textContent).toBe(TEXT);
    expect(box(node)?.querySelectorAll("[part='spinner']")).toHaveLength(1);
  });

  it("is the same box under the frame, until the app says it is initialized", async () => {
    const read = reading();
    const connect = vi.fn((_channel: McpAppViewChannel) => () => undefined);
    const node = shown(services(read.route), view(), connect);
    await vi.advanceTimersByTimeAsync(300);
    const waiting = box(node);

    await read.answer();

    const frame = node.querySelector("iframe");
    expect(waiting).not.toBeNull();
    expect(box(node)).toBe(waiting);
    expect(waiting?.previousElementSibling).toBe(frame);
    expect(waiting?.textContent).toBe(TEXT);

    connect.mock.calls[0]?.[0].ready();

    expect(box(node)).toBeNull();
    expect(node.querySelector("iframe")).toBe(frame);
    await expectNoTimer();
  });

  it("says nothing of a view that is read and initialized within 300 ms", async () => {
    const read = reading();
    const node = shown(services(read.route), view(), (channel) => {
      channel.ready();
      return () => undefined;
    });
    await read.answer();
    expect(node.querySelector("iframe")).not.toBeNull();
    expect(box(node)).toBeNull();
    await expectNoTimer();
  });

  it("leaves the frame of an app that never says so, 5 seconds after it was framed", async () => {
    const read = reading();
    const node = shown(services(read.route));
    // The read's own wait is not the app's.
    await vi.advanceTimersByTimeAsync(20_000);
    await read.answer();
    const frame = node.querySelector("iframe");

    await vi.advanceTimersByTimeAsync(4_999);
    expect(box(node)?.textContent).toBe(TEXT);
    await vi.advanceTimersByTimeAsync(1);

    expect(box(node)).toBeNull();
    expect(frame).not.toBeNull();
    expect(node.querySelector("iframe")).toBe(frame);
    await expectNoTimer();
  });

  it("names a connector's view above the box while it is read", async () => {
    const read = reading();
    const node = shown(
      services(read.route, "https://sandbox.example/proxy.html"),
      view("connector-7", CONNECTOR),
    );

    const named = box(node)?.previousElementSibling;
    expect(named?.getAttribute("part")).toBe("mcp-app-provenance");
    await read.answer();

    expect(node.querySelector("iframe")?.previousElementSibling?.textContent).toBe(
      named?.textContent,
    );
    expect(node.querySelectorAll("[part='mcp-app-provenance']")).toHaveLength(1);
  });

  it("is each view's own", async () => {
    const weather = reading();
    const sales = reading();
    const deps = services((request) =>
      (request.serverId === "sales" ? sales : weather).route(request),
    );
    const channels: McpAppViewChannel[] = [];
    const connect: McpAppViewConnect = (channel) => {
      channels.push(channel);
      return () => undefined;
    };
    const first = shown(deps, view(), connect);
    const second = shown(deps, view("sales"), connect);
    await vi.advanceTimersByTimeAsync(300);
    expect([box(first)?.textContent, box(second)?.textContent]).toEqual([TEXT, TEXT]);

    await weather.answer();
    channels[0]?.ready();

    expect(box(first)).toBeNull();
    expect(box(second)?.textContent).toBe(TEXT);
  });
});

describe("a view's loading box goes", () => {
  it.each([
    ["the generic notice", view(), new Error("down"), "An app view can't be shown here"],
    [
      "the notice to connect",
      view("connector-7", CONNECTOR),
      Object.assign(new Error("x"), { name: "McpAppsRouteError", code: -32001, status: 200 }),
      "Connect Linear to see this view.",
    ],
  ])("for %s when the read fails", async (_name, drawn, error, notice) => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const read = reading();
    const node = shown(services(read.route, "https://sandbox.example/proxy.html"), drawn);
    expect(box(node)).not.toBeNull();

    await read.refuse(error);

    expect(node.childElementCount).toBe(1);
    expect(node.textContent).toContain(notice);
    await expectNoTimer();
  });

  it("before it is ever there, for a connector's view that is withheld", async () => {
    const route = vi.fn();
    const node = shown(services(route), view("connector-7", CONNECTOR));

    expect(box(node)).toBeNull();
    expect(node.textContent).toContain(DEFAULT_UI_STRINGS.connectorViewWithheld);
    await expectNoTimer();
    expect(route).not.toHaveBeenCalled();
  });

  it("at once when the view leaves during a read that never answers", async () => {
    const node = shown(services(reading().route));
    expect(box(node)).not.toBeNull();

    await leave(node);

    expect(node.childElementCount).toBe(0);
    await expectNoTimer();
  });

  it("with the visit it was for, and the next visit has its own", async () => {
    const read = reading();
    const node = shown(services(read.route));
    await vi.advanceTimersByTimeAsync(300);
    const first = box(node);

    await leave(node);
    document.body.append(node);
    FakeIntersectionObserver.show(node);

    expect(box(node)).not.toBeNull();
    expect(box(node)).not.toBe(first);
    await read.answer();
    expect(node.querySelectorAll(LOADING)).toHaveLength(1);
    expect(node.querySelectorAll("iframe")).toHaveLength(1);
  });

  it.each([
    ["leaves", async (node: HTMLElement) => leave(node)],
    ["is closed", async (_node: HTMLElement, channel: McpAppViewChannel) => channel.close()],
  ])("when the view %s while its app boots", async (_name, go) => {
    const read = reading();
    const connect = vi.fn((_channel: McpAppViewChannel) => () => undefined);
    const node = shown(services(read.route), view(), connect);
    await read.answer();
    expect(box(node)).not.toBeNull();

    await go(node, connect.mock.calls[0]?.[0] as McpAppViewChannel);

    expect(box(node)).toBeNull();
    await expectNoTimer();
  });

  it("with the real bridge, on the app's own word", async () => {
    const read = reading();
    const node = shown(services(read.route), view(), hostBridge());
    await read.answer();
    const source = (node.querySelector("iframe") as HTMLIFrameElement).contentWindow;
    const say = (message: object): void => {
      window.dispatchEvent(
        new MessageEvent("message", {
          data: { jsonrpc: "2.0", ...message },
          origin: "null",
          source,
        }),
      );
    };

    say({ id: 1, method: "ui/initialize", params: {} });
    expect(box(node)).not.toBeNull();
    say({ method: "ui/notifications/initialized" });

    expect(box(node)).toBeNull();
    await leave(node);
  });
});
