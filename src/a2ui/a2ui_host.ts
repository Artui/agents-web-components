import type { AgUiChat } from "../core/ag_ui_chat.js";

/**
 * What `registerA2ui` needs of the chat element: an `<ag-ui-chat>` has all of it.
 * Without `getCapabilities` the catalog is not compared with the server's cap.
 */
export type A2uiHost = Pick<AgUiChat, "registerActivityRenderer" | "registerContext" | "run"> &
  Partial<Pick<AgUiChat, "getCapabilities">>;
