import { describe, expect, it } from "vitest";
import { ToolStepGroup } from "../src/ui/progress/tool_step_group.js";
import { DEFAULT_UI_STRINGS } from "../src/ui/ui_strings.js";

/**
 * The step group's row, from the nodes it is handed.
 *
 * The behaviour a person sees -- the fold, opening for an approval, the named
 * sub-agent -- is held through the element in
 * tests/browser/tool_step_group.browser.test.ts. These are the edges a real
 * card does not reach: a step with no status, and a sub-agent that started
 * without a name.
 */

function step(status: string | null): HTMLElement {
  const card = document.createElement("div");
  card.className = "tool-call";
  if (status !== null) {
    card.setAttribute("data-status", status);
  }
  return card;
}

function text(group: ToolStepGroup, selector: string): string {
  return group.element.querySelector(selector)?.textContent ?? "";
}

/** Let the group's mutation observer run. */
const observed = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

function open(group: ToolStepGroup): string | null {
  return group.element.getAttribute("data-open");
}

describe("ToolStepGroup", () => {
  it("reads a step with no status as settled", () => {
    const group = new ToolStepGroup(DEFAULT_UI_STRINGS, () => "full");
    group.add(step(null), "Look up");
    group.add(step(null), "Look up");

    expect(group.element.getAttribute("data-state")).toBe("done");
    expect(text(group, ".tool-group-label")).toBe("Worked through 2 steps");
    // No name element to put the ordinal beside, so none is drawn.
    expect(group.element.querySelector(".tool-call-repeat")).toBeNull();
    expect(group.element.querySelector(".tool-group-meta")?.hasAttribute("hidden")).toBe(true);
  });

  it("falls back to the working line for a sub-agent that gave no name", () => {
    const group = new ToolStepGroup(DEFAULT_UI_STRINGS, () => "full");
    const card = step("pending");
    const slot = document.createElement("div");
    slot.className = "tool-call-subagent";
    const panel = document.createElement("div");
    panel.className = "subagent";
    panel.setAttribute("data-phase", "started");
    slot.append(panel);
    card.append(slot);
    group.add(card, "Delegate task");

    expect(text(group, ".tool-group-label")).toBe("Delegate task");
    expect(text(group, ".tool-group-meta")).toBe(DEFAULT_UI_STRINGS.subAgentWorking);
  });

  it("names the Stop by its word for a sub-agent that gave no name, and drops it once over", async () => {
    const group = new ToolStepGroup(DEFAULT_UI_STRINGS, () => "full");
    const card = step("pending");
    card.innerHTML =
      '<div class="tool-call-subagent"><div class="subagent" data-phase="started" data-stop="offered"></div></div>';
    group.add(card, "Delegate task");
    const stop = group.element.querySelector(".tool-group-stop") as HTMLButtonElement;

    expect(stop.hidden).toBe(false);
    expect(stop.getAttribute("aria-label")).toBe(DEFAULT_UI_STRINGS.stop);
    expect(stop.title).toBe(DEFAULT_UI_STRINGS.stop);
    expect(stop.textContent).toBe("");
    // Nothing behind it to press, and nothing thrown.
    stop.click();

    card.querySelector(".subagent")?.removeAttribute("data-stop");
    await observed();
    expect(stop.hidden).toBe(true);
    stop.click();
  });

  it("takes every word from the string table it was built with", () => {
    const group = new ToolStepGroup(
      {
        ...DEFAULT_UI_STRINGS,
        toolGroupWorked: "{count} Schritte erledigt",
        toolGroupDeclined: "{count} abgelehnt",
        toolStepRepeat: "#{n}",
      },
      () => "full",
    );
    const name = (label: string): HTMLElement => {
      const card = step("declined");
      const span = document.createElement("span");
      span.className = "tool-call-name";
      span.textContent = label;
      card.append(span);
      return card;
    };
    group.add(name("Feld"), "Feld");
    group.add(name("Feld"), "Feld");

    expect(text(group, ".tool-group-label")).toBe("2 Schritte erledigt");
    expect(text(group, ".tool-group-meta")).toBe("2 abgelehnt");
    expect(text(group, ".tool-call-repeat")).toBe("#2");
  });

  describe("the row of settled steps of which none succeeded", () => {
    function row(...statuses: string[]): ToolStepGroup {
      const group = new ToolStepGroup(DEFAULT_UI_STRINGS, () => "full");
      for (const status of statuses) {
        group.add(step(status), "Look up");
      }
      return group;
    }

    function drawn(group: ToolStepGroup): (string | null | undefined)[] {
      return [
        group.element.getAttribute("data-state"),
        group.element.getAttribute("part"),
        group.element.querySelector(".tool-group-icon")?.getAttribute("part"),
      ];
    }

    function named(state: string): string[] {
      return [state, `tool-group tool-group-${state}`, `tool-group-icon tool-group-icon-${state}`];
    }

    it("reads as not finished when its one call was left open", () => {
      const group = row("interrupted");

      expect(drawn(group)).toEqual(named("interrupted"));
      expect(text(group, ".tool-group-meta")).toBe("1 not finished");
    });

    it("reads as declined when its one call was declined", () => {
      const group = row("declined");

      expect(drawn(group)).toEqual(named("declined"));
      expect(text(group, ".tool-group-meta")).toBe("1 declined");
    });

    it("reads as not finished when one step was declined and another did not finish", () => {
      expect(drawn(row("declined", "interrupted"))).toEqual(named("interrupted"));
    });

    it("keeps the check and the notes when one step succeeded", () => {
      const group = row("done", "declined", "interrupted");

      expect(drawn(group)).toEqual(named("done"));
      expect(text(group, ".tool-group-meta")).toBe("1 declined1 not finished");
    });

    it("stays an error when a step failed", () => {
      expect(drawn(row("error", "interrupted", "declined"))).toEqual(named("error"));
    });
  });

  describe("opening for a wait", () => {
    it("opens again for a second wait after the user folded the group during the first", async () => {
      const group = new ToolStepGroup(DEFAULT_UI_STRINGS, () => "full");
      const first = step("pending");
      group.add(first, "Create event");
      first.setAttribute("data-status", "deferred");
      await observed();
      expect(open(group)).toBe("true");

      // Answered, then folded by the user.
      first.setAttribute("data-status", "pending");
      await observed();
      group.setOpen(false);

      const second = step("pending");
      group.add(second, "Create event");
      second.setAttribute("data-status", "deferred");
      await observed();
      expect(open(group)).toBe("true");
    });

    it("stays folded when revealed ahead of the observer and then folded by the user", async () => {
      const group = new ToolStepGroup(DEFAULT_UI_STRINGS, () => "full");
      const card = step("pending");
      group.add(card, "Create event");
      // What a gated call does: marked deferred and revealed in one task, the
      // observer still to run. A fold before it runs must not be undone by it.
      card.setAttribute("data-status", "deferred");
      group.reveal();
      expect(open(group)).toBe("true");
      group.setOpen(false);
      await observed();
      expect(open(group)).toBe("false");
    });

    it("does not open for a question, which is drawn beside the group", async () => {
      const group = new ToolStepGroup(DEFAULT_UI_STRINGS, () => "full");
      const card = step("pending");
      group.add(card, "Ask user");
      card.setAttribute("data-asking", "");
      await observed();

      expect(open(group)).toBe("false");
      expect(group.element.getAttribute("data-state")).toBe("waiting");
      expect(text(group, ".tool-group-meta")).toBe("1 waiting for you");
    });
  });

  describe("a step approved while other approvals are open", () => {
    const held = (): HTMLElement => {
      const card = step("pending");
      card.setAttribute("data-held", "");
      return card;
    };

    it("is not counted as waiting for the person, beside one that is", () => {
      const group = new ToolStepGroup(DEFAULT_UI_STRINGS, () => "full");
      group.add(held(), "Create event");
      group.add(step("deferred"), "Create event");
      group.add(step("deferred"), "Create event");

      expect(group.element.getAttribute("data-state")).toBe("waiting");
      expect(text(group, ".tool-group-meta")).toBe("2 waiting for you");
    });

    it("waits for the others where they are in another group, then runs", async () => {
      const group = new ToolStepGroup(DEFAULT_UI_STRINGS, () => "full");
      const card = held();
      group.add(step("done"), "Look up");
      group.add(card, "Create event");

      expect(group.element.getAttribute("data-state")).toBe("waiting");
      expect(text(group, ".tool-group-label")).toBe("2 steps");
      expect(text(group, ".tool-group-meta")).toBe("waiting for the others");

      card.removeAttribute("data-held");
      await observed();
      expect(group.element.getAttribute("data-state")).toBe("running");
      expect(text(group, ".tool-group-meta")).toBe("Create event");
    });

    it("leaves a group running while another of its steps works", () => {
      const group = new ToolStepGroup(DEFAULT_UI_STRINGS, () => "full");
      group.add(held(), "Create event");
      group.add(step("pending"), "Look up");
      expect(group.element.getAttribute("data-state")).toBe("running");
    });
  });

  describe("redrawing from a sub-agent panel", () => {
    /** A running step holding a panel in the phase it is given, as a delegation draws one. */
    function delegating(
      phase: string,
      agent: string | null,
    ): { group: ToolStepGroup; panel: HTMLElement } {
      const group = new ToolStepGroup(DEFAULT_UI_STRINGS, () => "full");
      const card = step("pending");
      const slot = document.createElement("div");
      slot.className = "tool-call-subagent";
      const panel = document.createElement("div");
      panel.className = "subagent";
      panel.setAttribute("data-phase", phase);
      if (agent !== null) {
        panel.setAttribute("data-agent", agent);
      }
      slot.append(panel);
      card.append(slot);
      group.add(card, "Delegate task");
      return { group, panel };
    }

    // The panel stamps both on most updates, so each has to be watched on its
    // own for the case where only that one changes.
    it("drops the name when only the phase changes", async () => {
      const { group, panel } = delegating("started", "researcher");
      expect(text(group, ".tool-group-meta")).toBe("Delegated to researcher");

      panel.setAttribute("data-phase", "finished");
      await observed();
      expect(text(group, ".tool-group-meta")).toBe("");
    });

    it("takes up the name when only the agent changes", async () => {
      const { group, panel } = delegating("started", null);
      expect(text(group, ".tool-group-meta")).toBe(DEFAULT_UI_STRINGS.subAgentWorking);

      panel.setAttribute("data-agent", "researcher");
      await observed();
      expect(text(group, ".tool-group-meta")).toBe("Delegated to researcher");
    });
  });
});

