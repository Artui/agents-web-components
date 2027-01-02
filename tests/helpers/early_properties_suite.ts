import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * What a page sets on an element before the script that defines it has run, for every element of
 * the package and every property it has. Run under happy-dom and in Chromium: only a real browser
 * says what an upgrade makes of such an element.
 */

declare global {
  interface ImportMeta {
    glob(
      pattern: string,
      options: { eager: true; query: "?raw"; import: "default" },
    ): Record<string, string>;
  }
}

type Values = Readonly<Record<string, unknown>>;

interface Row {
  /** The attributes its markup carries in these tests. */
  readonly markup: Readonly<Record<string, string>>;
  /** Every public field, and a value that is not its default. */
  readonly fields: Values;
  /** Every property with a setter, and a value that is not its default. */
  readonly setters: Values;
  /** The fields that are the class's own, which the types keep from a page. */
  readonly internal?: readonly string[];
  /** The attributes that make it send its first request, where `getHeaders` is on that. */
  readonly asks?: Readonly<Record<string, string>>;
}

const CATALOG = { catalogId: "https://host.example/catalog", components: {}, renderers: {} };
const EXPORTERS = [{ id: "sheet", label: "Sheet", handler: () => undefined }];

/** A chat, or a provider of one, that knows no conversation yet. */
function standIn(): HTMLElement {
  return Object.assign(document.createElement("div"), {
    threadId: null,
    agents: [],
    inbox: [],
    request: async () => Response.json([]),
  });
}

const REQUESTS: Values = {
  headers: { "X-Early": "yes" },
  getHeaders: () => ({ "X-CSRFToken": "set early" }),
  credentials: "include",
  trustedOrigins: ["https://api.example"],
};

const EDITOR = {
  fields: {},
  internal: ["view", "urlAttribute", "entryKey", "editorName", "surface"],
};

const ELEMENTS: Readonly<Record<string, Row>> = {
  "ag-ui-agents": {
    markup: { agent: "echo" },
    fields: { headers: REQUESTS["headers"], getHeaders: REQUESTS["getHeaders"] },
    setters: {
      agent: "status",
      chat: standIn(),
      retryUnauthorized: true,
      credentials: "include",
    },
    asks: { "data-agents-url": "/agents/" },
  },
  "ag-ui-answer": {
    markup: { "data-message-actions": "copy" },
    fields: {
      ...REQUESTS,
      renderMessageFooter: () => null,
      disposeMessageFooter: () => undefined,
    },
    setters: { open: true, strings: { generate: "Write it" } },
    asks: { src: "/answers/", skill: "summary", subject: "7", open: "" },
  },
  "ag-ui-chat": {
    markup: { placement: "floating", "data-start-open": "" },
    fields: {},
    setters: {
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
    },
    asks: { "data-tools-url": "/agent/tools/" },
  },
  "ag-ui-connectors": {
    ...EDITOR,
    markup: { "data-connectors-url": "" },
    setters: { chat: standIn(), strings: { connectors: "Services" }, credentials: "include" },
  },
  "ag-ui-inbox": {
    markup: { variant: "badge" },
    fields: { formatRelativeTime: () => "just now" },
    setters: {
      open: true,
      provider: standIn(),
      variant: "list",
      rowDetail: true,
      renderRow: () => document.createElement("b"),
      strings: { heading: "Waiting" },
    },
  },
  "ag-ui-named-agents": {
    ...EDITOR,
    markup: { "data-named-agents-url": "" },
    setters: { chat: standIn(), strings: { namedAgents: "Helpers" }, credentials: "include" },
  },
  "ag-ui-routines": {
    ...EDITOR,
    markup: { "data-routines-url": "" },
    setters: { chat: standIn(), strings: { routines: "Schedules" }, credentials: "include" },
  },
  "ag-ui-skills": {
    ...EDITOR,
    markup: { "data-skill-editor-url": "" },
    setters: { chat: standIn(), strings: { skills: "Prompts" }, credentials: "include" },
  },
  "ag-ui-threads": {
    markup: {},
    fields: {},
    setters: {
      chat: standIn(),
      variant: "pills",
      rowDetail: true,
      rename: true,
      renderRow: () => document.createElement("b"),
      strings: { list: "Earlier" },
    },
  },
  "ag-ui-widget": {
    markup: { "chat-about": "view" },
    fields: {
      ...REQUESTS,
      formatToolPayload: () => null,
      argumentDisplays: new Map(),
    },
    setters: { catalog: CATALOG, strings: { refresh: "Read again" }, exporters: EXPORTERS },
    asks: { "data-widgets-url": "/widgets/", "widget-id": "42" },
  },
  "ag-ui-widgets": {
    markup: { "data-print-all-button": "false" },
    fields: {},
    setters: {
      ...REQUESTS,
      formatToolPayload: () => null,
      argumentDisplays: new Map(),
      catalog: CATALOG,
      strings: { printAll: "Print the lot" },
      exporters: EXPORTERS,
    },
    asks: { "data-widgets-url": "/widgets/" },
  },
};

