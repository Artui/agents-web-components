import {
  ICON_PLUS,
  NAMED_AGENT_ASK_EVENT,
  NAMED_AGENTS_CHANGE_EVENT,
  NAMED_AGENTS_LIST_EVENT,
} from "../constants.js";
import type { NamedAgentAskDetail } from "../core/events/named_agent_ask_detail.js";
import type {
  NamedAgentsChange,
  NamedAgentsChangeDetail,
} from "../core/events/named_agents_change_detail.js";
import type { NamedAgentsListDetail } from "../core/events/named_agents_list_detail.js";
import { ListReads } from "../core/list_reads.js";
import { RowWrites } from "../ui/busy/row_writes.js";
import { fillUiString } from "../ui/fill_ui_string.js";
import { partElement } from "../ui/routines/part_element.js";
import { headerButton } from "../ui/shell/header_button.js";
import type { PanelScreen } from "../ui/shell/panel_view.js";
import { editorButton } from "../ui/skill_editor/editor_button.js";
import { footerEnd } from "../ui/skill_editor/footer_end.js";
import { holdFields } from "../ui/skill_editor/hold_fields.js";
import { AgentList } from "./agent_list.js";
import { AgentPage } from "./agent_page.js";
import { buildTextsForm, type TextsForm } from "./build_texts_form.js";
import { NamedAgentsClient } from "./named_agents_client.js";
import { refusalWords } from "./refusal_words.js";
import { shownName } from "./shown_name.js";
import type {
  NamedAgent,
  NamedAgentDraft,
  NamedAgentLimitsDraft,
  NamedAgentList,
  NamedAgentsRefusal,
  NamedAgentsResult,
  NamedAgentsStrings,
  NamedAgentsViewHost,
  NamedAgentWrite,
} from "./types.js";

const NO_AGENTS: NamedAgentList = { agents: [], canCreate: false, grantable: [] };
const NEW_DRAFT: NamedAgentDraft = { name: "", description: "", instructions: "" };

/**
 * The named agents the caller may see, drawn into a {@link NamedAgentsViewHost.view}: the list, one
 * agent's page, and the form of a new one.
 *
 * The server owns every rule: each control is drawn from the row's flags, and a refusal is shown as
 * it was worded. An answer that lands after the view was closed or opened again reaches the list
 * that shows then, never the page it was sent from.
 */
export class NamedAgentsView {
  readonly #host: NamedAgentsViewHost;
  readonly #rows: AgentList;
  #list: NamedAgentList = NO_AGENTS;
  #writes = new RowWrites<NamedAgentWrite>();
  #screen: "closed" | "list" | "page" | "new" = "closed";
  #page: AgentPage | null = null;
  #client: NamedAgentsClient | null = null;
  #generation = 0;
  /** Whether the list arrived, so nothing paints an empty one over a read that is out. */
  #isLoaded = false;
  /** Whether the list is to be read once the person is back on it. */
  #isOwed = false;
  /** The agent the view was opened on, until the list is here. */
  #wanted: string | null = null;
  readonly #reads = new ListReads<NamedAgentsResult<NamedAgentList>>(
    () => (this.#client as NamedAgentsClient).list(),
    (answer) => this.#take(answer),
  );

