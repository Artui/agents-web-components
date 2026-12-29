import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { defineChat } from "../../src/core/define_chat.js";
import { requestApproval } from "../../src/ui/interrupts/approval_card.js";
import { requestConfirmation } from "../../src/ui/interrupts/confirmation_card.js";
import { DEFAULT_UI_STRINGS } from "../../src/ui/ui_strings.js";
import { asking, chat, composing, drawer } from "../helpers/chat_controls.js";
import {
  all,
  CLEAR,
  colour,
  DEFAULT_THEMES,
  expectOneRow,
  height,
  lineContrast,
  looks,
  OTHER_THEMES,
  one,
  ownCorner,
  THEMES,
} from "../helpers/control_looks.js";
import { bytes } from "../helpers/ink_contrast.js";
import { delegated, starting, unconnected } from "../helpers/transcript_scenes.js";

/**
 * The buttons a chat draws in its transcript, its history drawer and above its
 * composer, measured in every built-in theme: one height and one centre line in
 * a row, and one look for what does one thing.
 */

beforeAll(() => {
  defineChat();
});

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

/** Wide enough for each row to be one line. */
const WIDE = 520;

describe.each(THEMES)("the rows of a chat under theme '%s'", (theme) => {
  const options = { theme, width: WIDE };

  it("give every button of a card that asks for a decision 36px", () => {
    const approval = asking("approval", options);
    expectOneRow(all(approval, ".approval-modes button"), 36, 2);
    expectOneRow(all(approval, ".approval-actions button"), 36, 2);
    expectOneRow(all(asking("confirm", options), ".confirm-actions button"), 36, 3);
    expectOneRow(all(asking("consent", options), ".confirm-actions button"), 36, 2);
    expectOneRow(all(asking("question", options), ".question-actions button"), 36, 1);
  });

  it("line up the history drawer's header, its rows and the question Delete asks", async () => {
    const el = await drawer(options);
    expectOneRow(all(el, ".drawer-header button"), 30, 2);
    expectOneRow(all(el, ".drawer-row:first-child .drawer-row-actions button"), 30, 2);
    one(el, ".drawer-row-delete").click();
    expectOneRow(all(el, ".drawer-confirm button"), 30, 2);
  });

  it("give Connect the height it has in the connectors list", async () => {
    const el = await unconnected(options);
    expect(all(el, ".connect-row-button").map(height)).toEqual([30, 30]);
  });

  it("line up a task's controls, and the reply field with its Send", async () => {
    const el = await delegated(options);
    expectOneRow(all(el, ".subagent-actions button"), 24, 3);
    one(el, ".subagent-steer").click();
    expectOneRow(all(el, ".subagent-reply > *"), 24, 2);
  });

  it("give what stands above the composer one height", async () => {
    expectOneRow(all(await starting(options), ".skill-chip"), 30, 2);
    const el = await composing(options);
    expectOneRow(all(el, ".attachment-chip"), 30, 2);
    expectOneRow(all(el, ".queued-chip"), 30, 2);
  });
});

