import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cdp, userEvent } from "vitest/browser";
import { type ComponentRenderer, registerA2ui } from "../../src/a2ui.js";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import { defineChat } from "../../src/core/define_chat.js";
import { type AgUiWidget, type AgUiWidgets, defineWidgets } from "../../src/widget.js";
import { GAUGE_CATALOG } from "../helpers/a2ui_gauge.js";
import { makeFakeAgent } from "../helpers/fake_agent.js";

/**
 * A link and an `openUrl` in a drawn surface, wherever one is drawn: offered to the host once, kept
 * from the browser when it cancels, and opened in a new tab when it does not. The tabs are the
 * browser's own, read from its list of targets.
 */

type Body = Record<string, unknown>;

interface Target {
  readonly targetId: string;
  readonly type: string;
  readonly url: string;
}

const session = cdp() as unknown as {
  send(method: string, params?: Body): Promise<unknown>;
};

let serial = 0;
/** A page of the test server's that no other test here opens. */
const page = () => `/docs/images/fill-and-save.gif?opened=${++serial}`;
const absolute = (path: string) => new URL(path, location.href).href;

let links: unknown[];
let targets: EventTarget[];
let stop: AbortController;

beforeEach(() => {
  defineChat();
  defineWidgets();
  links = [];
  targets = [];
  stop = new AbortController();
});

