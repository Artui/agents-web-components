import type { OpenEditorDetail } from "../core/events/open_editor_detail.js";
import { EditorElement } from "../ui/standalone/editor_element.js";
import { DEFAULT_AG_UI_NAMED_AGENTS_STRINGS } from "./named_agents_element_strings.js";
import { NAMED_AGENTS_STYLES } from "./named_agents_styles.js";
import { NamedAgentsView } from "./named_agents_view.js";
import { shownName } from "./shown_name.js";
import type { AgUiNamedAgentsStrings, NamedAgentsChat } from "./types.js";

/**
 * `<ag-ui-named-agents>`: the agents people know by name, as an element of its own: the list, one
 * agent's page with its texts, state, limits and scheduled work, and the form of a new one. The
 * same view `<ag-ui-chat>` opens in its panel.
 *
 * Reads `data-named-agents-url` (django-ag-ui's named agents), bound as every editor element is
 * (see {@link EditorElement}), and the scheduled work from `data-routines-url`, found the same way.
 * Ask it puts a mention of the agent in the bound chat's message box, unless the page cancels
 * {@link NAMED_AGENT_ASK_EVENT}; bound to no chat, the event is all.
 */
export class AgUiNamedAgents extends EditorElement<AgUiNamedAgentsStrings> {
  static readonly observedAttributes: string[] = ["for", "agents", "data-named-agents-url"];

  protected readonly urlAttribute = "data-named-agents-url";
  protected readonly entryKey = "named_agents_url";
  protected readonly editorName = "namedAgents";
  protected readonly surface = "named-agents";
  readonly #view: NamedAgentsView;

  constructor() {
    super(DEFAULT_AG_UI_NAMED_AGENTS_STRINGS);
    const root = this.shadowRoot as ShadowRoot;
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(NAMED_AGENTS_STYLES);
    root.adoptedStyleSheets = [...root.adoptedStyleSheets, sheet];
    this.#view = new NamedAgentsView({
      view: this.view,
      element: this,
      strings: () => this.strings,
      request: (url, init) => this.request(url, init),
      routinesUrl: () =>
        this.declares("routines") ? this.urlOf("data-routines-url", "routines_url") : null,
      onAsk: (agent) =>
        (this.chat as NamedAgentsChat | null)?.mention({
          id: agent.handle,
          kind: "agent",
          label: shownName(agent),
        }),
      onClose: () => undefined,
    });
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

  protected reset(another: boolean): void {
    this.#view.reset(another);
  }

  /** The chat's Agents row, with its editors left to the page: the element as it stands. */
  protected asked(_detail: OpenEditorDetail): void {}

  protected chatEvents(): readonly (readonly [string, (event: Event) => void])[] {
    return [];
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "ag-ui-named-agents": AgUiNamedAgents;
  }
}
