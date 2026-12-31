import type { Context } from "@ag-ui/core";
import { describe, expect, it, vi } from "vitest";
import { A2UI_CATALOG } from "../src/a2ui/a2ui_catalog.js";
import type { A2uiHost } from "../src/a2ui/a2ui_host.js";
import { a2uiRenderer } from "../src/a2ui/a2ui_renderer.js";
import { ChatGate } from "../src/a2ui/chat_gate.js";
import { DEFAULT_NOTICES } from "../src/a2ui/core/notice_strings.js";
import { hostCatalog } from "../src/a2ui/host_catalog.js";
import { registerA2ui } from "../src/a2ui.js";
import type { ActivityRegistration } from "../src/core/activity_registration.js";

function host() {
  const registrations: ActivityRegistration[] = [];
  const chat: A2uiHost = {
    registerActivityRenderer: (registration) => registrations.push(registration),
    registerContext: (_provider: () => Context[]) => () => {},
    run: () => Promise.resolve(true),
  };
  const render = (content: unknown, previous: Node | null = null) => {
    const registration = registrations[0];
    if (registration === undefined) {
      throw new Error("nothing registered");
    }
    return registration.render(content, { messageId: "m", previous, live: true });
  };
  return { chat, render };
}

const FORM = () => ({
  a2ui_operations: [
    {
      version: "1.0",
      createSurface: {
        surfaceId: "s",
        catalogId: A2UI_CATALOG.catalogId,
        dataModel: { form: { name: "Ada" } },
        components: [
          { id: "root", component: "TextField", label: "Name", value: { "@path": "/form/name" } },
        ],
      },
    },
    { version: "1.0", updateDataModel: { surfaceId: "s", path: "/extra", value: { n: 1 } } },
  ],
});

describe("a2uiRenderer", () => {
  it("leaves the content it was given as it was, so the same content is the same draw", () => {
    const { chat, render } = host();
    registerA2ui(chat);
    const content = FORM();
    const before = structuredClone(content);
    const node = render(content) as HTMLElement;
    const input = node.querySelector("input");
    if (input === null) {
      throw new Error("no input drawn");
    }
    input.value = "Grace";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    expect(content).toEqual(before);
    expect(render(content, node)).toBe(node);
  });

  it("gives the controls of two surfaces it draws distinct ids", () => {
    const { chat, render } = host();
    registerA2ui(chat);
    const first = render(FORM()) as HTMLElement;
    const second = render({ a2ui_operations: [] }) as HTMLElement;
    const third = render(FORM()) as HTMLElement;
    const ids = [first, third].map((node) => node.querySelector("input")?.id);
    expect(second).not.toBeNull();
    expect(ids[0]).not.toBe("");
    expect(ids[0]).not.toBe(ids[1]);
  });

  it("counts ids per registration, so a second one starts where the first did", () => {
    const one = host();
    const two = host();
    registerA2ui(one.chat);
    registerA2ui(two.chat);
    const idIn = (node: Node | null) => (node as HTMLElement).querySelector("input")?.id;
    const first = idIn(one.render(FORM()));
    one.render(FORM());
    expect(idIn(two.render(FORM()))).toBe(first);
  });
});

/** A renderer over a gate the test closes itself, its chat being no element. */
function gated(answer: boolean, controlFor?: () => HTMLElement) {
  const gate = new ChatGate({} as A2uiHost);
  const { renderers } = hostCatalog(undefined);
  const basic = renderers.get(A2UI_CATALOG.catalogId) ?? {};
  const surfaces = a2uiRenderer({
    catalogs: new Map([
      [
        A2UI_CATALOG.catalogId,
        {
          ...basic,
          // A host's component may send without reading the gate, so it is never drawn disabled.
          Sender: (component, scope) => {
            const send = document.createElement("button");
            send.className = "sender";
            send.addEventListener("click", () => scope.act({ event: { name: "go" } }, component));
            return send;
          },
        },
      ],
    ]),
    onAction: () => Promise.resolve(answer),
    onError: () => {},
    locale: () => undefined,
    gate,
    strings: DEFAULT_NOTICES,
    controlFor,
  });
  const render = (content: unknown, previous: Node | null = null): HTMLElement =>
    surfaces.render(content, { messageId: "m", previous, live: true }) as HTMLElement;
  return { gate, render, dispose: surfaces.dispose };
}

