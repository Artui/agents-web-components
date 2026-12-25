import type { AgUiChat } from "../core/ag_ui_chat.js";

/**
 * What `registerA2ui` needs of the chat element: an `<ag-ui-chat>` has all of it.
 * Without `getCapabilities` the catalog is not compared with the server's cap,
 * without `locale` numbers and dates read in the browser's language, and without
 * the other optional members no surface can be saved as a widget.
 */
export type A2uiHost = Pick<AgUiChat, "registerActivityRenderer" | "registerContext" | "run"> &
  Partial<
    Pick<
      AgUiChat,
      | "addEventListener"
      | "dispatchEvent"
      | "getAttribute"
      | "getCapabilities"
      | "locale"
      | "request"
      | "running"
      | "threadId"
    >
  >;
