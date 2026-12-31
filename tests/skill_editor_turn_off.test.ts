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
    turnOff.click();
    await settleEditor();
    expect(server.seen.filter((one) => one.startsWith("PATCH"))).toEqual([]);

    type(at, saved);
    expect(turnOff.disabled).toBe(false);
    expect(turnOff.hasAttribute("aria-describedby")).toBe(false);
    expect(shown()).toHaveLength(0);
  });
});

it("says it in the host's words", async () => {
  const at = await open(false, { skillMoveUnsaved: "Save first." });
  type(at, "typed");
  expect(description(at, at.part("skill-turn-off"))).toBe("Save first.");
});
