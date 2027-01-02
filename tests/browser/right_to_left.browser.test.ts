import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { cdp } from "vitest/browser";
import { DISPLAY_STYLES } from "../../src/a2ui/display/display_styles.js";
import { type AgUiAnswer, ANSWER_TAG, defineAnswer } from "../../src/answer.js";
import { defineChat } from "../../src/core/define_chat.js";
import { viewConsent } from "../../src/mcp_apps/view_consent.js";
import { requestApproval } from "../../src/ui/interrupts/approval_card.js";
import { requestConfirmation } from "../../src/ui/interrupts/confirmation_card.js";
import { ToolCallCard } from "../../src/ui/progress/tool_call_card.js";
import { DEFAULT_UI_STRINGS } from "../../src/ui/ui_strings.js";
import { consentCard } from "../../src/widget/consent_card.js";
import { DEFAULT_WIDGET_STRINGS } from "../../src/widget/widget_strings.js";
import { WIDGET_STYLES } from "../../src/widget/widget_styles.js";
import recorded from "../fixtures/answers.json";
import { chat, drawer } from "../helpers/chat_controls.js";
import { all, colour, one } from "../helpers/control_looks.js";
import { editor, placesFetch } from "../helpers/forced_places.js";
import { failedInbox } from "../helpers/inked_elements.js";
import { PLAIN, sidedChat } from "../helpers/sided_chat.js";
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

  /** An element of a transcript's, which has no shadow root of its own to look in. */
  const inside = (el: Element, selector: string): HTMLElement =>
    el.querySelector(selector) as HTMLElement;

  /** The left edge of one character of what an element says. */
  function leftOf(el: Element, index: number): number {
    const range = document.createRange();
    const text = el.firstChild as Text;
    range.setStart(text, index);
    range.setEnd(text, index + 1);
    return range.getBoundingClientRect().left;
  }

  /** The tooltip starts where its button does, and `within` does not cut it off. */
  function expectTooltipKept(button: Element, within: Element): void {
    const style = getComputedStyle(button, "::after");
    const own = button.getBoundingClientRect();
    const padded = Number.parseFloat(style.paddingLeft) + Number.parseFloat(style.paddingRight);
    const width = Number.parseFloat(style.width) + (style.boxSizing === "content-box" ? padded : 0);
    const left = own.left + Number.parseFloat(style.left);
    const box = within.getBoundingClientRect();
    const name = button.getAttribute("data-tooltip") as string;
    expect
      .soft(start === "Left" ? left : left + width, name)
      .toBeCloseTo(start === "Left" ? own.left : own.right, 0);
    expect.soft(left, name).toBeGreaterThanOrEqual(box.left);
    expect.soft(left + width, name).toBeLessThanOrEqual(box.right);
  }

  /** An answer element that has its answer, and the row under it. */
  async function answered(): Promise<AgUiAnswer> {
    const { body, status, content_type } = recorded.getDone;
    vi.stubGlobal("fetch", () =>
      Promise.resolve(new Response(body, { status, headers: { "Content-Type": content_type } })),
    );
    defineAnswer();
    const element = document.createElement(ANSWER_TAG) as AgUiAnswer;
    element.setAttribute("src", "/answers/");
    element.setAttribute("skill", "explain-event");
    element.setAttribute("subject", "42");
    element.setAttribute("data-message-actions", "copy,feedback");
    element.style.width = "320px";
    document.body.append(element);
    one(element, '[part~="trigger"]').click();
    await expect.poll(() => element.state).toBe("done");
    return element;
  }

  afterEach(async () => {
    await cdp().send("Emulation.setTouchEmulationEnabled", { enabled: false });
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
    // The saved widget's own select, which places its arrow for itself.
    const include = document.createElement("select");
    include.className = "reference-include";
    include.append(new Option("Every day"));
    stand(el, "reference").append(include);
    const own = { padding: ["4px", "16px"] } as const;
    expect.soft(drawnEdges(include, own)).toEqual(own);
    const narrow = "calc(100% - 8px) 50%, calc(100% - 3px) 50%";
    expect
      .soft(getComputedStyle(include).backgroundPosition)
      .toBe(dir === "ltr" ? narrow : "3px 50%, 8px 50%");
  });

  it("a starter, a skill's row and the drawer's parent link are set against it", () => {
    const el = chat({});
    for (const name of ["suggestion-chip", "skill-chip", "parent-breadcrumb-link"]) {
      expect.soft(textSide(stand(el, name)), name).toBe(start.toLowerCase());
    }
    // The link's arrow points back to where the reader came from.
    const back = getComputedStyle(one(el, ".parent-breadcrumb-link"), "::before").content;
    expect.soft(back).toBe(dir === "ltr" ? '"\u2190\u00a0"' : '"\u2192\u00a0"');
  });

  it("a closed disclosure's arrow points at what it opens, and an open one down", () => {
    const el = chat({});
    const closed = dir === "ltr" ? "\u25b8" : "\u25c2";
    const marks = [
      ["thoughts-toggle", "::before", " "],
      ["tool-call-toggle", "::before", " "],
      ["subagent-row", "::after", ""],
    ] as const;
    for (const [name, pseudo, space] of marks) {
      const made = stand(el, name);
      const drawn = (): string => getComputedStyle(made, pseudo).content.replaceAll('" "', " ");
      made.setAttribute("aria-expanded", "false");
      expect.soft(drawn(), name).toBe(`"${closed}${space}"`);
      made.setAttribute("aria-expanded", "true");
      expect.soft(drawn(), name).toBe(`"\u25be${space}"`);
    }
    const chevron = (open: boolean): string => {
      const made = stand(el, "tool-group", "tool-group-chevron");
      (made.parentElement as HTMLElement).dataset["open"] = String(open);
      return getComputedStyle(made).transform;
    };
    expect.soft(chevron(false)).toBe(dir === "ltr" ? "none" : "matrix(-1, 0, 0, -1, 0, 0)");
    expect.soft(chevron(true)).toBe("matrix(0, 1, -1, 0, 0, 0)");
    // A host's own mark is drawn as it was given.
    const own = chat({}, {}, {});
    own.style.setProperty("--ag-ui-disclosure-collapsed", '"+"');
    const row = stand(own, "subagent-row");
    expect.soft(getComputedStyle(row, "::after").content).toBe('"+"');
  });

  it("a panel's Back points to where the reader came from, in a chat and on a page", async () => {
    vi.stubGlobal("fetch", placesFetch);
    const turned = dir === "ltr" ? "none" : "matrix(-1, 0, 0, -1, 0, 0)";
    const back = (el: HTMLElement): string =>
      getComputedStyle(one(el, ".header-btn--back .glyph")).transform;
    for (const name of ["skills", "routines", "connectors"] as const) {
      expect.soft(back(await editor(name, {}, "chat")), name).toBe(turned);
    }
    const alone = await editor("routines");
    one(alone, ".header-btn--new-routine").click();
    expect.soft(back(alone)).toBe(turned);
    // A host's own mark is drawn as it was given.
    const own = document.createElement("b");
    own.slot = "icon-back";
    own.className = "glyph";
    alone.append(own);
    expect.soft(getComputedStyle(own).transform).toBe("none");
  });

  it("a tooltip grows from its button's starting edge and stays in the panel", async () => {
    const el = await sidedChat({}, PLAIN, { "data-message-actions": "copy,retry,feedback,edit" });
    const buttons = all(el, ".message-action");
    expect(buttons.length).toBeGreaterThan(2);
    for (const button of buttons) {
      expectTooltipKept(button, one(el, ".messages"));
    }
    const answer = await answered();
    for (const button of all(answer, ".message-action")) {
      expectTooltipKept(button, answer);
    }
  });

  it("code reads from the left, and Copy is clear of it", async () => {
    // A flag on its own line is what a right-to-left paragraph reorders.
    const markdown = "`--force`\n\n```\nnpm run build -- --watch;\n```";
    const el = await sidedChat({}, { ...PLAIN, markdown });
    const report = stand(el, "child-report-body");
    report.innerHTML = '<p><code>--force</code></p><pre class="has-copy"><code>x</code></pre>';
    const answer = await answered();
    one(answer, ".body").innerHTML = "<p><code>--force</code></p><pre><code>x</code></pre>";
    const roots = [
      [el, ".message--assistant"],
      [el, ".child-report-body"],
      [answer, ".body"],
    ] as const;
    for (const [host, root] of roots) {
      for (const part of ["p code", "pre", "pre code"]) {
        const drawn = getComputedStyle(one(host, `${root} ${part}`)).direction;
        expect.soft(drawn, `${root} ${part}`).toBe("ltr");
      }
      const inline = one(host, `${root} p code`);
      expect.soft(leftOf(inline, 0), root).toBeLessThan(leftOf(inline, "--force".length - 1));
    }
    const pre = one(el, ".message--assistant pre");
    const first = leftOf(inside(pre, "code"), 0) - pre.getBoundingClientRect().left;
    expect.soft(first).toBeCloseTo(11, 0);
  });

  /** Each call's arguments in these cards. */
  const ASKED = { flag: "--force" } as const;

  const drawnDirection = (el: Element): string => getComputedStyle(el).direction;

  /** A shadow root of its own, holding one sheet. */
  function sheeted(styles: string, markup = ""): ShadowRoot {
    const host = document.createElement("div");
    host.style.width = "240px";
    document.body.append(host);
    const root = host.attachShadow({ mode: "open" });
    root.innerHTML = `<style>${styles}</style>${markup}`;
    return root;
  }

  /** The first brace of a raw payload is at the left of it. */
  function expectFromLeft(body: HTMLElement, name: string): void {
    expect.soft(drawnDirection(body), name).toBe("ltr");
    expect.soft(leftOf(body, 0) - body.getBoundingClientRect().left, name).toBeLessThan(12);
  }

  it("a tool card's raw payload reads from the left, and its list does not", () => {
    const el = chat({});
    const card = new ToolCallCard("deploy", ASKED);
    one(el, ".messages").append(card.element);
    card.settle("done", JSON.stringify(ASKED));
    inside(card.element, ".tool-call-toggle").click();
    for (const kind of ["args", "result"]) {
      const body = inside(card.element, `.tool-call-${kind}`);
      expect.soft(drawnDirection(body), `${kind} list`).toBe(dir);
      inside(card.element, `.tool-call-section--${kind} .tool-call-raw-toggle`).click();
      expectFromLeft(body, kind);
    }
  });

  /** The result box of a settled card, opened. */
  function resultBox(text: string): HTMLElement {
    const el = chat({});
    const card = new ToolCallCard("deploy", {});
    one(el, ".messages").append(card.element);
    card.settle("done", text);
    inside(card.element, ".tool-call-toggle").click();
    return inside(card.element, ".tool-call-result");
  }

  it.each(['["--force","--watch"]', "[1,2]", "[]", "{}"])(
    "the result %s, which has no list, reads from the left",
    (text) => {
      expectFromLeft(resultBox(text), text);
    },
  );

  // Prose, and what parses as JSON but is a sentence or a number all the same.
  it.each(["Deployed.", '"Deployed."', "42", "null"])("the result %s follows the page", (text) => {
    expect(drawnDirection(resultBox(text))).toBe(dir);
  });

  it("the exact call a card asks about reads from the left, and its prose does not", () => {
    const el = chat({});
    const messages = one(el, ".messages");
    void requestConfirmation(messages, { toolName: "deploy", args: ASKED, message: "Deploy?" });
    const args = one(el, ".confirm-args");
    expect.soft(drawnDirection(args), "list").toBe(dir);
    one(el, ".confirm > .tool-call-raw-toggle").click();
    expectFromLeft(args, "confirmation");
    expect.soft(drawnDirection(one(el, ".confirm-body"))).toBe(dir);

    void requestApproval(
      messages,
      { toolName: "deploy", args: ASKED, message: "Deploy?" },
      { onEdit: () => {}, formatPayload: () => "Deploy with force" },
    );
    const drawn = one(el, ".approval .tool-call-args");
    expect.soft(drawnDirection(drawn), "host").toBe(dir);
    one(el, ".approval .tool-call-raw-toggle").click();
    expectFromLeft(drawn, "approval");
    one(el, ".approval-modes button").click();
    expect.soft(drawnDirection(one(el, ".approval-args"))).toBe("ltr");
    expect.soft(drawnDirection(one(el, ".approval-body"))).toBe(dir);

    // A view's message is words, in the box that holds a call's arguments.
    const asker = (): HTMLElement => {
      const stage = document.createElement("div");
      messages.append(stage);
      return stage;
    };
    const detail = (stage: HTMLElement): string => drawnDirection(inside(stage, ".confirm-args"));
    const [words, address] = [asker(), asker()];
    const consent = (stage: HTMLElement) =>
      viewConsent(
        stage,
        () => DEFAULT_UI_STRINGS,
        () => "en",
      );
    void consent(words).ask({ method: "ui/message", text: "Deploy it." });
    void consent(address).ask({
      method: "ui/open-link",
      url: "https://example.com/rates/",
      connector: { name: "Rates", host: "example.com" },
    });
    expect.soft(detail(words), "message").toBe(dir);
    expect.soft(detail(address), "link").toBe("ltr");
  });

  it("the widget's consent payload reads from the left, and its list does not", () => {
    const root = sheeted(WIDGET_STYLES);
    const url = `https://example.com/${"rates".repeat(20)}`;
    const consent = { prompt: "Deploy?", tool: "deploy", arguments: { url } };
    root.append(consentCard(consent as never, DEFAULT_WIDGET_STRINGS, () => {}));
    const [args, prompt, toggle] = [".consent-arguments", ".consent-prompt", "button"].map(
      (each) => root.querySelector(each) as HTMLElement,
    ) as [HTMLElement, HTMLElement, HTMLElement];
    expect.soft(drawnDirection(args), "list").toBe(dir);
    toggle.click();
    expectFromLeft(args, "consent");
    if (dir === "rtl") {
      expect.soft(args.scrollWidth).toBeLessThanOrEqual(args.clientWidth);
    }
    expect.soft(drawnDirection(prompt)).toBe(dir);
  });

  it("code in an A2UI text reads from the left, and a long line stays in reach", () => {
    const long = `npm run build -- ${"--watch ".repeat(20)}`;
    const root = sheeted(
      DISPLAY_STYLES,
      `<div part="a2ui-text"><p><code>--force</code></p><pre><code>${long}</code></pre></div>`,
    );
    const [inline, pre] = ["p code", "pre"].map(
      (each) => root.querySelector(each) as HTMLElement,
    ) as [HTMLElement, HTMLElement];
    expect.soft(drawnDirection(pre)).toBe("ltr");
    expect.soft(leftOf(inline, 0)).toBeLessThan(leftOf(inline, "--force".length - 1));
    // Past the right edge of a page that scrolls to the left, nothing reaches it.
    if (dir === "rtl") {
      expect.soft(pre.scrollWidth).toBeLessThanOrEqual(pre.clientWidth);
    } else {
      expect.soft(getComputedStyle(pre).whiteSpace).toBe("pre");
    }
  });

  it("a command in a skill's row and in the empty editor keeps its slash first", async () => {
    const el = chat({});
    const row = stand(el, "skill-item", "skill-item-title");
    row.innerHTML = '<code class="skill-item-token">/weekly-report</code> Weekly';
    vi.stubGlobal("fetch", placesFetch);
    const skills = await editor("skills");
    const empty = document.createElement("div");
    empty.className = "skill-empty";
    // After words of the page's language, where a slash is pulled to their side.
    empty.innerHTML = "<p>\u05d4\u05e7\u05dc\u05d3\u05d5 <code>/weekly-report</code></p>";
    one(skills, ".skill-row").parentElement?.before(empty);
    for (const token of [inside(row, "code"), one(skills, ".skill-empty code")]) {
      expect.soft(leftOf(token, 0), token.className).toBeLessThan(leftOf(token, 1));
    }
  });

  it("Copy is clear of the code, with a mouse and with a finger", async () => {
    for (const touch of [false, true]) {
      await cdp().send("Emulation.setTouchEmulationEnabled", { enabled: touch });
      for (const theme of ["", "ledger"]) {
        const el = await sidedChat({ theme });
        const report = stand(el, "child-report-body");
        report.innerHTML =
          '<pre class="has-copy"><code>x</code><button class="code-copy">Copy</button></pre>';
        for (const pre of [one(el, ".message--assistant pre"), inside(report, "pre")]) {
          const button = inside(pre, ".code-copy").getBoundingClientRect();
          const code = inside(pre, "code").getBoundingClientRect();
          expect.soft(button.height >= 44).toBe(touch);
          // A left-to-right page is as it was: its Copy floats over the end of a long first line.
          if (dir === "rtl") {
            expect.soft(button.bottom, theme).toBeLessThanOrEqual(code.top);
          } else {
            expect.soft(getComputedStyle(pre).paddingTop, theme).toBe("8px");
          }
        }
      }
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
      [one(chat({ theme: "quiet" }), ".header"), { padding: ["18px", "14px"] }],
      [stand(chat({}), "place"), { padding: ["8px", "2px"] }],
      [stand(chat({}), "reference"), { padding: ["8px", "2px"] }],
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
