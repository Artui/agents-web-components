import { afterAll, afterEach, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { cdp } from "vitest/browser";
import { A2UI_CATALOG } from "../../src/a2ui/a2ui_catalog.js";
import { registerA2ui } from "../../src/a2ui.js";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import { defineChat } from "../../src/core/define_chat.js";
import { type AgUiWidget, type AgUiWidgets, defineWidgets } from "../../src/widget.js";
import { GAUGE_CATALOG } from "../helpers/a2ui_gauge.js";
import { makeFakeAgent } from "../helpers/fake_agent.js";

/**
 * Whether an image an agent names makes the browser send a request, read from
 * the browser's own network events. Each path that draws a surface is first
 * drawn without the option, where the same detector has to see every request.
 */

type Body = Record<string, unknown>;

const { hostname, port } = location;
const OTHER_HOST = `http://${hostname === "localhost" ? "127.0.0.1" : "localhost"}:${port}`;
const OTHER_PORT = `http://${hostname}:${Number(port) + 1}`;
const OTHER_SCHEME = `https://${hostname}:${port}`;
/** A picture the test server has, so one that may load does. */
const PICTURE = "/docs/images/fill-and-save.gif";
const DATA = "data:image/gif;base64,R0lGODlhAQABAAAAACwAAAAAAQABAAA=";
const MOUNT = "/agent/widgets/";

const requested = new Set<string>();
let serial = 0;
/** A URL asked for once in this file: an image drawn twice is served from memory, with no request. */
const at = (origin: string) => `${origin}${PICTURE}?n=${++serial}`;
const remotes = () => [at(OTHER_HOST), at(OTHER_PORT), at(OTHER_SCHEME)];
const seen = (url: string) => vi.waitUntil(() => requested.has(url));

/** Wait until every request made so far is in `requested`: they are reported in order. */
async function settled(): Promise<void> {
  const last = at(OTHER_HOST);
  new Image().src = last;
  await seen(last);
}

beforeAll(async () => {
  defineChat();
  defineWidgets();
  const session = cdp() as unknown as {
    send(method: string): Promise<unknown>;
    on(event: string, listener: (event: { request: { url: string } }) => void): void;
  };
  session.on("Network.requestWillBeSent", ({ request }) => requested.add(request.url));
  await session.send("Network.enable");
});

afterAll(() => cdp().send("Network.disable"));

afterEach(() => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

/** One surface with an Image for each of `urls`, and whatever else is in `more`. */
function surface(urls: readonly unknown[], catalogId: string, data: Body = {}, more: Body[] = []) {
  const images = urls.map((url, i) => ({ id: `image${i}`, component: "Image", url }));
  const components = [...images, ...more];
  const root = { id: "root", component: "Column", children: components.map(({ id }) => id) };
  const createSurface = {
    surfaceId: "pictures",
    catalogId,
    components: [root, ...components],
    dataModel: data,
  };
  return [{ version: "1.0", createSurface }];
}

/** The drawn images of the surface under `element`, once there are `count`. */
async function images(element: Element, count: number): Promise<HTMLImageElement[]> {
  const find = () => [
    ...(element.shadowRoot?.querySelectorAll<HTMLImageElement>('[part="a2ui-image"]') ?? []),
  ];
  await vi.waitUntil(() => find().length === count);
  return find();
}

interface ChatSetup {
  readonly block: boolean;
  readonly contents?: readonly unknown[];
  readonly stored?: unknown;
}

/** A chat drawing `contents` one after another as one activity, or `stored` from its history. */
function mountChat({ block, contents = [], stored }: ChatSetup): AgUiChat {
  const { agent } = makeFakeAgent({
    script: (emit) => {
      emit.runStart();
      contents.forEach((operations, i) => {
        const content = { a2ui_operations: operations };
        if (i === 0) {
          emit.activity("a2ui-surface", content, "surface-1");
        } else {
          emit.activityReplace("a2ui-surface", content, "surface-1");
        }
      });
      emit.runEnd();
    },
  });
  const chat = document.createElement("ag-ui-chat") as AgUiChat;
  chat.setAttribute("endpoint", "/agent/");
  chat.setAttribute("placement", "embedded");
  chat.style.cssText = "width: 375px; height: 640px";
  chat.agentFactory = () => agent;
  if (stored !== undefined) {
    const message = {
      id: "surface-1",
      role: "activity",
      activityType: "a2ui-surface",
      content: { a2ui_operations: stored },
    };
    chat.conversationStore = {
      threadId: () => "t1",
      newThread: () => "t2",
      loadMessages: () => Promise.resolve([message]),
      listThreads: () => Promise.resolve([]),
      clear: () => {},
      saveCheckpoint: () => {},
      loadCheckpoint: () => null,
      renameThread: () => {},
    } as never;
  }
  registerA2ui(chat, { catalog: GAUGE_CATALOG, ...(block ? { blockRemoteImages: true } : {}) });
  document.body.append(chat);
  return chat;
}

/** The server of one saved widget: what it drew, and what a refresh reads for `/urls`. */
function serveWidget(operations: unknown, read: readonly string[] | null = null): void {
  const binding = { path: "/urls", binding: "bound" };
  const detail = {
    id: "1",
    title: "Pictures",
    scope: "personal",
    mode: "live",
    pinned: true,
    catalogId: A2UI_CATALOG.catalogId,
    operations,
    paths: read === null ? [] : [binding],
    actions: [],
    minRefreshSeconds: 5,
  };
  vi.stubGlobal("fetch", async (url: string) => {
    const body = url.endsWith("refresh/")
      ? { paths: [{ path: "/urls", status: "ok", value: read }] }
      : url.endsWith("/1/")
        ? detail
        : { widgets: [{ id: "1", title: "Pictures" }] };
    return new Response(JSON.stringify(body), { status: 200 });
  });
}

function mountWidget<Tag extends "ag-ui-widget" | "ag-ui-widgets">(tag: Tag, block: boolean) {
  const element = document.createElement(tag) as Tag extends "ag-ui-widget"
    ? AgUiWidget
    : AgUiWidgets;
  element.setAttribute("data-widgets-url", MOUNT);
  element.toggleAttribute("block-remote-images", block);
  if (tag === "ag-ui-widget") {
    element.setAttribute("widget-id", "1");
  }
  document.body.append(element);
  return element;
}

async function cardOf(list: AgUiWidgets): Promise<AgUiWidget> {
  const find = () => list.shadowRoot?.querySelector<AgUiWidget>("ag-ui-widget") ?? null;
  await vi.waitUntil(() => find() !== null);
  return find() as AgUiWidget;
}

const HOST_ID = GAUGE_CATALOG.catalogId;
const BASIC_ID = A2UI_CATALOG.catalogId;

type Draw = (urls: readonly string[], block: boolean) => Promise<HTMLImageElement[]>;

async function drawInChat(
  urls: readonly string[],
  block: boolean,
  catalogId: string,
): Promise<HTMLImageElement[]> {
  const chat = mountChat({ block, contents: [surface(urls, catalogId)] });
  await chat.sendMessage("pictures");
  return images(chat, urls.length);
}

/** Every way a surface comes to name an image. */
const PATHS: Readonly<Record<string, Draw>> = {
  "a first draw in a chat": (urls, block) => drawInChat(urls, block, BASIC_ID),
  "a surface under a host's catalog": (urls, block) => drawInChat(urls, block, HOST_ID),
  "a redraw with new content": async (urls, block) => {
    const before = surface(
      urls.map(() => DATA),
      BASIC_ID,
    );
    const chat = mountChat({ block, contents: [before, surface(urls, BASIC_ID)] });
    await chat.sendMessage("pictures");
    return images(chat, urls.length);
  },
  "a surface restored from history": async (urls, block) => {
    const chat = mountChat({ block, stored: surface(urls, BASIC_ID) });
    return images(chat, urls.length);
  },
  "a write to the data model": async (urls, block) => {
    const bound = urls.map((_, i) => ({ "@path": `/url${i}` }));
    const fields = bound.map((value, i) => ({ id: `field${i}`, component: "TextField", value }));
    const data = Object.fromEntries(urls.map((_, i) => [`url${i}`, DATA]));
    const chat = mountChat({ block, contents: [surface(bound, BASIC_ID, data, fields)] });
    await chat.sendMessage("pictures");
    const drawn = await images(chat, urls.length);
    expect(drawn.every((image) => image.src === DATA && !image.hidden)).toBe(true);
    const inputs = chat.shadowRoot?.querySelectorAll<HTMLInputElement>(
      '[part="a2ui-text-field-input"]',
    );
    inputs?.forEach((input, i) => {
      input.value = urls[i] as string;
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    return drawn;
  },
  "a widget": (urls, block) => {
    serveWidget(surface(urls, BASIC_ID));
    return images(mountWidget("ag-ui-widget", block), urls.length);
  },
  "a widget's refresh": async (urls, block) => {
    const bound = urls.map((_, i) => ({ "@path": `/urls/${i}` }));
    serveWidget(surface(bound, BASIC_ID, { urls: urls.map(() => DATA) }), urls);
    const widget = mountWidget("ag-ui-widget", block);
    await new Promise((resolve) =>
      widget.addEventListener("ag-ui-widget-refreshed", resolve, { once: true }),
    );
    return images(widget, urls.length);
  },
  "a card of the list": async (urls, block) => {
    serveWidget(surface(urls, BASIC_ID));
    return images(await cardOf(mountWidget("ag-ui-widgets", block)), urls.length);
  },
};

const SHOWN = { src: true, hidden: false, boxed: true };
const BLOCKED = { src: false, hidden: true, boxed: false };
const stateOf = (image: HTMLImageElement) => ({
  src: image.hasAttribute("src"),
  hidden: image.hidden,
  boxed: image.getClientRects().length > 0,
});

describe.each(Object.entries(PATHS))("%s", (_, draw) => {
  it("asks another host, port and scheme for its images without the option", async () => {
    const urls = remotes();
    const drawn = await draw(urls, false);
    await Promise.all(urls.map(seen));
    expect(drawn.map(stateOf)).toEqual(urls.map(() => SHOWN));
  });

  it("asks none of them with it", async () => {
    const urls = remotes();
    const drawn = await draw(urls, true);
    await settled();
    expect(urls.filter((url) => requested.has(url))).toEqual([]);
    expect(drawn.map(stateOf)).toEqual(urls.map(() => BLOCKED));
  });

  it("still loads the page's own images and data images with it", async () => {
    const own = at(location.origin);
    const path = at("");
    const drawn = await draw([own, path, DATA], true);
    await vi.waitUntil(() => drawn.every((image) => image.naturalWidth > 0));
    expect(requested).toContain(own);
    expect(requested).toContain(location.origin + path);
    expect(drawn.map(stateOf)).toEqual([SHOWN, SHOWN, SHOWN]);
  });
});

describe("block-remote-images set after the draw", () => {
  it.each(["ag-ui-widget", "ag-ui-widgets"] as const)("reaches what %s shows", async (tag) => {
    const url = at(OTHER_HOST);
    serveWidget(surface([url], BASIC_ID));
    const element = mountWidget(tag, false);
    const widget = async () =>
      tag === "ag-ui-widget" ? (element as AgUiWidget) : cardOf(element as AgUiWidgets);
    const [before] = await images(await widget(), 1);
    await seen(url);
    expect(before?.hidden).toBe(false);

    const next = at(OTHER_HOST);
    serveWidget(surface([next], BASIC_ID));
    element.setAttribute("block-remote-images", "");
    // At once, not after the fetch: the image that was there is gone with its surface.
    expect(before?.isConnected).toBe(false);
    const [blocked] = await images(await widget(), 1);
    await settled();
    expect(requested).not.toContain(next);
    expect(stateOf(blocked as HTMLImageElement)).toEqual(BLOCKED);

    element.removeAttribute("block-remote-images");
    await seen(next);
    const [after] = await images(await widget(), 1);
    expect(stateOf(after as HTMLImageElement)).toEqual(SHOWN);
  });
});

describe("the page's own origin", () => {
  it("is not the origin of a base element, which makes a relative path remote", async () => {
    const base = document.createElement("base");
    base.href = `${OTHER_HOST}/`;
    document.head.append(base);
    try {
      const open = at("");
      await drawInChat([open], false, BASIC_ID);
      await seen(OTHER_HOST + open);

      const path = at("");
      const own = at(location.origin);
      const drawn = await drawInChat([path, own], true, BASIC_ID);
      await seen(own);
      await settled();
      expect(requested).not.toContain(OTHER_HOST + path);
      expect(drawn.map(stateOf)).toEqual([BLOCKED, SHOWN]);
    } finally {
      base.remove();
    }
  });

  /** What the script of a srcdoc frame posts back to this page. */
  async function fromFrame<T>(html: string, sandbox: string | null = null): Promise<T> {
    const frame = document.createElement("iframe");
    if (sandbox !== null) {
      frame.setAttribute("sandbox", sandbox);
    }
    frame.srcdoc = html;
    const answer = new Promise<T>((resolve) => {
      window.addEventListener("message", function hear({ data, source }) {
        if (source === frame.contentWindow && data?.said !== undefined) {
          window.removeEventListener("message", hear);
          resolve(data.said);
        }
      });
    });
    document.body.append(frame);
    return answer;
  }

  it("is the embedding page's in a srcdoc frame, whose location has none", async () => {
    const own = at(location.origin);
    const remote = at(OTHER_HOST);
    const detail = JSON.stringify({
      id: "1",
      title: "Pictures",
      scope: "personal",
      mode: "snapshot",
      pinned: false,
      catalogId: BASIC_ID,
      operations: surface([own, remote, DATA], BASIC_ID),
      paths: [],
      actions: [],
      minRefreshSeconds: 5,
    });
    const shown = await fromFrame(`
      <ag-ui-widget data-widgets-url="/w/" widget-id="1" block-remote-images></ag-ui-widget>
      <script type="module">
        import { defineWidget } from "${location.origin}/${inject("libraryDir")}/widget.js";
        window.fetch = async () => new Response(${JSON.stringify(detail)});
        document.addEventListener("ag-ui-widget-loaded", ({ target }) => {
          const images = [...target.shadowRoot.querySelectorAll("img")];
          parent.postMessage({ said: images.map((image) => !image.hidden) }, "*");
        });
        defineWidget();
      </script>`);
    expect(shown).toEqual([true, false, true]);
    await seen(own);
    await settled();
    expect(requested).not.toContain(remote);
  });

  it("is nobody's in a sandboxed frame, where only a data image shows", async () => {
    // Read from a real one; the test server lets no such frame import the element's modules.
    const opaque = await fromFrame<string>(
      '<script>parent.postMessage({ said: window.origin }, "*")</script>',
      "allow-scripts",
    );
    expect(opaque).toBe("null");
    vi.stubGlobal("origin", opaque);
    const own = at(location.origin);
    const drawn = await drawInChat([own, DATA], true, BASIC_ID);
    await settled();
    expect(requested).not.toContain(own);
    expect(drawn.map(stateOf)).toEqual([BLOCKED, SHOWN]);
  });
});

describe("a surface's other components", () => {
  it.each([false, true])("ask for nothing, with blockRemoteImages %s", async (block) => {
    const inText = [
      `![a](${at(OTHER_HOST)})`,
      `<img src="${at(OTHER_HOST)}" srcset="${at(OTHER_HOST)} 2x">`,
      `<p style="background: url(${at(OTHER_HOST)})">b</p>`,
      `<style>p { background: url(${at(OTHER_HOST)}) }</style>`,
      `<svg><image href="${at(OTHER_HOST)}"/><use href="${at(OTHER_HOST)}#a"/></svg>`,
      `<picture><source srcset="${at(OTHER_HOST)}"><img src="${at(OTHER_HOST)}"></picture>`,
      `<video src="${at(OTHER_HOST)}" poster="${at(OTHER_HOST)}" autoplay></video>`,
      `<link rel="stylesheet" href="${at(OTHER_HOST)}">`,
      `<table background="${at(OTHER_HOST)}"><tr><td background="${at(OTHER_HOST)}">c</td></tr></table>`,
      `<input type="image" src="${at(OTHER_HOST)}">`,
      `<iframe src="${at(OTHER_HOST)}"></iframe><object data="${at(OTHER_HOST)}"></object>`,
      `[a link](${at(OTHER_HOST)})`,
    ];
    const url = at(OTHER_HOST);
    const more: Body[] = [
      ...inText.map((text, i) => ({ id: `text${i}`, component: "Text", text })),
      { id: "icon", component: "Icon", name: { svgPath: `url(${at(OTHER_HOST)})` } },
      // openUrl called to compute a value, with no click behind it.
      { id: "call", component: "Text", text: { "@call": "openUrl", args: { url } } },
    ];
    const svg = `<svg xmlns="http://www.w3.org/2000/svg"><image href="${at(OTHER_HOST)}"/></svg>`;
    const pictures = [DATA, `data:image/svg+xml,${encodeURIComponent(svg)}`];
    const opened = vi.spyOn(window, "open");
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const before = new Set(requested);
    const chat = mountChat({ block, contents: [surface(pictures, BASIC_ID, {}, more)] });
    await chat.sendMessage("pictures");
    await images(chat, pictures.length);
    const texts = chat.shadowRoot?.querySelectorAll('[part="a2ui-text"]');
    expect(texts).toHaveLength(inText.length + 1);
    await settled();
    const asked = [...requested].filter((each) => !before.has(each) && each.includes(PICTURE));
    // The one that `settled` makes, which shows that the detector was listening.
    expect(asked).toEqual([`${OTHER_HOST}${PICTURE}?n=${serial}`]);
    expect(opened).not.toHaveBeenCalled();
    vi.restoreAllMocks();
  });
});