describe("ToolStepGroup's record of who let a call through", () => {
  it.each(["data-decision", "data-answered-by"])(
    "offers a lone step's row once its card gains %s",
    async (attribute) => {
      const group = new ToolStepGroup(DEFAULT_UI_STRINGS, () => "minimal");
      const card = step("done");
      group.add(card, "Send digest");
      const head = group.element.querySelector("button") as HTMLButtonElement;
      expect(head.disabled).toBe(true);

      card.setAttribute(attribute, "routine");
      await observed();

      expect(head.disabled).toBe(false);
    },
  );

  it("folds a lone step's open row once its card has nothing left behind it", async () => {
    const group = new ToolStepGroup(DEFAULT_UI_STRINGS, () => "full");
    const card = step("deferred");
    group.add(card, "Clear board");
    expect(open(group)).toBe("true");

    card.setAttribute("data-status", "done");
    await observed();

    expect(open(group)).toBe("false");
    expect(group.element.querySelector("button")?.hasAttribute("aria-expanded")).toBe(false);
  });

  it("counts the calls nobody was asked about, and not the ones a person decided", async () => {
    const group = new ToolStepGroup(
      { ...DEFAULT_UI_STRINGS, toolGroupPreApproved: "{count} vorab genehmigt" },
      () => "full",
    );
    const asked = step("done");
    asked.setAttribute("data-decision", "approved");
    const unasked = step("done");
    group.add(asked, "Create event");
    group.add(unasked, "Send digest");
    expect(text(group, ".tool-group-meta")).toBe("");

    unasked.setAttribute("data-answered-by", "routine");
    await observed();

    expect(text(group, ".tool-group-meta")).toBe("1 vorab genehmigt");
  });
});

