import { describe, expect, it } from "vitest";
import { actionRequest } from "../src/a2ui/action_request.js";
import type { UserAction } from "../src/a2ui/core/user_action.js";
import { surfaceActionOf } from "../src/core/surface_action_turn.js";
import fixture from "./fixtures/a2ui_server.json" with { type: "json" };

const ID = `a2ui-action-user-${"0a".repeat(32)}`;
const NAME = `a2ui_action_context_${"aB-_".repeat(10)}xyz`;
const BLOCK = 'A2UI user action:\n{"name":"go","surfaceId":"s","sourceComponentId":"b"}';
const ACTION = { name: "go", surfaceId: "s", sourceComponentId: "b", userMessage: "" };

describe("surfaceActionOf", () => {
  it.each(fixture.actions)("reads the turn django-ag-ui stores ($runId)", (recorded) => {
    expect(surfaceActionOf(recorded)).toEqual({
      name: recorded.userAction.name,
      surfaceId: recorded.userAction.surfaceId,
      sourceComponentId: recorded.userAction.sourceComponentId,
      userMessage: (recorded.userAction as { userMessage?: string }).userMessage ?? "",
    });
  });

  it("reads back a message that holds a block of its own", () => {
    const action: UserAction = {
      name: "go",
      surfaceId: "s",
      sourceComponentId: "b",
      timestamp: "",
      userMessage: `Say\n\n${BLOCK}`,
      context: { note: BLOCK },
    };
    const { message } = actionRequest(action, "run-1");
    expect(surfaceActionOf(message ?? {})?.userMessage).toBe(action.userMessage);
  });

  it("tells the turn by its id or by its name alone, as the server does", () => {
    expect(surfaceActionOf({ id: ID, content: BLOCK })).toEqual(ACTION);
    expect(surfaceActionOf({ id: "other", name: NAME, content: BLOCK })).toEqual(ACTION);
  });

  it.each([
    ["neither", { id: "u1", content: BLOCK }],
    ["an id that only starts like one", { id: `${ID}0`, content: BLOCK }],
    ["a name that only starts like one", { name: `${NAME}0`, content: BLOCK }],
    ["no text", { id: ID }],
    ["no block", { id: ID, content: "go" }],
    ["a block cut short", { id: ID, content: BLOCK.slice(0, -1) }],
    ["text after the block", { id: ID, content: `${BLOCK} and more` }],
    ["no name in the action", { id: ID, content: "A2UI user action:\n{}" }],
    ["JSON that is no object", { id: ID, content: "A2UI user action:\nnull" }],
    ["a lead the action does not hold", { id: ID, content: `Hello\n\n${BLOCK}` }],
  ])("takes a turn with %s for a person's own", (_, message) => {
    expect(surfaceActionOf(message)).toBeNull();
  });
});
