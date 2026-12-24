import { PYDANTIC_AI_ACTIVITY_TYPE } from "../constants.js";
import { renderModelFile } from "../ui/model_files/model_file.js";
import type { ChildSessionMessage } from "../ui/progress/child_session_message.js";
import { renderMcpAppNotice } from "../ui/progress/mcp_app_notice.js";
import { renderRunNotice } from "../ui/progress/run_notice.js";
import { renderEnqueuedMessages } from "../ui/transcript/enqueued_messages.js";
import type { UiStrings } from "../ui/ui_strings.js";
import type { ActivityRegistration } from "./activity_registration.js";

/**
 * The built-in renderers for the activity types pydantic-ai's own AG-UI
 * adapter sends, and the record a cleaned file leaves, so a server on it leaves nothing in `unhandledActivityTypes`
 * and that list goes on meaning "nobody here knows this name".
 *
 * Registered at construction like the other built-ins, so a host's own
 * registration for any of these names, always later, replaces it. `strings` is
 * read at draw time, so a string table set after construction still applies.
 */
export function adapterActivities(
  strings: () => UiStrings,
  allowImages: () => boolean,
  drawChild: (message: ChildSessionMessage, allowImages: boolean) => Node,
): readonly ActivityRegistration[] {
  const nothing = (): Node => document.createDocumentFragment();
  return [
    {
      type: PYDANTIC_AI_ACTIVITY_TYPE.ENQUEUED_MESSAGES,
      render: (content) =>
        renderEnqueuedMessages(
          content,
          strings().enqueuedMessages,
          strings(),
          allowImages(),
          drawChild,
        ),
    },
    {
      type: PYDANTIC_AI_ACTIVITY_TYPE.MCP_APPS,
      render: (content) => renderMcpAppNotice(content, strings().mcpAppUnsupported),
    },
    {
      type: PYDANTIC_AI_ACTIVITY_TYPE.FILE,
      render: (content) => renderModelFile(content, strings()),
    },
    {
      type: PYDANTIC_AI_ACTIVITY_TYPE.UPLOADED_FILE,
      render: () => renderRunNotice("\u{1F4CE}", strings().modelFileUploaded, "model-file"),
    },
    {
      type: PYDANTIC_AI_ACTIVITY_TYPE.STRIPPED_FILE,
      render: () => renderRunNotice("\u{1F4CE}", strings().modelFileRemoved, "model-file"),
    },
    { type: PYDANTIC_AI_ACTIVITY_TYPE.COMPACTION, render: nothing },
    { type: PYDANTIC_AI_ACTIVITY_TYPE.TOOL_AVAILABILITY_DELTA, render: nothing },
    { type: PYDANTIC_AI_ACTIVITY_TYPE.MODEL_SETTINGS_DELTA, render: nothing },
    { type: PYDANTIC_AI_ACTIVITY_TYPE.CAPABILITY_LOAD_DELTA, render: nothing },
  ];
}
