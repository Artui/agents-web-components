import { beforeEach, describe, expect, it, vi } from "vitest";
import type { EditorSkill } from "../src/skills/editor_skill.js";
import type {
  SkillEditorClient,
  SkillEditorList,
  SkillEditorResult,
} from "../src/skills/skill_editor_client.js";
import { PanelView } from "../src/ui/shell/panel_view.js";
import { SkillEditor } from "../src/ui/skill_editor/skill_editor.js";
import {
  type SkillEditorStrings,
  DEFAULT_SKILL_EDITOR_STRINGS as STRINGS,
} from "../src/ui/skill_editor/skill_editor_strings.js";
import recorded from "./fixtures/skill_editor.json";

/** What of a move the browser test cannot order: answers that land late, and hosts' own words. */

const { answers } = recorded;
const LIST = answers.placingList.body as SkillEditorList;
const [MINE, OURS] = LIST.skills as [EditorSkill, EditorSkill];
const MOVED = { ok: true, value: answers.moveShared.body as EditorSkill } as const;
const REFUSED = {
  ok: false,
  status: 403,
  message: answers.moveForbidden.body.error,
  field: null,
} as const;

interface Pending<T> {
  readonly promise: Promise<T>;
  readonly resolve: (value: T) => void;
}

function pending<T>(): Pending<T> {
  let resolve: (value: T) => void = () => {};
  const promise = new Promise<T>((settled) => {
    resolve = settled;
  });
  return { promise, resolve };
}

function listed(skills: readonly EditorSkill[]): SkillEditorResult<SkillEditorList> {
  return { ok: true, value: { ...LIST, skills } };
}

async function flush(): Promise<void> {
  for (let i = 0; i < 10; i += 1) {
    await Promise.resolve();
  }
}

let strings: SkillEditorStrings = STRINGS;

async function open(skills: readonly EditorSkill[] = LIST.skills) {
  const view = new PanelView(
    () => "Back",
    () => editor.back(),
  );
  document.body.replaceChildren(view.element);
  const host = {
    view,
    strings: () => ({ ...strings, tryAgain: "Try again" }),
    onDraft: null,
    onChanged: vi.fn(),
    onClose: vi.fn(),
  };
  const editor = new SkillEditor(host);
  const move = pending<SkillEditorResult<EditorSkill>>();
  const stub = {
    list: vi.fn(async () => listed(skills)),
    item: (id: string) => `/s/${id}/`,
    create: vi.fn(async (_draft: unknown) => MOVED),
    move: vi.fn((_id: string, _scope: string) => move.promise),
  };
  const client = stub as unknown as SkillEditorClient;
  editor.open(client);
  await flush();
  const all = (selector: string) => [...view.element.querySelectorAll<HTMLElement>(selector)];
  const part = (name: string) => all(`[part~='${name}']`)[0] as HTMLElement;
  return {
    editor,
    host,
    stub,
    client,
    move,
    all,
    part,
    edit: (at: number) => all(".skill-row-open")[at]?.click(),
    /** Agree to move the skill on the form. */
    agree: () => {
      part("skill-share").click();
      part("skill-share-agree").click();
    },
    title: () => part("panel-view-title").textContent,
    status: () => part("panel-view-status").textContent,
    names: () => all(".skill-row-name").map((name) => name.textContent),
  };
}

beforeEach(() => {
  strings = STRINGS;
});

