// The ./jsx entry: types alone, for a React 19 host that renders the elements in JSX. Apart from the
// others because it needs @types/react, and because a host that declares the tags itself must not
// get them twice.

import type { AgUiAgents } from "./agents/ag_ui_agents.js";
import type { AgUiAnswer } from "./answer/ag_ui_answer.js";
import type { AgUiConnectors } from "./connectors/ag_ui_connectors.js";
import type { AgUiChat } from "./core/ag_ui_chat.js";
import type { AgUiInbox } from "./inbox/ag_ui_inbox.js";
import type { ChatAttributes, ChatEvents } from "./jsx/chat_props.js";
import type {
  AnswerAttributes,
  AnswerEvents,
  WidgetAttributes,
  WidgetEvents,
  WidgetsAttributes,
  WidgetsEvents,
} from "./jsx/content_props.js";
import type {
  AgentsAttributes,
  AgentsEvents,
  InboxAttributes,
  InboxEvents,
  ThreadsAttributes,
  ThreadsEvents,
} from "./jsx/conversation_props.js";
import type {
  ConnectorsAttributes,
  NamedAgentsAttributes,
  NamedAgentsEvents,
  RoutinesAttributes,
  RoutinesEvents,
  SkillsAttributes,
  SkillsEvents,
} from "./jsx/editor_props.js";
import type { ElementProps } from "./jsx/element_props.js";
import type { AgUiNamedAgents } from "./named_agents/ag_ui_named_agents.js";
import type { AgUiRoutines } from "./routines/ag_ui_routines.js";
import type { AgUiSkills } from "./skills/ag_ui_skills.js";
import type { AgUiThreads } from "./threads/ag_ui_threads.js";
import type { AgUiWidget } from "./widget/ag_ui_widget.js";
import type { AgUiWidgets } from "./widget/ag_ui_widgets.js";

declare module "react" {
  namespace JSX {
    interface IntrinsicElements {
      "ag-ui-agents": ElementProps<AgUiAgents, AgentsAttributes, AgentsEvents>;
      "ag-ui-answer": ElementProps<AgUiAnswer, AnswerAttributes, AnswerEvents>;
      "ag-ui-chat": ElementProps<AgUiChat, ChatAttributes, ChatEvents>;
      "ag-ui-connectors": ElementProps<AgUiConnectors, ConnectorsAttributes, object>;
      "ag-ui-inbox": ElementProps<AgUiInbox, InboxAttributes, InboxEvents>;
      "ag-ui-named-agents": ElementProps<AgUiNamedAgents, NamedAgentsAttributes, NamedAgentsEvents>;
      "ag-ui-routines": ElementProps<AgUiRoutines, RoutinesAttributes, RoutinesEvents>;
      "ag-ui-skills": ElementProps<AgUiSkills, SkillsAttributes, SkillsEvents>;
      "ag-ui-threads": ElementProps<AgUiThreads, ThreadsAttributes, ThreadsEvents>;
      "ag-ui-widget": ElementProps<AgUiWidget, WidgetAttributes, WidgetEvents>;
      "ag-ui-widgets": ElementProps<AgUiWidgets, WidgetsAttributes, WidgetsEvents>;
    }
  }
}
