import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ELEMENT_TAG } from "../src/constants.js";
import type { AgUiChat } from "../src/core/ag_ui_chat.js";
import { defineChat } from "../src/core/define_chat.js";
import recorded from "./fixtures/routines.json";

const ROUTINES_URL = "/agent/routines/";
const { answers } = recorded;
type Entry = (typeof answers.created.body & Record<string, unknown>) | Record<string, unknown>;

interface Seen {
  readonly url: string;
  readonly method: string;
  readonly csrf: string | null;
  readonly body: Record<string, unknown> | null;
}

/** The routines editor on `fetch`, answering as django-ag-ui's view does, and the agent. */
class FakeServer {
  routines: Entry[] = [];
  grantable: { name: string; destructive: boolean }[] = [...answers.list.body.grantable];
  runs = new Map<string, unknown[]>();
  readonly seen: Seen[] = [];
  refuse: { status: number; body: unknown } | null = null;
  refuseList = false;
  canDelete: boolean | undefined = undefined;
  hold: Promise<void> | null = null;
  holdRuns: Promise<void> | null = null;
  #next = 10;

  install(): void {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: string, init: RequestInit = {}) => this.#handle(input, init)),
    );
  }

  async #handle(url: string, init: RequestInit): Promise<Response> {
    const method = init.method ?? "GET";
    const csrf = new Headers(init.headers).get("X-CSRFToken");
    const body =
      typeof init.body === "string" ? (JSON.parse(init.body) as Record<string, unknown>) : null;
    this.seen.push({ url, method, csrf, body });
    if (url === "/agent/") {
      const frames = [
        { type: "RUN_STARTED", threadId: "t1", runId: "r1" },
        { type: "TEXT_MESSAGE_START", messageId: "m1", role: "assistant" },
        { type: "TEXT_MESSAGE_CONTENT", messageId: "m1", delta: "Noted." },
        { type: "TEXT_MESSAGE_END", messageId: "m1" },
        { type: "RUN_FINISHED", threadId: "t1", runId: "r1" },
      ]
        .map((event) => `data: ${JSON.stringify(event)}\n\n`)
        .join("");
      return new Response(frames, { headers: { "Content-Type": "text/event-stream" } });
    }
    if (!url.startsWith(ROUTINES_URL)) {
      return json(404, {});
    }
    if (this.hold !== null) {
      await this.hold;
    }
    const [id, action] = url.slice(ROUTINES_URL.length).split("/");
    if (method === "GET" && id === "") {
      return this.refuseList
        ? json(500, { error: "boom" })
        : json(200, {
            routines: this.routines,
            grantable: this.grantable,
            ...(this.canDelete === undefined ? {} : { canDelete: this.canDelete }),
          });
    }
    if (action === "runs") {
      if (this.holdRuns !== null) {
        await this.holdRuns;
      }
      if (this.refuseList) {
        return json(500, { error: "boom" });
      }
      return json(200, { runs: this.runs.get(id as string) ?? [] });
    }
    if (this.refuse !== null) {
      return json(this.refuse.status, this.refuse.body);
    }
    if (action === "run") {
      return json(202, { runId: "run-9", threadId: `fired-${id}` });
    }
    if (method === "DELETE") {
      this.routines = this.routines.filter((routine) => routine["id"] !== id);
      return new Response(null, { status: 204 });
    }
    const draft = body as Record<string, unknown>;
    const pinned = (names: unknown) =>
      (names as string[]).map((name) => ({
        name,
        destructive: this.grantable.find((tool) => tool.name === name)?.destructive ?? true,
      }));
    if (method === "POST") {
      const entry = {
        ...answers.created.body,
        ...draft,
        id: String(this.#next++),
        preapprovedTools: pinned(draft["preapprovedTools"]),
      };
      this.routines.push(entry);
      return json(201, entry);
    }
    const index = this.routines.findIndex((routine) => routine["id"] === id);
    const current = this.routines[index] as Entry;
    const next =
      method === "PUT"
        ? { ...current, ...draft, preapprovedTools: pinned(draft["preapprovedTools"]) }
        : {
            ...current,
            enabled: draft["enabled"] === true,
            nextFireAt: draft["enabled"] === true ? answers.created.body.nextFireAt : null,
          };
    this.routines[index] = next;
    return json(200, next);
  }
}

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

/** The real one, for a test that fakes the timer the chat waits on. */
const realTimeout = globalThis.setTimeout;

async function flush(): Promise<void> {
  // A panel loads its chunk on first open; the first load in a file outlasts the microtasks below.
  await vi.dynamicImportSettled();
  for (let i = 0; i < 20; i += 1) {
    await Promise.resolve();
  }
  await new Promise((resolve) => realTimeout(resolve, 0));
  for (let i = 0; i < 20; i += 1) {
    await Promise.resolve();
  }
}

function shadow(el: AgUiChat): ShadowRoot {
  return el.shadowRoot as ShadowRoot;
}

function q<T extends Element>(el: AgUiChat, selector: string): T {
  const found = shadow(el).querySelector<T>(selector);
  if (found === null) {
    throw new Error(`expected ${selector}`);
  }
  return found;
}

function all(el: AgUiChat, selector: string): string[] {
  return [...shadow(el).querySelectorAll(selector)].map((node) => node.textContent ?? "");
}

function button(el: AgUiChat, text: string, within = ".panel-view"): HTMLButtonElement {
  const found = [...shadow(el).querySelectorAll<HTMLButtonElement>(`${within} button`)].find(
    (candidate) => candidate.textContent === text,
  );
  if (found === undefined) {
    throw new Error(`expected a button "${text}"`);
  }
  return found;
}

function tool(el: AgUiChat, name: string): HTMLInputElement {
  return q<HTMLInputElement>(el, `.routine-tool input[name="${name}"]`);
}

function toggle(box: HTMLInputElement): void {
  box.checked = !box.checked;
  box.dispatchEvent(new Event("change"));
}

function writes(): Seen[] {
  return server.seen.filter((seen) => seen.method !== "GET" && seen.url !== "/agent/");
}

let server: FakeServer;

function mount(attrs: Record<string, string> = { "data-routines-url": ROUTINES_URL }): AgUiChat {
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  el.setAttribute("endpoint", "/agent/");
  for (const [key, value] of Object.entries(attrs)) {
    el.setAttribute(key, value);
  }
  el.getHeaders = () => ({ "X-CSRFToken": "token-1" });
  document.body.appendChild(el);
  return el;
}

const STANDUP = answers.list.body.routines[0] as Entry;
const CLEANUP = answers.list.body.routines[1] as Entry;