  constructor(host: NamedAgentsViewHost) {
    this.#host = host;
    this.#rows = new AgentList({
      open: (agent) => this.#openPage(agent),
      ask: (agent) => this.#ask(agent),
    });
  }

  get isOpen(): boolean {
    return this.#screen !== "closed";
  }

  /** Whether the view shows its first screen, the list. */
  get atRoot(): boolean {
    return this.#screen === "closed" || this.#screen === "list";
  }

  /** Open on the list at `url`, loaded fresh; with `id`, on that agent once the list is here. */
  open(url: string, id?: string): void {
    this.reset();
    this.#client = new NamedAgentsClient(url, this.#host.request);
    this.#screen = "list";
    this.#wanted = id ?? null;
    const { namedAgents, namedAgentsLoading } = this.#host.strings();
    this.#host.view.load(namedAgents, namedAgentsLoading);
    void this.#reads.read();
  }

  /** Step back: to the list, and from it to the conversation. */
  back(): void {
    if (this.atRoot) {
      this.#host.onClose();
    } else {
      this.#showList();
    }
  }

  /** Read the list again and draw it in place; with a page or a form open, on the way back to it. */
  refresh(): Promise<void> {
    if (this.#screen === "list") {
      return this.#reads.read();
    }
    this.#isOwed = this.isOpen;
    return Promise.resolve();
  }

  /** Forget what the view held. A write on its way stays known, unless it is for `another` person. */
  reset(another = false): void {
    this.#generation += 1;
    this.#reads.drop();
    this.#list = NO_AGENTS;
    this.#writes = this.#writes.left(another);
    this.#screen = "closed";
    this.#page = null;
    this.#client = null;
    this.#isLoaded = false;
    this.#isOwed = false;
    this.#wanted = null;
    this.#rows.clear();
  }

  #take(answer: NamedAgentsResult<NamedAgentList>): void {
    if (!answer.ok) {
      this.#isOwed = this.#screen !== "list";
      if (!this.#isLoaded) {
        this.#drawUnavailable();
      }
      return;
    }
    this.#list = answer.value;
    this.#isLoaded = true;
    this.#emit<NamedAgentsListDetail>(NAMED_AGENTS_LIST_EVENT, { agents: this.#list.agents });
    const wanted = this.#list.agents.find(({ id }) => id === this.#wanted);
    this.#wanted = null;
    if (wanted !== undefined) {
      this.#openPage(wanted);
    } else if (this.#screen === "list") {
      this.#drawList(true);
    }
  }

  #drawUnavailable(): void {
    const { namedAgents, namedAgentsUnavailable, tryAgain } = this.#host.strings();
    this.#host.view.fail(
      {
        title: namedAgents,
        text: namedAgentsUnavailable,
        part: "named-agent-unavailable",
        tryAgain,
      },
      () => void this.#reads.read(),
    );
  }

  #showList(): void {
    this.#screen = "list";
    this.#page = null;
    this.#drawList();
    if (this.#isOwed) {
      this.#isOwed = false;
      void this.#reads.read();
    }
  }

  /** Draw the list as a new screen, or `again`, in place of an older drawing of it. */
  #drawList(again = false): void {
    const strings = this.#host.strings();
    const { agents, canCreate } = this.#list;
    const actions: HTMLElement[] = [];
    if (canCreate) {
      const add = headerButton("new-named-agent", strings.namedAgentNew, ICON_PLUS);
      add.addEventListener("click", () => this.#openNew());
      actions.push(add);
    }
    const title = strings.namedAgents;
    const screen: PanelScreen =
      agents.length === 0
        ? { title, actions, body: [emptyList(strings)] }
        : { title, sub: String(agents.length), actions, body: this.#rows.draw(agents, strings) };
    this.#host.view[again ? "redraw" : "show"](screen);
  }

  #openPage(agent: NamedAgent): void {
    this.#screen = "page";
    const row = (this.#client as NamedAgentsClient).item(agent.id);
    const page: AgentPage = new AgentPage(
      agent,
      this.#list.grantable,
      row,
      this.#host,
      this.#writes,
      {
        turn: (enabled, answerForIt) => void this.#turn(page, enabled, answerForIt),
        saveTexts: (draft) => void this.#saveTexts(page, draft),
        saveLimits: (limits) => void this.#saveLimits(page, limits),
      },
    );
    this.#page = page;
    this.#drawPage(page);
  }

  #drawPage(page: AgentPage, again = false): void {
    const { agent } = page;
    const footer: HTMLElement[] = [];
    if (agent.state === "on" && agent.canMention === true) {
      const ask = editorButton("named-agent-ask", this.#host.strings().namedAgentAsk, "primary");
      ask.addEventListener("click", () => this.#ask(page.agent));
      footer.push(footerEnd(ask));
    }
    this.#host.view[again ? "redraw" : "show"]({
      title: shownName(agent),
      body: [page.element],
      footer,
    });
  }

  #openNew(): void {
    this.#screen = "new";
    const strings = this.#host.strings();
    const create = editorButton("named-agent-create", strings.namedAgentCreate, "primary");
    const form = buildTextsForm(NEW_DRAFT, strings, () => create.click());
    const notice = partElement("div", "skill-notice named-agent-notice", "named-agent-notice");
    notice.append(
      partElement("p", "", "named-agent-notice-works", strings.namedAgentNewWorks),
      partElement("p", "", "named-agent-notice-memory", strings.namedAgentNewMemory),
    );
    form.form.prepend(notice);
    create.addEventListener("click", () => {
      const draft = form.read();
      if (draft !== null) {
        void this.#create(form, draft);
      }
    });
    this.#writes.show(form, [{ button: create, sends: "create" }], (now) =>
      holdFields(form.held, now !== undefined),
    );
    const cancel = editorButton("named-agent-cancel", strings.namedAgentCancel, "ghost");
    cancel.addEventListener("click", () => this.back());
    this.#host.view.show({
      title: strings.namedAgentNew,
      body: [form.form],
      footer: [footerEnd(cancel, create)],
    });
  }

  /** Let the page take the ask over, else hand it to the element's chat. */
  #ask(agent: NamedAgent): void {
    if (this.#emit<NamedAgentAskDetail>(NAMED_AGENT_ASK_EVENT, { agent }, true)) {
      this.#host.onAsk(agent);
    }
  }

  async #create(form: TextsForm, draft: NamedAgentDraft): Promise<void> {
    const client = this.#client as NamedAgentsClient;
    const generation = this.#generation;
    const writes = this.#writes;
    const result = await writes.send(form, "create", client.create(draft));
    const isShown = generation === this.#generation && form.form.isConnected;
    if (!result.ok) {
      const strings = this.#host.strings();
      const said = refusalWords(result, strings);
      if (isShown) {
        form.refuse(said, result.field);
      } else {
        this.#refusedElsewhere(writes, draft.name.trim() || strings.namedAgentNew, said);
      }
      return;
    }
    const agent = result.value;
    if (isShown) {
      const others = this.#list.agents.filter(({ id }) => id !== agent.id);
      this.#list = { ...this.#list, agents: [...others, agent] };
      // The first agent a caller may limit brings `grantable` with it, which only a read gives.
      this.#isOwed = true;
      // What was searched for before could hide the new one.
      this.#rows.clear();
      this.#showList();
    } else {
      void this.refresh();
    }
    if (this.isOpen && writes === this.#writes) {
      this.#say(this.#host.strings().namedAgentCreated, agent);
    }
    this.#tell(agent, "created");
  }

  #saveTexts(page: AgentPage, draft: NamedAgentDraft): Promise<void> {
    const answer = (this.#client as NamedAgentsClient).replace(page.agent.id, draft);
    return this.#write(page, "texts", answer, "edited", this.#host.strings().namedAgentSaved);
  }

  #saveLimits(page: AgentPage, limits: NamedAgentLimitsDraft): Promise<void> {
    const answer = (this.#client as NamedAgentsClient).setLimits(page.agent.id, limits);
    const said = this.#host.strings().namedAgentLimitsSaved;
    return this.#write(page, "limits", answer, "limited", said);
  }

  #turn(page: AgentPage, enabled: boolean, answerForIt: boolean): Promise<void> {
    const client = this.#client as NamedAgentsClient;
    const strings = this.#host.strings();
    return this.#write(
      page,
      answerForIt ? "answer" : "toggle",
      client.setEnabled(page.agent.id, enabled, answerForIt),
      enabled ? "enabled" : "disabled",
      enabled ? strings.namedAgentTurnedOn : strings.namedAgentTurnedOff,
    );
  }

  /** Wait for a write of `page`'s agent, and show its answer where the agent shows by then. */
  async #write(
    page: AgentPage,
    write: NamedAgentWrite,
    answer: Promise<NamedAgentsResult<NamedAgent>>,
    change: NamedAgentsChange,
    template: string,
  ): Promise<void> {
    const generation = this.#generation;
    const writes = this.#writes;
    const result = await writes.send(page.row, write, answer);
    if (!result.ok) {
      this.#refused(page, write, result, writes);
      return;
    }
    const agent = result.value;
    // The same agent's page, which may be a later one than the page that sent this.
    const shown = this.#page?.row === page.row && writes === this.#writes ? this.#page : null;
    if (generation === this.#generation) {
      const agents = this.#list.agents.map((each) => (each.id === agent.id ? agent : each));
      this.#list = { ...this.#list, agents };
      this.#reads.written();
      // Whoever answers for an agent may come to set its limits, and only a read gives `grantable`.
      this.#isOwed ||= write === "answer";
    } else {
      void this.refresh();
    }
    if (shown !== null) {
      this.#host.view.keepFocus(() => {
        shown.take(agent, write);
        this.#drawPage(shown, true);
      });
    } else if (this.#screen === "list" && generation === this.#generation) {
      this.#drawList(true);
    }
    if (this.isOpen && writes === this.#writes) {
      this.#say(template, agent);
    }
    this.#tell(agent, change);
  }

  #refused(
    page: AgentPage,
    write: NamedAgentWrite,
    refusal: NamedAgentsRefusal,
    writes: RowWrites<NamedAgentWrite>,
  ): void {
    const said = refusalWords(refusal, this.#host.strings());
    if (refusal.status === 403 || refusal.status === 404) {
      // What the person may do here has changed, or the agent is gone.
      void this.refresh();
    }
    if (this.#page !== page) {
      this.#refusedElsewhere(writes, shownName(page.agent), said);
    } else if (write === "toggle" && refusal.code === "needs_steward") {
      page.askSteward(said);
    } else {
      page.refuse(write, said, refusal.field);
    }
  }

  /** Say why a write was refused once its page or form is gone, if the same person is still here. */
  #refusedElsewhere(writes: RowWrites<NamedAgentWrite>, name: string, reason: string): void {
    if (this.isOpen && writes === this.#writes) {
      const template = this.#host.strings().namedAgentRefusedElsewhere;
      this.#host.view.announce(fillUiString(template, { name, reason }));
    }
  }

  #say(template: string, agent: NamedAgent): void {
    this.#host.view.announce(fillUiString(template, { name: shownName(agent) }));
  }

  /** Tell the page of a write that the server kept, whatever the view shows by now. */
  #tell(agent: NamedAgent, change: NamedAgentsChange): void {
    this.#emit<NamedAgentsChangeDetail>(NAMED_AGENTS_CHANGE_EVENT, {
      id: agent.id,
      change,
      agent,
    });
  }

  /** Fire an event on the element that owns the view; whether nothing canceled it. */
  #emit<D>(type: string, detail: D, cancelable = false): boolean {
    return this.#host.view.element.dispatchEvent(
      new CustomEvent<D>(type, { detail, bubbles: true, composed: true, cancelable }),
    );
  }
}

function emptyList(strings: NamedAgentsStrings): HTMLElement {
  const wrap = partElement("div", "skill-empty", "named-agent-empty");
  const title = document.createElement("h3");
  title.textContent = strings.namedAgentNone;
  const text = document.createElement("p");
  text.textContent = strings.namedAgentNoneBody;
  wrap.append(title, text);
  return wrap;
}