describe.each(DEFAULT_THEMES)("one look for one action, under theme '%s'", (theme) => {
  it("draws the button that agrees alike on every card, and the others alike", () => {
    const approval = asking("approval", { theme });
    const confirm = asking("confirm", { theme });
    const approve = looks(one(approval, ".approval-btn--approve"));
    expect(approve.fill).toBe(colour(approval, "--_accent"));
    expect(looks(one(confirm, ".confirm-btn--confirm"))).toEqual(approve);
    expect(looks(one(asking("question", { theme }), ".question-btn"))).toEqual(approve);
    const deny = looks(one(approval, ".approval-btn--deny"));
    expect(deny.fill).toBe(colour(approval, "--_bg"));
    expect(looks(one(confirm, ".confirm-btn--cancel"))).toEqual(deny);
    const consent = asking("consent", { theme });
    expect(looks(one(consent, ".confirm-btn--confirm"))).toEqual(approve);
    expect(looks(one(consent, ".confirm-btn--cancel"))).toEqual(deny);
    for (const mode of all(approval, ".approval-mode")) {
      expect(looks(mode)).toEqual(deny);
    }
  });

  it("draws Connect in the transcript as the connectors list does, at rest and hovered", async () => {
    const el = await unconnected({ theme, tokens: { "--ag-ui-accent": "#1d4ed8" } });
    const row = one(el, ".connect-row-button");
    const drawn = looks(row);
    await userEvent.hover(row);
    const hovered = [looks(row), getComputedStyle(row).boxShadow];
    expect(hovered[1]).toContain("inset");
    await userEvent.unhover(row);
    el.openConnectors();
    await expect.poll(() => all(el, ".skill-row > .skill-editor-btn").length).toBe(1);
    const listed = one(el, ".skill-row > .skill-editor-btn");
    expect(listed.textContent).toBe("Connect");
    expect(looks(listed)).toEqual(drawn);
    await userEvent.hover(listed);
    expect([looks(listed), getComputedStyle(listed).boxShadow]).toEqual(hovered);
    await userEvent.unhover(listed);
  });

  it("draws the Delete that confirms in the drawer as the routines do", async () => {
    const el = await unconnected({ theme });
    el.openThreads();
    await expect.poll(() => all(el, ".drawer-row").length).toBe(2);
    one(el, ".drawer-row-delete").click();
    // The words on each are black or white by its own rule, which control_styles tests.
    const shape = ({ fill, radius, text, height: tall }: ReturnType<typeof looks>) => {
      return { fill, radius, text, tall };
    };
    const drawn = shape(looks(one(el, ".drawer-confirm-yes")));
    expect(drawn.fill).toBe(colour(el, "--_danger"));
    el.closeThreads();
    el.openRoutines();
    await expect.poll(() => all(el, "[part~='routine-delete']").length).toBeGreaterThan(0);
    one(el, "[part~='routine-delete']").click();
    expect(shape(looks(one(el, "[part~='routine-delete-agree']")))).toEqual(drawn);
  });

  it("fills one of a task's buttons, the next one to press", async () => {
    const el = await delegated({ theme });
    const accent = colour(el, "--_accent");
    const filled = () =>
      all(el, ".subagent-controls button")
        .filter((each) => looks(each).fill === accent)
        .map((each) => each.textContent);
    const plain = looks(one(el, ".subagent-steer"));
    expect(filled()).toEqual(["Answer"]);
    one(el, ".subagent-answer").click();
    expect(filled()).toEqual(["Send"]);
    expect(looks(one(el, ".subagent-answer"))).toEqual(plain);
    one(el, ".subagent-steer").click();
    const steer = one(el, ".subagent-steer");
    expect(steer.getAttribute("aria-expanded")).toBe("true");
    expect(filled()).toEqual(["Send"]);
    expect([looks(steer).fill, looks(steer).line]).toEqual([plain.fill, plain.line]);
    const cancel = looks(one(el, ".subagent-cancel"));
    expect([cancel.ink, cancel.line]).toEqual([
      colour(el, "--_danger"),
      `1px solid ${colour(el, "--_danger")}`,
    ]);
  });

  it("tells a starter, a file and a queued message apart", async () => {
    const starter = looks(one(await starting({ theme }), ".skill-chip"));
    const el = await composing({ theme });
    const file = looks(one(el, ".attachment-chip--ready"));
    const queued = looks(one(el, ".queued-chip"));
    expect([starter.fill, starter.line]).toEqual([CLEAR, `1px solid ${colour(el, "--_line")}`]);
    expect([file.fill, file.line]).toEqual([colour(el, "--_hover"), `1px solid ${CLEAR}`]);
    expect([queued.fill, queued.ink]).toEqual([colour(el, "--_bg"), colour(el, "--_muted")]);
    expect(queued.line).toContain("dashed");
    const refused = looks(one(el, ".attachment-chip--error"));
    expect(refused.line).toBe(`1px solid ${colour(el, "--_danger")}`);
  });
});

describe.each(OTHER_THEMES)("theme '%s'", (theme) => {
  it("keeps its corners, its lettering and the line of a file", async () => {
    const approval = asking("approval", { theme });
    const deny = looks(one(approval, ".approval-btn--deny"));
    const corner = ownCorner(theme) ?? "8px";
    expect([deny.radius, deny.text.split(" ")[0]]).toEqual([corner, "600"]);
    const mode = looks(one(approval, ".approval-mode")).text.split(" ")[0];
    expect(mode).toBe(theme === "ledger" ? "600" : "400");
    const above = await composing({ theme });
    expect(looks(one(above, ".attachment-chip--ready")).line).toBe(
      `1px solid ${colour(above, "--_border")}`,
    );
  });
});

describe.each(DEFAULT_THEMES)("a message waiting its turn, under theme '%s'", (theme) => {
  it("is dashed in the colour of its muted text, on the panel's own fill", async () => {
    const el = await composing({ theme });
    const chip = one(el, ".queued-chip");
    const muted = colour(el, "--_muted");
    expect([looks(chip).fill, looks(chip).ink]).toEqual([colour(el, "--_bg"), muted]);
    expect(looks(chip).fill).not.toBe(colour(el, "--_user-bg"));
    expect(looks(chip).line).toBe(`1px dashed ${muted}`);
    expect(lineContrast(chip)).toBeGreaterThanOrEqual(3);
  });

  it("turns its line solid and its text full under the pointer", async () => {
    const el = await composing({ theme });
    const chip = one(el, ".queued-chip");
    await userEvent.hover(chip);
    const full = colour(el, "--_fg");
    expect([looks(chip).ink, looks(chip).line]).toEqual([full, `1px solid ${full}`]);
    await userEvent.unhover(chip);
  });
});

