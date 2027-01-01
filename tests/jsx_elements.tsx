// Type-checked by `pnpm type-check` and never run: each element in TSX with an attribute and an
// event, and the values the ./jsx entry refuses. An unused @ts-expect-error fails the check.
import type { ReactElement } from "react";
import type { AgUiChat, OpenEditorDetail } from "../src/chat.js";
import type {} from "../src/jsx.js";

/** Whether two types are the same one, so that an `any` passes for nothing. */
type Same<A, B> =
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;

export const elements: readonly ReactElement[] = [
  <ag-ui-chat
    key="chat"
    endpoint="/agent/"
    placement="sidebar"
    collapsed
    data-autofocus
    data-threads-cache="false"
    data-poll-interval={10}
    data-thread-status={undefined}
    className="assistant"
    ref={(chat) => {
      const same: Same<typeof chat, AgUiChat | null> = true;
      return same ? undefined : undefined;
    }}
    onag-ui-submit={(event) => event.detail.content.trim()}
    onag-ui-open-editor={(event) => {
      const detail: Same<typeof event.detail, OpenEditorDetail> = true;
      const element: AgUiChat = event.currentTarget;
      return detail ? element.openRoutines() : undefined;
    }}
  />,
  <ag-ui-agents
    key="agents"
    data-agents-url="/agents/"
    credentials="include"
    data-inbox-transport="stream"
    onag-ui-agent-change={(event) => event.detail.agent}
  >
    <ag-ui-chat />
  </ag-ui-agents>,
  <ag-ui-threads
    key="threads"
    for="chat"
    variant="pills"
    onag-ui-threads-select={(event) => event.detail.threadId.trim()}
  />,
  <ag-ui-inbox
    key="inbox"
    variant="badge"
    data-row-detail
    onag-ui-inbox-select={(event) => event.detail.agentId.trim()}
  />,
  <ag-ui-routines
    key="routines"
    data-routines-url="/routines/"
    credentials="include"
    onag-ui-routines-change={(event) => event.detail.change}
  />,
  <ag-ui-skills
    key="skills"
    data-skill-editor-url="/skills/editor/"
    credentials="include"
    onag-ui-skill-draft={(event) => event.preventDefault()}
  />,
  <ag-ui-connectors
    key="connectors"
    data-connectors-url="/connectors/"
    credentials="include"
    onClick={() => undefined}
  />,
  <ag-ui-answer
    key="answer"
    src="/answers/"
    version={3}
    open={false}
    onag-ui-answer-done={(event) => event.detail.threadId}
  />,
  <ag-ui-widget
    key="widget"
    widget-id="w1"
    chat-about="data"
    refresh-seconds={60}
    onag-ui-widget-pinned={(event) => event.detail.pinned}
  />,
  <ag-ui-widgets
    key="widgets"
    pinned={false}
    data-print-button="false"
    onag-ui-widget-deleted={(event) => event.detail.id}
    onag-ui-widgets-loaded={(event) => event.detail.count}
  />,
];

export const refused: readonly ReactElement[] = [
  // @ts-expect-error no such placement
  <ag-ui-chat key="1" placement="left" />,
  // @ts-expect-error "false" is a string here: a server render drops the boolean, which turns it on
  <ag-ui-chat key="2" data-threads-cache={false} />,
  // @ts-expect-error React writes false as "false", and the attribute is read by its presence
  <ag-ui-chat key="3" data-autofocus={false} />,
  // @ts-expect-error once the element is defined, React sets the property, where "" is false
  <ag-ui-chat key="4" collapsed="" />,
  // @ts-expect-error a selector is not what the property of the same name takes
  <ag-ui-chat key="5" anchor="#launcher" />,
  // @ts-expect-error a handler gets the event's own detail
  <ag-ui-chat key="6" onag-ui-submit={(event: CustomEvent<number>) => event.detail} />,
  // @ts-expect-error a property is set through a ref
  <ag-ui-chat key="7" routeMap={[]} />,
  // @ts-expect-error not a transport
  <ag-ui-agents key="8" data-inbox-transport="push" />,
  // @ts-expect-error not a credentials mode
  <ag-ui-agents key="9" credentials="always" />,
  // @ts-expect-error not a variant of the list
  <ag-ui-threads key="10" variant="badge" />,
  // @ts-expect-error not a variant of the inbox
  <ag-ui-inbox key="11" variant="pills" />,
  // @ts-expect-error not a number
  <ag-ui-routines key="12" data-routine-minute-step="five" />,
  // @ts-expect-error an id, not an element
  <ag-ui-skills key="13" for={document.body} />,
  // @ts-expect-error a URL
  <ag-ui-connectors key="14" data-connectors-url={1} />,
  // @ts-expect-error once the element is defined, React sets the property
  <ag-ui-answer key="15" open="false" />,
  // @ts-expect-error not a part of a widget
  <ag-ui-widget key="16" chat-about="title" />,
  // @ts-expect-error read by its presence
  <ag-ui-widgets key="17" pinned="false" />,
];

// The tag map, from the class of each element.
const chat = document.querySelector("ag-ui-chat");
export const mapped: Same<typeof chat, AgUiChat | null> = true;
