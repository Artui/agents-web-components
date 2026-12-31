/** The start of the block an action's turn ends with, ahead of the action as JSON. */
export const ACTION_BLOCK = "A2UI user action:\n";
/** The start of an action turn's id, ahead of the hex SHA-256 of its run's id. */
export const ACTION_TURN_ID = "a2ui-action-user-";

const TURN_ID = new RegExp(`^${ACTION_TURN_ID}[0-9a-f]{64}$`);
const TURN_NAME = /^a2ui_action_context_[\w-]{43}$/;

/** What the turn of an action on an A2UI surface says of it. */
export interface SurfaceAction {
  readonly name: string;
  readonly surfaceId: string;
  readonly sourceComponentId: string;
  readonly userMessage: string;
}

/**
 * The action a user turn was built from, or `null` for any other turn.
 *
 * Told by the id or the name `actionRequest` and django-ag-ui's
 * `with_a2ui_action` give such a turn, as the server tells it, and then by the
 * whole of its text. A person's own message has neither, so one that reads the
 * same is theirs.
 */
export function surfaceActionOf(message: {
  readonly id?: unknown;
  readonly name?: unknown;
  readonly content?: unknown;
}): SurfaceAction | null {
  const { id, name, content } = message;
  if (!TURN_ID.test(String(id)) && !TURN_NAME.test(String(name))) {
    return null;
  }
  const text = String(content);
  // The JSON is compact and escapes its newlines, so the last one opens the block.
  const at = text.lastIndexOf(ACTION_BLOCK);
  const action = at === -1 ? null : parsed(text.slice(at + ACTION_BLOCK.length));
  if (typeof action?.["name"] !== "string") {
    return null;
  }
  const said = action["userMessage"];
  const userMessage = typeof said === "string" ? said : "";
  if (text.slice(0, at) !== (userMessage === "" ? "" : `${userMessage}\n\n`)) {
    return null;
  }
  return {
    name: action["name"],
    surfaceId: String(action["surfaceId"]),
    sourceComponentId: String(action["sourceComponentId"]),
    userMessage,
  };
}

function parsed(json: string): Readonly<Record<string, unknown>> | null {
  try {
    return JSON.parse(json);
  } catch {
    return null;
  }
}