describe("a label longer than its place", () => {
  it.each(["approval", "confirm", "question"] as const)(
    "breaks a word longer than the %s card, in its text and on its buttons",
    (kind) => {
      const card = one(asking(kind, { width: 280 }), `.${kind}`);
      const word = "Donaudampfschifffahrtsgesellschaftskapitaen".repeat(2);
      const buttons = [...card.querySelectorAll<HTMLElement>(".skill-editor-btn")];
      const words = card.querySelectorAll<HTMLElement>(".question-body, .question-choice-text");
      for (const each of [...buttons, ...words]) {
        each.replaceChildren(word);
      }
      expect(buttons.length).toBeGreaterThan(0);
      expect(card.scrollWidth).toBeLessThanOrEqual(card.clientWidth);
      for (const button of buttons) {
        expect(button.scrollWidth).toBeLessThanOrEqual(button.clientWidth);
      }
    },
  );

  it("wraps an answer inside a card 280px wide", () => {
    const el = chat({ width: 280 });
    const approve = "Genehmigen und die Buchung sofort und verbindlich ausführen";
    void requestApproval(
      one(el, ".messages"),
      { message: "Book it?" },
      { strings: { ...DEFAULT_UI_STRINGS, approve } },
    );
    const card = one(el, ".approval").getBoundingClientRect();
    const button = one(el, ".approval-btn--approve");
    expect(height(button)).toBeGreaterThan(36);
    expect(button.getBoundingClientRect().right).toBeLessThanOrEqual(card.right);
    expect(button.getBoundingClientRect().left).toBeGreaterThanOrEqual(card.left);
  });

  const LABELS = [
    { delete: "Endgültig löschen", cancel: "Vorgang abbrechen" },
    {
      delete: "Diese Unterhaltung mit allen Nachrichten endgültig und unwiderruflich löschen",
      cancel: "Unterhaltungslöschungsvorgangsabbruchbestätigungsschaltfläche",
    },
  ];
  const PANELS = [
    { placement: "floating", width: 375 },
    { placement: "embedded", width: 280 },
  ];
  const CASES = PANELS.flatMap((panel) =>
    LABELS.map((labels, index) => ({ ...panel, labels, short: index === 0 })),
  );

  it.each(CASES)(
    "keeps the question Delete asks inside the drawer, $placement at $width, $labels.delete",
    async ({ placement, width, labels, short }) => {
      const set = { placement, "data-start-open": "", "data-strings": JSON.stringify(labels) };
      const el = await drawer({ width }, set);
      one(el, ".drawer-row-delete").click();
      const panel = one(el, ".drawer-panel").getBoundingClientRect();
      const buttons = all(el, ".drawer-confirm button");
      expect(buttons).toHaveLength(2);
      for (const each of buttons) {
        const { left, right } = each.getBoundingClientRect();
        expect(left, each.textContent ?? "").toBeGreaterThanOrEqual(panel.left);
        expect(right, each.textContent ?? "").toBeLessThanOrEqual(panel.right);
        expect(each.scrollWidth, each.textContent ?? "").toBeLessThanOrEqual(each.clientWidth);
      }
      // A label that fits a line of the panel moves to one, rather than breaking where it stands.
      if (short) {
        expect(buttons.map(height)).toEqual([30, 30]);
      }
    },
  );
});

describe("the history drawer's marks", () => {
  it("are the package's own icons, and nothing in it is an emoji", async () => {
    const el = await drawer();
    for (const name of ["drawer-close", "drawer-row-rename", "drawer-row-delete"]) {
      const button = one(el, `.${name}`);
      expect(button.textContent).toBe("");
      const mark = button.querySelector("svg.glyph") as SVGElement;
      const { width, height: tall } = mark.getBoundingClientRect();
      expect([width, tall]).toEqual(name === "drawer-close" ? [18, 18] : [16, 16]);
      expect(getComputedStyle(mark).stroke).toBe(getComputedStyle(button).color);
      expect(button.getAttribute("aria-label")).not.toBe("");
    }
    expect(one(el, ".drawer").textContent).not.toMatch(/\p{Extended_Pictographic}/u);
  });
});

