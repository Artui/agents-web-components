import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ActivityRegistry } from "../src/core/activity_registry.js";
import type { ActivityRenderContext } from "../src/core/activity_render_context.js";
import { DEFAULT_UI_STRINGS } from "../src/ui/ui_strings.js";

function host() {
  const group = document.createElement("div");
  return {
    group,
    ensureGroup: vi.fn(() => group),
    afterTranscriptGrew: vi.fn(),
    appendNotice: vi.fn(),
    strings: () => DEFAULT_UI_STRINGS,
  };
}

/** A renderer that mounts a stand-in for a framework tree into the node it returns. */
function mounting(mounted: Set<Node>) {
  return (content: unknown): Node | null => {
    const mode = (content as { mode: string }).mode;
    if (mode === "null") {
      return null;
    }
    if (mode === "empty") {
      return document.createDocumentFragment();
    }
    const node = document.createElement("div");
    mounted.add(node);
    return node;
  };
}

describe("an activity registration's dispose", () => {
  let warn: ReturnType<typeof vi.spyOn>;
  let mounted: Set<Node>;
  let disposed: Node[];
  let registry: ActivityRegistry;

  beforeEach(() => {
    warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    mounted = new Set();
    disposed = [];
    registry = new ActivityRegistry(host());
    registry.register({
      type: "mount",
      render: mounting(mounted),
      dispose: (node) => {
        disposed.push(node);
        mounted.delete(node);
      },
    });
  });

  afterEach(() => {
    warn.mockRestore();
  });

  it("is called once with the old node when a redraw returns a new one", () => {
    registry.draw("m1", "mount", { mode: "draw" }, true);
    const [first] = mounted;
    registry.draw("m1", "mount", { mode: "draw" }, true);

    expect(disposed).toEqual([first]);
    expect(mounted.size).toBe(1);
  });

  it("is called with a node whose renderer cleared the transcript, which is not drawn", () => {
    const page = host();
    const clearing = new ActivityRegistry(page);
    const node = document.createElement("div");
    clearing.register({
      type: "clear",
      render: () => {
        clearing.clearBlocks();
        return node;
      },
      dispose: (gone) => disposed.push(gone),
    });
    clearing.draw("m1", "clear", {}, false);

    expect(page.group.childElementCount).toBe(0);
    expect(disposed).toEqual([node]);
    clearing.clearBlocks();
    expect(disposed).toEqual([node]);
  });

  it("is called once when a renderer clears the transcript and returns the node it had", () => {
    let clear = false;
    const node = document.createElement("div");
    registry.register({
      type: "clear",
      render: () => {
        if (clear) {
          registry.clearBlocks();
        }
        return node;
      },
      dispose: (gone) => disposed.push(gone),
    });
    registry.draw("m1", "clear", {}, true);
    clear = true;
    registry.draw("m1", "clear", {}, true);

    expect(disposed).toEqual([node]);
  });

  it("is called when the renderer returns null", () => {
    registry.draw("m1", "mount", { mode: "draw" }, true);
    const [first] = mounted;
    registry.draw("m1", "mount", { mode: "null" }, true);

    expect(disposed).toEqual([first]);
  });

  it("is called when the renderer returns an empty fragment", () => {
    registry.draw("m1", "mount", { mode: "draw" }, true);
    const [first] = mounted;
    registry.draw("m1", "mount", { mode: "empty" }, true);

    expect(disposed).toEqual([first]);
  });

  it("is called for every drawn node when the blocks are cleared, and once only", () => {
    registry.draw("m1", "mount", { mode: "draw" }, true);
    registry.draw("m2", "mount", { mode: "draw" }, true);
    const drawn = [...mounted];
    registry.clearBlocks();
    registry.clearBlocks();

    expect(disposed).toEqual(drawn);
    expect(mounted.size).toBe(0);
  });

  it("is not called for a node returned again as context.previous", () => {
    const dispose = vi.fn();
    registry.register({
      type: "in-place",
      render: (_content, context: ActivityRenderContext) =>
        context.previous ?? document.createElement("div"),
      dispose,
    });
    registry.draw("p1", "in-place", {}, true);
    registry.draw("p1", "in-place", {}, false);

    expect(dispose).not.toHaveBeenCalled();
  });

  it("is not called when nothing was drawn under the id", () => {
    registry.draw("m1", "mount", { mode: "null" }, true);
    registry.draw("m2", "mount", { mode: "empty" }, true);

    expect(disposed).toEqual([]);
  });

  it("belongs to the registration that drew the node, even after a re-registration", () => {
    registry.draw("m1", "mount", { mode: "draw" }, true);
    const [first] = mounted;
    const later = vi.fn();
    registry.register({ type: "mount", render: () => document.createElement("p"), dispose: later });
    registry.draw("m1", "mount", { mode: "draw" }, true);

    expect(disposed).toEqual([first]);
    expect(later).not.toHaveBeenCalled();
  });

  it("is passed the wrapper a fragment was drawn into, which is what context.previous was", () => {
    const dispose = vi.fn();
    const seen: (Node | null)[] = [];
    registry.register({
      type: "fragment",
      render: (_content, context: ActivityRenderContext) => {
        seen.push(context.previous);
        const fragment = document.createDocumentFragment();
        fragment.append(document.createElement("span"));
        return fragment;
      },
      dispose,
    });
    registry.draw("f1", "fragment", {}, true);
    registry.draw("f1", "fragment", {}, true);

    expect(dispose).toHaveBeenCalledExactlyOnceWith(seen[1]);
  });

  it("that throws is logged and leaves the transcript drawing", () => {
    const h = host();
    const throwing = new ActivityRegistry(h);
    const boom = new Error("boom");
    throwing.register({
      type: "bad",
      render: () => document.createElement("div"),
      dispose: () => {
        throw boom;
      },
    });
    throwing.draw("b1", "bad", {}, true);
    throwing.draw("b1", "bad", {}, true);
    throwing.clearBlocks();

    expect(h.group.childElementCount).toBe(1);
    expect(warn).toHaveBeenCalledWith("ag-ui-chat: dispose failed for activity bad", boom);
    expect(warn).toHaveBeenCalledTimes(2);
  });

  it("is optional: a registration without one is replaced and cleared as before", () => {
    const h = host();
    const plain = new ActivityRegistry(h);
    plain.register({ type: "plain", render: () => document.createElement("div") });
    plain.draw("x1", "plain", {}, true);
    plain.draw("x1", "plain", {}, true);
    plain.clearBlocks();

    expect(h.group.childElementCount).toBe(1);
    expect(warn).not.toHaveBeenCalled();
  });
});
