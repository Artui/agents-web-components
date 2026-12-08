/**
 * The place entry's route id as it goes over the wire: read off the body of the
 * request the real `HttpAgent` sends, since the server scopes guides by it and
 * only the real client decides what a context entry carries.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ELEMENT_TAG } from "../src/constants.js";
import type { AgUiChat } from "../src/core/ag_ui_chat.js";
import { defineChat } from "../src/core/define_chat.js";

defineChat();

interface Body {
  readonly context: readonly { description: string; value: string }[];
}

const ROUTES = [
  { id: "home", path: "/" },
  { id: "order", path: "/orders/:id/", title: "Order", group: "Sales" },
];

beforeEach(() => {
  document.body.replaceChildren();
  sessionStorage.clear();
  window.history.replaceState({}, "", "/");
});

afterEach(() => {
  document.body.replaceChildren();
  sessionStorage.clear();
  window.history.replaceState({}, "", "/");
  vi.unstubAllGlobals();
});

async function settle(): Promise<void> {
  for (let i = 0; i < 5; i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
}

function finishedRun(): Response {
  const events = [
    { type: "RUN_STARTED", threadId: "t1", runId: "r1" },
    { type: "RUN_FINISHED", threadId: "t1", runId: "r1" },
  ];
  const body = events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join("");
  return new Response(body, { status: 200, headers: { "Content-Type": "text/event-stream" } });
}

function recordRequests(): Body[] {
  const bodies: Body[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn((_url: unknown, init?: RequestInit) => {
      bodies.push(JSON.parse(String(init?.body)) as Body);
      return Promise.resolve(finishedRun());
    }),
  );
  return bodies;
}

async function firstRequestPlace(configure: (el: AgUiChat) => void, withhold = false) {
  const bodies = recordRequests();
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  el.setAttribute("endpoint", "/agent/");
  configure(el);
  document.body.appendChild(el);
  if (withhold) {
    el.shadowRoot?.querySelector<HTMLButtonElement>(".place-toggle")?.click();
  }
  await el.sendMessage("where am I");
  await settle();
  expect(bodies.length).toBeGreaterThan(0);
  return (bodies[0]?.context ?? [])
    .filter((entry) => entry.description === "place")
    .map((entry) => JSON.parse(entry.value) as Record<string, unknown>);
}

describe("the place entry on the wire", () => {
  it("names the route matching the path", async () => {
    window.history.replaceState({}, "", "/orders/7/");
    const places = await firstRequestPlace((el) => {
      el.routeMap = ROUTES;
    });
    expect(places).toEqual([
      { label: "Order", detail: "Sales", href: "/orders/7/", route_id: "order" },
    ]);
  });

  it("names the matching route beside a host place, and the host's own id over it", async () => {
    window.history.replaceState({}, "", "/orders/7/");
    const filled = await firstRequestPlace((el) => {
      el.routeMap = ROUTES;
      el.getPlace = () => ({ label: "Order #7", href: "/orders/7/" });
    });
    expect(filled).toEqual([{ label: "Order #7", href: "/orders/7/", route_id: "order" }]);

    document.body.replaceChildren();
    vi.unstubAllGlobals();
    const own = await firstRequestPlace((el) => {
      el.routeMap = ROUTES;
      el.getPlace = () => ({ label: "Order #7", href: "/orders/7/", routeId: "order_detail" });
    });
    expect(own).toEqual([{ label: "Order #7", href: "/orders/7/", route_id: "order_detail" }]);
  });

  it("sends no route id without a route map", async () => {
    window.history.replaceState({}, "", "/orders/7/");
    const places = await firstRequestPlace((el) => {
      el.getPlace = () => ({ label: "Order #7", href: "/orders/7/" });
    });
    expect(places).toEqual([{ label: "Order #7", href: "/orders/7/" }]);
  });

  it("sends no place, and so no route id, while the place is withheld", async () => {
    window.history.replaceState({}, "", "/orders/7/");
    const places = await firstRequestPlace((el) => {
      el.routeMap = ROUTES;
    }, true);
    expect(places).toEqual([]);
  });
});
