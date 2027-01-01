import {
  ICON_PLUS,
  SKILL_COPY_EVENT,
  SKILLS_CHANGE_EVENT,
  SKILLS_LOADED_EVENT,
} from "../../constants.js";
import type { SkillCopyDetail, SkillCopyDraft } from "../../core/events/skill_copy_detail.js";
import type { SkillsChange, SkillsChangeDetail } from "../../core/events/skills_change_detail.js";
import type { ListedSkill, SkillsLoadedDetail } from "../../core/events/skills_loaded_detail.js";
import { ListReads } from "../../core/list_reads.js";
import type { EditorSkill, EditorSkillDraft } from "../../skills/editor_skill.js";
import type {
  SkillEditorClient,
  SkillEditorList,
  SkillEditorResult,
} from "../../skills/skill_editor_client.js";
import { RowWrites } from "../busy/row_writes.js";
import type { WriteButton } from "../busy/write_button.js";
import { fillUiString } from "../fill_ui_string.js";
import { headerButton } from "../shell/header_button.js";
import type { PanelScreen, PanelView } from "../shell/panel_view.js";
import type { UiStrings } from "../ui_strings.js";
import { buildSkillForm, type SkillForm } from "./build_skill_form.js";
import { buildSkillView } from "./build_skill_view.js";
import { type EditorButtonLook, editorButton } from "./editor_button.js";
import { footerEnd } from "./footer_end.js";
import { managedMark } from "./managed_mark.js";
import type { SkillEditorStrings } from "./skill_editor_strings.js";
import { SKILL_MOVES, SkillMove, type SkillMoveKind } from "./skill_move.js";
import { skillScopeBadge } from "./skill_scope_badge.js";
import { skillScopeChoice } from "./skill_scope_choice.js";
import type { SkillScopePart } from "./skill_scope_part.js";
import { UnsavedLine } from "./unsaved_line.js";

/** What the skill editor needs from the element that owns it. */
export interface SkillEditorHost {
  /** The full-panel view the editor draws into. */
  readonly view: PanelView;
  readonly strings: () => SkillEditorStrings & Pick<UiStrings, "tryAgain">;
  /** Leave the editor and ask the agent to draft a skill; `null` when no chat is there to ask. */
  readonly onDraft: (() => void) | null;
  /** Hand `draft`, a copy of a skill, to the editor that is to open it; without it, `open` shows it here. */
  readonly onCopy?: (draft: SkillCopyDraft, open: () => void) => void;
  /** A write landed: the palette's catalog is stale. */
  readonly onChanged: () => void;
  /** Leave the editor for the conversation. */
  readonly onClose: () => void;
}

/** What a skill's row and its form write. */
type SkillWrite = "save" | "enabled" | "move";

const BLANK: EditorSkillDraft = {
  name: "",
  description: "",
  body: "",
  userInvocable: true,
  modelInvocable: true,
};

/**
 * The stored-skill editor: a list of the skills the caller may write or only read, an
 * empty state, and a form for one skill, or its text where the caller may not change it,
 * drawn into a {@link PanelView}.
 *
 * Every write goes to the server, which owns every rule (name, size, count,
 * reserved names, who may write); a refusal is shown as the server worded it.
 * Each opening brings its own client, and an answer to an older one is dropped,
 * so a slow list for one principal never paints for the next.
 *
 * A skill's scope decides who sees it, so after a move the list is read again:
 * the caller may no longer see the skill.
 *
 * Each write the server kept is told to the page as {@link SKILLS_CHANGE_EVENT}
 * from the panel, so it is heard on whichever element owns the view, as the list read
 * ({@link SKILLS_LOADED_EVENT}) and a copy asked for ({@link SKILL_COPY_EVENT}) are.
 */
