import type { ActionMessage } from "./action_message.js";
import type { MessageAction } from "./message_action.js";

/**
 * The host's own buttons for one finished answer's action row, after the
 * built-in ones; an empty list adds none.
 *
 * Pure, like a footer renderer: a restored answer is asked again on every
 * thread load, so the same message should give the same buttons. A throw adds
 * none and is logged. A click fires {@link MESSAGE_ACTION_EVENT}; the hook
 * itself attaches no handlers.
 */
export type MessageActionsProvider = (message: ActionMessage) => readonly MessageAction[];
