import { PYDANTIC_AI_ACTIVITY_TYPE } from "../constants.js";
import { renderMcpAppNotice } from "../ui/progress/mcp_app_notice.js";
import { renderOrWarn } from "../ui/transcript/render_or_warn.js";
import type { UiStrings } from "../ui/ui_strings.js";
import type { ActivityRegistration } from "./activity_registration.js";

/**
 * The start of the `serverId` an MCP App view from one of the user's connectors
 * names: the agent runtime gives each connector's toolset the
 * id `connector-<pk>`, and pydantic-ai puts that id on the view.
 */
const CONNECTOR_SERVER_PREFIX = "connector-";

/** What the activity registry needs from the element that owns it. */
export interface ActivityRegistryHost {
  /** The current answer group, opening one if none is open. */
  readonly ensureGroup: () => HTMLDivElement;
  /** Update the empty state and follow the foot after the transcript grew. */
  readonly afterTranscriptGrew: () => void;
  /** Append an ambient run notice to the current group. */
  readonly appendNotice: (icon: string, text: string, kind: string) => void;
  /** The element's strings, read at draw time. */
  readonly strings: () => UiStrings;
}

/**
 * The AG-UI activities this element can draw, and the blocks it drew: which
 * `activity_type`s have a renderer, which arrived with none, and the node each
 * drawn activity is on screen as.
 *
 * Owned one-to-one by an `<ag-ui-chat>`, and holding no state outside the
 * instance.
 */
export class ActivityRegistry {
  readonly #host: ActivityRegistryHost;
  /**
   * Which `activity_type`s this element can draw, by name.
   *
   * A registry rather than a branch because `activity_type` is an open string
   * the protocol does not enumerate. The two built-ins go through it like any
   * host registration, which is the test that the seam is real.
   */
  readonly #activityRenderers = new Map<string, ActivityRegistration>();
  /** Types that arrived with nobody registered to draw them. See {@link unhandledTypes}. */
  readonly #unhandledActivityTypes = new Set<string>();
  /**
   * Drawn blocks by activity message id, so an update redraws in place, each
   * with the registration that drew it, whose `dispose` it is handed to.
   */
  readonly #activityBlocks = new Map<string, DrawnBlock>();
  /** How many times the blocks were cleared: a renderer can clear them, by starting a new chat. */
  #clears = 0;
  /**
   * What a connector's MCP App view is drawn as instead, unless the type's
   * renderer takes connector views and the view carries the server's stamp: the
   * call's card stands as a plain result and this one line says the view was
   * left out.
   */
  readonly #withheldView: ActivityRegistration = {
    type: PYDANTIC_AI_ACTIVITY_TYPE.MCP_APPS,
    render: (content) => renderMcpAppNotice(content, this.#host.strings().connectorViewWithheld),
  };

  constructor(host: ActivityRegistryHost) {
    this.#host = host;
  }

  /** The registration behind `AgUiChat.registerActivityRenderer`, whose doc is the contract. */
  register(registration: ActivityRegistration): void {
    this.#activityRenderers.set(registration.type, registration);
    this.#unhandledActivityTypes.delete(registration.type);
  }

  /** Whether a renderer is registered for `activityType`. */
  has(activityType: string): boolean {
    return this.#activityRenderers.has(activityType);
  }

