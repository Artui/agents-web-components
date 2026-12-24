import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  BREAKPOINT_ATTRIBUTE,
  DEFAULT_BREAKPOINT,
  readBreakpoint,
} from "../src/ui/placement/read_breakpoint.js";
import { NARROW_ATTRIBUTE, SmallViewport } from "../src/ui/placement/small_viewport.js";

/** A stand-in MediaQueryList whose width the test moves, evaluated as max-width. */
class FakeQuery extends EventTarget {
  constructor(
    readonly media: string,
    private readonly width: () => number,
  ) {
    super();
  }

  get matches(): boolean {
    const px = Number(/max-width: (\d+)px/.exec(this.media)?.[1]);
    return this.width() <= px;
  }
}

describe("readBreakpoint", () => {
  let error: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    error = vi.spyOn(console, "error").mockImplementation(() => undefined);
  });
  afterEach(() => error.mockRestore());

  it("is 600 with no attribute, and says nothing", () => {
    expect(readBreakpoint(document.createElement("div"))).toBe(DEFAULT_BREAKPOINT);
    expect(error).not.toHaveBeenCalled();
  });

  it("reads a positive whole number of px, spaces trimmed", () => {
    const host = document.createElement("div");
    host.setAttribute(BREAKPOINT_ATTRIBUTE, " 720 ");
    expect(readBreakpoint(host)).toBe(720);
    expect(error).not.toHaveBeenCalled();
  });

  it.each(["0", "-1", "12.5", "720px", "", "wide"])("reports %j and uses 600", (value) => {
    const host = document.createElement("div");
    host.setAttribute(BREAKPOINT_ATTRIBUTE, value);
    expect(readBreakpoint(host)).toBe(DEFAULT_BREAKPOINT);
    expect(error).toHaveBeenCalledOnce();
    expect(String(error.mock.calls[0]?.[0])).toContain(`${BREAKPOINT_ATTRIBUTE}="${value}"`);
  });

  it("stays quiet when asked not to report", () => {
    const host = document.createElement("div");
    host.setAttribute(BREAKPOINT_ATTRIBUTE, "wide");
    expect(readBreakpoint(host, false)).toBe(DEFAULT_BREAKPOINT);
    expect(error).not.toHaveBeenCalled();
  });
});

describe("SmallViewport", () => {
  let width = 1280;
  const queries: FakeQuery[] = [];

  beforeEach(() => {
    width = 1280;
    queries.length = 0;
    vi.spyOn(window, "matchMedia").mockImplementation((media: string) => {
      const query = new FakeQuery(media, () => width);
      queries.push(query);
      return query as unknown as MediaQueryList;
    });
  });
  afterEach(() => vi.restoreAllMocks());

  function resize(to: number): void {
    width = to;
    for (const query of queries) {
      query.dispatchEvent(new Event("change"));
    }
  }

  it("stamps data-narrow on connect, at or below the cut only", () => {
    for (const [at, narrow] of [
      [599, true],
      [600, true],
      [601, false],
    ] as const) {
      width = at;
      const host = document.createElement("div");
      new SmallViewport(host, () => undefined).connect(new AbortController().signal);
      expect(host.hasAttribute(NARROW_ATTRIBUTE)).toBe(narrow);
    }
  });

  it("asks afresh before connect, with the host's breakpoint", () => {
    const host = document.createElement("div");
    host.setAttribute(BREAKPOINT_ATTRIBUTE, "720");
    const viewport = new SmallViewport(host, () => undefined);
    width = 700;
    expect(viewport.matches()).toBe(true);
    width = 721;
    expect(viewport.matches()).toBe(false);
    expect(host.hasAttribute(NARROW_ATTRIBUTE)).toBe(false);
  });

  it("follows the width live and calls back on each crossing only", () => {
    const host = document.createElement("div");
    const onChange = vi.fn();
    const viewport = new SmallViewport(host, onChange);
    viewport.connect(new AbortController().signal);
    resize(500);
    expect(host.hasAttribute(NARROW_ATTRIBUTE)).toBe(true);
    expect(viewport.matches()).toBe(true);
    resize(450);
    expect(onChange).toHaveBeenCalledOnce();
    resize(900);
    expect(host.hasAttribute(NARROW_ATTRIBUTE)).toBe(false);
    expect(onChange).toHaveBeenCalledTimes(2);
  });

  it("moves the cut when the breakpoint changes, and drops the old query", () => {
    const host = document.createElement("div");
    const onChange = vi.fn();
    const viewport = new SmallViewport(host, onChange);
    viewport.connect(new AbortController().signal);
    width = 700;
    viewport.refresh();
    expect(host.hasAttribute(NARROW_ATTRIBUTE)).toBe(false);
    expect(onChange).not.toHaveBeenCalled();
    host.setAttribute(BREAKPOINT_ATTRIBUTE, "720");
    viewport.refresh();
    expect(host.hasAttribute(NARROW_ATTRIBUTE)).toBe(true);
    expect(onChange).toHaveBeenCalledOnce();
    expect(queries.at(-1)?.media).toBe("(max-width: 720px)");
    host.setAttribute(BREAKPOINT_ATTRIBUTE, "600");
    viewport.refresh();
    onChange.mockClear();
    width = 650;
    queries[1]?.dispatchEvent(new Event("change"));
    expect(onChange).not.toHaveBeenCalled();
  });

  it("does nothing on refresh until connected", () => {
    width = 400;
    const host = document.createElement("div");
    const onChange = vi.fn();
    new SmallViewport(host, onChange).refresh();
    expect(host.hasAttribute(NARROW_ATTRIBUTE)).toBe(false);
    expect(onChange).not.toHaveBeenCalled();
    expect(queries).toHaveLength(0);
  });

  it("stops listening once its connection is aborted", () => {
    const host = document.createElement("div");
    const onChange = vi.fn();
    const viewport = new SmallViewport(host, onChange);
    const connection = new AbortController();
    viewport.connect(connection.signal);
    connection.abort();
    resize(400);
    expect(onChange).not.toHaveBeenCalled();
    expect(host.hasAttribute(NARROW_ATTRIBUTE)).toBe(false);
    viewport.refresh();
    expect(onChange).not.toHaveBeenCalled();
    expect(viewport.matches()).toBe(true);
  });
});