/** The elements the package defines, by tag, as its own `defineX` functions hand them over. */
function defined(): ReadonlyMap<string, CustomElementConstructor> {
  const modules = import.meta.glob("../../src/**/define_*.ts", { eager: true }) as Readonly<
    Record<string, Readonly<Record<string, () => void>>>
  >;
  const found = new Map<string, CustomElementConstructor>();
  const define = vi.spyOn(customElements, "define").mockImplementation((tag, type) => {
    found.set(tag, type);
  });
  for (const each of Object.values(modules).flatMap((module) => Object.values(module))) {
    each();
  }
  define.mockRestore();
  return found;
}

const CLASSES = defined();

let tags = 0;

/** An element of the class of `tag` that has no class yet, with `markup`, and what gives it one. */
function pending(
  tag: string,
  markup: Readonly<Record<string, string>>,
): { readonly el: HTMLElement; readonly define: () => void } {
  tags += 1;
  const name = `early-${tags}-${tag}`;
  const el = document.createElement(name);
  for (const [attribute, value] of Object.entries(markup)) {
    el.setAttribute(attribute, value);
  }
  const type = CLASSES.get(tag) as CustomElementConstructor;
  return { el, define: () => customElements.define(name, class extends type {}) };
}

/** The same element of a class that was there first, before it enters the page. */
function made(tag: string, markup: Readonly<Record<string, string>>): HTMLElement {
  const { el, define } = pending(tag, markup);
  define();
  const after = document.createElement(el.localName);
  for (const { name, value } of el.attributes) {
    after.setAttribute(name, value);
  }
  return after;
}

/** The properties the classes of `tag` have a getter for, with or without a setter. */
function accessors(tag: string, settable: boolean): string[] {
  const names = new Set<string>();
  let owner = CLASSES.get(tag)?.prototype;
  while (owner !== HTMLElement.prototype) {
    for (const [name, { get, set }] of Object.entries(Object.getOwnPropertyDescriptors(owner))) {
      if (get !== undefined && (set !== undefined) === settable) {
        names.add(name);
      }
    }
    owner = Object.getPrototypeOf(owner);
  }
  return [...names].sort();
}

/**
 * A tree as text, each element with its attributes in one order, however they came. Without the
 * inline styles, which hold where on the page it is.
 */
function drawn(node: Node): string {
  const all = node instanceof Element ? [...node.attributes] : [];
  const attributes = all.filter(({ name }) => name !== "style");
  const said = attributes.map(({ name, value }) => `${name}=${value}`).sort();
  const text = node instanceof Text ? node.data : "";
  return `(${node.nodeName} ${said.join(" ")} ${text}${[...node.childNodes].map(drawn).join("")})`;
}

/** What there is to see of `el`: a property of it, its attributes and what it draws. */
function seen(el: Element, name: string) {
  return {
    value: Reflect.get(el, name),
    attributes: Object.fromEntries([...el.attributes].map((at) => [at.name, at.value])),
    drawn: el.shadowRoot === null ? null : drawn(el.shadowRoot),
  };
}

