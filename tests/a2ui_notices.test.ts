import { describe, expect, it, vi } from "vitest";
import type { A2uiHost } from "../src/a2ui/a2ui_host.js";
import type { A2uiOptions } from "../src/a2ui/a2ui_options.js";
import type { ComponentRenderer } from "../src/a2ui/core/component_renderer.js";
import { registerA2ui } from "../src/a2ui.js";
import type { ActivityRegistration } from "../src/core/activity_registration.js";

const CATALOG = "https://example.com/catalog.json";

/** A host's button that never reads `scope.gate`, so it is drawn enabled whatever the chat does. */
const eager: ComponentRenderer = (component, scope) => {
  const button = document.createElement("button");
  button.addEventListener("click", () => scope.act(component["action"], component));
  return button;
};

function draw(components: readonly object[], strings?: A2uiOptions["strings"], other = CATALOG) {
  const run = vi.fn<A2uiHost["run"]>(() => new Promise(() => {}));
  const registrations: ActivityRegistration[] = [];
  registerA2ui(
    {
      registerActivityRenderer: (registration) => registrations.push(registration),
      registerContext: () => () => {},
      run,
    },
    {
      catalog: {
        catalogId: CATALOG,
        components: { Eager: { description: "A button.", properties: {} } },
        renderers: { Eager: eager },
      },
      onError: () => {},
      ...(strings && { strings }),
    },
  );
  const createSurface = { surfaceId: "s", catalogId: other, components };
  const node = registrations[0]?.render(
    { a2ui_operations: [{ version: "1.0", createSurface }] },
    { messageId: "m", previous: null, live: true },
  ) as HTMLElement;
  const notices = () =>
    [...node.querySelectorAll('[part~="a2ui-notice"]')].map((notice) => notice.textContent);
  return { node, notices, run };
}

const PORTUGUESE = {
  noticeCatalog: "O catálogo {catalog} não pode ser desenhado aqui.",
  noticeComponent: "{component} não pode ser desenhado aqui.",
  noticeCycle: "{component} ({id}) contém-se a si mesmo.",
  noticeUnsent: "Não foi enviado.",
};

const GAUGE = [{ id: "root", component: "Gauge" }];
const LOOP = [{ id: "root", component: "Card", child: "root" }];
const EAGER = [{ id: "root", component: "Eager", action: { event: { name: "go" } } }];

describe("the notices of a surface", () => {
  it("are English without strings of the host's", () => {
    expect(draw(GAUGE).notices()).toEqual([
      "This surface uses a Gauge component, which cannot be drawn here.",
    ]);
    expect(draw(LOOP).notices()).toEqual(["Card root contains itself."]);
  });

  it("are each the host's own words", () => {
    expect(draw([], PORTUGUESE, "other").notices()).toEqual([
      "O catálogo other não pode ser desenhado aqui.",
    ]);
    expect(draw(GAUGE, PORTUGUESE).notices()).toEqual(["Gauge não pode ser desenhado aqui."]);
    expect(draw(LOOP, PORTUGUESE).notices()).toEqual(["Card (root) contém-se a si mesmo."]);
  });

  it("say that a press was held back by a component that did not ask", () => {
    const { node, notices, run } = draw(EAGER, PORTUGUESE);
    const button = node.querySelector("button");
    button?.click();
    expect(notices()).toEqual([]);
    button?.click();
    expect(run).toHaveBeenCalledTimes(1);
    expect(notices()).toEqual(["Não foi enviado."]);
    button?.click();
    expect(notices()).toEqual(["Não foi enviado."]);
  });
});
