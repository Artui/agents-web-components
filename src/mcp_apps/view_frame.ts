import { MCP_APPS_ROUTE_ERROR } from "../constants.js";
import { fillUiString } from "../ui/fill_ui_string.js";
import { renderMcpAppNotice } from "../ui/progress/mcp_app_notice.js";
import { displayMode, type McpAppViewDisplay } from "./display_mode.js";
import { sandboxProxy } from "./sandbox_proxy.js";
import type {
  McpAppResource,
  McpAppsServices,
  McpAppView,
  McpAppViewActivity,
  McpAppViewMount,
  McpAppViewState,
} from "./types.js";
import { type McpAppViewConsent, viewConsent } from "./view_consent.js";
import { viewCsp } from "./view_csp.js";
import { viewLoading } from "./view_loading.js";
import { viewPart } from "./view_part.js";
import { renderViewProvenance } from "./view_provenance.js";
import { withCspMeta } from "./with_csp_meta.js";

/** What the host bridge drives one view's document through. */
export interface McpAppViewChannel {
  readonly iframe: HTMLIFrameElement;
  /**
   * The window the view's messages arrive from now: match `event.source`
   * against it. Through a proxy it is the proxy's window, whose own
   * `ui/notifications/sandbox-` messages the frame answers. A move of the
   * frame in the page reloads it in a new window, whose view initialises again.
   */
  readonly source: Window | null;
  /** The origin those messages carry: `"null"` for a `srcdoc` frame, the proxy's otherwise. */
  readonly origin: string;
  /** Posts a message to the view, through the proxy when there is one. */
  post(message: unknown): void;
  /** Whether the view may act now: a redraw of its message can change it. */
  readonly live: boolean;
  /** Takes the loading box off the frame: the view has shown that it runs. */
  ready(): void;
  /** Tears the view down, drawing the notice in its place. */
  close(): void;
  /** How the view is shown, inline or fullscreen, and what switches it. */
  readonly display: McpAppViewDisplay;
  /** Asks the user, beside the frame, whether the view may send a message or run a tool. */
  readonly consent: McpAppViewConsent;
}

/**
 * Starts the host's end of a view's bridge once its frame is in the document,
 * before the view's document runs. Returns what stops it, called once when the
 * view is torn down or leaves the document.
 */
export type McpAppViewConnect = (
  channel: McpAppViewChannel,
  view: McpAppView,
  services: McpAppsServices,
) => () => void;

/** The frame's height until its app says another, which the sheet gives the loading box in the read. */
const FRAME_HEIGHT = "320px";

function noop(): void {}

/** JSON-RPC's code for a refusal on who is asking, which a conforming server gives an unconnected connector. */
const UNAUTHORIZED = -32001;

/**
 * Whether a read failed because the caller has not connected the view's
 * connector, or must sign in to it again: a conforming server answers both
 * `-32001` at `200`; the same code at `401` is the page's own session.
 */
function needsSignIn(error: unknown): boolean {
  const { name, code, status } = Object(error) as Readonly<Record<string, unknown>>;
  return name === MCP_APPS_ROUTE_ERROR && code === UNAUTHORIZED && status === 200;
}

function decodeBase64(blob: string): string {
  return new TextDecoder().decode(Uint8Array.from(atob(blob), (char) => char.charCodeAt(0)));
}

function field(value: unknown, key: string): unknown {
  return typeof value === "object" && value !== null
    ? (value as Readonly<Record<string, unknown>>)[key]
    : undefined;
}

function toResource(result: Readonly<Record<string, unknown>>): McpAppResource {
  const contents = result["contents"];
  const first: unknown = Array.isArray(contents) ? contents[0] : undefined;
  const text = field(first, "text");
  const blob = field(first, "blob");
  const csp = field(field(field(first, "_meta"), "ui"), "csp");
  if (typeof text === "string") {
    return { html: text, csp };
  }
  if (typeof blob === "string") {
    return { html: decodeBase64(blob), csp };
  }
  throw new Error("its resources/read result has no text or blob content");
}

