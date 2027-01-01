import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { ELEMENT_TAG } from "../../src/constants.js";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import { defineChat } from "../../src/core/define_chat.js";
import { registerMcpApps } from "../../src/mcp_apps.js";
import { type Emit, makeFakeAgent } from "../helpers/fake_agent.js";

/**
 * Where the loading box of an MCP App view is, what it looks like and what it lets through, in a
 * chat with a real frame: happy-dom lays nothing out and hits nothing.
 */

const LOADING = ".mcp-app-view-loading";
const FRAME = ".mcp-app-view iframe";

/** An app that says it is initialized when the page tells it to, and tells of each click it gets. */
const APP = `<!doctype html><body style="margin:0;height:320px">
  <script>
    addEventListener("message", (event) => {
      if (event.data === "start") {
        parent.postMessage({ jsonrpc: "2.0", method: "ui/notifications/initialized" }, "*");
      }
    });
  </script></body>`;

beforeAll(() => {
  defineChat();
});

afterEach(() => {
  vi.restoreAllMocks();
  document.body.innerHTML = "";
});

async function until<T>(read: () => T | null | undefined, what: string): Promise<T> {
  for (let i = 0; i < 150; i += 1) {
    const value = read();
    if (value !== null && value !== undefined) {
      return value;
    }
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  throw new Error(`timed out waiting for ${what}`);
}

interface Drawn {
  readonly root: ShadowRoot;
  /** Answers the read of every view, which waits until then. */
  answer(): void;
}

function drawn(theme: string, activity: Readonly<Record<string, unknown>> = {}): Drawn {
  const place = document.createElement("div");
  place.style.cssText = "width:600px;height:600px";
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  el.setAttribute("endpoint", "/agent/");
  el.setAttribute("placement", "embedded");
  el.setAttribute("theme", theme);
  el.agentFactory = () =>
    makeFakeAgent({
      script: (emit: Emit) =>
        emit.activity(
          "mcp-apps",
          {
            resourceUri: "ui://weather/view.html",
            toolInput: {},
            result: { content: [] },
            serverId: "weather",
            ...activity,
          },
          "a1",
        ),
    }).agent;
  let answer: () => void = () => undefined;
  const read = new Promise<void>((resolve) => {
    answer = resolve;
  });
  vi.spyOn(el, "request").mockImplementation(async () => {
    await read;
    return new Response(JSON.stringify({ result: { contents: [{ text: APP }] } }));
  });
  registerMcpApps(el, {
    url: "/agent/mcp-apps/",
    // Nothing answers there, which is an app that never boots.
    ...("connector" in activity ? { sandboxProxyUrl: "https://sandbox.invalid/proxy.html" } : {}),
  });
  place.append(el);
  document.body.append(place);
  void el.sendMessage("weather in Oslo");
  return { root: el.shadowRoot as ShadowRoot, answer };
}

/** Where `node` is in its stage, which the transcript may scroll. */
function placeOf(node: HTMLElement): readonly number[] {
  const stage = (node.closest(".mcp-app-view-stage") as HTMLElement).getBoundingClientRect();
  const box = node.getBoundingClientRect();
  return [box.left - stage.left, box.top - stage.top, box.width, box.height];
}

describe("a view's loading box", () => {
  it.each([
    ["a first-party view", {}],
    [
      "a connector's view",
      {
        serverId: "connector-7",
        connector: { id: "7", name: "Linear", host: "mcp.linear.app", editable: true },
        connectDomains: [],
      },
    ],
  ])(
    "is where the frame will be, and as high, in the read and after it: %s",
    async (_n, activity) => {
      const { root, answer } = drawn("light", activity);
      const line = await until(() => root.querySelector<HTMLElement>(`${LOADING} > p`), "the line");
      const box = line.parentElement as HTMLElement;
      const stage = box.parentElement as HTMLElement;
      const reading = [placeOf(box), placeOf(line), stage.offsetHeight];

      answer();
      const frame = await until(() => root.querySelector<HTMLIFrameElement>(FRAME), "the frame");

      expect(box.offsetHeight).toBe(320);
      expect([placeOf(box), placeOf(line), stage.offsetHeight]).toEqual(reading);
      expect(placeOf(frame)).toEqual(placeOf(box));
    },
  );

  it.each(["light", "dark"])(
    "is readable over the frame in %s, and lets a click through",
    async (theme) => {
      const { root, answer } = drawn(theme);
      answer();
      const frame = await until(() => root.querySelector<HTMLIFrameElement>(FRAME), "the frame");
      const line = await until(() => root.querySelector<HTMLElement>(`${LOADING} > p`), "the line");
      line.scrollIntoView({ block: "center" });
      const at = line.getBoundingClientRect();
      const middle = [at.left + at.width / 2, at.top + at.height / 2] as const;

      expect(root.elementFromPoint(...middle)).toBe(frame);
      // With clicks let in, the line is what is hit: it is drawn over the frame.
      line.style.pointerEvents = "auto";
      expect(root.elementFromPoint(...middle)).toBe(line);
      expect(getComputedStyle(line).backgroundColor).toBe(
        getComputedStyle(root.querySelector(".chat") as HTMLElement).backgroundColor,
      );
      expect(getComputedStyle(line.parentElement as HTMLElement).backgroundColor).toBe(
        "rgba(0, 0, 0, 0)",
      );
    },
  );

  it("goes when the app says it is initialized, and the frame does not load again", async () => {
    const { root, answer } = drawn("light");
    answer();
    const frame = await until(() => root.querySelector<HTMLIFrameElement>(FRAME), "the frame");
    await until(() => root.querySelector(`${LOADING} > p`), "the line");
    const view = frame.contentWindow as Window;
    const load = vi.fn();
    frame.addEventListener("load", load);

    view.postMessage("start", "*");
    await until(() => (root.querySelector(LOADING) === null ? true : null), "the box to go");
    await new Promise((resolve) => setTimeout(resolve, 100));

    expect(root.querySelector(FRAME)).toBe(frame);
    expect(frame.contentWindow).toBe(view);
    expect(load).not.toHaveBeenCalled();
    expect(frame.offsetHeight).toBe(320);
  });
});