const BUTTON = (label: string) => ({
  a2ui_operations: [
    {
      version: "1.0",
      createSurface: {
        surfaceId: "s",
        catalogId: A2UI_CATALOG.catalogId,
        components: [
          { id: "root", component: "Button", child: "label", action: { event: { name: "go" } } },
          { id: "label", component: "Text", text: label },
        ],
      },
    },
  ],
});

const button = (node: HTMLElement): HTMLButtonElement =>
  node.querySelector("button") as HTMLButtonElement;

const control = document.createElement("div");

describe("a2uiRenderer letting go of its surfaces", () => {
  it("stops a disposed node's surfaces following the gate", () => {
    const { gate, render, dispose } = gated(true);
    const node = render(BUTTON("Send"));
    const drawn = button(node);
    gate.hold(true);
    expect(drawn.disabled).toBe(true);
    gate.hold(false);

    dispose(node);
    gate.hold(true);
    expect(drawn.disabled).toBe(false);
  });

  it.each<[string, (() => HTMLElement) | undefined]>([
    ["into a new node", undefined],
    ["around the control under them", () => control],
  ])("stops the old surfaces following the gate on a redraw %s", (_, controlFor) => {
    const { gate, render } = gated(true, controlFor);
    const first = render(BUTTON("Send"));
    const old = button(first);
    const second = render(BUTTON("Send it"), first);

    gate.hold(true);
    expect(button(second).disabled).toBe(true);
    expect(old.disabled).toBe(false);
  });
});

describe("a2uiRenderer redrawing a surface whose press is still being sent", () => {
  it("keeps the button held", async () => {
    const chat = Object.assign(document.createElement("div"), {
      running: false,
      asking: false,
    }) as unknown as A2uiHost;
    const sent: ((answer: boolean) => void)[] = [];
    const { render } = a2uiRenderer({
      catalogs: hostCatalog(undefined).renderers,
      onAction: () => new Promise<boolean>((resolve) => sent.push(resolve)),
      onError: () => {},
      locale: () => undefined,
      gate: new ChatGate(chat),
      strings: DEFAULT_NOTICES,
    });
    const context = { messageId: "m", live: true };
    const first = render(BUTTON("Send"), { ...context, previous: null }) as HTMLElement;
    button(first).click();
    const second = render(BUTTON("Send it"), { ...context, previous: first }) as HTMLElement;

    expect(button(second).disabled).toBe(true);
    sent[0]?.(true);
    await vi.waitFor(() => expect(button(second).disabled).toBe(false));
  });
});

const TWO = {
  a2ui_operations: ["first", "second"].map((surfaceId) => ({
    version: "1.0",
    createSurface: {
      surfaceId,
      catalogId: A2UI_CATALOG.catalogId,
      components: [{ id: "root", component: "Sender" }],
    },
  })),
};

describe("a2uiRenderer saying a press was not sent", () => {
  it.each<[string, boolean]>([
    ["its chat refused it", false],
    ["the gate held it back", true],
  ])("says so under the surface that was pressed, where %s", async (_, held) => {
    const { gate, render } = gated(false);
    const node = render(TWO);
    const [first, second] = [...node.querySelectorAll<HTMLElement>("[data-a2ui-surface]")];
    gate.hold(held);

    first?.querySelector<HTMLButtonElement>(".sender")?.click();

    const alert = await vi.waitFor(() => {
      const said = node.querySelector('[role="alert"]');
      expect(said).not.toBeNull();
      return said;
    });
    expect(alert?.previousElementSibling).toBe(first);
    expect(alert?.nextElementSibling).toBe(second);
  });
});