describe("a host's own tokens and parts", () => {
  const addRule = (css: string): void => {
    const style = document.createElement("style");
    style.textContent = css;
    document.body.append(style);
  };

  it("size the buttons of every card by --ag-ui-control-size-lg", () => {
    const tokens = { "--ag-ui-control-size-lg": "44px" };
    for (const kind of ["approval", "confirm", "question"] as const) {
      const buttons = all(asking(kind, { tokens }), `.${kind}-actions button`);
      expect(new Set(buttons.map(height))).toEqual(new Set([44]));
    }
  });

  it("give the line of a queued message the colour of the text, not of the borders", async () => {
    const tokens = { "--ag-ui-border": "rgb(1, 1, 1)", "--ag-ui-muted": "rgb(90, 20, 20)" };
    const el = await composing({ tokens });
    expect(looks(one(el, ".queued-chip")).line).toBe("1px dashed rgb(90, 20, 20)");
  });

  it("keep a part's rule over the shared one", async () => {
    addRule(
      "ag-ui-chat::part(question-button) { min-height: 0; padding: 1px; border-radius: 3px; }",
    );
    addRule("ag-ui-chat::part(confirm-confirm) { background: rgb(1, 2, 3); font-weight: 700; }");
    addRule("ag-ui-chat::part(drawer-new) { border-color: rgb(4, 5, 6); }");
    addRule("ag-ui-chat::part(drawer-close) { font-size: 24px; }");
    addRule("ag-ui-chat::part(subagent-answer) { color: rgb(7, 8, 9); }");
    addRule("ag-ui-chat::part(queued-chip) { border-color: rgb(10, 11, 12); }");
    const submit = one(asking("question"), ".question-btn");
    expect(looks(submit).radius).toBe("3px");
    expect(height(submit)).toBeLessThan(24);
    const confirm = looks(one(asking("confirm"), ".confirm-btn--confirm"));
    expect([confirm.fill, confirm.text]).toEqual(["rgb(1, 2, 3)", "700 14px"]);
    const el = await drawer();
    expect(looks(one(el, ".drawer-new")).line).toBe("1px solid rgb(4, 5, 6)");
    expect(one(el, ".drawer-close .glyph").getBoundingClientRect().width).toBe(24);
    expect(looks(one(await delegated(), ".subagent-answer")).ink).toBe("rgb(7, 8, 9)");
    expect(looks(one(await composing(), ".queued-chip")).line).toBe("1px dashed rgb(10, 11, 12)");
  });

  it("keep the effect of the colours and corners set before", async () => {
    const tokens = {
      "--ag-ui-accent": "rgb(10, 20, 200)",
      "--ag-ui-border": "rgb(1, 1, 1)",
      "--ag-ui-assistant-bg": "rgb(200, 250, 200)",
      "--ag-ui-msg-radius": "3px",
      "--ag-ui-radius": "0px",
    };
    const drawn = looks(one(await drawer({ tokens }), ".drawer-new"));
    expect([drawn.line, drawn.radius]).toEqual(["1px solid rgb(1, 1, 1)", "0px"]);
    expect(bytes(drawn.ink)).toEqual([10, 20, 200, 255]);
    const approve = looks(one(asking("approval", { tokens }), ".approval-btn--approve"));
    expect([approve.fill, approve.radius]).toEqual(["rgb(10, 20, 200)", "0px"]);
    const el = await composing({ tokens });
    expect(looks(one(el, ".queued-chip")).radius).toBe("3px");
    const file = one(el, ".attachment-chip--ready");
    expect(getComputedStyle(file).backgroundImage).toContain("rgb(200, 250, 200)");
  });
});

describe("an editor that loads its rules later", () => {
  it("leaves the buttons of the chat as they were, at rest, hovered and disabled", async () => {
    for (const theme of ["", "classic"]) {
      const el = await unconnected({ theme });
      void requestConfirmation(one(el, ".messages"), { toolName: "delete_rows", args: {} });
      const cancel = one(el, ".confirm-btn--cancel") as HTMLButtonElement;
      cancel.disabled = true;
      const [connect, spent] = all(el, ".connect-row-button") as [HTMLElement, HTMLButtonElement];
      spent.disabled = true;
      const hovered = async () => {
        await userEvent.hover(connect);
        const drawn = looks(connect);
        await userEvent.unhover(connect);
        return drawn;
      };
      const drawn = async () => [
        await hovered(),
        ...[".confirm-btn--cancel", ".confirm-btn--confirm", ".connect-row-button"].map((each) =>
          looks(one(el, each)),
        ),
        getComputedStyle(spent).opacity,
        getComputedStyle(cancel).opacity,
      ];
      const before = await drawn();
      expect(before.at(-1)).toBe("0.6");
      el.openRoutines();
      await expect.poll(() => all(el, ".routine-buttons").length).toBeGreaterThan(0);
      el.closeRoutines();
      await expect.poll(() => all(el, ".confirm-btn--cancel").length).toBe(1);
      expect(await drawn()).toEqual(before);
    }
  });
});