describe("the routines view in <ag-ui-chat>", () => {
  beforeAll(() => {
    defineChat();
  });

  beforeEach(() => {
    document.body.innerHTML = "";
    sessionStorage.clear();
    server = new FakeServer();
    server.install();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("offers no Routines control and opens nothing without data-routines-url, or with it empty", async () => {
    for (const attrs of [{}, { "data-routines-url": "" }]) {
      const el = mount(attrs);
      await flush();
      expect(shadow(el).querySelector(".header-btn--routines")).toBeNull();
      el.openRoutines();
      el.makeRoutine();
      await flush();
      expect(q<HTMLElement>(el, ".panel-view").hidden).toBe(true);
      expect(server.seen.filter((seen) => seen.url.startsWith(ROUTINES_URL))).toEqual([]);
      el.remove();
    }
  });

  it("lists each routine with its schedule in words, next run and last result, from the header", async () => {
    server.routines = [{ ...STANDUP }, { ...CLEANUP, enabled: false, nextFireAt: null }];
    server.runs.set("1", answers.runsFinished.body.runs);
    const el = mount();
    await flush();
    const control = q<HTMLButtonElement>(el, ".header-btn--routines");
    expect(control.getAttribute("aria-label")).toBe("Routines");
    control.click();
    await flush();

    expect(q(el, ".panel-view-title").textContent).toBe("Routines");
    expect(q(el, ".panel-view-sub").textContent).toBe("2");
    expect(all(el, ".routine-row-name")).toEqual(["standup", "cleanup"]);
    expect(all(el, ".routine-schedule")[1]).toMatch(/^Every 6 hours/);
    const [next, paused] = all(el, ".routine-next");
    expect(next).toMatch(/^Next /);
    expect(paused).toBe("Paused");
    expect(all(el, ".routine-last")).toEqual(["Finished", "Not run yet"]);
    expect(all(el, ".routine-row [part~='routine-toggle']")).toEqual(["Pause", "Resume"]);
    expect(all(el, ".routine-row [part~='routine-run']")).toEqual(["Run now", "Run now"]);
    expect(
      server.seen.filter((seen) => seen.url.endsWith("/runs/")).map((seen) => seen.url),
    ).toEqual(["/agent/routines/1/runs/", "/agent/routines/2/runs/"]);
  });

  it("says why the sweep paused a routine, and Ran when the queue no longer knows the firing", async () => {
    server.routines = [
      { ...STANDUP, enabled: false, nextFireAt: null, pausedReason: "It kept failing." },
    ];
    server.runs.set("1", [{ runId: null, threadId: "old", state: null }]);
    const el = mount();
    await flush();
    el.openRoutines();
    await flush();
    expect(all(el, ".routine-next")).toEqual(["Paused: It kept failing."]);
    expect(all(el, ".routine-last")).toEqual(["Ran"]);
  });

  it("reads Lapsed and Running from the last firing, and Ran from a thread the routine records", async () => {
    server.routines = [
      { ...STANDUP, id: "1" },
      { ...STANDUP, id: "2" },
      { ...STANDUP, id: "3" },
    ];
    server.runs.set("1", [{ runId: "r", threadId: null, state: "lapsed" }]);
    server.runs.set("2", [{ runId: "r", threadId: "t", state: "pending" }]);
    const el = mount();
    await flush();
    el.openRoutines();
    await flush();
    expect(all(el, ".routine-last")).toEqual(["Lapsed", "Running", "Ran"]);
  });

  describe("how the last run ended", () => {
    async function rowFor(run: Record<string, unknown>, routine: Entry = STANDUP) {
      server.routines = [{ ...routine, id: "1" }];
      server.runs.set("1", [run]);
      const el = mount();
      await flush();
      el.openRoutines();
      await flush();
      return q<HTMLElement>(el, ".routine-last");
    }
    const [failed] = answers.runsFailed.body.runs;
    const [waiting] = answers.runsWaiting.body.runs;

    it.each([
      ["runsFailed", failed, "Failed"],
      ["runsWaiting", waiting, "Waiting for an answer"],
    ])("reads the recorded %s in words", async (_, run, text) => {
      expect((await rowFor({ ...run })).textContent).toBe(text);
    });

    it.each([
      ["cancelled", "Cancelled"],
      ["timed_out", "Timed out"],
      ["waiting", "Waiting for an answer"],
      ["completed", "Finished"],
      ["exploded", "Finished"],
      [undefined, "Finished"],
    ])("reads %s as %s, and names no failed part", async (outcome, text) => {
      const last = await rowFor({ runId: "r", threadId: "t", state: "finished", outcome });
      expect(last.textContent).toBe(text);
      expect(last.getAttribute("part")).toBe("routine-last");
      expect(last.hasAttribute("data-failed")).toBe(false);
    });

    it.each([
      ["pending", "Running"],
      ["lapsed", "Lapsed"],
      [undefined, "Ran"],
    ])("ignores an outcome beside the state %s", async (state, text) => {
      const last = await rowFor({ runId: "r", threadId: "t", state, outcome: "error" });
      expect(last.textContent).toBe(text);
      expect(last.getAttribute("part")).toBe("routine-last");
      expect(last.hasAttribute("data-failed")).toBe(false);
    });

    it.each([
      [true, "BUTTON"],
      [false, "SPAN"],
    ])(
      "names the failed part when its thread may be opened: %s, a %s",
      async (canOpenThread, tag) => {
        const last = await rowFor({ ...failed }, { ...STANDUP, canOpenThread });
        expect(last.tagName).toBe(tag);
        expect(last.getAttribute("part")).toBe("routine-last routine-last-failed");
        expect(last.hasAttribute("data-failed")).toBe(true);
      },
    );
  });

  it("opens the thread of the last run, leaving the view", async () => {
    server.routines = [{ ...STANDUP }];
    server.runs.set("1", answers.runsFinished.body.runs);
    const el = mount();
    await flush();
    const switched = vi.spyOn(el, "switchThread").mockRejectedValue(new Error("gone"));
    el.openRoutines();
    await flush();
    button(el, "Finished").click();
    await flush();
    expect(switched).toHaveBeenCalledWith(answers.ranNow.body.threadId);
    expect(q<HTMLElement>(el, ".panel-view").hidden).toBe(true);
  });

  it("pauses and resumes with a PATCH carrying the live CSRF header, and says so", async () => {
    server.routines = [{ ...STANDUP }, { ...CLEANUP }];
    const el = mount();
    await flush();
    el.openRoutines();
    await flush();
    button(el, "Pause").click();
    await flush();
    expect(writes()).toEqual([
      { url: "/agent/routines/1/", method: "PATCH", csrf: "token-1", body: { enabled: false } },
    ]);
    expect(all(el, ".routine-next")[0]).toBe("Paused");
    expect(all(el, ".routine-row-name")).toEqual(["standup", "cleanup"]);
    expect(q(el, ".panel-view-status").textContent).toBe("standup is paused");
    button(el, "Resume").click();
    await flush();
    expect(q(el, ".panel-view-status").textContent).toBe("standup is on again");
    expect(all(el, ".routine-next")[0]).toMatch(/^Next /);
  });

  it("runs a routine now, shows it running, and says why a refused run did not start", async () => {
    server.routines = [{ ...STANDUP }];
    const el = mount();
    await flush();
    el.openRoutines();
    await flush();
    button(el, "Run now").click();
    await flush();
    expect(writes().map((seen) => [seen.url, seen.method, seen.csrf, seen.body])).toEqual([
      ["/agent/routines/1/run/", "POST", "token-1", {}],
    ]);
    expect(all(el, ".routine-last")).toEqual(["Running"]);
    expect(q(el, ".panel-view-status").textContent).toBe("standup is running");

    server.refuse = answers.busy;
    button(el, "Run now").click();
    await flush();
    expect(q(el, ".panel-view-status").textContent).toBe(answers.busy.body.error);
    server.refuse = { status: 500, body: {} };
    button(el, "Run now").click();
    await flush();
    expect(q(el, ".panel-view-status").textContent).toBe("The routine could not be saved.");
  });

  it("announces a refused pause in the server's words, or the fallback", async () => {
    server.routines = [{ ...STANDUP }];
    const el = mount();
    await flush();
    el.openRoutines();
    await flush();
    server.refuse = { status: 403, body: { error: "Not yours." } };
    button(el, "Pause").click();
    await flush();
    expect(q(el, ".panel-view-status").textContent).toBe("Not yours.");
    server.refuse = { status: 403, body: {} };
    button(el, "Pause").click();
    await flush();
    expect(q(el, ".panel-view-status").textContent).toBe("The routine could not be saved.");
  });

  it("creates a routine, a destructive tool granted only through a confirmation naming it destructive", async () => {
    const el = mount();
    await flush();
    el.openRoutines();
    await flush();
    expect(q(el, ".skill-empty h3").textContent).toBe("No routines yet");
    q<HTMLButtonElement>(el, ".header-btn--new-routine").click();
    await flush();
    expect(q(el, ".panel-view-title").textContent).toBe("New routine");
    expect(all(el, ".routine-destructive")).toEqual(["Destructive"]);
    q<HTMLInputElement>(el, "#routine-field-name").value = "cleanup";
    q<HTMLTextAreaElement>(el, "#routine-field-prompt").value = "Drop the scratch tables.";

    const drop = tool(el, "drop_table");
    const confirm = q<HTMLElement>(
      el,
      ".routine-tool:has(input[name='drop_table']) .routine-confirm",
    );
    toggle(drop);
    expect(drop.checked).toBe(false);
    expect(confirm.hidden).toBe(false);
    expect(confirm.getAttribute("aria-label")).toBe(
      "Drop table is destructive: every run may use it without asking you. Grant it anyway?",
    );
    button(el, "Cancel", ".routine-tool:has(input[name='drop_table']) .routine-confirm").click();
    expect([drop.checked, confirm.hidden]).toEqual([false, true]);

    toggle(drop);
    button(el, "Grant", ".routine-tool:has(input[name='drop_table']) .routine-confirm").click();
    expect([drop.checked, confirm.hidden]).toEqual([true, true]);
    button(el, "Create").click();
    await flush();

    const [created] = writes();
    expect(created?.csrf).toBe("token-1");
    expect(created?.body).toEqual({
      name: "cleanup",
      prompt: "Drop the scratch tables.",
      schedule: { kind: "weekly", weekdays: [0, 1, 2, 3, 4], at: "09:00" },
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      enabled: true,
      preapprovedTools: ["drop_table"],
      confirmDestructive: ["drop_table"],
    });
    expect(all(el, ".routine-row-name")).toEqual(["cleanup"]);
    expect(q(el, ".panel-view-status").textContent).toBe("Saved cleanup");
  });

  it("asks again for a destructive tool unticked and ticked again", async () => {
    const el = mount();
    await flush();
    el.openRoutines();
    await flush();
    q<HTMLButtonElement>(el, ".header-btn--new-routine").click();
    const drop = tool(el, "drop_table");
    toggle(drop);
    button(el, "Grant", ".routine-tool:has(input[name='drop_table']) .routine-confirm").click();
    toggle(drop);
    expect(drop.checked).toBe(false);
    toggle(drop);
    expect(drop.checked).toBe(false);
    expect(
      q<HTMLElement>(el, ".routine-tool:has(input[name='drop_table']) .routine-confirm").hidden,
    ).toBe(false);
    button(el, "Create").click();
    await flush();
    expect(writes()[0]?.body).toMatchObject({ preapprovedTools: [], confirmDestructive: [] });
  });

  it("edits with a full PUT that names a held destructive tool again, the mount's list or not", async () => {
    server.grantable = [{ name: "look", destructive: false }];
    server.routines = [{ ...CLEANUP }];
    const el = mount();
    await flush();
    el.openRoutines();
    await flush();
    q<HTMLButtonElement>(el, ".routine-row .skill-row-open").click();
    expect(q(el, ".panel-view-title").textContent).toBe("Edit routine");
    expect(q(el, ".panel-view-sub").textContent).toBe("cleanup");
    expect(all(el, ".routine-tool-name")).toEqual(["Drop table"]);
    expect(tool(el, "drop_table").checked).toBe(true);
    expect(q<HTMLElement>(el, ".routine-weekly").hidden).toBe(true);
    const every = q<HTMLInputElement>(el, "#routine-field-every");
    expect(every.value).toBe("6");
    every.value = "12";
    q<HTMLFormElement>(el, ".routine-form").dispatchEvent(
      new Event("submit", { cancelable: true }),
    );
    await flush();
    expect(writes()).toEqual([
      {
        url: "/agent/routines/2/",
        method: "PUT",
        csrf: "token-1",
        body: {
          name: "cleanup",
          prompt: "Run standup.",
          schedule: { kind: "interval", every_hours: 12 },
          timezone: "Europe/Paris",
          enabled: true,
          preapprovedTools: ["drop_table"],
          confirmDestructive: ["drop_table"],
        },
      },
    ]);
    expect(all(el, ".routine-schedule")[0]).toMatch(/^Every 12 hours/);
  });

  it("switches a schedule between weekly and interval, and reads the days and time ticked", async () => {
    server.routines = [{ ...STANDUP }];
    const el = mount();
    await flush();
    el.openRoutines();
    await flush();
    q<HTMLButtonElement>(el, ".routine-row .skill-row-open").click();
    const [weekly, interval] = [
      ...shadow(el).querySelectorAll<HTMLInputElement>("input[name='routine-kind']"),
    ] as [HTMLInputElement, HTMLInputElement];
    expect(weekly.checked).toBe(true);
    interval.checked = true;
    interval.dispatchEvent(new Event("change"));
    expect(q<HTMLElement>(el, ".routine-weekly").hidden).toBe(true);
    expect(q<HTMLElement>(el, ".routine-interval").hidden).toBe(false);
    weekly.checked = true;
    weekly.dispatchEvent(new Event("change"));
    const days = [...shadow(el).querySelectorAll<HTMLInputElement>(".routine-day input")];
    expect(days.map((day) => day.checked)).toEqual([true, true, true, true, true, false, false]);
    expect(shadow(el).querySelectorAll("[part~=routine-day]")).toHaveLength(7);
    (days[0] as HTMLInputElement).checked = false;
    (days[6] as HTMLInputElement).checked = true;
    q<HTMLSelectElement>(el, "#routine-field-at-hour").value = "07";
    q<HTMLSelectElement>(el, "#routine-field-at-minute").value = "15";
    button(el, "Save").click();
    await flush();
    expect(writes()[0]?.body?.["schedule"]).toEqual({
      kind: "weekly",
      weekdays: [1, 2, 3, 4, 6],
      at: "07:15",
    });
  });

  it("draws the minutes in the host's data-routine-minute-step when the view opens a routine", async () => {
    server.routines = [{ ...STANDUP }];
    const el = mount({ "data-routines-url": ROUTINES_URL, "data-routine-minute-step": "15" });
    await flush();
    el.openRoutines();
    await flush();
    q<HTMLButtonElement>(el, ".routine-row .skill-row-open").click();
    await flush();
    const minute = q<HTMLSelectElement>(el, "#routine-field-at-minute");
    expect([...minute.options].map((option) => option.value)).toEqual(["00", "15", "30", "45"]);
  });

  it("shows a refused save above the fields in the server's words, or the fallback", async () => {
    const el = mount();
    await flush();
    el.openRoutines();
    await flush();
    q<HTMLButtonElement>(el, ".header-btn--new-routine").click();
    server.refuse = answers.destructiveUnconfirmed;
    button(el, "Create").click();
    await flush();
    const error = q<HTMLElement>(el, ".routine-form .skill-form-error");
    expect([error.hidden, error.textContent]).toEqual([
      false,
      answers.destructiveUnconfirmed.body.error,
    ]);
    server.refuse = { status: 400, body: {} };
    button(el, "Create").click();
    await flush();
    expect(error.textContent).toBe("The routine could not be saved.");
    expect(q(el, ".panel-view-title").textContent).toBe("New routine");
  });

  describe("a refusal that names its field", () => {
    async function refused(
      answer: { status: number; body: unknown },
      own?: Record<string, string>,
    ) {
      const el = mount({
        "data-routines-url": ROUTINES_URL,
        ...(own === undefined ? {} : { "data-strings": JSON.stringify(own) }),
      });
      await flush();
      el.openRoutines();
      await flush();
      q<HTMLButtonElement>(el, ".header-btn--new-routine").click();
      server.refuse = answer;
      button(el, "Create").click();
      await flush();
      return [...shadow(el).querySelectorAll<HTMLElement>(".routine-form [role='alert']")]
        .filter((line) => !line.hidden)
        .map((line) => [
          line.closest<HTMLElement>("[data-field]")?.dataset["field"],
          line.textContent,
        ]);
    }
    const OWN = { "routineRefused:name_too_long": "Höchstens {limit} Zeichen." };

    it("shows the recorded refusal of a name under the name, in the server's words", async () => {
      expect(await refused(answers.nameTooLong)).toEqual([
        ["name", answers.nameTooLong.body.error],
      ]);
    });

    it("reads the host's string for the code, with the limit filled in", async () => {
      expect(await refused(answers.nameTooLong, OWN)).toEqual([["name", "Höchstens 120 Zeichen."]]);
    });

    it("reads an answer with only an error above the fields, as before", async () => {
      const { error } = answers.nameTooLong.body;
      expect(await refused({ status: 400, body: { error } }, OWN)).toEqual([[undefined, error]]);
    });

    it("words a refused pause, run and delete by its code too", async () => {
      server.routines = [{ ...STANDUP }];
      server.canDelete = true;
      server.refuse = { status: 400, body: { error: "No.", code: "held", params: { by: "Ana" } } };
      const own = { "routineRefused:held": "{by} hält sie." };
      const el = mount({
        "data-routines-url": ROUTINES_URL,
        "data-strings": JSON.stringify(own),
      });
      await flush();
      el.openRoutines();
      await flush();
      for (const label of ["Pause", "Run now"]) {
        q(el, ".panel-view-status").textContent = "";
        button(el, label).click();
        await flush();
        expect(q(el, ".panel-view-status").textContent, label).toBe("Ana hält sie.");
      }
      button(el, "Delete").click();
      q<HTMLButtonElement>(el, "[part~='routine-delete-agree']").click();
      await flush();
      expect(all(el, ".routine-delete-status")).toEqual(["Ana hält sie."]);
    });
  });

  it.each<[string, unknown]>([
    ["has none", []],
    ["has none that asks, so granting it would change nothing", [{ name: "look" }]],
    ["is not said to have any", undefined],
  ])("leaves the tools box out of the form when the agent %s", async (_, grantable) => {
    server.grantable = grantable as FakeServer["grantable"];
    server.routines = [{ ...STANDUP, preapprovedTools: [] }];
    const el = mount();
    await flush();
    el.openRoutines();
    await flush();
    q<HTMLButtonElement>(el, ".routine-row .skill-row-open").click();
    expect(shadow(el).querySelector("[part~='routine-tools']")).toBeNull();
    expect(all(el, ".skill-field-label")).not.toContain("Pre-approved tools");
    button(el, "Save").click();
    await flush();
    expect(writes()[0]?.body).toMatchObject({ preapprovedTools: [], confirmDestructive: [] });
  });

  it.each<[string, unknown]>([
    ["null", null],
    ["not a list", { look: true }],
    ["a list that names nothing", [{ title: "Look" }, "look"]],
  ])("says that the tools could not be read when the server sends %s", async (_, grantable) => {
    server.grantable = grantable as FakeServer["grantable"];
    const el = mount();
    await flush();
    el.openRoutines();
    await flush();
    q<HTMLButtonElement>(el, ".header-btn--new-routine").click();
    expect(q(el, ".routine-tools .skill-field-hint").textContent).toBe(
      "This agent's tools could not be read, so none can be added here.",
    );
    expect(shadow(el).querySelector(".routine-tool")).toBeNull();
  });

  it("keeps the tools a routine holds in the form when the agent's could not be read", async () => {
    server.grantable = null as unknown as FakeServer["grantable"];
    server.routines = [
      { ...STANDUP, preapprovedTools: [{ name: "drop_table", destructive: true }] },
    ];
    const el = mount();
    await flush();
    el.openRoutines();
    await flush();
    q<HTMLButtonElement>(el, ".routine-row .skill-row-open").click();
    expect(q(el, ".routine-tools .skill-field-hint").textContent).toContain("could not be read");
    expect(tool(el, "drop_table").checked).toBe(true);
    button(el, "Save").click();
    await flush();
    expect(writes()[0]?.body).toMatchObject({
      preapprovedTools: ["drop_table"],
      confirmDestructive: ["drop_table"],
    });
  });

  it("says the list could not be loaded", async () => {
    server.refuseList = true;
    const el = mount();
    await flush();
    el.openRoutines();
    await flush();
    expect(q(el, ".panel-view [role='alert']").textContent).toBe("Routines could not be loaded.");
  });

  it("leaves the last result as it was when the firings will not load", async () => {
    server.routines = [{ ...CLEANUP }];
    const el = mount();
    await flush();
    let release = () => {};
    server.holdRuns = new Promise<void>((resolve) => {
      release = resolve;
    });
    el.openRoutines();
    await flush();
    server.refuseList = true;
    release();
    await flush();
    expect(all(el, ".routine-last")).toEqual(["Not run yet"]);
  });

  it("makes the conversation a routine: its user messages in order, its first as the name", async () => {
    const el = mount();
    await flush();
    el.makeRoutine();
    await flush();
    expect(q(el, ".panel-view-title").textContent).toBe("Routines");
    expect(shadow(el).querySelector("[part~='make-routine']")).toBeNull();
    el.closeRoutines();

    await el.sendMessage("Summarise yesterday's tickets");
    await flush();
    await el.sendMessage("  Group them by team  ");
    await flush();
    el.makeRoutine();
    await flush();
    expect(q(el, ".panel-view-title").textContent).toBe("New routine");
    expect(q<HTMLInputElement>(el, "#routine-field-name").value).toBe(
      "Summarise yesterday's tickets",
    );
    expect(q<HTMLTextAreaElement>(el, "#routine-field-prompt").value).toBe(
      "Summarise yesterday's tickets\n\nGroup them by team",
    );
    button(el, "Cancel", ".panel-view-footer").click();
    expect(q(el, ".panel-view-title").textContent).toBe("Routines");
    q<HTMLButtonElement>(el, "[part~='make-routine']").click();
    expect(q<HTMLTextAreaElement>(el, "#routine-field-prompt").value).toMatch(/^Summarise/);
  });

  it("lists Make this a routine in More only with a routines URL and a prompt, and tracks the conversation", async () => {
    const item = (el: AgUiChat): HTMLButtonElement | null =>
      shadow(el).querySelector<HTMLButtonElement>(".header-menu .header-btn--make-routine");
    const el = mount();
    await flush();
    expect(item(el)).toBeNull();
    expect(shadow(el).querySelector(".header-btn--more")).toBeNull();

    await el.sendMessage("Summarise yesterday's tickets");
    await flush();
    const more = q<HTMLButtonElement>(el, ".header-btn--more");
    expect(item(el)?.getAttribute("role")).toBe("menuitem");
    expect(item(el)?.getAttribute("aria-label")).toBe("Make this a routine");

    more.focus();
    more.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowUp", bubbles: true }));
    expect(shadow(el).activeElement).toBe(item(el));
    item(el)?.click();
    await flush();
    expect(q(el, ".panel-view-title").textContent).toBe("New routine");
    expect(q<HTMLTextAreaElement>(el, "#routine-field-prompt").value).toBe(
      "Summarise yesterday's tickets",
    );
    expect(q<HTMLElement>(el, ".header-menu").hidden).toBe(true);

    el.closeRoutines();
    el.newChat();
    await flush();
    expect(item(el)).toBeNull();
    expect(shadow(el).querySelector(".header-btn--more")).toBeNull();
  });

  it("offers no Make this a routine in More without a routines URL, even with a prompt", async () => {
    const el = mount({ "data-routines-url": "" });
    await flush();
    await el.sendMessage("Hello");
    await flush();
    expect(shadow(el).querySelector(".header-btn--make-routine")).toBeNull();
    expect(shadow(el).querySelector(".header-btn--more")).toBeNull();
  });

  it("offers Make this a routine for a restored conversation and after a reconnect, and withdraws it on a thread with no prompt", async () => {
    const item = (el: AgUiChat): Element | null =>
      shadow(el).querySelector(".header-menu .header-btn--make-routine");
    const threads = new Map<string, unknown[]>([
      ["a", [{ id: "u1", role: "user", content: "Real ask" }]],
      ["b", []],
    ]);
    let active = "a";
    const el = document.createElement(ELEMENT_TAG) as AgUiChat;
    el.setAttribute("endpoint", "/agent/");
    el.setAttribute("data-routines-url", ROUTINES_URL);
    el.conversationStore = {
      threadId: () => active,
      setActiveThread: (id: string) => {
        active = id;
      },
      loadMessages: (id: string) => Promise.resolve((threads.get(id) ?? []) as never),
      saveMessages: () => {},
      loadCheckpoint: () => null,
      saveCheckpoint: () => {},
      clear: () => {},
      listThreads: () => Promise.resolve([]),
      renameThread: () => {},
    };
    document.body.appendChild(el);
    await flush();
    expect(item(el)).not.toBeNull();

    el.remove();
    document.body.appendChild(el);
    await flush();
    expect(item(el)).not.toBeNull();

    await el.switchThread("b");
    await flush();
    expect(item(el)).toBeNull();
    await el.switchThread("a");
    await flush();
    expect(item(el)).not.toBeNull();
  });

  it("seeds only the user turns that hold text, from a restored conversation", async () => {
    const el = document.createElement(ELEMENT_TAG) as AgUiChat;
    el.setAttribute("endpoint", "/agent/");
    el.setAttribute("data-routines-url", ROUTINES_URL);
    const restored = [
      { id: "u1", role: "user", content: [{ type: "text", text: "Picture ask" }] },
      { id: "u2", role: "user", content: "   " },
      { id: "u3", role: "user", content: "Real ask" },
      { id: "a1", role: "assistant", content: "Seen." },
    ];
    el.conversationStore = {
      threadId: () => "t",
      setActiveThread: () => {},
      loadMessages: () => Promise.resolve(restored as never),
      saveMessages: () => {},
      loadCheckpoint: () => null,
      saveCheckpoint: () => {},
      clear: () => {},
      listThreads: () => Promise.resolve([]),
      renameThread: () => {},
    };
    document.body.appendChild(el);
    await flush();
    expect(shadow(el).textContent).toContain("Real ask");
    el.makeRoutine();
    await flush();
    expect(q<HTMLTextAreaElement>(el, "#routine-field-prompt").value).toBe("Real ask");
  });

  it("steps back from the form to the list and from the list to the composer", async () => {
    const el = mount();
    await flush();
    el.openRoutines();
    await flush();
    q<HTMLButtonElement>(el, ".header-btn--new-routine").click();
    q<HTMLButtonElement>(el, ".panel-view-bar .header-btn--back").click();
    expect(q(el, ".panel-view-title").textContent).toBe("Routines");
    q<HTMLButtonElement>(el, ".panel-view-bar .header-btn--back").click();
    expect(q<HTMLElement>(el, ".panel-view").hidden).toBe(true);
    expect(shadow(el).activeElement).toBe(q(el, ".input"));
    el.closeRoutines();
    expect(q<HTMLElement>(el, ".panel-view").hidden).toBe(true);
  });

  it("gives way to the skill editor, and the skill editor to it, on one panel", async () => {
    const el = mount({
      "data-routines-url": ROUTINES_URL,
      "data-skill-editor-url": "/agent/skills/editor/",
    });
    await flush();
    el.openRoutines();
    await flush();
    el.openSkillEditor();
    await flush();
    expect(
      shadow(el).querySelector(".routine-row, .routine-form, [part='routine-empty']"),
    ).toBeNull();
    q<HTMLButtonElement>(el, ".panel-view-bar .header-btn--back").click();
    expect(q<HTMLElement>(el, ".panel-view").hidden).toBe(true);
    el.openRoutines();
    await flush();
    expect(q(el, ".panel-view-title").textContent).toBe("Routines");
    el.closeSkillEditor();
    expect(q<HTMLElement>(el, ".panel-view").hidden).toBe(false);
  });

  it("drops a list, a run's state and a write that land after the view was left", async () => {
    server.routines = [{ ...STANDUP }];
    let release = () => {};
    server.hold = new Promise<void>((resolve) => {
      release = resolve;
    });
    const el = mount();
    await flush();
    el.openRoutines();
    await flush();
    el.newChat();
    release();
    await flush();
    expect(q<HTMLElement>(el, ".panel-view").hidden).toBe(true);

    server.hold = null;
    el.openRoutines();
    await flush();
    for (const name of ["Pause", "Run now"]) {
      server.hold = new Promise<void>((resolve) => {
        release = resolve;
      });
      button(el, name).click();
      el.closeRoutines();
      release();
      await flush();
      expect(q<HTMLElement>(el, ".panel-view").hidden).toBe(true);
      server.hold = null;
      el.openRoutines();
      await flush();
    }
    q<HTMLButtonElement>(el, ".routine-row .skill-row-open").click();
    server.hold = new Promise<void>((resolve) => {
      release = resolve;
    });
    button(el, "Save").click();
    el.closeRoutines();
    release();
    await flush();
    expect(q<HTMLElement>(el, ".panel-view").hidden).toBe(true);
  });

  it("keeps the form when a firing's state lands while it is open", async () => {
    server.routines = [{ ...STANDUP }];
    server.runs.set("1", answers.runsPending.body.runs);
    let release = () => {};
    server.holdRuns = new Promise<void>((resolve) => {
      release = resolve;
    });
    const el = mount();
    await flush();
    el.openRoutines();
    await flush();
    q<HTMLButtonElement>(el, ".routine-row .skill-row-open").click();
    release();
    await flush();
    expect(q(el, ".panel-view-title").textContent).toBe("Edit routine");
    button(el, "Cancel", ".panel-view-footer").click();
    expect(all(el, ".routine-last")).toEqual(["Running"]);
  });
  it("keeps an open form when a Run now answer lands", async () => {
    server.routines = [{ ...STANDUP }];
    const el = mount();
    await flush();
    el.openRoutines();
    await flush();
    let release = () => {};
    server.hold = new Promise<void>((resolve) => {
      release = resolve;
    });
    q<HTMLButtonElement>(el, ".routine-row [part~=routine-run]").click();
    q<HTMLButtonElement>(el, ".routine-row .skill-row-open").click();
    expect(q(el, ".panel-view-title").textContent).toBe("Edit routine");
    release();
    await flush();
    expect(q(el, ".panel-view-title").textContent).toBe("Edit routine");
  });

  it("opens the list, not a seeded form, on openRoutines after a conversation", async () => {
    server.routines = [{ ...STANDUP }];
    const el = mount();
    await flush();
    await el.sendMessage("check the build");
    await flush();
    el.openRoutines();
    await flush();
    expect(q(el, ".panel-view-title").textContent).toBe("Routines");
  });
  it("keeps an open form when a Pause answer lands", async () => {
    server.routines = [{ ...STANDUP }];
    const el = mount();
    await flush();
    el.openRoutines();
    await flush();
    let release = () => {};
    server.hold = new Promise<void>((resolve) => {
      release = resolve;
    });
    q<HTMLButtonElement>(el, ".routine-row [part~=routine-toggle]").click();
    q<HTMLButtonElement>(el, ".routine-row .skill-row-open").click();
    expect(q(el, ".panel-view-title").textContent).toBe("Edit routine");
    release();
    await flush();
    expect(q(el, ".panel-view-title").textContent).toBe("Edit routine");
  });

  describe("deleting a routine", () => {
    // null: a list that says nothing of deleting, as an older server's.
    async function listed(canDelete: boolean | null = true): Promise<AgUiChat> {
      server.routines = [{ ...STANDUP }, { ...CLEANUP }];
      server.canDelete = canDelete ?? undefined;
      const el = mount();
      await flush();
      el.openRoutines();
      await flush();
      return el;
    }

    function deleteOf(el: AgUiChat, index: number): HTMLButtonElement {
      const rows = shadow(el).querySelectorAll(".routine-row");
      return (rows[index] as HTMLElement).querySelector(
        "[part~='routine-delete']",
      ) as HTMLButtonElement;
    }

    it("shows no Delete for a server that does not say it can delete, or says it cannot", async () => {
      for (const canDelete of [null, false]) {
        const el = await listed(canDelete);
        expect(shadow(el).querySelectorAll("[part~='routine-delete']")).toHaveLength(0);
        el.remove();
      }
      const el = await listed(true);
      expect(all(el, ".routine-row [part~='routine-delete']")).toEqual(["Delete", "Delete"]);
    });

    it("asks first, saying the conversations are kept, and sends nothing until agreed", async () => {
      const el = await listed();
      deleteOf(el, 0).click();
      const question = q<HTMLElement>(el, "[part='routine-delete-question']");
      expect(question.closest(".routine-row")).toBe(shadow(el).querySelector(".routine-row"));
      expect(all(el, "[part='routine-delete-prompt']")).toEqual(["Delete standup?"]);
      expect(all(el, "[part='routine-delete-kept']")).toEqual([
        "The conversations it started are kept.",
      ]);
      expect(shadow(el).activeElement).toBe(question);
      expect(deleteOf(el, 0).getAttribute("aria-expanded")).toBe("true");
      expect(writes()).toEqual([]);

      q<HTMLButtonElement>(el, "[part~='routine-delete-cancel']").click();
      expect(shadow(el).querySelector("[part='routine-delete-question']")).toBeNull();
      expect(shadow(el).activeElement).toBe(deleteOf(el, 0));
      expect(writes()).toEqual([]);
    });

    it("closes the question on Escape without stepping back out of the list", async () => {
      const el = await listed();
      deleteOf(el, 1).click();
      const question = q<HTMLElement>(el, "[part='routine-delete-question']");
      question.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      expect(shadow(el).querySelector("[part='routine-delete-question']")).toBeNull();
      expect(q(el, ".panel-view-title").textContent).toBe("Routines");
      expect(shadow(el).activeElement).toBe(deleteOf(el, 1));
      question.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    });

    it("keeps one question open: asking on another row closes the first", async () => {
      const el = await listed();
      deleteOf(el, 0).click();
      deleteOf(el, 1).click();
      expect(all(el, "[part='routine-delete-prompt']")).toEqual(["Delete cleanup?"]);
    });

    it("removes the row on 204, with the live CSRF header and no body, and says so", async () => {
      const el = await listed();
      deleteOf(el, 0).click();
      q<HTMLButtonElement>(el, "[part~='routine-delete-agree']").click();
      expect(all(el, "[part~='routine-delete-status']")).toEqual(["Deleting..."]);
      expect(q(el, "[part~='routine-delete-agree']").getAttribute("aria-disabled")).toBe("true");
      q<HTMLButtonElement>(el, "[part~='routine-delete-agree']").click();
      q<HTMLButtonElement>(el, "[part~='routine-delete-cancel']").click();
      deleteOf(el, 1).click();
      await flush();
      expect(writes().map((seen) => [seen.url, seen.method, seen.csrf, seen.body])).toEqual([
        ["/agent/routines/1/", "DELETE", "token-1", null],
      ]);
      expect(all(el, ".routine-row-name")).toEqual(["cleanup"]);
      expect(q(el, ".panel-view-sub").textContent).toBe("1");
      expect(q(el, ".panel-view-status").textContent).toBe("Deleted standup");
      expect(shadow(el).activeElement).toBe(q(el, ".routine-row .skill-row-open"));
    });

    it("lands focus on the add control when the last routine goes", async () => {
      server.routines = [{ ...STANDUP }];
      server.canDelete = true;
      const el = mount();
      await flush();
      el.openRoutines();
      await flush();
      deleteOf(el, 0).click();
      q<HTMLButtonElement>(el, "[part~='routine-delete-agree']").click();
      await flush();
      expect(shadow(el).querySelectorAll(".routine-row")).toHaveLength(0);
      expect(shadow(el).activeElement).toBe(q(el, ".header-btn--new-routine"));
    });

    it("keeps the row with the server's message on a refusal, or the fallback", async () => {
      const el = await listed();
      server.refuse = { status: 409, body: { error: "Its last firing has not finished yet." } };
      deleteOf(el, 0).click();
      q<HTMLButtonElement>(el, "[part~='routine-delete-agree']").click();
      await flush();
      expect(all(el, ".routine-row-name")).toEqual(["standup", "cleanup"]);
      const status = q<HTMLElement>(el, ".routine-row [part~='routine-delete-status']");
      expect(status.textContent).toBe("Its last firing has not finished yet.");
      expect(status.getAttribute("role")).toBe("alert");
      expect(status.hasAttribute("data-failed")).toBe(true);
      expect(shadow(el).querySelector("[part='routine-delete-question']")).toBeNull();
      expect(shadow(el).activeElement).toBe(deleteOf(el, 0));

      server.refuse = { status: 404, body: {} };
      deleteOf(el, 0).click();
      expect(shadow(el).querySelector("[part~='routine-delete-status']")).toBeNull();
      q<HTMLButtonElement>(el, "[part~='routine-delete-agree']").click();
      await flush();
      expect(all(el, ".routine-row-name")).toEqual(["standup", "cleanup"]);
      expect(all(el, "[part~='routine-delete-status']")).toEqual([
        "The routine could not be deleted.",
      ]);
    });

    it("keeps the question open and focused when a firing's state lands under it", async () => {
      let release = () => {};
      server.holdRuns = new Promise<void>((resolve) => {
        release = resolve;
      });
      server.runs.set("1", answers.runsFinished.body.runs);
      const el = await listed();
      deleteOf(el, 0).click();
      const question = q<HTMLElement>(el, "[part='routine-delete-question']");
      release();
      await flush();
      expect(all(el, ".routine-last")[0]).toBe("Finished");
      expect(q(el, "[part='routine-delete-question']")).toBeTruthy();
      expect(shadow(el).activeElement).toBe(q(el, "[part='routine-delete-question']"));
      expect(question.isConnected).toBe(false);
    });

    it("keeps the question open and focused when a Pause answer redraws the list", async () => {
      const el = await listed();
      let release = () => {};
      server.hold = new Promise<void>((resolve) => {
        release = resolve;
      });
      q<HTMLButtonElement>(el, ".routine-row [part~=routine-toggle]").click();
      deleteOf(el, 1).click();
      release();
      await flush();
      expect(all(el, "[part='routine-delete-prompt']")).toEqual(["Delete cleanup?"]);
      expect(shadow(el).activeElement).toBe(q(el, "[part='routine-delete-question']"));
    });

    it("drops a delete answer that lands after the view was left", async () => {
      const el = await listed();
      let release = () => {};
      server.hold = new Promise<void>((resolve) => {
        release = resolve;
      });
      deleteOf(el, 0).click();
      q<HTMLButtonElement>(el, "[part~='routine-delete-agree']").click();
      el.closeRoutines();
      release();
      await flush();
      expect(q<HTMLElement>(el, ".panel-view").hidden).toBe(true);
    });

    it("removes the routine but keeps an open form when the answer lands", async () => {
      const el = await listed();
      let release = () => {};
      server.hold = new Promise<void>((resolve) => {
        release = resolve;
      });
      deleteOf(el, 0).click();
      q<HTMLButtonElement>(el, "[part~='routine-delete-agree']").click();
      q<HTMLButtonElement>(el, ".routine-row:nth-child(2) .skill-row-open").click();
      release();
      await flush();
      expect(q(el, ".panel-view-title").textContent).toBe("Edit routine");
      el.closeRoutines();
      el.openRoutines();
      await flush();
      expect(all(el, ".routine-row-name")).toEqual(["cleanup"]);
    });
  });

  describe("the last run's time", () => {
    it("shows when a firing with a time started, and today's text for one without", async () => {
      server.routines = [
        { ...STANDUP, id: "1" },
        { ...STANDUP, id: "2" },
        { ...STANDUP, id: "3" },
      ];
      const started = "2026-12-18T07:00:00+00:00";
      server.runs.set("1", [
        { runId: "r", threadId: "t", state: "finished", startedAt: started, finishedAt: null },
      ]);
      server.runs.set("2", [{ runId: "r", threadId: "t", state: "finished", startedAt: null }]);
      server.runs.set("3", [{ runId: "r", threadId: "t", state: "pending", startedAt: "junk" }]);
      const el = mount();
      await flush();
      el.openRoutines();
      await flush();
      const time = new Intl.DateTimeFormat(undefined, {
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
      }).format(new Date(started));
      expect(all(el, ".routine-last")).toEqual([`Finished, ${time}`, "Finished", "Running"]);
    });
  });

  describe("what each row says", () => {
    it("says whose time the next run is when the routine keeps another zone, and nothing in the viewer's", async () => {
      const viewer = Intl.DateTimeFormat().resolvedOptions().timeZone;
      const other = viewer === "Pacific/Kiritimati" ? "America/Los_Angeles" : "Pacific/Kiritimati";
      server.routines = [
        { ...STANDUP, id: "1", timezone: viewer },
        { ...STANDUP, id: "2", timezone: other },
      ];
      const el = mount();
      await flush();
      el.openRoutines();
      await flush();
      const [same, away] = all(el, "[part='routine-next']");
      expect(same).toMatch(/^Next /);
      expect(same).not.toContain("your time");
      expect(away).toMatch(/^Next .+, your time$/);
      expect(away?.replace(", your time", "")).toBe(same);
      expect(all(el, "[part='routine-schedule']")[1]).toContain(`(${other})`);
    });

    it("says the first line of what the routine asks, and nothing for an empty prompt", async () => {
      server.routines = [
        {
          ...STANDUP,
          id: "1",
          prompt: "  Summarise the merged pull requests.\nGroup them by team.",
        },
        { ...STANDUP, id: "2", prompt: "   " },
      ];
      const el = mount();
      await flush();
      el.openRoutines();
      await flush();
      expect(all(el, "[part='routine-question']")).toEqual(["Summarise the merged pull requests."]);
      expect(all(el, "[part='routine-name']")).toEqual(["standup", "standup"]);
    });

    it("gives the form's inputs and its Save and Cancel parts", async () => {
      server.routines = [{ ...STANDUP }];
      const el = mount();
      await flush();
      el.openRoutines();
      await flush();
      q<HTMLButtonElement>(el, ".routine-row .skill-row-open").click();
      for (const name of [
        "routine-name-input",
        "routine-prompt-input",
        "routine-every-input",
        "routine-timezone-input",
        "routine-hour",
        "routine-minute",
        "routine-save",
        "routine-cancel",
      ]) {
        expect(shadow(el).querySelectorAll(`[part~='${name}']`), name).toHaveLength(1);
      }
      expect(q(el, "[part~='routine-save']").textContent).toBe("Save");
    });
  });

  describe("the tools a grant offers", () => {
    it("keeps a tool the routine already holds listed, so it can be taken away", async () => {
      server.grantable = [{ name: "look", destructive: false }];
      server.routines = [
        { ...STANDUP, preapprovedTools: [{ name: "list_projects", destructive: false }] },
      ];
      const el = mount();
      await flush();
      el.openRoutines();
      await flush();
      q<HTMLButtonElement>(el, ".routine-row .skill-row-open").click();
      expect(all(el, ".routine-tool-name")).toEqual(["List projects"]);
      const held = tool(el, "list_projects");
      expect(held.checked).toBe(true);
      // A tool that asks no one is ticked again without a question, then taken away.
      toggle(held);
      toggle(held);
      expect(held.checked).toBe(true);
      toggle(held);
      button(el, "Save").click();
      await flush();
      expect(writes()[0]?.body).toMatchObject({ preapprovedTools: [], confirmDestructive: [] });
    });
  });

  describe("a running firing, asked again until it settles", () => {
    let hidden = false;

    beforeEach(() => {
      hidden = false;
      Object.defineProperty(document, "hidden", { configurable: true, get: () => hidden });
      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
    });

    afterEach(() => {
      vi.useRealTimers();
      Reflect.deleteProperty(document, "hidden");
    });

    const asked = (id: string) =>
      server.seen.filter((seen) => seen.url === `${ROUTINES_URL}${id}/runs/`).length;

    async function tick(): Promise<void> {
      vi.advanceTimersByTime(5000);
      await flush();
    }

    async function ranNow(): Promise<AgUiChat> {
      server.routines = [{ ...STANDUP }];
      server.runs.set("1", answers.runsFinished.body.runs);
      const el = mount();
      await flush();
      el.openRoutines();
      await flush();
      button(el, "Run now").click();
      await flush();
      expect(all(el, ".routine-last")).toEqual(["Running"]);
      return el;
    }

    it("reaches Run now's own result with no reload, then stops asking", async () => {
      const el = await ranNow();
      expect(asked("1")).toBe(1);
      await tick();
      // The answer lists only the older firing: Run now's is not there yet, so it still runs.
      expect(asked("1")).toBe(2);
      expect(all(el, ".routine-last")).toEqual(["Running"]);
      expect(q(el, ".panel-view-status").textContent).toBe("standup is running");
      server.runs.set("1", [{ runId: "run-9", threadId: "fired-1", state: "pending" }]);
      await tick();
      expect(asked("1")).toBe(3);
      expect(q(el, ".panel-view-status").textContent).toBe("standup is running");
      server.runs.set("1", [
        { runId: "run-9", threadId: "fired-1", state: "finished" },
        ...answers.runsFinished.body.runs,
      ]);
      await tick();
      expect(all(el, ".routine-last")).toEqual(["Finished"]);
      expect(q(el, ".panel-view-status").textContent).toBe("standup: Finished");
      await tick();
      await tick();
      expect(asked("1")).toBe(4);
    });

    it("announces that a firing Run now started failed", async () => {
      const el = await ranNow();
      const [failed] = answers.runsFailed.body.runs;
      server.runs.set("1", [{ ...failed, threadId: "fired-1" }]);
      await tick();
      expect(all(el, ".routine-last")).toEqual(["Failed"]);
      expect(q(el, ".panel-view-status").textContent).toBe("standup: Failed");
    });

    it("asks as often as data-poll-interval says, a wait already running included", async () => {
      const el = await ranNow();
      el.setAttribute("data-poll-interval", "20");
      await tick();
      await tick();
      await tick();
      expect(asked("1")).toBe(1);
      await tick();
      expect(asked("1")).toBe(2);
      el.setAttribute("data-poll-interval", "10");
      await tick();
      expect(asked("1")).toBe(2);
      await tick();
      expect(asked("1")).toBe(3);
    });

    it("asks after a routine that was already running when the list loaded", async () => {
      server.routines = [{ ...STANDUP }];
      server.runs.set("1", [{ runId: "r", threadId: null, state: "pending" }]);
      const el = mount();
      await flush();
      el.openRoutines();
      await flush();
      expect(all(el, ".routine-last")).toEqual(["Running"]);
      server.runs.set("1", [{ runId: "r", threadId: null, state: "lapsed" }]);
      await tick();
      expect(all(el, ".routine-last")).toEqual(["Lapsed"]);
      expect(q(el, ".panel-view-status").textContent).toBe("standup: Lapsed");
    });

    it("asks nothing while the tab is hidden, and asks at once when it shows again", async () => {
      const el = await ranNow();
      hidden = true;
      document.dispatchEvent(new Event("visibilitychange"));
      await tick();
      await tick();
      expect(asked("1")).toBe(1);
      server.runs.set("1", [{ runId: "run-9", threadId: "fired-1", state: "finished" }]);
      hidden = false;
      document.dispatchEvent(new Event("visibilitychange"));
      await flush();
      expect(asked("1")).toBe(2);
      expect(all(el, ".routine-last")).toEqual(["Finished"]);
      document.dispatchEvent(new Event("visibilitychange"));
      await tick();
      expect(asked("1")).toBe(2);
    });

    it("goes on asking a run still going once the tab shows again", async () => {
      await ranNow();
      hidden = true;
      document.dispatchEvent(new Event("visibilitychange"));
      hidden = false;
      document.dispatchEvent(new Event("visibilitychange"));
      await flush();
      expect(asked("1")).toBe(2);
      await tick();
      expect(asked("1")).toBe(3);
    });

    it("starts no asking while the tab is hidden", async () => {
      server.routines = [{ ...STANDUP }];
      server.runs.set("1", [{ runId: "r", threadId: "t", state: "pending" }]);
      hidden = true;
      const el = mount();
      await flush();
      el.openRoutines();
      await flush();
      await tick();
      expect(asked("1")).toBe(1);
    });

    it("stops asking once the chat leaves the page", async () => {
      const el = await ranNow();
      el.remove();
      await tick();
      document.dispatchEvent(new Event("visibilitychange"));
      await flush();
      await tick();
      expect(asked("1")).toBe(1);
    });

    it("asks nothing after the view closes, nor when the tab shows again", async () => {
      const el = await ranNow();
      el.closeRoutines();
      await tick();
      document.dispatchEvent(new Event("visibilitychange"));
      await flush();
      expect(asked("1")).toBe(1);
    });

    it("drops an answer that lands after the view closed, and sends one round at a time", async () => {
      const el = await ranNow();
      let release = () => {};
      server.holdRuns = new Promise<void>((resolve) => {
        release = resolve;
      });
      server.runs.set("1", [{ runId: "run-9", threadId: "fired-1", state: "finished" }]);
      await tick();
      await tick();
      expect(asked("1")).toBe(2);
      el.closeRoutines();
      release();
      server.holdRuns = null;
      await flush();
      el.openRoutines();
      await flush();
      expect(all(el, ".routine-last")).toEqual(["Finished"]);
    });

    it("keeps asking through a failed answer, and forgets a routine deleted meanwhile", async () => {
      server.canDelete = true;
      const el = await ranNow();
      server.refuseList = true;
      await tick();
      expect(all(el, ".routine-last")).toEqual(["Running"]);
      server.refuseList = false;
      let release = () => {};
      server.holdRuns = new Promise<void>((resolve) => {
        release = resolve;
      });
      await tick();
      q<HTMLButtonElement>(el, "[part~='routine-delete']").click();
      q<HTMLButtonElement>(el, "[part~='routine-delete-agree']").click();
      await flush();
      expect(shadow(el).querySelectorAll(".routine-row")).toHaveLength(0);
      release();
      await flush();
      await tick();
      expect(asked("1")).toBe(3);
    });
  });

  describe("Make this a routine from a skill", () => {
    it("names it by the skill's title, or the command in words, and keeps the command as the prompt", async () => {
      const skills = JSON.stringify([{ name: "weekly_recap", title: "The weekly recap" }]);
      const known = mount({ "data-routines-url": ROUTINES_URL, "data-skills": skills });
      await flush();
      await known.sendMessage("/weekly_recap");
      await flush();
      known.makeRoutine();
      await flush();
      expect(q<HTMLInputElement>(known, "#routine-field-name").value).toBe("The weekly recap");
      expect(q<HTMLTextAreaElement>(known, "#routine-field-prompt").value).toBe("/weekly_recap");
      known.remove();
      sessionStorage.clear();

      const unknown = mount();
      await flush();
      await unknown.sendMessage("/weekly-recap");
      await flush();
      unknown.makeRoutine();
      await flush();
      expect(q<HTMLInputElement>(unknown, "#routine-field-name").value).toBe("Weekly recap");
      expect(q<HTMLTextAreaElement>(unknown, "#routine-field-prompt").value).toBe("/weekly-recap");
    });
  });
});