/** The view's resource, read once per page and kept unless the read fails. */
function readResource(
  services: McpAppsServices,
  activity: McpAppViewActivity,
): Promise<McpAppResource> {
  const key = JSON.stringify([activity.serverId, activity.resourceUri]);
  const cached = services.resources.get(key);
  if (cached !== undefined) {
    return cached;
  }
  const read = services
    .route({
      serverId: activity.serverId,
      method: "resources/read",
      params: { uri: activity.resourceUri },
    })
    .then(toResource);
  services.resources.set(key, read);
  read.catch(() => services.resources.delete(key));
  return read;
}

/** What one visit of a view's node is told by the node: see {@link openView}. */
interface Visit {
  /** Whether the node is still on the visit that opened the view. */
  readonly current: () => boolean;
  /** Takes what to call as the node leaves: a read may never answer, so nothing may wait for one. */
  readonly onLeave: (abandon: () => void) => void;
  /** Stops watching for the node's removal: no frame was opened. */
  readonly unwatch: () => void;
  /** Stops watching the node for good: the view was closed to the notice. */
  readonly end: () => void;
}

/** Puts the view's frame in `node`; resolves to what tears it down. */
async function openView(
  node: HTMLElement,
  view: McpAppView,
  services: McpAppsServices,
  state: McpAppViewState,
  connect: McpAppViewConnect,
  visit: Visit,
): Promise<(notice: boolean) => void> {
  const { connector } = view.activity;
  const uri = view.activity.resourceUri;
  const strings = services.host.uiStrings;
  const proxyUrl = services.sandboxProxyUrl;
  const showNotice = (text: string): void =>
    node.replaceChildren(renderMcpAppNotice(view.activity, text));
  if (connector !== undefined && proxyUrl === undefined) {
    // A third party's view is never drawn srcdoc, whoever let it this far.
    showNotice(strings.connectorViewWithheld);
    visit.unwatch();
    return noop;
  }
  // The frame's box, which fullscreen fixes over the page: restyled, never moved.
  const stage = viewPart("div", "stage");
  const exit = viewPart("button", "exit");
  exit.type = "button";
  exit.textContent = strings.mcpAppExitFullscreen;
  exit.hidden = true;
  const loading = viewLoading(strings.mcpAppLoading);
  stage.append(exit, loading.element);
  let nameRefused: (domains: readonly string[]) => void = noop;
  if (connector !== undefined) {
    const provenance = renderViewProvenance(connector, [], strings);
    exit.after(provenance);
    nameRefused = (domains) =>
      provenance.replaceWith(renderViewProvenance(connector, domains, strings));
  }
  node.replaceChildren(stage);
  visit.onLeave(() => {
    loading.end();
    stage.remove();
  });
  let resource: McpAppResource;
  try {
    resource = await readResource(services, view.activity);
  } catch (error) {
    loading.end();
    console.warn(`ag-ui-chat: the MCP App view ${uri} could not be read`, error);
    showNotice(
      connector !== undefined && needsSignIn(error)
        ? fillUiString(strings.connectorViewSignIn, { name: connector.name })
        : services.host.uiStrings.mcpAppUnsupported,
    );
    visit.unwatch();
    return noop;
  }
  if (!visit.current()) {
    return noop;
  }
  const csp =
    connector === undefined
      ? viewCsp(resource.csp)
      : viewCsp(resource.csp, {
          connectDomains: view.activity.connectDomains ?? [],
          hostOrigin: window.location.origin,
        });
  nameRefused(csp.refusedConnectDomains);
  const iframe = document.createElement("iframe");
  iframe.className = "mcp-app-view-frame";
  iframe.title = uri;
  iframe.style.height = FRAME_HEIGHT;
  const display = displayMode(node, stage, exit, services.overlay);
  const consent = viewConsent(
    stage,
    () => services.host.uiStrings,
    () => services.host.locale,
    (payload) => services.host.formatToolPayload?.(payload) ?? null,
  );
  let post: (message: unknown) => void;
  let origin = "null";
  let dispose: () => void = noop;
  let closed = false;
  let disconnect: () => void = noop;
  const close = (notice: boolean): void => {
    if (closed) {
      return;
    }
    closed = true;
    loading.end();
    disconnect();
    consent.dispose();
    dispose();
    display.dispose();
    stage.remove();
    if (notice) {
      showNotice(services.host.uiStrings.mcpAppUnsupported);
      visit.end();
    }
  };
  const navigated = (): void => {
    console.warn(`ag-ui-chat: the MCP App view ${uri} navigated its frame and was closed`);
    close(true);
  };
  if (proxyUrl === undefined) {
    iframe.setAttribute("sandbox", "allow-scripts");
    iframe.srcdoc = withCspMeta(resource.html, csp.policy);
    post = (message) => iframe.contentWindow?.postMessage(message, "*");
  } else {
    const proxy = sandboxProxy(iframe, proxyUrl, resource.html, csp.domains, navigated);
    post = proxy.post;
    origin = proxy.origin;
    dispose = proxy.dispose;
  }
  // The src is set before the frame is placed, so each window loads once. A
  // second load in one window is the view navigating its frame, which a CSP
  // cannot forbid; a load in a new window is the frame moved in the page.
  // Through a proxy the view's own frame is inside the proxy, which reports it.
  let loaded: Window | null = null;
  iframe.addEventListener("load", () => {
    if (loaded !== iframe.contentWindow) {
      loaded = iframe.contentWindow;
      return;
    }
    navigated();
  });
  loading.element.before(iframe);
  loading.framed();
  disconnect = connect(
    {
      iframe,
      get source() {
        return iframe.contentWindow;
      },
      origin,
      post,
      get live() {
        return state.live;
      },
      ready: loading.end,
      close: () => close(true),
      display,
      consent,
    },
    view,
    services,
  );
  return close;
}