describe("a move of a skill that lands late", () => {
  it("is dropped after a reset, with its refusal", async () => {
    for (const answer of [MOVED, REFUSED]) {
      const at = await open();
      at.edit(0);
      at.agree();
      at.editor.reset();
      at.move.resolve(answer);
      await flush();
      expect(at.host.onChanged).not.toHaveBeenCalled();
      expect(at.stub.list).toHaveBeenCalledOnce();
      expect(at.status()).toBe("");
      expect(at.all(".skill-field-error").every((line) => line.hidden)).toBe(true);
    }
  });

  it("is dropped once the editor is open for another person", async () => {
    const at = await open();
    at.edit(0);
    at.agree();
    const next = { list: vi.fn(async () => listed([OURS])) };
    at.editor.reset(true);
    at.editor.open({ ...next, item: at.stub.item } as unknown as SkillEditorClient);
    at.move.resolve(MOVED);
    await flush();
    expect(at.stub.list).toHaveBeenCalledOnce();
    expect(at.host.onChanged).not.toHaveBeenCalled();
    expect(at.names()).toEqual(["/team-handbook"]);
  });

  it("says nothing where the reset came while the list was read again", async () => {
    const at = await open();
    at.edit(0);
    at.agree();
    const again = pending<SkillEditorResult<SkillEditorList>>();
    at.stub.list.mockReturnValueOnce(again.promise);
    at.move.resolve(MOVED);
    await flush();
    expect(at.host.onChanged).toHaveBeenCalledOnce();
    at.editor.reset();
    again.resolve(listed([]));
    await flush();
    expect(at.status()).toBe("");
    expect(at.title()).toBe("Edit skill");
  });

  it("lands though a run saved a skill meanwhile, which reads the list too", async () => {
    const at = await open();
    at.edit(0);
    at.agree();
    at.editor.back();
    at.editor.refresh();
    at.stub.list.mockResolvedValue(listed([OURS]));
    at.move.resolve(MOVED);
    await flush();
    expect(at.names()).toEqual(["/team-handbook"]);
    expect(at.status()).toBe("/weekly-report is shared");
  });

  it("leaves another skill's form on screen, and the list behind it is the new one", async () => {
    const at = await open();
    at.edit(0);
    at.agree();
    at.editor.back();
    at.edit(1);
    at.stub.list.mockResolvedValue(listed([OURS]));
    at.move.resolve(MOVED);
    await flush();
    expect(at.title()).toBe("Edit skill");
    expect((at.all("#skill-field-name")[0] as HTMLInputElement).value).toBe("team-handbook");
    at.editor.back();
    expect(at.names()).toEqual(["/team-handbook"]);
  });

  it("says a refusal in the status line once its form is gone", async () => {
    const at = await open();
    at.edit(0);
    at.agree();
    at.editor.back();
    at.move.resolve(REFUSED);
    await flush();
    expect(at.status()).toBe(`/weekly-report: ${REFUSED.message}`);
    expect(at.host.onChanged).not.toHaveBeenCalled();
  });
});

describe("the newest read of the list", () => {
  it("is the one drawn, whichever lands last", async () => {
    const at = await open();
    at.edit(0);
    at.agree();
    const [first, second] = [
      pending<SkillEditorResult<SkillEditorList>>(),
      pending<SkillEditorResult<SkillEditorList>>(),
    ];
    at.stub.list.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    at.move.resolve(MOVED);
    await flush();
    at.editor.back();
    at.edit(1);
    at.agree();
    await flush();
    second.resolve(listed([OURS]));
    first.resolve(listed([MINE, OURS]));
    await flush();
    expect(at.names()).toEqual(["/team-handbook"]);
  });

  it("leaves the form of the later move, where the earlier one lands after it", async () => {
    const at = await open();
    at.edit(0);
    at.agree();
    at.editor.back();
    at.edit(1);
    const later = pending<SkillEditorResult<EditorSkill>>();
    at.stub.move.mockReturnValueOnce(later.promise);
    at.agree();
    const [first, second] = [
      pending<SkillEditorResult<SkillEditorList>>(),
      pending<SkillEditorResult<SkillEditorList>>(),
    ];
    at.stub.list.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    later.resolve(MOVED);
    await flush();
    at.move.resolve(MOVED);
    await flush();
    first.resolve(listed([OURS]));
    second.resolve(listed([OURS]));
    await flush();
    expect(at.title()).toBe(STRINGS.skills);
    expect(at.all("[inert]")).toEqual([]);
    expect(at.names()).toEqual(["/team-handbook"]);
  });

  it("leaves the form of another skill opened after the move landed", async () => {
    const at = await open();
    at.edit(0);
    at.agree();
    const read = pending<SkillEditorResult<SkillEditorList>>();
    at.stub.list.mockReturnValueOnce(read.promise);
    at.move.resolve(MOVED);
    await flush();
    at.editor.back();
    at.edit(1);
    read.resolve(listed([OURS]));
    await flush();
    expect(at.title()).toBe(STRINGS.editSkillTitle);
  });
});

describe("the form while a move is on its way", () => {
  it("takes no change, which the answer would lose, and takes them again on a refusal", async () => {
    const at = await open();
    at.edit(0);
    at.agree();
    const held = () => at.all("[inert]").length;
    // Three fields and two switches.
    expect(held()).toBe(5);
    expect(at.part("skill-share-question").closest("[inert]")).toBeNull();
    at.move.resolve(REFUSED);
    await flush();
    expect(held()).toBe(0);
    expect(at.all(".skill-field-error").filter((line) => !line.hidden)).toHaveLength(1);
  });

  it("takes the last refusal's words away when it is sent again", async () => {
    const at = await open();
    at.edit(0);
    at.stub.move.mockResolvedValueOnce(REFUSED);
    at.agree();
    await flush();
    at.agree();
    expect(at.all("[role='alert']").every((line) => line.hidden)).toBe(true);
  });

  it("shows the list as unavailable when it cannot be read again, and says what was done", async () => {
    const at = await open();
    at.edit(0);
    at.agree();
    at.stub.list.mockResolvedValueOnce({ ...REFUSED, message: null } as never);
    at.move.resolve(MOVED);
    await flush();
    expect(at.part("skill-unavailable").textContent).toBe(STRINGS.skillsUnavailable);
    expect(at.status()).toBe("/weekly-report is shared");
    expect(at.editor.atRoot).toBe(true);
  });
});

