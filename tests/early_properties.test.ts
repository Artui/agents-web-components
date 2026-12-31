import { afterEach, describe, expect, it, vi } from "vitest";
import { AgUiChat } from "../src/core/ag_ui_chat.js";
import { earlyProperties } from "../src/core/early_properties.js";

let tags = 0;

/** An element of a class with one of each kind of member, not defined yet. */
function pending(): { readonly el: HTMLElement; readonly define: () => void } {
  tags += 1;
  const tag = `early-${tags}`;
  class Late extends HTMLElement {
    readonly #early = earlyProperties(this);
    field: string | null = null;
    #kept = "default";
    #connected = false;

    constructor() {
      super();
      this.#early.putBack();
    }

    static get observedAttributes(): string[] {
      return ["reflected"];
    }

    get reflected(): string | null {
      return this.getAttribute("reflected");
    }

    set reflected(value: string) {
      if (value === "refused") {
        throw new TypeError("no such value");
      }
      this.setAttribute("reflected", value);
    }

    get heard(): string {
      return this.#kept;
    }

    method(): string {
      return "the class's";
    }

    attributeChangedCallback(_name: string, _from: string | null, value: string | null): void {
      this.#kept = `heard ${value}`;
    }

    connectedCallback(): void {
      if (!this.#connected) {
        this.#connected = true;
        this.#early.handOver();
      }
    }
  }
  return { el: document.createElement(tag), define: () => customElements.define(tag, Late) };
}

afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

describe("earlyProperties", () => {
  it("puts a field back over its default", () => {
    const { el, define } = pending();
    document.body.append(el);
    Object.assign(el, { field: "set early" });
    define();
    expect(el).toHaveProperty("field", "set early");
  });

  it("gives a setter its value, and the element hears the attribute it writes", () => {
    const { el, define } = pending();
    document.body.append(el);
    Object.assign(el, { reflected: "set early" });
    define();
    expect(Object.hasOwn(el, "reflected")).toBe(false);
    expect(el.getAttribute("reflected")).toBe("set early");
    expect(el).toHaveProperty("heard", "heard set early");
  });

  it("gives the setter the last value when the page sets it again before the connect", () => {
    const { el, define } = pending();
    Object.assign(el, { reflected: "first", field: "first" });
    define();
    customElements.upgrade(el);
    Object.assign(el, { reflected: "second", field: "second" });
    document.body.append(el);
    expect(el).toHaveProperty("reflected", "second");
    expect(el).toHaveProperty("field", "second");
  });

  it("drops a value over a property the class only reads", () => {
    const { el, define } = pending();
    document.body.append(el);
    Object.assign(el, { heard: "written over" });
    define();
    expect(el).toHaveProperty("heard", "default");
  });

  it("leaves alone what is not a property of the class, and a method the page replaced", () => {
    const { el, define } = pending();
    document.body.append(el);
    const mine = () => "the page's";
    Object.assign(el, { note: 1, method: mine });
    define();
    expect(el).toHaveProperty("note", 1);
    expect(el).toHaveProperty("method", mine);
  });

  it("says a value its setter refuses, and goes on with the rest", () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const { el, define } = pending();
    document.body.append(el);
    Object.assign(el, { reflected: "refused", field: "set early" });
    define();
    expect(el).toHaveProperty("reflected", null);
    expect(el).toHaveProperty("field", "set early");
    expect(error.mock.calls).toEqual([
      [`<${el.localName}>: "reflected" could not be set`, expect.any(TypeError)],
    ]);
  });
});

describe("<ag-ui-chat> found on the page before its class was defined", () => {
  it("sends the getHeaders() set on it", async () => {
    const fetched = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(async () => Response.json({ tools: [] }));
    const el = document.createElement("early-chat") as AgUiChat;
    el.setAttribute("data-tools-url", "/agent/tools/");
    document.body.append(el);
    el.getHeaders = () => ({ "X-CSRFToken": "set early" });
    customElements.define("early-chat", class extends AgUiChat {});
    await vi.waitFor(() => expect(fetched).toHaveBeenCalled());
    expect(new Headers(fetched.mock.calls[0]?.[1]?.headers).get("X-CSRFToken")).toBe("set early");
  });
});