/**
 * The mount `registerMcpApps` draws views with: a node that reads the view's
 * resource and puts its sandboxed frame in itself once it first scrolls into
 * view, and takes the frame down when it leaves the document, in or out of
 * sight. A view that navigates its own frame, or asks to be torn down, is
 * closed to the notice and not framed again.
 *
 * Without a sandbox proxy the frame is `srcdoc` with `sandbox="allow-scripts"`
 * (an opaque origin) and the view's CSP as the first `<meta>` of its `<head>`.
 * A `srcdoc` document also inherits the host page's CSP, so under a strict
 * `script-src` the view's inline scripts are blocked: such a host configures a
 * proxy. With one, the frame is the proxy, loaded by {@link sandboxProxy}.
 */
export function viewFrame(connect: McpAppViewConnect): McpAppViewMount {
  return (view, services) => {
    const node = document.createElement("div");
    node.className = "mcp-app-view";
    const state: McpAppViewState = { live: view.live };
    services.views.set(node, state);
    // Each time the node leaves the document its frame goes, and the next
    // time it is in view it is framed again, from the cached resource.
    let opening: Promise<(notice: boolean) => void> | null = null;
    let visits = 0;
    let abandon = noop;
    const leave = (): void => {
      removal.disconnect();
      visits += 1;
      abandon();
      const leaving = opening;
      opening = null;
      void leaving?.then((close) => close(false));
    };
    // A removal out of sight, or under display:none, changes no intersection,
    // so it is watched for in every root the node is in, up to the document.
    const removal = new MutationObserver(() => (node.isConnected ? watch() : leave()));
    const watch = (): void => {
      removal.disconnect();
      let root = node.getRootNode();
      removal.observe(root, { childList: true, subtree: true });
      while (root instanceof ShadowRoot) {
        root = root.host.getRootNode();
        removal.observe(root, { childList: true, subtree: true });
      }
    };
    const sight = new IntersectionObserver((entries) => {
      if (!node.isConnected) {
        leave();
        return;
      }
      if (opening === null && entries.some((entry) => entry.isIntersecting)) {
        const visit = visits;
        watch();
        opening = openView(node, view, services, state, connect, {
          current: () => visit === visits,
          onLeave: (stop) => {
            abandon = stop;
          },
          unwatch: () => removal.disconnect(),
          end: () => {
            removal.disconnect();
            sight.disconnect();
          },
        });
      }
    });
    sight.observe(node);
    return node;
  };
}
