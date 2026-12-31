/** A real chat with one drawn surface to save as a widget, over a server that keeps pins. */

import { vi } from "vitest";
import { A2UI_CATALOG } from "../../src/a2ui/a2ui_catalog.js";
import type { A2uiOptions } from "../../src/a2ui/a2ui_options.js";
import { registerA2ui, WIDGET_PINNED_EVENT, WIDGET_SAVED_EVENT } from "../../src/a2ui.js";
import { ELEMENT_TAG } from "../../src/constants.js";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import { makeFakeAgent } from "./fake_agent.js";

export const WIDGETS = "/ag-ui/widgets/";
const SAVED = { scope: "personal", mode: "live", paths: [], actions: [] };

export interface Asked {
  readonly url: string;
  readonly init: RequestInit;
}

export type Answer = () => Response | Promise<Response>;

export const kept: Answer = () => new Response(null, { status: 204 });

export async function flush(): Promise<void> {
  for (let i = 0; i < 6; i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
}

/** The chat, over a server that saves the surface as `id` and answers a pin with `pin`. */
export async function drawn(options: A2uiOptions, { id = "22", pin = kept } = {}) {
  const asked: Asked[] = [];
  const pinned = new Set<string>();
  vi.stubGlobal("fetch", async (url: string, init: RequestInit = {}) => {
    asked.push({ url, init });
    if (url.endsWith("/pin/")) {
      const answer = await pin();
      if (answer.status === 204) {
        pinned.add(decodeURIComponent(url.split("/").at(-3) as string));
      }
      return answer;
    }
    if (url === WIDGETS && init.method === "POST") {
      return Response.json({ id, ...SAVED }, { status: 201 });
    }
    if (url === `${WIDGETS}?pinned=1`) {
      const rows = [...pinned].map((one) => ({ id: one, title: "Orders", ...SAVED, pinned: true }));
      return Response.json({ widgets: rows });
    }
    return url === WIDGETS ? Response.json({ widgets: [] }) : new Response("{}", { status: 404 });
  });
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  el.setAttribute("endpoint", "/agent/");
  el.setAttribute("data-widgets-url", WIDGETS);
  el.headers = { "X-CSRFToken": "token" };
  el.credentials = "include";
  const components = [{ id: "root", component: "Text", text: "# Orders" }];
  const createSurface = { surfaceId: "orders", catalogId: A2UI_CATALOG.catalogId, components };
  el.agentFactory = () =>
    makeFakeAgent({
      script: (emit) => {
        emit.activity("a2ui-surface", { a2ui_operations: [{ version: "1.0", createSurface }] });
        emit.runEnd();
      },
    }).agent;
  registerA2ui(el, options);
  const heard: string[] = [];
  for (const name of [WIDGET_SAVED_EVENT, WIDGET_PINNED_EVENT]) {
    el.addEventListener(name, (event) => {
      const puts = asked.filter(({ init }) => init.method === "PUT").length;
      heard.push(`${name} ${JSON.stringify((event as CustomEvent).detail)} after ${puts} PUT`);
    });
  }
  document.body.append(el);
  await flush();
  await el.sendMessage("Show the orders");
  await flush();
  const part = (name: string): HTMLElement | null =>
    el.shadowRoot?.querySelector(`[part~="a2ui-save-${name}"]`) ?? null;
  const press = async (title = "Orders"): Promise<void> => {
    part("button")?.click();
    await flush();
    (part("input") as HTMLInputElement).value = title;
    part("form")?.dispatchEvent(new Event("submit", { cancelable: true }));
    await flush();
  };
  return {
    el,
    asked,
    heard,
    press,
    part,
    puts: () => asked.filter(({ init }) => init.method === "PUT"),
    status: () => part("status")?.textContent,
    unpinned: () => part("pin-failed"),
  };
}
