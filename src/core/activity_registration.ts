import type { ActivityRenderer } from "./activity_renderer.js";

/** One `activity_type` a host can draw. See {@link AgUiChat.registerActivityRenderer}. */
export interface ActivityRegistration {
  /**
   * The AG-UI `activity_type` this draws, matched exactly.
   *
   * An open string the protocol does not enumerate -- which is the whole reason
   * this is a registry rather than a branch.
   */
  readonly type: string;
  readonly render: ActivityRenderer;
  /**
   * Shown in the transcript when something already drawn under this type stops
   * being renderable. Omit for an activity whose disappearance needs no
   * explanation.
   */
  readonly removedNotice?: string;
  /**
   * Whether this renderer may draw an MCP Apps view from one of the user's
   * connectors (a `serverId` of `connector-<id>`) that the server stamped with
   * its connector (a WC contract key). `registerMcpApps` sets it only with a `sandboxProxyUrl`.
   * Unset, every such view is withheld: a third party's view never reaches a
   * renderer that did not ask for one.
   */
  readonly connectorViews?: boolean;
  /**
   * Called once with each node this registration drew when the component takes
   * it out of the transcript: replaced by a new node, removed by a `null` or
   * empty-fragment render, or cleared with the transcript (a new chat, a thread
   * switch, a restore or retry redrawing it, the element leaving the document).
   * Never for a node the renderer returned again as `context.previous`.
   *
   * The one place to undo what a renderer mounted into its node, such as a
   * framework tree (`root.unmount()`, `ReactDOM.unmountComponentAtNode`), since
   * {@link ActivityRenderer} itself stays pure. A throw is logged and ignored.
   */
  readonly dispose?: (node: Node) => void;
}
