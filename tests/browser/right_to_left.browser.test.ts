import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { DISPLAY_STYLES } from "../../src/a2ui/display/display_styles.js";
import { defineChat } from "../../src/core/define_chat.js";
import { chat, drawer } from "../helpers/chat_controls.js";
import { all, colour, one } from "../helpers/control_looks.js";
import { editor, placesFetch } from "../helpers/forced_places.js";
import { failedInbox } from "../helpers/inked_elements.js";
import { sidedChat } from "../helpers/sided_chat.js";
import { confirming, threads } from "../helpers/standalone_controls.js";

/** Lines, indents and text start on the side where a page's text starts, and a left-to-right page is as it was. */

type Side = "Left" | "Right";
type Box = "margin" | "padding" | "border";
type Edges = Readonly<Partial<Record<Box, readonly [start: string, end: string]>>>;

describe.each(["ltr", "rtl"] as const)("on a page that is %s", (dir) => {
  const [start, end]: readonly [Side, Side] = dir === "ltr" ? ["Left", "Right"] : ["Right", "Left"];

  /** What `edges` names, as the element draws it. */
  function drawnEdges(el: Element, edges: Edges, pseudo?: string): Edges {
    const style = getComputedStyle(el, pseudo);
    const read = (box: Box, side: Side): string =>
      box === "border" ? style[`border${side}Width`] : style[`${box}${side}`];
    return Object.fromEntries(
      (Object.keys(edges) as Box[]).map((box) => [box, [read(box, start), read(box, end)]]),
    );
  }

  /** The side the element's text is set against. */
  function textSide(el: Element): string {
    const { textAlign } = getComputedStyle(el);
    return textAlign === "start" ? start.toLowerCase() : textAlign;
  }

  const corners = (el: Element): readonly string[] => {
    const style = getComputedStyle(el);
    return [style[`borderBottom${start}Radius`], style[`borderBottom${end}Radius`]];
  };

  /** An element that only some runs draw, by its classes, outermost first. */
  function stand(el: HTMLElement, ...classes: readonly string[]): HTMLElement {
    let within = one(el, ".messages");
    for (const className of classes) {
      const made = document.createElement("div");
      made.className = className;
      within.append(made);
      within = made;
    }
    return within;
  }

  beforeAll(() => {
    defineChat();
  });

  beforeEach(() => {
    document.documentElement.dir = dir;
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    document.body.replaceChildren();
    document.documentElement.dir = "";
  });

  it("the answer's lists, quote, table and sources start there", async () => {
    const el = await sidedChat();
    const edges: readonly (readonly [string, Edges])[] = [
      [".message--assistant ul", { padding: ["18.2px", "0px"] }],
      [".message--assistant blockquote", { border: ["3px", "0px"], padding: ["10px", "0px"] }],
      [".citation-list", { padding: ["15.47px", "0px"] }],
      [".citation-excerpt", { border: ["3px", "0px"], padding: ["10px", "0px"] }],
    ];
    for (const [selector, own] of edges) {
      expect.soft(drawnEdges(one(el, selector), own), selector).toEqual(own);
    }
    // Outside an answer, whose own rules for a list and a quote are the stronger.
    const list = { padding: ["19.6px", "0px"] } as const;
    expect.soft(drawnEdges(stand(el, "citation-list"), list)).toEqual(list);
    const excerpt = { border: ["2px", "0px"], padding: ["8px", "0px"] } as const;
    expect.soft(drawnEdges(stand(el, "citation-excerpt"), excerpt)).toEqual(excerpt);
    expect.soft(textSide(one(el, ".message--assistant td"))).toBe(start.toLowerCase());
    expect.soft(textSide(one(el, ".message--assistant th"))).toBe(start.toLowerCase());
  });

  it("the Thoughts, the steps and a child's report start there", async () => {
    const el = await sidedChat();
    const edges: readonly (readonly [string, Edges])[] = [
      [".thoughts-body", { border: ["2px", "0px"], padding: ["10px", "0px"] }],
      [
        ".tool-group-list",
        { border: ["1px", "0px"], padding: ["13px", "0px"], margin: ["6px", "0px"] },
      ],
      [".tool-group-head", { margin: ["-6px", "0px"] }],
      [".child-report", { border: ["3px", "1px"] }],
    ];
    for (const [selector, own] of edges) {
      expect.soft(drawnEdges(one(el, selector), own), selector).toEqual(own);
    }
    expect.soft(textSide(one(el, ".tool-group-head"))).toBe(start.toLowerCase());
    const failed = one(el, ".child-report");
    failed.dataset["outcome"] = "failed";
    expect.soft(getComputedStyle(failed)[`border${start}Color`]).toBe(colour(el, "--_danger"));
  });

  it("a delegated task's own steps, its row and its link start there", async () => {
    const el = chat({});
    const steps: Edges = {
      border: ["1px", "0px"],
      padding: ["10px", "0px"],
      margin: ["4px", "0px"],
    };
    expect.soft(drawnEdges(stand(el, "subagent-steps"), steps)).toEqual(steps);
    const row = stand(el, "subagent-row");
    expect.soft(textSide(row)).toBe(start.toLowerCase());
    expect.soft(textSide(stand(el, "child-session-link"))).toBe(start.toLowerCase());
    // The chevron is pushed to the far end of the row.
    const pushed = Number.parseFloat(getComputedStyle(row, "::after")[`margin${start}`]);
    expect.soft(pushed).toBeGreaterThan(100);
    const token = { margin: ["0px", "6px"] } as const;
    expect.soft(drawnEdges(stand(el, "skill-item-token"), token)).toEqual(token);
  });

  it("the tail of a bubble is at the edge its own side has", async () => {
    const el = await sidedChat({ theme: "classic" });
    expect.soft(corners(one(el, ".message--user"))).toEqual(["14px", "4px"]);
    expect.soft(corners(one(el, ".message--assistant"))).toEqual(["4px", "14px"]);
    expect.soft(corners(stand(el, "pending"))).toEqual(["4px", "14px"]);
    const soft = await sidedChat({ theme: "soft" });
    expect.soft(corners(one(soft, ".message--user"))).toEqual(["18px", "6px"]);
  });

  it("a code block's Copy and the composer's Send are at the far end", async () => {
    const el = await sidedChat();
    const copy = getComputedStyle(one(el, ".code-copy"));
    expect.soft(copy[end === "Right" ? "right" : "left"]).toBe("4px");
    const [row, send] = [one(el, ".composer"), one(el, ".send")].map((each) =>
      each.getBoundingClientRect(),
    ) as [DOMRect, DOMRect];
    const gap = end === "Right" ? row.right - send.right : send.left - row.left;
    expect.soft(gap).toBeCloseTo(7, 0);
    expect.soft(drawnEdges(one(el, ".composer"), { padding: ["", ""] })).toEqual({
      padding: ["10px", "6px"],
    });
    const limited = chat({}, { maxlength: "10" });
    const input = one(limited, ".input") as HTMLTextAreaElement;
    input.value = "nine char";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    const counter = one(limited, ".composer-counter");
    const before = counter.getBoundingClientRect();
    const after = one(limited, ".send").getBoundingClientRect();
    expect
      .soft(end === "Right" ? after.left - before.right : before.left - after.right)
      .toBeLessThan(12);
  });

  it("the history drawer stands there, has its line at the other edge and leaves the way it came", async () => {
    const el = await drawer({ width: 600 }, { placement: "floating", "data-start-open": "" });
    const panel = one(el, ".drawer-panel");
    const settle = (): void => {
      for (const each of (el.shadowRoot as ShadowRoot).getAnimations()) {
        each.finish();
      }
    };
    settle();
    const [box, held] = [panel, one(el, ".drawer")].map((each) => each.getBoundingClientRect()) as [
      DOMRect,
      DOMRect,
    ];
    const key = start === "Left" ? "left" : "right";
    expect.soft(box[key]).toBeCloseTo(held[key], 0);
    expect.soft(drawnEdges(panel, { border: ["", ""] })).toEqual({ border: ["0px", "1px"] });
    expect.soft(textSide(one(el, ".drawer-row-select"))).toBe(start.toLowerCase());
    one(el, ".drawer").hidden = true;
    getComputedStyle(panel).transform;
    settle();
    const shift = new DOMMatrix(getComputedStyle(panel).transform).e;
    expect.soft(Math.sign(shift)).toBe(start === "Left" ? -1 : 1);
    expect.soft(Math.abs(shift)).toBeCloseTo(panel.offsetWidth, 0);
  });

  it("a select has its arrow at the far end, clear of its text", () => {
    const el = chat({});
    const select = document.createElement("select");
    select.append(new Option("Every day"));
    one(el, ".messages").append(select);
    const style = getComputedStyle(select);
    expect.soft(style[`padding${end}`]).toBe("28px");
    const ltr = "calc(100% - 15px) 50%, calc(100% - 10px) 50%";
    expect.soft(style.backgroundPosition).toBe(dir === "ltr" ? ltr : "10px 50%, 15px 50%");
  });

  it("a starter, a skill's row and the drawer's parent link are set against it", () => {
    const el = chat({});
    for (const name of ["suggestion-chip", "skill-chip", "parent-breadcrumb-link"]) {
      expect.soft(textSide(stand(el, name)), name).toBe(start.toLowerCase());
    }
  });

  it("the steps of ledger and soft have their own line there", async () => {
    const line = (el: HTMLElement): string =>
      getComputedStyle(one(el, ".tool-group-list"))[`border${start}Style`];
    expect.soft(line(await sidedChat({ theme: "ledger" }))).toBe("dashed");
    const soft = await sidedChat({ theme: "soft" });
    expect.soft(line(soft)).toBe("solid");
    const list = { margin: ["14px", "0px"] } as const;
    expect.soft(drawnEdges(one(soft, ".tool-group-list"), list)).toEqual(list);
    const head = { margin: ["0px", "0px"], padding: ["9px", "12px"] } as const;
    expect.soft(drawnEdges(one(soft, ".tool-group-head"), head)).toEqual(head);
  });

  it("a header's title, a note's dot, the message box and a skill's row have their wider edge there", async () => {
    const places: readonly (readonly [HTMLElement, Edges, string?])[] = [
      [one(chat({ theme: "soft" }), ".header"), { padding: ["20px", "16px"] }],
      [one(chat({ theme: "ledger" }), ".header"), { padding: ["14px", "10px"] }],
      [one(chat({ theme: "soft" }), ".composer"), { padding: ["14px", "8px"] }],
      [stand(chat({}), "tool-group-note"), { margin: ["2px", "6px"] }, "::before"],
    ];
    for (const [el, own, pseudo] of places) {
      expect.soft(drawnEdges(el, own, pseudo), el.className).toEqual(own);
    }
    vi.stubGlobal("fetch", placesFetch);
    const skills = await editor("skills");
    expect.soft(textSide(one(skills, ".skill-row-open"))).toBe(start.toLowerCase());
    // A company's row has Turn off beside it.
    const off = document.createElement("button");
    off.className = "skill-editor-btn";
    one(skills, ".skill-row").append(off);
    const beside = { margin: ["0px", "8px"] } as const;
    expect.soft(drawnEdges(off, beside)).toEqual(beside);
  });

  it("the question a pill asks is indented from there", async () => {
    const list = await threads({ variant: "pills", width: 320 });
    confirming(list);
    const own = { padding: ["12px", "4px"] } as const;
    expect(drawnEdges(one(list, ".confirm"), own)).toEqual(own);
  });

  it("a list in an A2UI text is indented from there", () => {
    const host = document.createElement("div");
    document.body.append(host);
    const root = host.attachShadow({ mode: "open" });
    root.innerHTML = `<style>${DISPLAY_STYLES}</style><div part="a2ui-text"><ul><li>One</li></ul></div>`;
    const [list] = all(host, "ul") as [HTMLElement];
    const own = { padding: ["22.4px", "0px"] } as const;
    expect(drawnEdges(list, own)).toEqual(own);
  });

  it("an inbox row's answers are under its title", async () => {
    const element = await failedInbox({ scheme: "light" });
    const key = start === "Left" ? "left" : "right";
    const [title, approve] = [".title", ".approve"].map((each) =>
      one(element, each).getBoundingClientRect(),
    ) as [DOMRect, DOMRect];
    expect(approve[key]).toBeCloseTo(title[key], 0);
  });
});
