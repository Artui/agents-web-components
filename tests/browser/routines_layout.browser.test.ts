import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { ELEMENT_TAG } from "../../src/constants.js";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import type { ClientConversationStore, ThreadMeta } from "../../src/core/conversation_store.js";
import { defineChat } from "../../src/core/define_chat.js";
import recorded from "../fixtures/routines.json";
import { bytes } from "../helpers/ink_contrast.js";

// The chat loads this panel's chunk on first open; loaded here once, so each
// open below lands within the settle it waits, as when the panel was eager.
beforeAll(async () => {
  await import("../../src/ui/routines/routines_panel.js");
});

const BUTTONS_AND_RESULT =
  ".routine-actions [part='routine-last'], .routine-actions [part~='routine-toggle'], " +
  ".routine-actions [part~='routine-run'], .routine-actions [part~='routine-delete']";

const LONG = "A routine whose name runs well past the width of a narrow panel, twice over";

const THREADS: readonly ThreadMeta[] = [
  {
    threadId: "fired",
    title: "Standup",
    updatedAt: Date.now(),
    preview: "Ran by itself",
    routine: { id: "1", name: LONG },
  },
];

function store(): ClientConversationStore {
  return {
    threadId: () => "typed",
    setActiveThread: () => {},
    loadMessages: () => Promise.resolve(null),
    saveMessages: () => {},
    loadCheckpoint: () => null,
    saveCheckpoint: () => {},
    clear: () => {},
    listThreads: () => Promise.resolve(THREADS),
    renameThread: () => {},
  };
}

function answer(url: string): Response {
  const body = url.endsWith("/runs/")
    ? recorded.answers.runsFinished.body
    : {
        ...recorded.answers.list.body,
        routines: recorded.answers.list.body.routines.map((routine, index) =>
          index === 0 ? { ...routine, name: LONG, prompt: `${LONG}\nand a second line` } : routine,
        ),
      };
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
}

