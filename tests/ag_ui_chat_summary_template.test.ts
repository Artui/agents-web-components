/**
 * A tool call labelled by its summary template, filled from the call's arguments.
 *
 * The catalog and the schemas are django-spec-agents' own output, recorded by
 * `scripts/record_summary_template_fixture.py` (run it with
 * `uv run --no-project --with django-spec-agents==0.31.0 python <script>`):
 * `catalog` is what `build_tool_catalog` serves at `data-tools-url`, and
 * `schemas` the input schemas its registry stamps `x-summary-template` on.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ELEMENT_TAG } from "../src/constants.js";
import type { AgUiChat } from "../src/core/ag_ui_chat.js";
import { defineChat } from "../src/core/define_chat.js";
import fixture from "./fixtures/summary_template.json";
import { type Emit, makeFakeAgent } from "./helpers/fake_agent.js";

defineChat();

beforeEach(() => {
  document.body.innerHTML = "";
  sessionStorage.clear();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function flush(): Promise<void> {
  for (let i = 0; i < 5; i += 1) {
    await Promise.resolve();
  }
}

function shadow(el: AgUiChat): ShadowRoot {
  if (el.shadowRoot === null) {
    throw new Error("expected a shadow root");
  }
  return el.shadowRoot;
}

/** Mount over the recorded catalog, both displays set, since lane defaults move under us. */
async function mount(
  calls: (emit: Emit) => void,
  display: { readonly tool: string; readonly catalog?: boolean } = { tool: "grouped" },
  catalog: unknown = fixture.catalog,
): Promise<AgUiChat> {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ json: () => Promise.resolve(catalog) }));
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  el.setAttribute("endpoint", "/agent/");
  el.setAttribute("data-start-open", "");
  el.setAttribute("data-tool-display", display.tool);
  el.setAttribute("data-tool-group-display", "full");
  if (display.catalog !== false) {
    el.setAttribute("data-tools-url", "/agent/tools/");
  }
  // A client tool's result starts a second round: only the first one calls.
  let rounds = 0;
  el.agentFactory = () =>
    makeFakeAgent({
      script: (emit) => {
        emit.runStart();
        if (rounds === 0) {
          calls(emit);
        }
        rounds += 1;
        emit.runEnd();
      },
    }).agent;
  document.body.appendChild(el);
  await flush();
  return el;
}

async function send(el: AgUiChat): Promise<void> {
  const input = shadow(el).querySelector<HTMLTextAreaElement>(".input");
  if (input === null) {
    throw new Error("expected an input");
  }
  input.value = "go";
  shadow(el).querySelector<HTMLButtonElement>(".send")?.click();
  await flush();
}

function cardNames(el: AgUiChat): string[] {
  return [...shadow(el).querySelectorAll('[part="tool-card-name"]')].map((n) => n.textContent);
}

function rowLabel(el: AgUiChat): string | null | undefined {
  return shadow(el).querySelector('[part="tool-group-label"]')?.textContent;
}

describe("a server tool's catalog summary_template", () => {
  it("labels the card head and the step row with the filled sentence", async () => {
    const el = await mount((emit) =>
      emit.toolCall("tc1", "search_orders", { query: "acme", status: "late" }),
    );
    await send(el);
    expect(cardNames(el)).toEqual(["Search orders for acme in late"]);
    expect(rowLabel(el)).toBe("Search orders for acme in late");
  });

  it("falls back to the static summary when an argument is missing", async () => {
    const el = await mount((emit) => emit.toolCall("tc1", "search_orders", { query: "acme" }));
    await send(el);
    expect(cardNames(el)).toEqual(["Search orders"]);
    expect(rowLabel(el)).toBe("Search orders");
  });

  it("falls back to the static summary when an argument is not a scalar", async () => {
    const el = await mount((emit) =>
      emit.toolCall("tc1", "tag_record", { record: "r1", tags: ["a", "b"] }),
    );
    await send(el);
    expect(cardNames(el)).toEqual(["Tag a record"]);
    expect(rowLabel(el)).toBe("Tag a record");
  });

  it("outranks a host's toolSummaries when filled, and yields to it when not", async () => {
    const el = await mount((emit) => {
      emit.toolCall("tc1", "search_orders", { query: "acme", status: "late" });
      emit.toolCall("tc2", "tag_record", { record: "r1", tags: ["a"] });
    });
    el.toolSummaries = { search_orders: "Host search", tag_record: "Host tag" };
    await send(el);
    expect(cardNames(el)).toEqual(["Search orders for acme in late", "Host tag"]);
  });

  it("labels a tool without a template exactly as before", async () => {
    const el = await mount((emit) => emit.toolCall("tc1", "ping", {}));
    await send(el);
    expect(cardNames(el)).toEqual(["Ping"]);
  });

  it("fills the card in a card display mode too", async () => {
    const el = await mount(
      (emit) => emit.toolCall("tc1", "search_orders", { query: "acme", status: "late" }),
      { tool: "full" },
    );
    await send(el);
    expect(cardNames(el)).toEqual(["Search orders for acme in late"]);
    expect(shadow(el).querySelector(".tool-group")).toBeNull();
  });

  it("names repeated filled steps apart by their arguments", async () => {
    const el = await mount((emit) => {
      emit.toolCall("tc1", "search_orders", { query: "acme", status: "late" });
      emit.toolCall("tc2", "search_orders", { query: "globex", status: "open" });
    });
    await send(el);
    expect(cardNames(el)).toEqual([
      "Search orders for acme in late",
      "Search orders for globex in open",
    ]);
  });
});

