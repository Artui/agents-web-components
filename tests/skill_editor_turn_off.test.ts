import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EditorsServer } from "./helpers/editors_server.js";
import { type MountedEditor, mountEditor, settleEditor } from "./helpers/mount_editor.js";

const UNSAVED = "Save your changes first. This applies to the skill as it is saved.";

let server: EditorsServer;

beforeEach(() => {
  document.body.replaceChildren();
  server = new EditorsServer();
  server.install();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

async function open(share: boolean, strings?: object): Promise<MountedEditor> {
  if (!share) {
    const [first, second] = server.lists["/s/"] ?? [];
    server.lists["/s/"] = [{ ...first, scopes: undefined }, { ...second }];
  }
  const at = mountEditor("skills");
  if (strings !== undefined) {
    at.el.strings = strings;
  }
  await settleEditor();
  at.inRow("1", "skill-row-button").click();
  return at;
}

function type(at: MountedEditor, value: string): void {
  const field = at.part<HTMLTextAreaElement>("skill-body-input");
  field.value = value;
  field.dispatchEvent(new Event("input", { bubbles: true }));
}

/** The line a button says it is described by, when it is shown. */
function description(at: MountedEditor, button: HTMLElement): string | null {
  const id = button.getAttribute("aria-describedby");
  const line =
    id === null ? null : (at.el.shadowRoot as ShadowRoot).querySelector<HTMLElement>(`#${id}`);
  return line === null || line.hidden ? null : line.textContent;
}

describe.each([
  ["beside Share", true],
  ["where the server offers no move", false],
])("Turn off %s", (_, share) => {
  it("is off while the form holds unsaved edits, and says why once", async () => {
    const at = await open(share);
    const turnOff = at.part<HTMLButtonElement>("skill-turn-off");
    const saved = at.part<HTMLTextAreaElement>("skill-body-input").value;
    const shown = () =>
      at
        .parts("skill-share-unsaved")
        .filter((line) => !line.hidden && line.textContent === UNSAVED);
    expect(turnOff.disabled).toBe(false);
    expect(shown()).toHaveLength(0);

    type(at, "typed");
    expect(turnOff.disabled).toBe(true);
    expect(description(at, turnOff)).toBe(UNSAVED);
    expect(shown()).toHaveLength(1);
    // Share's line stays in the form; without Share it is beside the button that is off.
    expect(shown()[0]?.closest("form") !== null).toBe(share);
    turnOff.click();
    await settleEditor();
    expect(server.seen.filter((one) => one.startsWith("PATCH"))).toEqual([]);

    type(at, saved);
    expect(turnOff.disabled).toBe(false);
    expect(turnOff.hasAttribute("aria-describedby")).toBe(false);
    expect(shown()).toHaveLength(0);
  });
});

describe("the form while Turn off is on its way", () => {
  async function pressed(): Promise<MountedEditor> {
    const at = await open(true);
    server.held.set("PATCH", []);
    at.part("skill-turn-off").click();
    return at;
  }

  async function answered(): Promise<void> {
    server.release("PATCH");
    await settleEditor();
  }

  it("takes no typing", async () => {
    const at = await pressed();
    expect(at.part("skill-body-input").closest("[inert]")).not.toBeNull();
    await answered();
  });

  it("comes back with its text after a refusal", async () => {
    server.refuse.set("PATCH", 403);
    const at = await pressed();
    const field = at.part<HTMLTextAreaElement>("skill-body-input");
    const saved = field.value;
    await answered();
    expect(at.part("skill-body-input")).toBe(field);
    expect(field.closest("[inert]")).toBeNull();
    expect(field.value).toBe(saved);
    expect(at.part("skill-form-error").textContent).toBe("No.");
  });
});

describe("the form while more than one write is out", () => {
  async function opened(): Promise<MountedEditor> {
    const at = await open(true);
    server.held.set("PATCH", []);
    return at;
  }

  function turnOff(at: MountedEditor): void {
    at.part("skill-turn-off").click();
  }

  function share(at: MountedEditor): void {
    at.part("skill-share").click();
    at.part("skill-share-agree").click();
  }

  /** Send a write that the server refuses, or with `status` 0 never answers. */
  async function refused(send: () => void, status = 403): Promise<void> {
    server.refuse.set("PATCH", status);
    send();
    await settleEditor();
    server.refuse.delete("PATCH");
  }

  /** Answer one of the writes still out, counted in the order they were sent. */
  async function answer(index = 0): Promise<void> {
    server.held.get("PATCH")?.splice(index, 1)[0]?.();
    await settleEditor();
  }

  function held(at: MountedEditor): boolean {
    return at.part("skill-body-input").closest("[inert]") !== null;
  }

  it("stays held when Share is refused with Turn off out", async () => {
    const at = await opened();
    turnOff(at);
    await refused(() => share(at));
    await answer(1);
    expect(at.part("skill-share-question").hidden).toBe(true);
    expect(held(at)).toBe(true);
    await answer();
    expect(at.title()).toBe("Skills");
  });

  it("stays held when Turn off is refused with Share out", async () => {
    const at = await opened();
    share(at);
    await refused(() => turnOff(at));
    await answer(1);
    expect(at.part("skill-form-error").textContent).toBe("No.");
    expect(held(at)).toBe(true);
    await answer();
    expect(at.title()).toBe("Skills");
  });

  it("stays held when the first of two presses of Turn off is refused", async () => {
    const at = await opened();
    await refused(() => turnOff(at));
    turnOff(at);
    await answer();
    expect(at.part("skill-form-error").textContent).toBe("No.");
    expect(held(at)).toBe(true);
    await answer();
    expect(at.title()).toBe("Skills");
  });

  it.each([
    ["refused", 403],
    ["never answered", 0],
  ])("comes free once the last of two writes is %s", async (_, status) => {
    const at = await opened();
    await refused(() => turnOff(at), status);
    await refused(() => share(at), status);
    await answer();
    expect(held(at)).toBe(true);
    await answer();
    expect(held(at)).toBe(false);
  });

  it("is not held when the skill is opened again after a close", async () => {
    const at = await opened();
    turnOff(at);
    at.el.reload();
    await settleEditor();
    at.inRow("1", "skill-row-button").click();
    expect(held(at)).toBe(false);
    await answer();
    expect(held(at)).toBe(false);
  });
});

it("says it in the host's words", async () => {
  const at = await open(false, { skillMoveUnsaved: "Save first." });
  type(at, "typed");
  expect(description(at, at.part("skill-turn-off"))).toBe("Save first.");
});
