import { CONNECTORS_CHANGED_CUSTOM_NAME, CUSTOM_AGENT_EVENT } from "../constants.js";
import type { CustomAgentDetail } from "../core/events/custom_agent_detail.js";
import type { OpenEditorDetail } from "../core/events/open_editor_detail.js";
import { BUSY_STYLES } from "../ui/busy/busy_styles.js";
import { EditorElement } from "../ui/standalone/editor_element.js";
import { DEFAULT_CONNECTORS_STRINGS } from "./connectors_strings.js";
import { CONNECTORS_STYLES } from "./connectors_styles.js";
import { ConnectorsView } from "./connectors_view.js";
import type { AgUiConnectorsStrings } from "./types.js";

const URL_ATTRIBUTE = "data-connectors-url";
const PRESETS_ATTRIBUTE = "data-connector-presets";

/**
 * `<ag-ui-connectors>`: the caller's connectors (remote MCP servers) as an
 * element of its own: the list with each one's status, the add form with the
 * host's presets, Connect in a popup, and each connector's tools from a test
 * with their switches and Ask or Always allow. The same view `<ag-ui-chat>`
 * opens in its panel.
 *
 * Reads `data-connectors-url` (django-ag-ui's connectors editor), its own or
 * the bound chat's, and `data-connector-presets` likewise; bound as every
 * editor element is (see {@link EditorElement}), except that under
 * `<ag-ui-agents>` the URL is the element's own: the provider puts an entry's
 * `connectors_url` on its chat, not here. A connector a run in the bound chat
 * saved reloads the list.
 */
export class AgUiConnectors extends EditorElement<AgUiConnectorsStrings> {
  static readonly observedAttributes: string[] = ["for", "agents", URL_ATTRIBUTE];

  protected readonly urlAttribute: typeof URL_ATTRIBUTE = URL_ATTRIBUTE;
  /** Never read: {@link url} is overridden, so an entry's `connectors_url` reaches only the provider's chat. */
  protected readonly entryKey = "skill_editor_url";
  protected readonly editorName = "connectors";
  protected readonly surface = "connectors";
  readonly #view: ConnectorsView;

  constructor() {
    super({ ...DEFAULT_CONNECTORS_STRINGS, back: "Back to the connectors" });
    const root = this.shadowRoot as ShadowRoot;
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(`${BUSY_STYLES}${CONNECTORS_STYLES}`);
    root.adoptedStyleSheets = [...root.adoptedStyleSheets, sheet];
    this.#view = new ConnectorsView({
      view: this.view,
      strings: () => this.strings,
      request: (url, init) => this.request(url, init),
      presets: () =>
        this.getAttribute(PRESETS_ATTRIBUTE) ?? this.chat?.getAttribute(PRESETS_ATTRIBUTE) ?? null,
      onClose: () => undefined,
    });
  }

  /** Its own `data-connectors-url`, else, bound to a chat directly, the chat's. */
  override get url(): string | null {
    if (this.provider === null) {
      return super.url;
    }
    const own = this.getAttribute(URL_ATTRIBUTE);
    return own === "" ? null : own;
  }

  protected get atRoot(): boolean {
    return this.#view.atRoot;
  }

  protected back(): void {
    this.#view.back();
  }

  protected open(url: string): void {
    this.#view.open(url);
  }

  protected refreshView(): Promise<void> {
    return this.#view.refresh();
  }

  protected reset(): void {
    this.#view.reset();
  }

  /** A transcript row's Connect, handed over by a chat whose editors are external: that connector's screen, unless the capabilities document holds the element shut. */
  protected asked(detail: OpenEditorDetail): void {
    const url = this.url;
    if (detail.connectorId !== undefined && url !== null) {
      this.#view.open(url, detail.connectorId);
    }
  }

  protected chatEvents(): readonly (readonly [string, (event: Event) => void])[] {
    return [[CUSTOM_AGENT_EVENT, this.#onCustom]];
  }

  /** A run in the bound chat saved or removed a connector: the list reloads. */
  readonly #onCustom = (event: Event): void => {
    if ((event as CustomEvent<CustomAgentDetail>).detail.name === CONNECTORS_CHANGED_CUSTOM_NAME) {
      void this.#view.refresh();
    }
  };
}

declare global {
  interface HTMLElementTagNameMap {
    "ag-ui-connectors": AgUiConnectors;
  }
}