describe("the question before a move", () => {
  it("warns that the agent may load a shared skill on its own, where its flag is set", async () => {
    const at = await open([{ ...MINE, modelInvocable: true }]);
    at.edit(0);
    expect(at.part("skill-share-agent").textContent).toBe(STRINGS.skillShareAgent);
    expect(at.part("skill-share-question").getAttribute("aria-describedby")).toBe(
      "skill-share-who skill-share-check skill-share-agent",
    );
  });

  it("closes on Escape and on Cancel, back to its button, and not once it was answered", async () => {
    const at = await open();
    at.edit(0);
    const question = at.part("skill-share-question");
    const pressEscape = () =>
      question.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    const others = new KeyboardEvent("keydown", { key: "Tab", bubbles: true });

    at.part("skill-share").click();
    question.dispatchEvent(others);
    expect(question.hidden).toBe(false);
    pressEscape();
    expect([question.hidden, at.title()]).toEqual([true, "Edit skill"]);
    expect(document.activeElement).toBe(at.part("skill-share"));
    at.part("skill-share").click();
    at.part("skill-share-cancel").click();
    expect(question.hidden).toBe(true);
    expect(at.stub.move).not.toHaveBeenCalled();

    at.agree();
    pressEscape();
    expect([question.hidden, at.title()]).toEqual([false, "Edit skill"]);
  });
});

describe("the words of a move", () => {
  it.each([
    [0, "skillShareFailed"],
    [1, "skillUnshareFailed"],
  ] as const)("are its own where the server gave none (row %i)", async (row, key) => {
    const at = await open();
    at.edit(row);
    at.agree();
    at.move.resolve({ ...REFUSED, message: null });
    await flush();
    const error = at.all(".skill-field-error").find((line) => !line.hidden);
    expect(error?.textContent).toBe(STRINGS[key]);
  });
});

describe("a scope the component has no move for", () => {
  it.each([
    ["its own value is the host's", { scope: "team", scopes: ["personal", "shared"] }, "Team"],
    ["it may only go to a host's own", { scopes: ["team"] }, "Personal"],
  ])("shows the scope alone where %s", async (_, over, label) => {
    strings = { ...STRINGS, "skillScope:team": "Team" };
    const at = await open([{ ...MINE, ...over }]);
    at.edit(0);
    expect(at.all(".skill-form [part~='skill-scope']").map((badge) => badge.textContent)).toEqual([
      label,
    ]);
    expect(at.all("[part~='skill-share']")).toEqual([]);
  });
});

describe("the choice of scope on a new skill", () => {
  const scopes = ["shared", "team"];

  it("offers a host's own scope by the host's word", async () => {
    strings = { ...STRINGS, "skillScope:team": "Team" };
    const at = await open();
    at.stub.list.mockResolvedValueOnce({ ok: true, value: { skills: [], createScopes: scopes } });
    at.editor.refresh();
    await flush();
    at.part("new-skill-button").click();
    expect(at.all("[part~='skill-create-scope']").map((each) => each.textContent)).toEqual([
      "Company",
      "Team",
    ]);
    at.part("skill-save").click();
    expect(at.stub.create.mock.calls[0]?.[0]).toMatchObject({ scope: "shared" });
  });

  it("leaves it to the server where a scope has no word", async () => {
    const at = await open();
    at.stub.list.mockResolvedValueOnce({ ok: true, value: { skills: [], createScopes: scopes } });
    at.editor.refresh();
    await flush();
    at.part("new-skill-button").click();
    expect(at.all("input[type='radio']")).toEqual([]);
    at.part("skill-save").click();
    expect(at.stub.create.mock.calls[0]?.[0]).not.toHaveProperty("scope");
  });
});

describe("a list read again for a skill that a run saved", () => {
  it("does not take the place of a form opened meanwhile, and is there on the way back", async () => {
    const at = await open();
    const again = pending<SkillEditorResult<SkillEditorList>>();
    at.stub.list.mockReturnValueOnce(again.promise);
    at.editor.refresh();
    at.edit(0);
    again.resolve(listed([OURS]));
    await flush();
    expect(at.title()).toBe("Edit skill");
    at.editor.back();
    expect(at.names()).toEqual(["/team-handbook"]);
  });
});