export class SkillEditor {
  readonly #host: SkillEditorHost;
  #skills: readonly EditorSkill[] = [];
  #createScopes: readonly string[] = [];
  #screen: "closed" | "list" | "edit" = "closed";
  /** Whether the list was drawn since the editor opened, so a read that fails leaves it. */
  #drawn = false;
  /** Whether the list is to be read once the person is back on it. */
  #owed = false;
  readonly #reads = new ListReads<SkillEditorResult<SkillEditorList>>(
    () => (this.#client as SkillEditorClient).list(),
    (answer) => this.#take(answer),
  );
  /** The form on screen when its move landed: whichever read is newest may draw over it. */
  #moved: HTMLFormElement | null = null;
  #client: SkillEditorClient | null = null;
  #writes = new RowWrites<SkillWrite>();
  /** The address of the stored skill whose form is on screen, and that form. */
  #editing: { readonly at: string; readonly form: HTMLFormElement } | null = null;

  constructor(host: SkillEditorHost) {
    this.#host = host;
  }

  /** Whether the editor is showing. */
  get isOpen(): boolean {
    return this.#screen !== "closed";
  }

  /** Whether the editor shows its first screen (the list), with nothing to step back to inside it. */
  get atRoot(): boolean {
    return this.#screen !== "edit";
  }

