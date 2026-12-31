import { afterEach, describe, expect, it, vi } from "vitest";
import { AgUiChat } from "../../src/core/ag_ui_chat.js";

/**
 * A page can set properties on `<ag-ui-chat>` before the script that defines it
 * has run. Only a real browser says what the upgrade then makes of them.
 */

let tags = 0;

/** A chat with no class yet, and the function that defines it. */
function pending(): { readonly el: AgUiChat; readonly define: () => void } {
  tags += 1;
  const tag = `early-chat-${tags}`;
  return {
    el: document.createElement(tag) as AgUiChat,
    define: () => customElements.define(tag, class extends AgUiChat {}),
  };
}

/** Every property with a setter, and a value that is not its default. */
const SETTERS: Record<string, unknown> = {
  sharedState: { page: 1 },
  formatAgentName: (name: string) => name.toUpperCase(),
  endpoint: "/early/",
  userKey: "someone",
  userName: "Ada",
  credentials: "include",
  toolDisplay: "minimal",
  toolGroupDisplay: "full",
  extraStyles: [new CSSStyleSheet()],
  draft: "half a question",
  maxLength: 12,
  starters: ["Ask me"],
  collapsed: true,
  detachRuns: true,
  retryUnauthorized: true,
  retryUnauthorizedRun: true,
  anchor: document.createElement("button"),
  maximized: true,
};

afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

describe("<ag-ui-chat> found on the page before its class was defined", () => {
  it("sends the getHeaders() set on it", async () => {
    const fetched = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(async () => Response.json({ tools: [] }));
    const { el, define } = pending();
    el.setAttribute("data-tools-url", "/agent/tools/");
    document.body.append(el);
    el.getHeaders = () => ({ "X-CSRFToken": "set early" });
    define();
    await vi.waitFor(() => expect(fetched).toHaveBeenCalled());
    expect(new Headers(fetched.mock.calls[0]?.[1]?.headers).get("X-CSRFToken")).toBe("set early");
  });

  it("keeps every public field", () => {
    const made = pending();
    made.define();
    const fields = Object.keys(document.createElement(made.el.localName));
    expect(fields).toContain("getHeaders");
    const { el, define } = pending();
    const early = Object.fromEntries(fields.map((name) => [name, () => name]));
    Object.assign(el, early);
    define();
    customElements.upgrade(el);
    expect(el).toBeInstanceOf(AgUiChat);
    expect({ ...el }).toEqual(early);
  });

  it("knows every property with a setter", () => {
    const setters = Object.entries(Object.getOwnPropertyDescriptors(AgUiChat.prototype))
      .filter(([, { set }]) => set !== undefined)
      .map(([name]) => name);
    expect(Object.keys(SETTERS).sort()).toEqual(setters.sort());
  });

  it.each(Object.entries(SETTERS))("takes %s as it does once defined", (name, value) => {
    // The same value set on a chat of the class before it enters the page, which always worked.
    const defined = pending();
    defined.define();
    const after = document.createElement(defined.el.localName);
    const { el, define } = pending();
    for (const one of [after, el]) {
      one.setAttribute("placement", "floating");
      one.setAttribute("data-start-open", "");
    }
    Object.assign(after, { [name]: value });
    document.body.append(after);
    document.body.append(el);
    Object.assign(el, { [name]: value });
    define();
    const read = (one: Element) => Reflect.get(one, name);
    const attributes = (one: Element) =>
      Object.fromEntries([...one.attributes].map((at) => [at.name, at.value]));
    expect(Object.hasOwn(el, name)).toBe(false);
    expect(read(after)).toEqual(value);
    expect(read(el)).toEqual(read(after));
    expect(attributes(el)).toEqual(attributes(after));
  });

  it("caps the composer at a maxLength set on it", () => {
    const { el, define } = pending();
    document.body.append(el);
    el.maxLength = 12;
    define();
    expect(el.shadowRoot?.querySelector("textarea")?.maxLength).toBe(12);
  });
});
