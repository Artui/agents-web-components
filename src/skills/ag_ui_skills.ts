import { CUSTOM_AGENT_EVENT, SKILL_DRAFT_EVENT, SKILLS_CHANGED_CUSTOM_NAME } from "../constants.js";
import type { CustomAgentDetail } from "../core/events/custom_agent_detail.js";
import type { OpenEditorDetail } from "../core/events/open_editor_detail.js";
import type { ListedSkill } from "../core/events/skills_loaded_detail.js";
import { SkillEditor } from "../ui/skill_editor/skill_editor.js";
import { SKILL_ONLY_STYLES } from "../ui/skill_editor/skill_only_styles.js";
import { EditorElement } from "../ui/standalone/editor_element.js";
import { SkillEditorClient } from "./skill_editor_client.js";
import { DEFAULT_AG_UI_SKILLS_STRINGS } from "./skills_element_strings.js";
import type { AgUiSkillsStrings, SkillsChat } from "./skills_element_types.js";

/**
 * `<ag-ui-skills>`: the stored-skill editor as an element of its own, for a
 * page that places it away from the chat: the skills the caller may write or
 * only read, an empty state, and the form for one. The same view `<ag-ui-chat>` opens in
 * its panel.
 *
 * Reads `data-skill-editor-url` (django-ag-ui's `SkillEditorView`), its own or
 * the bound chat's; bound as every editor element is (see {@link EditorElement}).
 * Bound to a chat, Draft one with the agent asks that chat in a new
 * conversation, after the cancelable {@link SKILL_DRAFT_EVENT}, a write
 * refreshes its `/` palette, and a skill a run saved there reloads this list;
 * alone, the draft button is absent.
 */
export class AgUiSkills extends EditorElement<AgUiSkillsStrings> {
  static readonly observedAttributes: string[] = ["for", "agents", "data-skill-editor-url"];

  protected readonly urlAttribute = "data-skill-editor-url";
  protected readonly entryKey = "skill_editor_url";
  protected readonly editorName = "skills";
  protected readonly surface = "skill-editor";
  readonly #editor: SkillEditor;
  /** Whether the draft this element asked for has not ended yet. */
  #drafting = false;

  constructor() {
    super(DEFAULT_AG_UI_SKILLS_STRINGS);
    const root = this.shadowRoot as ShadowRoot;
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(SKILL_ONLY_STYLES);
    root.adoptedStyleSheets = [...root.adoptedStyleSheets, sheet];
    const element = this;
    this.#editor = new SkillEditor({
      view: this.view,
      strings: () => this.strings,
      get onDraft(): (() => void) | null {
        const chat = element.chat as SkillsChat | null;
        return chat === null ? null : () => element.#draft(chat);
      },
      onChanged: () => {
        void (this.chat as SkillsChat | null)?.refreshSkills();
      },
      onClose: () => undefined,
    });
  }

  /**
   * The skills of the list, in its order, as last read or written: none before the first answer.
   * Each time a copy, so that a page that changes it changes nothing here.
   */
  get skills(): readonly ListedSkill[] {
    return this.#editor.listed;
  }

  /**
   * Ask `chat` for a draft in a conversation of its own, unless a host takes the
   * step over: this page is not where the open conversation is read. A press
   * while the last draft is still going is ignored: it would start a second.
   */
  #draft(chat: SkillsChat): void {
    if (this.#drafting) {
      return;
    }
    const proceed = this.dispatchEvent(
      new CustomEvent(SKILL_DRAFT_EVENT, { bubbles: true, composed: true, cancelable: true }),
    );
    if (!proceed) {
      return;
    }
    chat.newChat();
    this.#drafting = true;
    void chat.sendMessage("/create-skill").finally(() => {
      this.#drafting = false;
    });
  }

  protected get atRoot(): boolean {
    return this.#editor.atRoot;
  }

  protected back(): void {
    this.#editor.back();
  }

  protected open(url: string): void {
    this.#editor.open(new SkillEditorClient(url, (to, init) => this.request(to, init)));
  }

  protected refreshView(): Promise<void> {
    return this.#editor.refresh();
  }

  protected reset(another: boolean): void {
    this.#editor.reset(another);
  }

  protected asked({ draft }: OpenEditorDetail): void {
    if (draft !== undefined) {
      this.#editor.compose(draft);
    }
  }

  protected chatEvents(): readonly (readonly [string, (event: Event) => void])[] {
    return [[CUSTOM_AGENT_EVENT, this.#onCustom]];
  }

  /** A run in the bound chat saved a skill: the list reloads, as the chat's own editor does. */
  readonly #onCustom = (event: Event): void => {
    if ((event as CustomEvent<CustomAgentDetail>).detail.name === SKILLS_CHANGED_CUSTOM_NAME) {
      void this.#editor.refresh();
    }
  };
}

declare global {
  interface HTMLElementTagNameMap {
    "ag-ui-skills": AgUiSkills;
  }
}