  /** The skills of the list as last read or written. Each time a copy, so a page that changes it changes nothing here. */
  get listed(): readonly ListedSkill[] {
    return this.#skills.map(({ id, name, editable, managed }) => ({
      id,
      name,
      editable: editable !== false,
      ...(managed === undefined ? {} : { managed: structuredClone(managed) }),
    }));
  }

  /** Open the new-skill form with `draft`, as its own button does with an empty one. */
  compose(draft: EditorSkillDraft): void {
    if (this.isOpen) {
      this.#edit(null, false, draft);
    }
  }

  /** Open on the list, loaded fresh through `client`, one made for this opening. */
  open(client: SkillEditorClient): void {
    this.#client = client;
    this.#screen = "list";
    this.#drawn = false;
    this.#owed = false;
    const { skills, skillsLoading } = this.#host.strings();
    this.#host.view.load(skills, skillsLoading);
    void this.#reads.read();
  }

  /** Step back: from a skill to the list, from the list to the conversation. */
  back(): void {
    if (this.#screen === "edit") {
      this.#showList();
      return;
    }
    this.#host.onClose();
  }

  /**
   * Read the list again and draw it in place. A read that fails leaves the list on screen as it
   * is. An open form stays, and the list is read on the way back to it: that settles at once.
   */
  refresh(): Promise<void> {
    if (this.#screen === "list" || this.#leaving) {
      return this.#reads.read();
    }
    this.#owed = this.#screen === "edit";
    return Promise.resolve();
  }

  /**
   * Forget everything the editor held (bodies included) and stop any answer in flight. What is being written stays known
   * for the next opening, unless it is for `another` person.
   */
  reset(another = false): void {
    this.#reads.drop();
    this.#owed = false;
    this.#drawn = false;
    this.#skills = [];
    this.#moved = null;
    this.#writes = this.#writes.left(another);
    this.#editing = null;
    this.#client = null;
    this.#screen = "closed";
  }

  /** What is known of the skill `id` by, whichever opening of the editor wrote it. */
  #at(id: string): string {
    return (this.#client as SkillEditorClient).item(id);
  }

  /** Whether the form on screen only waits for the list, its move having landed. */
  get #leaving(): boolean {
    return this.#screen === "edit" && this.#moved?.isConnected === true;
  }

  /** Say `detail` to the page from the panel, and whether a listener took it over. */
  #emit<T>(type: string, detail: T, cancelable = false): boolean {
    return !this.#host.view.element.dispatchEvent(
      new CustomEvent<T>(type, { detail, bubbles: true, composed: true, cancelable }),
    );
  }

  /** The list's newest answer. A form stays on screen, unless its own move has landed. */
  #take(answer: SkillEditorResult<SkillEditorList>): void {
    if (answer.ok) {
      this.#skills = answer.value.skills;
      this.#createScopes = answer.value.createScopes;
    }
    this.#show(answer);
    if (answer.ok) {
      const skills = this.listed;
      this.#emit<SkillsLoadedDetail>(SKILLS_LOADED_EVENT, { count: skills.length, skills });
    }
  }

  #show(answer: SkillEditorResult<SkillEditorList>): void {
    const here = this.#screen === "list";
    if (this.#screen === "edit" && !this.#leaving) {
      this.#owed ||= !answer.ok;
      return;
    }
    this.#screen = "list";
    this.#editing = null;
    if (answer.ok) {
      this.#drawList(here);
    } else if (!here || !this.#drawn) {
      this.#drawUnavailable();
    }
  }

  /** The list in a form's place, read again if a refresh came while the form was open. */
  #showList(): void {
    this.#screen = "list";
    this.#editing = null;
    this.#drawList();
    if (this.#owed) {
      this.#owed = false;
      void this.#reads.read();
    }
  }

  /**
   * Send a write of `row`, and say whether its answer reaches the editor that sent it (`here`). One
   * refused after a close is said from here, naming `name`, if the editor is open again for the same
   * person; `failed` is said where the server gave no reason.
   */
  async #send<T>(
    row: unknown,
    what: SkillWrite,
    answer: Promise<SkillEditorResult<T>>,
    name: string,
    failed: "skillSaveFailed" | SkillMoveKind["failed"] = "skillSaveFailed",
  ): Promise<{
    readonly result: SkillEditorResult<T>;
    readonly here: boolean;
    readonly same: boolean;
  }> {
    const client = this.#client;
    // A reload(), and another person, start new ones.
    const writes = this.#writes;
    const result = await writes.send(row, what, answer);
    const here = client === this.#client;
    const same = writes === this.#writes;
    if (!result.ok && !here && same && this.isOpen) {
      this.#refusedElsewhere(name, result.message ?? this.#host.strings()[failed]);
    }
    return { result, here, same };
  }

  /** Tell the page of a write that the server kept, whatever the editor shows by now. */
  #tell(id: string, change: SkillsChange): void {
    this.#emit<SkillsChangeDetail>(SKILLS_CHANGE_EVENT, { id, change });
  }

  #drawUnavailable(): void {
    const { skills, skillsUnavailable, tryAgain } = this.#host.strings();
    this.#drawn = false;
    this.#host.view.fail(
      { title: skills, text: skillsUnavailable, part: "skill-unavailable", tryAgain },
      () => void this.#reads.read(),
    );
  }

  /** Draw the list: as a new screen, or `again`, in place of an older drawing of it. */
  #drawList(again = false): void {
    const strings = this.#host.strings();
    const { view } = this.#host;
    const show = (screen: PanelScreen): void => (again ? view.redraw(screen) : view.show(screen));
    this.#drawn = true;
    const add = headerButton("new-skill", strings.newSkill, ICON_PLUS);
    add.addEventListener("click", () => this.#edit(null));
    if (this.#skills.length === 0) {
      show({ title: strings.skills, actions: [add], body: [this.#empty()] });
      return;
    }
    const rows = document.createElement("div");
    rows.className = "skill-rows";
    rows.setAttribute("part", "skill-rows");
    for (const skill of this.#skills) {
      rows.append(this.#row(skill));
    }
    show({
      title: strings.skills,
      sub: String(this.#skills.length),
      actions: [add],
      body: [rows],
      footer: this.#draftButtons("block"),
    });
  }

  #row(skill: EditorSkill): HTMLElement {
    const strings = this.#host.strings();
    const readOnly = skill.editable === false;
    const row = document.createElement("div");
    row.className = skill.enabled ? "skill-row" : "skill-row skill-row--off";
    const part = skill.enabled ? "skill-row" : "skill-row skill-row-off";
    row.setAttribute("part", readOnly ? `${part} skill-row-read-only` : part);
    row.dataset["row"] = skill.id;
    const open = document.createElement("button");
    open.type = "button";
    open.className = "skill-row-open";
    open.setAttribute("part", "skill-row-button");
    const name = document.createElement("span");
    name.className = "skill-row-name";
    name.setAttribute("part", "skill-name");
    name.textContent = `/${skill.name}`;
    const description = document.createElement("span");
    description.className = "skill-row-desc";
    description.setAttribute("part", "skill-description");
    description.textContent = skill.description;
    const line = document.createElement("span");
    line.className = "skill-row-line";
    line.append(name, ...skillScopeBadge(skill, strings));
    const meta = document.createElement("span");
    meta.className = "skill-row-meta";
    meta.setAttribute("part", "skill-meta");
    const reach = [
      skill.enabled ? null : strings.skillOff,
      skill.userInvocable ? strings.skillInMenu : null,
      skill.modelInvocable ? strings.skillAgentMayLoad : null,
    ];
    for (const text of reach) {
      if (text !== null) {
        const tag = document.createElement("span");
        tag.textContent = text;
        meta.append(tag);
      }
    }
    open.append(line, description, meta);
    if (skill.managed !== undefined) {
      meta.before(managedMark(skill.id, skill.managed, strings));
    }
    open.addEventListener("click", () => (readOnly ? this.#view(skill) : this.#edit(skill)));
    row.append(open);
    if (!skill.enabled && !readOnly) {
      const turnOn = editorButton("skill-turn-on", strings.turnOn, "ghost");
      turnOn.addEventListener("click", () => {
        void this.#setEnabled(skill, true, null);
      });
      this.#writes.show(this.#at(skill.id), [{ button: turnOn, sends: "enabled" }]);
      row.append(turnOn);
    }
    return row;
  }

  #empty(): HTMLElement {
    const strings = this.#host.strings();
    const wrap = document.createElement("div");
    wrap.className = "skill-empty";
    wrap.setAttribute("part", "skill-empty");
    const heading = document.createElement("h3");
    heading.textContent = strings.noSkills;
    const text = document.createElement("p");
    const words = strings.noSkillsBody;
    const at = words.indexOf("{example}");
    if (at < 0) {
      text.textContent = words;
    } else {
      const chip = document.createElement("code");
      chip.textContent = "/weekly-report";
      text.append(words.slice(0, at), chip, words.slice(at + "{example}".length));
    }
    const write = editorButton("skill-write", strings.writeSkill, "ghost");
    write.addEventListener("click", () => this.#edit(null));
    wrap.append(heading, text, ...this.#draftButtons("primary"), write);
    return wrap;
  }

  /** The draft-with-the-agent button, or none when the host has no chat to ask. */
  #draftButtons(look: EditorButtonLook): HTMLButtonElement[] {
    const onDraft = this.#host.onDraft;
    if (onDraft === null) {
      return [];
    }
    const draft = editorButton("skill-draft", this.#host.strings().draftSkill, look);
    draft.addEventListener("click", () => onDraft());
    return [draft];
  }

  /** Open a skill the person may only read, and offer a copy of it unless the server says not to. */
  #view(skill: EditorSkill): void {
    const strings = this.#host.strings();
    this.#screen = "edit";
    const copy = editorButton("skill-copy", strings.copySkill, "primary");
    copy.addEventListener("click", () => this.#copy(skill));
    this.#host.view.show({
      title: strings.viewSkillTitle,
      sub: `/${skill.name}`,
      body: [buildSkillView(skill, strings)],
      footer: skill.copyable === false ? [] : [footerEnd(copy)],
    });
  }

  /** Open the new-skill form with what `skill` says, unless the page opens one of its own. */
  #copy({ id, name, description, body, userInvocable, modelInvocable }: EditorSkill): void {
    const draft = { name, description, body, userInvocable, modelInvocable };
    if (!this.#emit<SkillCopyDetail>(SKILL_COPY_EVENT, { id, draft }, true)) {
      const open = (): void => this.compose(draft);
      this.#host.onCopy === undefined ? open() : this.#host.onCopy(draft, open);
    }
  }

  /**
   * Open a skill's form, or a new one's over `draft`: as a new screen, or `again`, in place of an
   * older drawing.
   */
  #edit(skill: EditorSkill | null, again = false, draft = BLANK): void {
    const strings = this.#host.strings();
    this.#screen = "edit";
    const save = editorButton(
      "skill-save",
      skill === null ? strings.create : strings.save,
      "primary",
    );
    const scope =
      skill === null
        ? skillScopeChoice(this.#createScopes, strings)
        : this.#scopeOf(skill, strings, () => form);
    // Turn off acts on the skill as saved, so it waits for the save as Share does, under its line.
    const unsaved = scope instanceof SkillMove ? scope.unsaved : new UnsavedLine(strings);
    const turnOff =
      skill?.enabled === true ? editorButton("skill-turn-off", strings.turnOff, "danger") : null;
    const form: SkillForm = buildSkillForm(
      skill ?? draft,
      strings,
      () => save.click(),
      scope,
      (changed) => {
        if (turnOff === null) {
          return;
        }
        unsaved.mark(turnOff, changed);
        // Share's line is in the form already; without it, the footer takes one while it is needed.
        if (!(scope instanceof SkillMove)) {
          if (changed) {
            turnOff.before(unsaved.element);
          } else {
            unsaved.element.remove();
          }
        }
      },
    );
    this.#editing = skill && { at: this.#at(skill.id), form: form.form };
    const buttons: WriteButton<SkillWrite>[] = [{ button: save, sends: "save" }];
    if (turnOff !== null) {
      buttons.push({ button: turnOff, sends: "enabled" });
    }
    // What is typed while a write is on its way would be lost with the form.
    this.#writes.show(this.#editing?.at ?? form, buttons, (now) =>
      form.hold(now !== undefined, scope instanceof SkillMove && scope.sending),
    );
    const cancel = editorButton("skill-cancel", strings.cancel, "ghost");
    cancel.addEventListener("click", () => this.back());
    save.addEventListener("click", () => {
      void this.#save(skill, form);
    });
    const footer: HTMLElement[] = [];
    if (turnOff !== null) {
      turnOff.addEventListener("click", () => {
        void this.#setEnabled(skill as EditorSkill, false, form);
      });
      footer.push(turnOff);
    }
    footer.push(footerEnd(cancel, save));
    this.#host.view[again ? "redraw" : "show"]({
      title: skill === null ? strings.newSkillTitle : strings.editSkillTitle,
      ...(skill === null ? {} : { sub: `/${skill.name}` }),
      body: [form.form],
      footer,
    });
  }

  /** Whose a stored skill is, with the move the server lets the caller make; `null` where it offers none. */
  #scopeOf(
    skill: EditorSkill,
    strings: SkillEditorStrings,
    form: () => SkillForm,
  ): SkillScopePart | null {
    const { scope, scopes } = skill;
    if (scopes === undefined) {
      return null;
    }
    const kind = scope === "personal" || scope === "shared" ? SKILL_MOVES[scope] : null;
    if (kind === null || !scopes.includes(kind.to)) {
      const element = document.createElement("div");
      element.className = "skill-share-row";
      element.append(...skillScopeBadge(skill, strings));
      return { element };
    }
    const move = new SkillMove(skill, kind, strings, () => {
      void this.#moveSkill(skill, kind, move, form());
    });
    return move;
  }

  /** Move a skill the person agreed to move. */
  async #moveSkill(
    skill: EditorSkill,
    kind: SkillMoveKind,
    move: SkillMove,
    form: SkillForm,
  ): Promise<void> {
    const client = this.#client as SkillEditorClient;
    const at = client.item(skill.id);
    form.clearErrors();
    const write = client.move(skill.id, kind.to);
    const { result, here, same } = await this.#send(at, "move", write, skill.name, kind.failed);
    if (result.ok) {
      this.#tell(skill.id, kind.to === "shared" ? "shared" : "unshared");
    }
    if (!here) {
      if (result.ok) {
        this.#landedLate(client, result.value, same);
      } else {
        void this.refresh();
      }
      return;
    }
    const strings = this.#host.strings();
    if (!result.ok) {
      move.refused();
      const message = result.message ?? strings[kind.failed];
      this.#refused(form, skill.name, message, result.field ?? "scope");
      return;
    }
    this.#host.onChanged();
    // Another skill's form must not take the place of this one, whose move may have landed first.
    if (this.#editing?.at === at) {
      this.#moved = this.#editing.form;
    }
    await this.#writes.send(at, "move", this.#reads.read());
    if (client === this.#client) {
      this.#host.view.announce(fillUiString(strings[kind.done], { name: skill.name }));
    }
  }

  async #save(skill: EditorSkill | null, form: SkillForm): Promise<void> {
    const draft = form.read();
    const client = this.#client as SkillEditorClient;
    const write = skill === null ? client.create(draft) : client.update(skill.id, draft);
    const name = skill?.name ?? draft.name.trim();
    const row = skill ? client.item(skill.id) : form;
    const { result, here, same } = await this.#send(row, "save", write, name);
    if (!result.ok) {
      if (here) {
        const message = result.message ?? this.#host.strings().skillSaveFailed;
        this.#refused(form, name, message, result.field);
      }
      return;
    }
    if (here) {
      this.#landed(result.value, this.#host.strings().skillSaved, form);
    } else {
      this.#landedLate(client, result.value, same);
    }
    this.#tell(result.value.id, skill === null ? "created" : "edited");
  }

  /** Turn a skill on or off, from its `form` or, without one, from its row. */
  async #setEnabled(skill: EditorSkill, enabled: boolean, form: SkillForm | null): Promise<void> {
    const client = this.#client as SkillEditorClient;
    const write = client.setEnabled(skill.id, enabled);
    const { result, here, same } = await this.#send(
      client.item(skill.id),
      "enabled",
      write,
      skill.name,
    );
    const strings = this.#host.strings();
    if (!result.ok) {
      if (here) {
        const message = result.message ?? strings.skillSaveFailed;
        this.#refused(form, skill.name, message, result.field);
      }
      return;
    }
    if (here) {
      this.#landed(result.value, enabled ? strings.skillTurnedOn : strings.skillTurnedOff, form);
    } else {
      this.#landedLate(client, result.value, same);
    }
    this.#tell(skill.id, enabled ? "enabled" : "disabled");
  }

  /**
   * Say why a write was refused: in the form it came from, or in the status line. Once that form,
   * or the row the write came from, is off screen, the line names the skill.
   */
  #refused(form: SkillForm | null, name: string, message: string, field: string | null): void {
    if (form?.form.isConnected) {
      form.showError(message, field);
      return;
    }
    if (form === null && this.#screen === "list") {
      this.#host.view.announce(message);
      return;
    }
    this.#refusedElsewhere(name, message);
  }

  #refusedElsewhere(name: string, message: string): void {
    const strings = this.#host.strings();
    const template = name === "" ? strings.newSkillRefusedElsewhere : strings.skillRefusedElsewhere;
    this.#host.view.announce(fillUiString(template, { name, reason: message }));
  }

  /**
   * A write the server accepted: the list takes its answer, drawn in place where it shows, and the
   * palette refetches. The form it came from gives way to the list; one opened since stays, with
   * what was typed in it, and the same skill's, which was held all the while, is drawn again with
   * what was saved.
   */
  #landed(saved: EditorSkill, template: string, form: SkillForm | null): void {
    const known = this.#skills.some((skill) => skill.id === saved.id);
    this.#skills = known
      ? this.#skills.map((skill) => (skill.id === saved.id ? saved : skill))
      : [saved, ...this.#skills];
    this.#reads.written();
    if (form?.form.isConnected) {
      this.#showList();
    } else if (this.#screen === "list") {
      this.#drawList(true);
    } else if (this.#editing?.at === this.#at(saved.id)) {
      this.#edit(saved, true);
    }
    this.#host.view.announce(fillUiString(template, { name: saved.name }));
    this.#host.onChanged();
  }

  /**
   * A write of `client`'s, from before the editor was closed: what was read since may not have it. An
   * open form takes it only from the `same` person's write.
   */
  #landedLate(client: SkillEditorClient, saved: EditorSkill, same: boolean): void {
    void this.refresh();
    if (same && this.#editing?.at === client.item(saved.id)) {
      this.#edit(saved, true);
    }
  }
}