async function settle(): Promise<void> {
  for (let i = 0; i < 8; i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  await new Promise((resolve) => requestAnimationFrame(resolve));
}

function mount(width: string): AgUiChat {
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  el.setAttribute("endpoint", "/agent/");
  el.setAttribute("placement", "floating");
  el.setAttribute("data-start-open", "");
  el.setAttribute("data-routines-url", "/agent/routines/");
  el.style.setProperty("--ag-ui-width", width);
  el.conversationStore = store();
  document.body.appendChild(el);
  return el;
}

function all(el: AgUiChat, selector: string): HTMLElement[] {
  return [...(el.shadowRoot?.querySelectorAll<HTMLElement>(selector) ?? [])];
}

function part(el: AgUiChat, selector: string): HTMLElement {
  const [found] = all(el, selector);
  if (found === undefined) {
    throw new Error(`no ${selector} in the shadow root`);
  }
  return found;
}

function option(value: string): HTMLOptionElement {
  const choice = document.createElement("option");
  choice.value = value;
  choice.textContent = value;
  return choice;
}

function centre(el: HTMLElement): number {
  const rect = el.getBoundingClientRect();
  return rect.top + rect.height / 2;
}

function inside(inner: DOMRect, outer: DOMRect): boolean {
  return (
    inner.left >= outer.left - 0.5 &&
    inner.right <= outer.right + 0.5 &&
    inner.top >= outer.top - 0.5 &&
    inner.bottom <= outer.bottom + 0.5
  );
}

describe("routines (real browser)", () => {
  beforeAll(() => {
    defineChat();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    document.body.replaceChildren();
  });

  it.each(["380px", "240px"])(
    "draws the list over the transcript, each row's actions inside its row, at %s",
    async (width) => {
      vi.stubGlobal(
        "fetch",
        vi.fn(async (url: string) => answer(String(url))),
      );
      const el = mount(width);
      await settle();
      part(el, ".header-btn--routines").click();
      await settle();
      await expect.poll(() => part(el, ".chat").hasAttribute("data-panel-view")).toBe(true);
      expect(getComputedStyle(part(el, ".messages-wrap")).display).toBe("none");
      const chat = part(el, ".chat").getBoundingClientRect();
      const rows = all(el, ".routine-row");
      expect(rows).toHaveLength(2);
      // The long question keeps to one line, cut rather than wrapped.
      const question = part(el, ".routine-question");
      expect(question.scrollWidth).toBeGreaterThan(question.clientWidth);
      expect(question.getBoundingClientRect().height).toBeLessThan(
        2 * Number.parseFloat(getComputedStyle(question).lineHeight || "20"),
      );
      for (const row of rows) {
        const box = row.getBoundingClientRect();
        expect(box.width).toBeGreaterThan(0);
        expect(inside(box, chat)).toBe(true);
        const controls = [...row.querySelectorAll<HTMLElement>(BUTTONS_AND_RESULT)];
        expect(controls.length).toBeGreaterThanOrEqual(3);
        for (const control of controls) {
          const rect = control.getBoundingClientRect();
          expect(rect.width).toBeGreaterThan(0);
          expect(inside(rect, box)).toBe(true);
        }
        for (const line of row.querySelectorAll<HTMLElement>(
          ".routine-question, .routine-schedule, .routine-next",
        )) {
          expect(inside(line.getBoundingClientRect(), box)).toBe(true);
        }
      }
    },
  );

  it.each(["375px", "240px"])(
    "keeps Delete, its question and a refusal inside the row beside a timed last run, at %s",
    async (width) => {
      const started = "2026-12-18T07:00:00+00:00";
      vi.stubGlobal(
        "fetch",
        vi.fn(async (url: string, init: RequestInit = {}) => {
          if (init.method === "DELETE") {
            const refusal = { error: "Its last firing has not finished yet, so it stays." };
            return new Response(JSON.stringify(refusal), {
              status: 409,
              headers: { "content-type": "application/json" },
            });
          }
          const body = await answer(String(url)).json();
          const timed = url.endsWith("/runs/")
            ? { runs: body.runs.map((run: object) => ({ ...run, startedAt: started })) }
            : { ...body, canDelete: true };
          return new Response(JSON.stringify(timed), {
            status: 200,
            headers: { "content-type": "application/json" },
          });
        }),
      );
      const el = mount(width);
      el.style.setProperty("--ag-ui-danger", "rgb(1, 2, 3)");
      await settle();
      part(el, ".header-btn--routines").click();
      await settle();
      await expect.poll(() => all(el, ".routine-row [part~='routine-delete']").length).toBe(2);
      await expect.poll(() => part(el, ".routine-last").textContent).toMatch(/^Finished, /);
      const row = part(el, ".routine-row");
      const controls = [...row.querySelectorAll<HTMLElement>(BUTTONS_AND_RESULT)];
      expect(controls).toHaveLength(4);
      for (const control of controls) {
        const rect = control.getBoundingClientRect();
        expect(rect.width).toBeGreaterThan(0);
        expect(inside(rect, row.getBoundingClientRect())).toBe(true);
      }
      // The buttons never split: Pause, Run now and Delete share one line.
      const buttons = controls.filter((control) =>
        control.matches(".routine-actions button:not(.routine-last)"),
      );
      expect(buttons).toHaveLength(3);
      for (const button of buttons) {
        expect(Math.abs(centre(button) - centre(buttons[0] as HTMLElement))).toBeLessThan(1);
      }

      part(el, ".routine-row [part~='routine-delete']").click();
      await settle();
      const question = part(el, "[part='routine-delete-question']");
      expect(getComputedStyle(question).display).toBe("flex");
      const box = part(el, ".routine-row").getBoundingClientRect();
      for (const piece of [question, ...question.children]) {
        const rect = (piece as HTMLElement).getBoundingClientRect();
        expect(rect.width).toBeGreaterThan(0);
        expect(inside(rect, box)).toBe(true);
      }

      part(el, "[part~='routine-delete-agree']").click();
      await expect
        .poll(() => all(el, "[part~='routine-delete-status'][data-failed]").length)
        .toBe(1);
      const status = part(el, "[part~='routine-delete-status']");
      expect(
        inside(status.getBoundingClientRect(), part(el, ".routine-row").getBoundingClientRect()),
      ).toBe(true);
      // A refusal is drawn in the danger colour, which the host set below.
      expect(bytes(getComputedStyle(status).color)).toEqual([1, 2, 3, 255]);
    },
  );

  it.each([
    ["light", "BUTTON"],
    ["light", "SPAN"],
    ["dark", "BUTTON"],
    ["dark", "SPAN"],
  ])("draws a failed last run in the danger colour, %s, as a %s", async (theme, tag) => {
    const list = recorded.answers.list.body;
    const routines = list.routines.map((one) => ({ ...one, canOpenThread: tag === "BUTTON" }));
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        const runs = String(url).endsWith("/1/runs/")
          ? recorded.answers.runsFailed.body
          : recorded.answers.runsFinished.body;
        const body = String(url).endsWith("/runs/") ? runs : { ...list, routines };
        return new Response(JSON.stringify(body), {
          headers: { "content-type": "application/json" },
        });
      }),
    );
    const el = mount("375px");
    el.setAttribute("theme", theme);
    await settle();
    part(el, ".header-btn--routines").click();
    await expect
      .poll(() => all(el, ".routine-last").map((last) => last.textContent))
      .toEqual(["Failed", "Finished"]);
    const [failed, finished] = all(el, ".routine-last") as [HTMLElement, HTMLElement];
    expect(failed.tagName).toBe(tag);
    const danger = document.createElement("span");
    danger.style.color = "var(--_danger-text)";
    failed.after(danger);
    const drawn = getComputedStyle(failed).color;
    expect(bytes(drawn)).toEqual(bytes(getComputedStyle(danger).color));
    expect(bytes(drawn)).not.toEqual(bytes(getComputedStyle(finished).color));
    // The host's own danger colour reaches it too.
    el.style.setProperty("--ag-ui-danger", "rgb(1, 2, 3)");
    el.setAttribute("theme", "light");
    expect(bytes(getComputedStyle(failed).color)).toEqual([1, 2, 3, 255]);
  });

  it("keeps Waiting for an answer and its time inside the row at 375px", async () => {
    const [waiting] = recorded.answers.runsWaiting.body.runs;
    const runs = [{ ...waiting, startedAt: "2026-12-18T07:00:00+00:00" }];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        const body = String(url).endsWith("/runs/")
          ? { runs }
          : { ...recorded.answers.list.body, canDelete: true };
        return new Response(JSON.stringify(body), {
          headers: { "content-type": "application/json" },
        });
      }),
    );
    const el = mount("375px");
    await settle();
    part(el, ".header-btn--routines").click();
    await expect
      .poll(() => all(el, ".routine-last")[0]?.textContent)
      .toMatch(/^Waiting for an answer, /);
    const last = part(el, ".routine-last");
    const row = part(el, ".routine-row").getBoundingClientRect();
    expect(inside(last.getBoundingClientRect(), row)).toBe(true);
    // The words and the time share one line.
    const words = document.createRange();
    words.selectNodeContents(last);
    expect(words.getClientRects()).toHaveLength(1);
    for (const control of all(el, ".routine-row:first-child .routine-buttons button")) {
      expect(inside(control.getBoundingClientRect(), row)).toBe(true);
    }
  });

  it("keeps a row with nothing to say about its last run on one line at a wide panel", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        const body = await answer(String(url)).json();
        const never = url.endsWith("/runs/")
          ? { runs: [] }
          : {
              ...body,
              canDelete: true,
              routines: body.routines.map((routine: object) => ({
                ...routine,
                lastRunId: null,
                lastThreadId: null,
              })),
            };
        return new Response(JSON.stringify(never), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }),
    );
    const el = mount("420px");
    await settle();
    part(el, ".header-btn--routines").click();
    await settle();
    await expect.poll(() => all(el, ".routine-row [part~='routine-delete']").length).toBe(2);
    for (const row of all(el, ".routine-row")) {
      const controls = [...row.querySelectorAll<HTMLElement>(BUTTONS_AND_RESULT)];
      expect(controls).toHaveLength(4);
      expect(controls[0]?.textContent).toBe("Not run yet");
      for (const control of controls) {
        expect(Math.abs(centre(control) - centre(controls[0] as HTMLElement))).toBeLessThan(1);
      }
    }
  });

  it("keeps the destructive grant's confirmation inside the form at 240px", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => answer(String(url))),
    );
    const el = mount("240px");
    await settle();
    part(el, ".header-btn--routines").click();
    await settle();
    await expect.poll(() => part(el, ".chat").hasAttribute("data-panel-view")).toBe(true);
    part(el, ".header-btn--new-routine").click();
    await settle();
    const box = part(el, ".routine-tool:has(input[name='drop_table']) input");
    box.click();
    await settle();
    const confirm = part(el, ".routine-tool:has(input[name='drop_table']) .routine-confirm");
    const rect = confirm.getBoundingClientRect();
    expect(rect.height).toBeGreaterThan(0);
    expect(inside(rect, part(el, ".routine-form").getBoundingClientRect())).toBe(true);
    for (const button of confirm.querySelectorAll<HTMLElement>("button")) {
      expect(inside(button.getBoundingClientRect(), rect)).toBe(true);
    }
  });

  it.each(["", "dark", "classic", "classic dark", "ledger", "ledger dark"])(
    "draws each weekday as a pill a key toggles, filled when chosen, under theme '%s'",
    async (theme) => {
      vi.stubGlobal(
        "fetch",
        vi.fn(async (url: string) => answer(String(url))),
      );
      const el = mount("380px");
      if (theme !== "") {
        el.setAttribute("theme", theme);
      }
      await settle();
      part(el, ".header-btn--routines").click();
      await settle();
      await expect.poll(() => part(el, ".chat").hasAttribute("data-panel-view")).toBe(true);
      part(el, ".header-btn--new-routine").click();
      await settle();
      const [monday, , , , , saturday] = all(el, "[part~=routine-day]");
      const sat = (saturday as HTMLElement).querySelector("input") as HTMLInputElement;
      const box = sat.getBoundingClientRect();
      expect(box.width * box.height).toBeLessThanOrEqual(1);
      const off = getComputedStyle(saturday as HTMLElement).backgroundColor;
      expect(getComputedStyle(monday as HTMLElement).backgroundColor).not.toBe(off);
      sat.focus();
      expect(el.shadowRoot?.activeElement).toBe(sat);
      await userEvent.keyboard(" ");
      expect(sat.checked).toBe(true);
      expect(getComputedStyle(saturday as HTMLElement).backgroundColor).not.toBe(off);
      expect(getComputedStyle(saturday as HTMLElement).outlineStyle).toBe("solid");
    },
  );

  async function openForm(el: AgUiChat, existing: boolean): Promise<void> {
    await settle();
    part(el, ".header-btn--routines").click();
    await settle();
    await expect.poll(() => part(el, ".chat").hasAttribute("data-panel-view")).toBe(true);
    part(el, existing ? ".routine-row .skill-row-open" : ".header-btn--new-routine").click();
    await settle();
  }

  it("pins each weekday's hidden checkbox out of flow, so the label sits on the pill's padding", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => answer(String(url))),
    );
    const el = mount("380px");
    await openForm(el, false);
    for (const chip of all(el, "[part~=routine-day]")) {
      const text = [...chip.childNodes].find((node) => node.nodeType === Node.TEXT_NODE) as Text;
      const range = document.createRange();
      range.selectNodeContents(text);
      const style = getComputedStyle(chip);
      const inner = chip.getBoundingClientRect().left + Number.parseFloat(style.borderLeftWidth);
      const padding = Number.parseFloat(style.paddingLeft);
      expect(range.getBoundingClientRect().left - inner).toBeCloseTo(padding, 0);
      expect(chip.scrollWidth).toBe(chip.clientWidth);
    }
  });

  it.each(["", "dark", "ledger dark"])(
    "draws the time as two themed selects, no native time popup, under theme '%s'",
    async (theme) => {
      vi.stubGlobal(
        "fetch",
        vi.fn(async (url: string) => answer(String(url))),
      );
      const el = mount("380px");
      if (theme !== "") {
        el.setAttribute("theme", theme);
      }
      await openForm(el, true);
      expect(all(el, "input[type=time]")).toHaveLength(0);
      const group = part(el, ".routine-time");
      expect(group.getAttribute("role")).toBe("group");
      const labelled = part(el, `#${group.getAttribute("aria-labelledby")}`);
      expect(labelled.textContent).toBe("At");
      const [hour, minute] = all(el, ".routine-time select") as HTMLSelectElement[];
      expect([hour?.value, minute?.value]).toEqual(["08", "00"]);
      const zone = part(el, "#routine-field-timezone");
      const panel = getComputedStyle(part(el, ".panel-view"));
      for (const select of [hour, minute] as HTMLSelectElement[]) {
        const style = getComputedStyle(select);
        expect(style.colorScheme).toBe(panel.colorScheme);
        expect(style.backgroundColor).toBe(getComputedStyle(zone).backgroundColor);
        expect(style.color).toBe(panel.color);
        expect(
          inside(select.getBoundingClientRect(), part(el, ".routine-form").getBoundingClientRect()),
        ).toBe(true);
      }
      expect(theme.includes("dark") ? "dark" : "light").toBe(panel.colorScheme);
    },
  );

  it.each([
    ["nameTooLong", "[part~='routine-name-input']", "375px", "light"],
    ["nameTooLong", "[part~='routine-name-input']", "240px", "dark"],
    ["nameTooLong", "[part~='routine-name-input']", "375px", "ledger"],
    ["nameTooLong", "[part~='routine-name-input']", "375px", "code"],
    ["badSchedule", ".routine-weekly", "375px", "light"],
    ["badSchedule", ".routine-weekly", "240px", "dark"],
    ["toolUnknown", ".routine-tool:nth-last-child(2)", "375px", "light"],
  ] as const)(
    "shows the refusal %s right under %s, inside the form, at %s in %s",
    async (key, above, width, theme) => {
      const { status, body } = recorded.answers[key];
      vi.stubGlobal(
        "fetch",
        vi.fn(async (url: string, init: RequestInit = {}) =>
          init.method === "PUT"
            ? new Response(JSON.stringify(body), {
                status,
                headers: { "content-type": "application/json" },
              })
            : answer(String(url)),
        ),
      );
      const el = mount(width);
      el.setAttribute("theme", theme);
      await settle();
      part(el, ".header-btn--routines").click();
      await expect.poll(() => all(el, ".routine-row").length).toBe(2);
      part(el, ".routine-row .skill-row-open").click();
      await settle();
      part(el, "[part~='routine-save']").click();
      const said = () => all(el, ".routine-form [role='alert']").filter((line) => !line.hidden);
      await expect.poll(() => said().map((line) => line.textContent)).toEqual([body.error]);
      await settle();
      const line = (said()[0] as HTMLElement).getBoundingClientRect();
      const control = part(el, above).getBoundingClientRect();
      expect(line.top).toBeGreaterThanOrEqual(control.bottom - 0.5);
      expect(line.top - control.bottom).toBeLessThan(16);
      const form = part(el, ".routine-form").getBoundingClientRect();
      expect(line.left).toBeGreaterThanOrEqual(form.left - 0.5);
      expect(line.right).toBeLessThanOrEqual(form.right + 0.5);
      // Scrolled to, whatever the field it stands under.
      expect(inside(line, part(el, ".panel-view").getBoundingClientRect())).toBe(true);
      if (key === "nameTooLong") {
        const name = part(el, above);
        const danger = document.createElement("span");
        danger.style.color = "var(--_danger)";
        name.after(danger);
        expect(bytes(getComputedStyle(name).borderTopColor)).toEqual(
          bytes(getComputedStyle(danger).color),
        );
        expect(el.shadowRoot?.activeElement).toBe(name);
      }
    },
  );

  it("keeps the hour and minute selects and the timezone input inside the form at 240px", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => answer(String(url))),
    );
    const el = mount("240px");
    await openForm(el, true);
    const form = part(el, ".routine-form").getBoundingClientRect();
    const controls = [...all(el, ".routine-time select"), part(el, "#routine-field-timezone")];
    expect(controls).toHaveLength(3);
    for (const control of controls) {
      expect(control.getBoundingClientRect().width).toBeGreaterThan(0);
      expect(inside(control.getBoundingClientRect(), form)).toBe(true);
    }
  });

  it("changes the time and the zone from the keyboard alone and saves 'HH:MM'", async () => {
    const fetch = vi.fn(async (url: string, _init?: RequestInit) => answer(String(url)));
    vi.stubGlobal("fetch", fetch);
    const el = mount("380px");
    await openForm(el, true);
    expect(all(el, ".routine-time select")).toHaveLength(2);
    const [hour, minute] = all(el, ".routine-time select") as HTMLSelectElement[];
    all(el, "[part~=routine-day] input").at(-1)?.focus();
    await userEvent.keyboard("{Tab}");
    expect(el.shadowRoot?.activeElement).toBe(hour);
    await userEvent.keyboard("1");
    await userEvent.keyboard("{Tab}");
    expect(el.shadowRoot?.activeElement).toBe(minute);
    await userEvent.keyboard("3");
    await userEvent.keyboard("{Tab}");
    const zone = part(el, "#routine-field-timezone") as HTMLInputElement;
    expect(el.shadowRoot?.activeElement).toBe(zone);
    await userEvent.keyboard("Asia/Tokyo");
    expect([hour?.value, minute?.value, zone.value]).toEqual(["10", "30", "Asia/Tokyo"]);
    all(el, ".panel-view-footer button")
      .find((button) => button.textContent === "Save")
      ?.click();
    await settle();
    const write = fetch.mock.calls.find(([, init]) => init?.method === "PUT");
    expect(JSON.parse(String(write?.[1]?.body))).toMatchObject({
      schedule: { kind: "weekly", at: "10:30" },
      timezone: "Asia/Tokyo",
    });
  });

  it("projects a plain select slotted as routine-time or routine-timezone, writes the routine in, saves its value", async () => {
    const fetch = vi.fn(async (url: string, _init?: RequestInit) => answer(String(url)));
    vi.stubGlobal("fetch", fetch);
    const el = mount("380px");
    const time = document.createElement("select");
    time.slot = "routine-time";
    time.setAttribute("aria-label", "Run at");
    const zone = document.createElement("select");
    zone.slot = "routine-timezone";
    zone.setAttribute("aria-label", "Zone");
    for (const [control, values] of [
      [time, ["07:00", "08:00", "19:30"]],
      [zone, ["UTC", "Europe/Paris", "America/New_York"]],
    ] as const) {
      for (const value of values) {
        control.append(option(value));
      }
      control.value = values[0];
      el.append(control);
    }
    await openForm(el, true);
    expect([time.value, zone.value]).toEqual(["08:00", "Europe/Paris"]);
    expect(time.getBoundingClientRect().width).toBeGreaterThan(0);
    expect(
      inside(time.getBoundingClientRect(), part(el, ".routine-form").getBoundingClientRect()),
    ).toBe(true);
    expect(all(el, ".routine-time select")[0]?.getBoundingClientRect().width).toBe(0);
    time.focus();
    await userEvent.keyboard("1");
    zone.value = "America/New_York";
    zone.dispatchEvent(new Event("change", { bubbles: true }));
    all(el, ".panel-view-footer button")
      .find((button) => button.textContent === "Save")
      ?.click();
    await settle();
    const write = fetch.mock.calls.find(([, init]) => init?.method === "PUT");
    expect(JSON.parse(String(write?.[1]?.body))).toMatchObject({
      schedule: { kind: "weekly", at: "19:30" },
      timezone: "America/New_York",
    });
  });

  it("badges a routine's run in the drawer without pushing the row's actions out, at 240px", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => answer(String(url))),
    );
    const el = mount("240px");
    await settle();
    part(el, ".header-btn--history").click();
    await settle();
    const row = part(el, ".drawer-row").getBoundingClientRect();
    const badge = part(el, "[part=drawer-row-routine]");
    expect(badge.getBoundingClientRect().width).toBeGreaterThan(0);
    expect(badge.getBoundingClientRect().height).toBeLessThan(24);
    expect(
      inside(badge.getBoundingClientRect(), part(el, ".drawer-row-select").getBoundingClientRect()),
    ).toBe(true);
    for (const action of all(el, ".drawer-row-rename, .drawer-row-delete")) {
      expect(inside(action.getBoundingClientRect(), row)).toBe(true);
    }
  });
});
