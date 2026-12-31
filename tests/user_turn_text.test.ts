import { describe, expect, it } from "vitest";
import { derivePreview } from "../src/core/derive_preview.js";
import { threadTitleFrom } from "../src/core/thread_title_from.js";
import { userTurnText } from "../src/core/user_turn_text.js";

const id = `a2ui-action-user-${"0a".repeat(32)}`;

function turn(userMessage?: string) {
  const action = { name: "submit_release", surfaceId: "s", sourceComponentId: "go", userMessage };
  const lead = userMessage === undefined ? "" : `${userMessage}\n\n`;
  const content = `${lead}A2UI user action:\n${JSON.stringify(action)}`;
  return { id, role: "user" as const, content };
}

/** A transcript whose surface `s` holds `html`. */
function transcript(html: string, surface = "s"): HTMLElement {
  const root = document.createElement("div");
  root.innerHTML = `<div data-a2ui-surface="${surface}">${html}</div>`;
  return root;
}

const BUTTON = (label: string, id = "go") =>
  `<div data-a2ui-id="${id}"><button data-a2ui-control>${label}</button></div>`;

describe("userTurnText", () => {
  it("is what a person typed, as they typed it, and nothing for a turn with no text", () => {
    expect(userTurnText({ id: "u1", content: " A2UI user action:\n{} " })).toBe(
      " A2UI user action:\n{} ",
    );
    expect(userTurnText({ id: "u1", content: [{ type: "text", text: "Hi" }] })).toBe("");
  });

  it("is an action's message before its label, unless that is blank", () => {
    expect(userTurnText(turn("Submit v9"), transcript(BUTTON("Send")))).toBe("Submit v9");
    expect(userTurnText(turn("  "), transcript(BUTTON("Send")))).toBe("Send");
  });

  it("reads the label as it is named and drawn", () => {
    expect(userTurnText(turn(), transcript(BUTTON("<p>Send\n  it</p>")))).toBe("Send it");
    const named =
      '<div data-a2ui-id="go"><button data-a2ui-control aria-label="Send v9">S</button></div>';
    expect(userTurnText(turn(), transcript(named))).toBe("Send v9");
    const itself = '<button data-a2ui-id="go" data-a2ui-control>Send all</button>';
    expect(userTurnText(turn(), transcript(itself))).toBe("Send all");
  });

  it.each([
    ["no transcript", undefined],
    ["the button gone", transcript(BUTTON("Send", "other"))],
    ["only another surface's button", transcript(BUTTON("Send"), "t")],
    ["a control of no component", transcript("<button data-a2ui-control>Send</button>")],
    ["a component with no control", transcript('<div data-a2ui-id="go">Gauge</div>')],
    [
      "a container of another button",
      transcript(`<div data-a2ui-id="go">${BUTTON("x", "in")}</div>`),
    ],
    ["one button per item, each with its own label", transcript(BUTTON("Paris") + BUTTON("Rome"))],
  ])("is the action's name in words with %s", (_, drawn) => {
    expect(userTurnText(turn(), drawn)).toBe("Submit release");
  });

  it("reads the one label the items of a list share", () => {
    expect(userTurnText(turn(), transcript(BUTTON("Pick") + BUTTON("Pick")))).toBe("Pick");
  });

  it("finds a surface whose id needs escaping", () => {
    const action = { name: "n", surfaceId: 'a"] b', sourceComponentId: "go" };
    const drawn = transcript(BUTTON("Send"));
    (drawn.firstElementChild as HTMLElement).dataset["a2uiSurface"] = action.surfaceId;
    const content = `A2UI user action:\n${JSON.stringify(action)}`;
    expect(userTurnText({ id, content }, drawn)).toBe("Send");
  });

  it("is what a thread's title and preview say of the turn", () => {
    expect(threadTitleFrom([turn("Submit v9")])).toBe("Submit v9");
    expect(threadTitleFrom([turn()])).toBe("Submit release");
    expect(derivePreview([turn("Submit v9")])).toBe("Submit v9");
    expect(derivePreview([turn()])).toBe("Submit release");
  });
});
