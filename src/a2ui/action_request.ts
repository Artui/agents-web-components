import type { AgUiRunRequest } from "../core/agui_client.js";
import { ACTION_BLOCK, ACTION_TURN_ID } from "../core/surface_action_turn.js";
import type { UserAction } from "./core/user_action.js";
import { pythonJson } from "./python_json.js";
import { sha256Hex } from "./sha256_hex.js";

/**
 * The run that sends `action` to the agent under `runId`, with the user turn
 * the server builds from it.
 *
 * The turn's id and text are a WC contract that django-ag-ui's `with_a2ui_action` implements, so the bubble
 * stored now is the one the server stores: `a2ui-action-user-<sha256(runId)>`,
 * and a non-empty `userMessage` and a blank line before the action as compact
 * JSON. The bubble leaves the JSON out (`userTurnText`), which changes nothing here.
 */
export function actionRequest(action: UserAction, runId: string): AgUiRunRequest {
  const block = `${ACTION_BLOCK}${pythonJson(action)}`;
  return {
    forwardedProps: { a2uiAction: { userAction: action } },
    runId,
    message: {
      id: `${ACTION_TURN_ID}${sha256Hex(runId)}`,
      content: action.userMessage === undefined ? block : `${action.userMessage}\n\n${block}`,
    },
  };
}