/** Declare the tests of every element of the package. */
export function testEarlyProperties(): void {
  beforeEach(() => {
    vi.spyOn(globalThis, "fetch").mockReturnValue(new Promise(() => {}));
  });

  afterEach(() => {
    document.body.replaceChildren();
    vi.restoreAllMocks();
  });

  it("has a row for every element the package defines", () => {
    expect(Object.keys(ELEMENTS).sort()).toEqual([...CLASSES.keys()].sort());
    // Each is defined in a file this suite looks for it in.
    const sources = import.meta.glob("../../src/**/*.ts", {
      eager: true,
      query: "?raw",
      import: "default",
    });
    const defining = Object.entries(sources).filter(([, source]) =>
      source.includes("customElements.define("),
    );
    expect(defining).toHaveLength(CLASSES.size);
    expect(defining.filter(([path]) => !/\/define_\w+\.ts$/.test(path))).toEqual([]);
  });

  describe.each(Object.entries(ELEMENTS))(
    "<%s> set up before its class was defined",
    (tag, row) => {
      // The chat's fields are too many to list: each only has to come through, and
      // stands for no value the chat could connect with.
      const known = tag === "ag-ui-chat" ? Object.keys(made(tag, {})) : [];
      const fields: Values = {
        ...Object.fromEntries(known.map((name) => [name, () => name])),
        ...row.fields,
      };

      it("is tested with every property it has", () => {
        const own = Object.keys(made(tag, {})).filter((name) => !row.internal?.includes(name));
        expect(Object.keys(fields).sort()).toEqual(own.sort());
        expect(Object.keys(row.setters).sort()).toEqual(accessors(tag, true));
        expect(row.asks !== undefined).toBe("getHeaders" in { ...fields, ...row.setters });
      });

      it("keeps every public field", () => {
        const plain = made(tag, row.markup);
        for (const [name, value] of Object.entries(fields)) {
          expect(Reflect.get(plain, name), name).not.toEqual(value);
        }
        const { el, define } = pending(tag, row.markup);
        Object.assign(el, fields);
        define();
        customElements.upgrade(el);
        const kept = () =>
          Object.fromEntries(Object.entries(el).filter(([name]) => !row.internal?.includes(name)));
        expect(kept()).toEqual(fields);
        if (known.length === 0) {
          document.body.append(el);
          expect(kept()).toEqual(fields);
        }
      });

      it.each(Object.entries(row.setters))("takes %s as it does once defined", (name, value) => {
        const plain = made(tag, row.markup);
        const after = made(tag, row.markup);
        const { el, define } = pending(tag, row.markup);
        document.body.append(plain);
        Object.assign(after, { [name]: value });
        document.body.append(after);
        document.body.append(el);
        Object.assign(el, { [name]: value });
        define();
        expect(Object.hasOwn(el, name)).toBe(false);
        expect(seen(el, name)).toEqual(seen(after, name));
        expect(seen(el, name)).not.toEqual(seen(plain, name));
      });

      const taken = Object.entries(row.setters).flatMap(([name, value]) =>
        [undefined, null].map((gone) => [name, gone, value] as const),
      );

      // React 19 assigns undefined to the property of a prop that goes away.
      it.each(taken)("gives %s back when it is set to %s", (name, gone, value) => {
        const el = made(tag, row.markup);
        document.body.append(el);
        const markup = () =>
          Object.fromEntries([...el.attributes].map((at) => [at.name, at.value]));
        const before = markup();
        Object.assign(el, { [name]: value });
        const written = markup();
        Object.assign(el, { [name]: gone });
        // Twice: a flag that toggles is off after the first and on again after the second.
        Object.assign(el, { [name]: gone });
        // What the property wrote goes with it, over the markup's own value too.
        const untouched = Object.entries(row.markup).filter(
          ([attribute]) => before[attribute] === written[attribute],
        );
        const never = made(tag, Object.fromEntries(untouched));
        document.body.append(never);
        // Not what is drawn or where it sits, which keep what has happened, as does the side
        // maximizing resized from.
        const left = (of: Element) => {
          const { value, attributes } = seen(of, name);
          const { style: _style, "data-resize-anchor": _anchor, ...rest } = attributes;
          return { value, attributes: rest };
        };
        expect(left(el)).toEqual(left(never));
      });

      it("connects, and says so, when the page wrote over what it only reads", () => {
        const error = vi.spyOn(console, "error").mockImplementation(() => {});
        const names = accessors(tag, false);
        const { el, define } = pending(tag, row.markup);
        document.body.append(el);
        Object.assign(el, Object.fromEntries(names.map((name) => [name, "written over"])));
        define();
        expect(Object.keys(el).filter((name) => names.includes(name))).toEqual([]);
        expect(error.mock.calls.map(([said]) => said)).toEqual(
          names.map((name) => `<${el.localName}>: "${name}" could not be set`),
        );
      });

      const { asks } = row;
      if (asks === undefined) {
        return;
      }
      it("has the getHeaders() set on it on its first request", async () => {
        const fetched = vi
          .spyOn(globalThis, "fetch")
          .mockImplementation(async () => Response.json({}, { status: 403 }));
        const { el, define } = pending(tag, asks);
        document.body.append(el);
        Object.assign(el, { getHeaders: REQUESTS["getHeaders"] });
        define();
        await vi.waitFor(() => expect(fetched).toHaveBeenCalled());
        const sent = new Headers(fetched.mock.calls[0]?.[1]?.headers);
        expect(sent.get("X-CSRFToken")).toBe("set early");
      });
    },
  );
}