afterEach(async () => {
  stop.abort();
  await takeTabs();
  document.body.replaceChildren();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** Record every `ag-ui-link` that reaches the document, cancelling it when `cancel` says so. */
function listen(cancel: boolean): void {
  document.addEventListener(
    "ag-ui-link",
    (event) => {
      links.push((event as CustomEvent).detail);
      targets.push(event.target as EventTarget);
      if (cancel) {
        event.preventDefault();
      }
    },
    { signal: stop.signal },
  );
}

/** The URLs of the tabs opened up to the one at `last`, once it is there. Each is closed. */
async function tabsUntil(last: string): Promise<string[]> {
  const tabs: string[] = [];
  await vi.waitUntil(async () => tabs.push(...(await takeTabs())) > 0 && tabs.includes(last));
  return tabs;
}

/** The tabs already taken: one still closing can be listed again. */
const taken = new Set<string>();

/** The URLs of the tabs open now and not yet taken, closed as they are read. */
async function takeTabs(): Promise<string[]> {
  const { targetInfos } = (await session.send("Target.getTargets")) as {
    targetInfos: readonly Target[];
  };
  const opened = targetInfos.filter(
    ({ targetId, type, url }) => type === "page" && url.includes("opened=") && !taken.has(targetId),
  );
  for (const { targetId } of opened) {
    taken.add(targetId);
  }
  for (const { targetId } of opened) {
    await session.send("Target.closeTarget", { targetId }).catch((error: { message?: string }) => {
      // Gone between the listing and the close, which is what closing it was for.
      if (!error.message?.includes("No target found")) {
        throw error;
      }
    });
  }
  return opened.map(({ url }) => url);
}

/** A link and a button that calls `openUrl`, both to `path`, and whatever else is in `more`. */
function surface(path: string, more: readonly Body[] = []): Body[] {
  const components: Body[] = [
    { id: "text", component: "Text", text: `See [the page](${path}).` },
    {
      id: "open",
      component: "Button",
      child: "label",
      action: { functionCall: { "@call": "openUrl", args: { url: path } } },
    },
    ...more,
  ];
  const root = { id: "root", component: "Column", children: components.map(({ id }) => id) };
  const label = { id: "label", component: "Text", text: "Open the page" };
  const createSurface = {
    surfaceId: "links",
    catalogId: CATALOG.catalogId,
    components: [root, ...components, label],
    dataModel: {},
  };
  return [{ version: "1.0", createSurface }];
}

const renderHostLink: ComponentRenderer = (component) => {
  const link = document.createElement("a");
  link.href = String(component["label"]);
  link.textContent = "a host's own";
  link.addEventListener("click", (event) => event.preventDefault());
  return link;
};

/** The gauge catalog, its one component drawn as a link that routes itself. */
const CATALOG = { ...GAUGE_CATALOG, renderers: { Gauge: renderHostLink } };

function serve(operations: unknown, actions: readonly Body[] = []): void {
  const detail = {
    id: "1",
    title: "Links",
    scope: "personal",
    mode: "live",
    pinned: true,
    catalogId: CATALOG.catalogId,
    operations,
    paths: [],
    actions,
    minRefreshSeconds: 5,
  };
  vi.stubGlobal("fetch", async (url: string) => {
    const body = url.endsWith("/1/") ? detail : { widgets: [{ id: "1", title: "Links" }] };
    return new Response(JSON.stringify(body), { status: 200 });
  });
}

function mountWidget(): AgUiWidget {
  const widget = document.createElement("ag-ui-widget") as AgUiWidget;
  widget.catalog = CATALOG;
  widget.setAttribute("data-widgets-url", "/agent/widgets/");
  widget.setAttribute("widget-id", "1");
  return widget;
}

/** What drew the surface, as a listener on the document sees it, and the root the surface is in. */
interface Place {
  readonly element: HTMLElement;
  readonly root: ShadowRoot;
}

const rootOf = (element: Element) => element.shadowRoot as ShadowRoot;

async function drawn(element: HTMLElement, root: ShadowRoot): Promise<Place> {
  await vi.waitUntil(() => root.querySelector('[part~="a2ui-text"] a') !== null);
  return { element, root };
}

async function mountChat(operations: readonly Body[]): Promise<AgUiChat> {
  const { agent } = makeFakeAgent({
    script: (emit) => {
      emit.runStart();
      emit.activity("a2ui-surface", { a2ui_operations: operations }, "surface-1");
      emit.runEnd();
    },
  });
  const chat = document.createElement("ag-ui-chat") as AgUiChat;
  chat.setAttribute("endpoint", "/agent/");
  chat.setAttribute("placement", "embedded");
  chat.style.cssText = "width: 375px; height: 640px";
  chat.agentFactory = () => agent;
  registerA2ui(chat, { catalog: CATALOG });
  document.body.append(chat);
  await chat.sendMessage("links");
  return chat;
}

const PLACES: Record<string, (operations: Body[]) => Promise<Place>> = {
  "<ag-ui-widget>": async (operations) => {
    serve(operations);
    const widget = mountWidget();
    document.body.append(widget);
    return drawn(widget, rootOf(widget));
  },
  "a card of <ag-ui-widgets>": async (operations) => {
    serve(operations);
    const list = document.createElement("ag-ui-widgets") as AgUiWidgets;
    list.catalog = CATALOG;
    list.setAttribute("data-widgets-url", "/agent/widgets/");
    document.body.append(list);
    await vi.waitUntil(() => rootOf(list).querySelector("ag-ui-widget") !== null);
    return drawn(list, rootOf(rootOf(list).querySelector("ag-ui-widget") as Element));
  },
  "a surface in the chat": async (operations) => {
    const chat = await mountChat(operations);
    return drawn(chat, rootOf(chat));
  },
  "a widget in the chat's transcript": async (operations) => {
    serve(operations);
    const chat = await mountChat([]);
    const widget = mountWidget();
    const bubble = chat.appendMessage("assistant", "Here it is.");
    bubble.append(widget);
    return drawn(chat, rootOf(widget));
  },
  "a surface in an answer's bubble": async (operations) => {
    const chat = await mountChat(operations);
    const place = await drawn(chat, rootOf(chat));
    const bubble = chat.appendMessage("assistant", "Here it is.");
    bubble.append(place.root.querySelector("[data-a2ui-surface]") as Element);
    return place;
  },
};

const CONTROLS = {
  link: (root: ShadowRoot) => root.querySelector('[part~="a2ui-text"] a') as HTMLElement,
  openUrl: (root: ShadowRoot) => root.querySelector('[data-a2ui-id="open"] button') as HTMLElement,
};

describe.each(Object.entries(PLACES))("%s", (_, place) => {
  it.each(Object.entries(CONTROLS))(
    "offers its %s to the host once, and a cancel keeps the browser off it",
    async (_name, find) => {
      const path = page();
      const after = page();
      listen(true);
      const call = { "@call": "openUrl", args: { url: after } };
      const next = {
        id: "next",
        component: "Button",
        child: "label",
        action: { functionCall: call },
      };
      const { element, root } = await place(surface(path, [next]));

      await userEvent.click(find(root));

      expect(links).toEqual([{ href: absolute(path), messageId: null }]);
      expect(targets).toEqual([element]);
      // One let through after it opens: a tab the first had opened would be there before.
      stop.abort();
      await userEvent.click(root.querySelector('[data-a2ui-id="next"] button') as HTMLElement);
      expect(await tabsUntil(absolute(after))).toEqual([absolute(after)]);
    },
  );

  it.each(Object.entries(CONTROLS))(
    "opens its %s in a new tab when the host lets it through",
    async (_name, find) => {
      const path = page();
      listen(false);
      const { root } = await place(surface(path));

      await userEvent.click(find(root));

      expect(await tabsUntil(absolute(path))).toEqual([absolute(path)]);
      expect(links).toHaveLength(1);
    },
  );
});

describe("a link in a surface that the host is not offered", () => {
  it.each(["ctrlKey", "metaKey", "shiftKey", "altKey"])("is one clicked with %s", async (key) => {
    listen(true);
    const { root } = await (PLACES["<ag-ui-widget>"] as (typeof PLACES)[string])(surface(page()));
    let cancelled: boolean | null = null;
    window.addEventListener(
      "click",
      (event) => {
        cancelled = event.defaultPrevented;
        event.preventDefault();
      },
      { signal: stop.signal },
    );

    CONTROLS.link(root).dispatchEvent(
      new MouseEvent("click", { bubbles: true, cancelable: true, composed: true, [key]: true }),
    );

    expect(cancelled).toBe(false);
    expect(links).toEqual([]);
  });

  it("is one that a component of the host's routed itself", async () => {
    listen(true);
    const own = { id: "own", component: "Gauge", label: page() };
    const { root } = await (PLACES["<ag-ui-widget>"] as (typeof PLACES)[string])(
      surface(page(), [own]),
    );

    await userEvent.click(root.querySelector('a[data-a2ui-id="own"]') as HTMLElement);

    expect(links).toEqual([]);
  });
});