describe("a catalog's argument choices in the template", () => {
  // The catalog's arguments projection as the demo serves it: status has enum labels.
  const catalog = fixture.catalog.map((entry) =>
    entry.name === "search_orders"
      ? {
          ...entry,
          arguments: {
            query: { title: "Customer" },
            status: {
              oneOf: [
                { const: "late", title: "Running late" },
                { const: "open", title: "Awaiting reply" },
              ],
            },
          },
        }
      : entry,
  );

  it("labels the card and the step row with the choice's title", async () => {
    const el = await mount(
      (emit) => emit.toolCall("tc1", "search_orders", { query: "acme", status: "late" }),
      { tool: "grouped" },
      catalog,
    );
    await send(el);
    expect(cardNames(el)).toEqual(["Search orders for acme in Running late"]);
    expect(rowLabel(el)).toBe("Search orders for acme in Running late");
  });

  it("fills a value outside the choices with the raw value", async () => {
    const el = await mount(
      (emit) => emit.toolCall("tc1", "search_orders", { query: "acme", status: "gone" }),
      { tool: "grouped" },
      catalog,
    );
    await send(el);
    expect(cardNames(el)).toEqual(["Search orders for acme in gone"]);
  });

  it("fills a tool with no arguments projection with the raw value", async () => {
    const el = await mount((emit) =>
      emit.toolCall("tc1", "search_orders", { query: "acme", status: "late" }),
    );
    await send(el);
    expect(rowLabel(el)).toBe("Search orders for acme in late");
  });

  it("reads a client tool's own choices before the catalog's", async () => {
    const el = await mount(
      (emit) => emit.toolCall("tc1", "search_orders", { query: "acme", status: "late" }),
      { tool: "grouped" },
      catalog,
    );
    el.registerTool({
      name: "search_orders",
      description: "own",
      parameters: {
        ...fixture.schemas.search_orders,
        properties: { status: { oneOf: [{ const: "late", title: "Overdue" }] } },
      },
      handler: () => "ok",
    });
    await send(el);
    expect(rowLabel(el)).toBe("Search orders for acme in Overdue");
  });
});

describe("a client tool's x-summary-template", () => {
  function register(el: AgUiChat, name: "search_orders" | "tag_record"): void {
    el.registerTool({
      name,
      description: "recorded",
      parameters: fixture.schemas[name],
      handler: () => "ok",
    });
  }

  it("fills from the tool's own schema with no catalog", async () => {
    const el = await mount(
      (emit) => emit.toolCall("tc1", "search_orders", { query: "acme", status: "late" }),
      { tool: "grouped", catalog: false },
    );
    register(el, "search_orders");
    await send(el);
    expect(cardNames(el)).toEqual(["Search orders for acme in late"]);
    expect(rowLabel(el)).toBe("Search orders for acme in late");
  });

  it("wins over the catalog's template", async () => {
    const el = await mount((emit) =>
      emit.toolCall("tc1", "search_orders", { query: "acme", status: "late" }),
    );
    el.registerTool({
      name: "search_orders",
      description: "own",
      parameters: { ...fixture.schemas.search_orders, "x-summary-template": "Own {query}" },
      handler: () => "ok",
    });
    await send(el);
    expect(cardNames(el)).toEqual(["Own acme"]);
  });

  it("falls back to the static chain, not to the catalog's template, when unfillable", async () => {
    const el = await mount((emit) =>
      emit.toolCall("tc1", "search_orders", { query: "acme", status: "late" }),
    );
    el.registerTool({
      name: "search_orders",
      description: "own",
      parameters: { ...fixture.schemas.search_orders, "x-summary-template": "Own {missing}" },
      handler: () => "ok",
    });
    await send(el);
    expect(cardNames(el)).toEqual(["Search orders"]);
  });

  const NOT_A_STRING = {
    name: "search_orders" as const,
    description: "own",
    parameters: { ...fixture.schemas.search_orders, "x-summary-template": 5 },
    handler: () => "ok",
  };

  it("ignores a template that is not a string, labelling by the static x-summary", async () => {
    const el = await mount(
      (emit) => emit.toolCall("tc1", "search_orders", { query: "acme", status: "late" }),
      { tool: "grouped", catalog: false },
    );
    el.registerTool(NOT_A_STRING);
    await send(el);
    expect(cardNames(el)).toEqual(["Search orders"]);
  });

  it("reads the catalog's template when the tool's own is not a string", async () => {
    const el = await mount((emit) =>
      emit.toolCall("tc1", "search_orders", { query: "acme", status: "late" }),
    );
    el.registerTool(NOT_A_STRING);
    await send(el);
    expect(cardNames(el)).toEqual(["Search orders for acme in late"]);
  });

  it("keeps the schema's x-summary as the fallback", async () => {
    const el = await mount((emit) => emit.toolCall("tc1", "tag_record", { record: "r1" }), {
      tool: "grouped",
      catalog: false,
    });
    register(el, "tag_record");
    await send(el);
    expect(cardNames(el)).toEqual(["Tag a record"]);
  });
});