  /** The set behind `AgUiChat.unhandledActivityTypes`, whose doc is the contract. */
  unhandledTypes(): readonly string[] {
    return [...this.#unhandledActivityTypes];
  }

  /**
   * Forget the drawn blocks, with the transcript they were drawn into, handing
   * each to its registration's `dispose`. Also called when the element
   * disconnects, since a reconnect redraws the transcript from history.
   */
  clearBlocks(): void {
    this.#clears += 1;
    const blocks = [...this.#activityBlocks.values()];
    this.#activityBlocks.clear();
    for (const block of blocks) {
      disposeBlock(block);
    }
  }

  /**
   * Draw, replace or remove one activity, whatever kind it is.
   *
   * The single path for all three routes an activity arrives by -- pushed
   * (`onActivity`), patched (`onActivityChanged`) and replayed from history --
   * which is why the renderer contract has to be pure: the same content is
   * drawn again on every thread load.
   *
   * `live` is whether it comes from the current run's stream rather than a
   * replay, which the renderer is told so a replayed surface can be drawn inert.
   *
   * An unregistered type draws nothing and says nothing. That is the protocol's
   * own answer -- a client that does not know a name ignores the event -- and a
   * warning here would fire on every well-behaved forward-compatible server,
   * while a placeholder would put the protocol's growth in the user's face.
   * {@link unhandledTypes} is the way to find out what arrived.
   */
  draw(messageId: string, activityType: string, content: unknown, live: boolean): void {
    const registered = this.#activityRenderers.get(activityType);
    const registration =
      isConnectorView(activityType, content) &&
      !(registered?.connectorViews === true && isStamped(content))
        ? this.#withheldView
        : registered;
    if (registration === undefined) {
      this.#unhandledActivityTypes.add(activityType);
      return;
    }
    const drawn = this.#activityBlocks.get(messageId);
    const previous = drawn?.node ?? null;
    const clears = this.#clears;
    const rendered = renderOrWarn(
      () => registration.render(content, { messageId, previous, live }),
      `activity ${activityType}`,
    );
    if (rendered === null) {
      this.#remove(messageId, activityType, registration.removedNotice, content);
      return;
    }
    if (drawsNothing(rendered)) {
      // Nothing to draw, by design: no group is opened for it and nothing is
      // said, and whatever this id drew before goes, as the content now says.
      this.#take(messageId);
      return;
    }
    const node = rendered.nodeType === Node.DOCUMENT_FRAGMENT_NODE ? wrap(rendered) : rendered;
    if (clears !== this.#clears) {
      // The renderer cleared the transcript this belonged to, and the block it had with it:
      // drawn now, it would open the next conversation.
      if (node !== previous) {
        disposeBlock({ node: node as HTMLElement, registration });
      }
      return;
    }
    if (node === previous) {
      // Updated in place by the renderer, so it stays where it is: moving it,
      // even to its own position, would take the focus out of a field in it.
      this.#host.afterTranscriptGrew();
      return;
    }
    if (drawn === undefined) {
      this.#host.ensureGroup().appendChild(node as HTMLElement);
    } else {
      // Replaced rather than appended: a server redrawing under the same id
      // means *this one changed*, and a second copy below the first would read
      // as two measurements instead of one that moved.
      drawn.node.replaceWith(node);
      disposeBlock(drawn);
    }
    this.#activityBlocks.set(messageId, { node: node as HTMLElement, registration });
    this.#host.afterTranscriptGrew();
  }

  /** Remove and dispose what `messageId` drew, returning whether anything was drawn. */
  #take(messageId: string): boolean {
    const drawn = this.#activityBlocks.get(messageId);
    if (drawn === undefined) {
      return false;
    }
    drawn.node.remove();
    this.#activityBlocks.delete(messageId);
    disposeBlock(drawn);
    return true;
  }

  /**
   * Take away an activity whose content stopped being drawable.
   *
   * Leaving the old one up is the worst available answer: it shows values that
   * have been retracted, reading as current, and a reload drops it anyway
   * because the *stored* content is the version that could not be drawn. Live
   * and reload should agree, and both should say "gone".
   *
   * Removing is right, but not in silence: a drawn chart that disappears with
   * no `console` call anywhere on the path is reported not as a bug but as
   * "the charts are flaky".
   */
  #remove(
    messageId: string,
    activityType: string,
    notice: string | undefined,
    content: unknown,
  ): void {
    const had = this.#take(messageId);
    console.warn(
      `ag-ui-chat: activity ${messageId} (${activityType}) was not drawable and has been ` +
        "removed. A chart's points must each be a finite JSON number; a numeric column " +
        "serialised as a string (a Decimal, typically) is rejected rather than coerced.",
      content,
    );
    // Only when something was on screen: content that never drew has no
    // disappearance to explain, and a notice for every rejected push is noise.
    if (had && notice !== undefined) {
      this.#host.appendNotice("\u{1F4C9}", notice, "chart-undrawable");
    }
  }
}

/** One drawn activity: the node on screen and the registration that drew it. */
interface DrawnBlock {
  readonly node: HTMLElement;
  readonly registration: ActivityRegistration;
}

/** Hand a block that left the transcript to its registration's `dispose`, logging a throw. */
function disposeBlock({ node, registration }: DrawnBlock): void {
  try {
    registration.dispose?.(node);
  } catch (error) {
    console.warn(`ag-ui-chat: dispose failed for activity ${registration.type}`, error);
  }
}

/**
 * A fragment is empty once appended, so what is on screen is its children in
 * one box that takes no part in layout, which `previous` and `replaceWith` can hold.
 */
function wrap(fragment: Node): HTMLElement {
  const box = document.createElement("div");
  box.style.display = "contents";
  box.append(fragment);
  return box;
}

/** Whether `content` is an MCP App view one of the user's connectors served. */
function isConnectorView(activityType: string, content: unknown): boolean {
  const serverId = (content as { readonly serverId?: unknown } | null | undefined)?.serverId;
  return (
    activityType === PYDANTIC_AI_ACTIVITY_TYPE.MCP_APPS &&
    typeof serverId === "string" &&
    serverId.startsWith(CONNECTOR_SERVER_PREFIX)
  );
}

/**
 * Whether a connector view carries django-ag-ui's stamp (0.96.0): the
 * connector its `serverId` names, as `{id, name, host}` strings, and the host's
 * `connectDomains` allow-list. An older server sends neither.
 */
function isStamped(content: unknown): boolean {
  const { serverId, connector, connectDomains } = content as Readonly<Record<string, unknown>>;
  if (typeof connector !== "object" || connector === null || !Array.isArray(connectDomains)) {
    return false;
  }
  const { id, name, host } = connector as Readonly<Record<string, unknown>>;
  return (
    typeof id === "string" &&
    typeof name === "string" &&
    typeof host === "string" &&
    serverId === `${CONNECTOR_SERVER_PREFIX}${id}`
  );
}

/** Whether a renderer returned an empty fragment: see {@link ActivityRenderer}. */
function drawsNothing(node: Node): boolean {
  return node.nodeType === Node.DOCUMENT_FRAGMENT_NODE && !node.hasChildNodes();
}