describe("ToolStepGroup.relabel", () => {
  function named(label: string): HTMLElement {
    const card = step("done");
    const name = document.createElement("span");
    name.className = "tool-call-name";
    name.textContent = label;
    card.append(name);
    return card;
  }

  const repeats = (group: ToolStepGroup) =>
    [...group.element.querySelectorAll(".tool-call-repeat")].map((repeat) => repeat.textContent);

  it("takes each card's new label into the row of a lone step", () => {
    const group = new ToolStepGroup(DEFAULT_UI_STRINGS, () => "full");
    const card = named("File ticket");
    group.add(card, "File ticket");
    (card.querySelector(".tool-call-name") as HTMLElement).textContent = "File a ticket";
    group.relabel();
    expect(text(group, ".tool-group-label")).toBe("File a ticket");
  });

  it("drops the ordinal of labels that now differ, and adds one to labels that now agree", () => {
    const group = new ToolStepGroup(DEFAULT_UI_STRINGS, () => "full");
    const cards = [named("Look up"), named("Look up"), named("Find")];
    for (const card of cards) {
      group.add(card, card.textContent as string);
    }
    expect(repeats(group)).toEqual(["(2)"]);
    const rename = (card: HTMLElement | undefined, label: string) => {
      (card?.querySelector(".tool-call-name") as HTMLElement).textContent = label;
    };
    rename(cards[1], "Look up order");
    rename(cards[2], "Look up");
    group.relabel();
    expect(cards[1]?.querySelector(".tool-call-repeat")).toBeNull();
    expect(cards[2]?.querySelector(".tool-call-repeat")?.textContent).toBe("(2)");
  });

  it("keeps the label a step without a name element joined under", () => {
    const group = new ToolStepGroup(DEFAULT_UI_STRINGS, () => "full");
    group.add(step("done"), "Look up");
    group.relabel();
    expect(text(group, ".tool-group-label")).toBe("Look up");
  });
});
