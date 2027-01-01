import {
  ICON_STOP,
  SUBAGENT_PHASE,
  TOOL_CALL_STATUS,
  TOOL_GROUP_DISPLAY,
  type ToolGroupDisplayMode,
} from "../../constants.js";
import { fillUiString } from "../fill_ui_string.js";
import { nameState } from "../name_state.js";
import type { UiStrings } from "../ui_strings.js";

/** What a group says about itself, read by the shadow CSS from `data-state`. */
type GroupState = "waiting" | "running" | "done" | "error" | "interrupted" | "declined";

/** The statuses a step is still open in. */
const OPEN_STATUSES: ReadonlySet<string> = new Set([
  TOOL_CALL_STATUS.PENDING,
  TOOL_CALL_STATUS.DEFERRED,
]);

/**
 * A sub-agent panel still working, by the phase it stamps on itself. A panel
 * outlives the delegation it drew, so a settled one does not match.
 */
const RUNNING_SUBAGENT = `.tool-call-subagent > .subagent:is(${[
  SUBAGENT_PHASE.STARTED,
  SUBAGENT_PHASE.TOOL_CALL,
  SUBAGENT_PHASE.TOOL_RESULT,
]
  .map((phase) => `[data-phase="${phase}"]`)
  .join(", ")})`;

/** How long after the row's Stop passes to another delegation a press on it is ignored. */
const STOP_SWAP_GUARD_MS = 500;

/** A sub-agent panel whose delegation can be stopped, or whose stop is being sent. */
const STOPPABLE = '.subagent:is([data-stop="offered"], [data-stop="sending"])';

/** One step of the group: its card, the label it was named by, and that label as the row names it. */
interface Step {
  readonly element: HTMLElement;
  name: string;
  label: string;
}

/**
 * The attributes the row is drawn from: each card's `data-status`, its
 * `data-preparing` while its arguments are being written, its
 * `data-asking` while a question or a confirmation is open on it, its
 * `data-held` while its approval waits for the run's others, its
 * `data-stopping` while a stopped run waits for it, its
 * `data-has-result` once a result with text arrived, `data-decision` or
 * `data-answered-by` once the card records who let the call through, and the
 * `data-phase`, `data-agent`, `data-answerable`, `data-stop` and
 * `data-stop-refusal` a sub-agent panel stamps on itself inside the card that delegated to it. Watched rather than told, so a step settled, asked about or
 * delegated by any path updates the row without the group being called.
 */
const WATCHED_ATTRIBUTES: readonly string[] = [
  "data-status",
  "data-preparing",
  "data-asking",
  "data-held",
  "data-stopping",
  "data-has-result",
  "data-decision",
  "data-answered-by",
  "data-phase",
  "data-agent",
  "data-answerable",
  "data-stop",
  "data-stop-refusal",
];

/**
 * Whether a lone step's card has anything to show under the row, which hides
 * the card's own head: arguments, a result with text, an approval prompt (drawn
 * while the call is deferred), the record of who let it through (a person's
 * decision, or a reviewer's or routine's approval) or a sub-agent's progress.
 * Which of the first two the inner display draws decides which count: inline
 * draws no arguments, and minimal draws neither, so a call is not offered over
 * what it would not show. The record is in the card's head, which every
 * display draws.
 */
function hasDetails(card: HTMLElement, display: ToolGroupDisplayMode): boolean {
  const minimal = display === TOOL_GROUP_DISPLAY.MINIMAL;
  const args = !minimal && display !== TOOL_GROUP_DISPLAY.INLINE;
  return (
    (args && card.hasAttribute("data-has-args")) ||
    (!minimal && card.hasAttribute("data-has-result")) ||
    card.getAttribute("data-status") === TOOL_CALL_STATUS.DEFERRED ||
    card.hasAttribute("data-decision") ||
    card.hasAttribute("data-answered-by") ||
    card.querySelector(".tool-call-subagent > *") !== null
  );
}

/**
 * Consecutive tool calls folded into one quiet row, "Worked through 5 steps",
 * with the per-call cards one click down. Built by the transcript for each run
 * of calls when the element's `toolDisplay` is `grouped`.
 *
 * The group owns no state of its own beyond its nodes and two facts: each
 * step's label (read again from its card by {@link relabel}), and whether it has already opened itself for the current wait.
 * Everything else is read back off the cards each time one changes.
 *
 * It opens itself while a step waits on the user, because a deferred step
 * carries its approval prompt inside its card and a folded group would hide
 * the very question it is asking. Once per wait, so the user can fold it
 * again. A running sub-agent does not open it: the row names the sub-agent
 * instead, beside the running mark. A background task's open question does,
 * once for each question: its delegating call settles as the task goes to the
 * background, and Answer, Steer and Cancel would stay behind a folded row that
 * reads done. A question with no id, or one shown with no live controls, is
 * never answerable and opens nothing.
 *
 * Folded, the row has a Stop beside its head while a delegation in it can be
 * stopped at once, as that delegation's panel says in `data-stop`. It presses
 * the panel's own Stop, so the panel is the one sender, and shows the words of
 * a refusal under the row. Not a child of the head, which is a button. Whenever
 * the row's note does not already name the delegation that Stop acts on, a
 * note naming it is added.
 */
export class ToolStepGroup {
  readonly element: HTMLDivElement;
  readonly #strings: UiStrings;
  readonly #display: () => ToolGroupDisplayMode;
  readonly #list: HTMLDivElement;
  readonly #head: HTMLButtonElement;
  readonly #icon: HTMLSpanElement;
  readonly #label: HTMLSpanElement;
  readonly #meta: HTMLSpanElement;
  readonly #stop: HTMLButtonElement;
  readonly #stopError: HTMLParagraphElement;
  /** The steps, in order, which are its list's children: a card joins, or takes another's place. */
  readonly #steps: Step[] = [];
  /** Whether the group has already opened itself for the current wait. */
  #openedForWait = false;
  /** The last panel the row's Stop acted on, kept while the Stop is hidden. */
  #stopPanel: Element | null = null;
  /** When the row's Stop passed to that panel from another one. */
  #stopPassedAt = Number.NEGATIVE_INFINITY;
  /** The task questions the group has already opened itself for, by task and question id. */
  #openedForQuestions: ReadonlySet<string> = new Set();

  constructor(strings: UiStrings, display: () => ToolGroupDisplayMode) {
    this.#strings = strings;
    this.#display = display;
    this.element = document.createElement("div");
    this.element.className = "tool-group";
    this.element.setAttribute("part", "tool-group");
    this.element.setAttribute("data-open", "false");

    this.#head = document.createElement("button");
    this.#head.type = "button";
    this.#head.className = "tool-group-head";
    this.#head.setAttribute("part", "tool-group-head");
    this.#head.setAttribute("aria-expanded", "false");

    this.#icon = document.createElement("span");
    this.#icon.className = "tool-group-icon";
    this.#icon.setAttribute("part", "tool-group-icon");
    this.#icon.setAttribute("aria-hidden", "true");

    this.#label = document.createElement("span");
    this.#label.className = "tool-group-label";
    this.#label.setAttribute("part", "tool-group-label");

    this.#meta = document.createElement("span");
    this.#meta.className = "tool-group-meta";
    this.#meta.setAttribute("part", "tool-group-meta");

    const chevron = document.createElement("span");
    chevron.className = "tool-group-chevron";
    chevron.setAttribute("aria-hidden", "true");

    this.#head.append(this.#icon, this.#label, this.#meta, chevron);
    this.#head.addEventListener("click", () => {
      this.setOpen(this.element.getAttribute("data-open") !== "true");
    });

    this.#stop = document.createElement("button");
    this.#stop.type = "button";
    this.#stop.className = "tool-group-stop";
    this.#stop.setAttribute("part", "tool-group-stop");
    const mark = document.createElement("span");
    mark.className = "tool-group-stop-icon";
    mark.setAttribute("part", "tool-group-stop-icon");
    mark.setAttribute("aria-hidden", "true");
    // Author-written markup from constants, never message content.
    mark.innerHTML = ICON_STOP;
    this.#stop.append(mark);
    this.#stop.addEventListener("click", () => {
      // A press meant for the last delegation must not stop the one that took its place.
      if (performance.now() - this.#stopPassedAt < STOP_SWAP_GUARD_MS) {
        return;
      }
      this.#stopTarget()?.querySelector<HTMLButtonElement>(".subagent-stop")?.click();
    });

    this.#stopError = document.createElement("p");
    this.#stopError.className = "tool-group-stop-error";
    this.#stopError.setAttribute("part", "tool-group-stop-error");
    this.#stopError.setAttribute("role", "alert");

    const bar = document.createElement("div");
    bar.className = "tool-group-bar";
    bar.append(this.#head, this.#stop);

    this.#list = document.createElement("div");
    this.#list.className = "tool-group-list";
    this.#list.setAttribute("part", "tool-group-list");

    this.element.append(bar, this.#stopError, this.#list);

    // The labels too: a card's name changes once its arguments are there.
    new MutationObserver(() => {
      this.relabel();
    }).observe(this.#list, {
      attributes: true,
      attributeFilter: [...WATCHED_ATTRIBUTES],
      subtree: true,
    });
  }

  /**
   * Add a card's element as the group's next step, under the label the card
   * was built with.
   *
   * A step whose label an earlier step already has gets a repeat ordinal,
   * "Fill field (2)", in an element of its own beside the card's name. The
   * name itself is never rewritten, so a group flattened back into per-call
   * cards by a card display mode shows exactly the label the card was built
   * with, and the CSS hides the ordinal there.
   */
  add(card: HTMLElement, name: string): void {
    this.#steps.push({ element: card, name, label: name });
    this.#number();
    this.#list.append(card);
    this.refresh();
  }

  /** Put ``card`` in the place of a step's card, under the label it was built with. */
  replace(replaced: HTMLElement, card: HTMLElement, name: string): void {
    const index = this.#steps.findIndex((step) => step.element === replaced);
    this.#steps[index] = { element: card, name, label: name };
    replaced.replaceWith(card);
    this.#number();
    this.refresh();
  }

  /**
   * Read each step's label again from its card's name, and recount the repeat
   * ordinals and the row, for a card relabelled after it joined (a catalog that
   * landed late). Labels that now differ lose their ordinal, and labels that
   * now agree gain one.
   */
  relabel(): void {
    for (const step of this.#steps) {
      const name = step.element.querySelector(".tool-call-name");
      step.name = name === null ? step.name : (name.textContent as string);
    }
    this.#number();
    this.refresh();
  }

  /** Give each step whose label an earlier step already has its repeat ordinal, and drop a stale one. */
  #number(): void {
    this.#steps.forEach((step, index) => {
      const seen = this.#steps.slice(0, index).filter((s) => s.name === step.name).length + 1;
      const name = step.element.querySelector(".tool-call-name");
      const sibling = name?.nextElementSibling;
      let repeat = sibling?.classList.contains("tool-call-repeat") ? sibling : undefined;
      step.label = step.name;
      if (seen === 1) {
        repeat?.remove();
        return;
      }
      if (repeat === undefined) {
        repeat = document.createElement("span");
        repeat.className = "tool-call-repeat";
        repeat.setAttribute("part", "tool-card-repeat");
        name?.after(repeat);
      }
      repeat.textContent = fillUiString(this.#strings.toolStepRepeat, { n: seen });
      step.label = `${step.name} ${repeat.textContent}`;
    });
  }

  /** Show or hide the per-step cards. */
  setOpen(open: boolean): void {
    // Opened, the row's Stop is not drawn, and focus it held would drop.
    if (open && this.#stopFocused()) {
      this.#head.focus({ preventScroll: true });
    }
    this.element.setAttribute("data-open", String(open));
    this.#head.setAttribute("aria-expanded", String(open));
  }

  /**
   * Offer the row as a disclosure only while something is behind it. Several
   * steps always are, since each shows its own head; a lone step's head is not
   * drawn in the group, so the row is a label until its card has details. A
   * row that loses them, a gated call with no arguments once it is answered,
   * folds as it goes.
   */
  #setExpandable(expandable: boolean): void {
    this.#head.disabled = !expandable;
    if (expandable) {
      this.#head.setAttribute("aria-expanded", this.element.getAttribute("data-open") as string);
      return;
    }
    this.element.setAttribute("data-open", "false");
    this.#head.removeAttribute("aria-expanded");
  }

  /**
   * Open the group now, for the wait that is about to start.
   *
   * The group opens itself from its mutation observer, which runs a tick after
   * the card is marked deferred. The approval prompt is drawn, and takes focus,
   * in the same tick as the mark, while the list is still out of the layout: the
   * focus is dropped and the scroll it would cause never happens. So the caller
   * that is about to draw the prompt opens the group first, and this marks the
   * wait as already answered for, so the observer's later refresh does not open
   * it again over a user who folded it.
   */
  reveal(): void {
    this.#openedForWait = true;
    this.setOpen(true);
  }

  /**
   * The panel of the running sub-agent the row names, or `null` when no step is
   * delegating right now. Only a step that is itself still running counts.
   */
  #delegating(): Element | null {
    for (const { element } of this.#steps) {
      const panel =
        element.getAttribute("data-status") === TOOL_CALL_STATUS.PENDING
          ? element.querySelector(RUNNING_SUBAGENT)
          : null;
      if (panel !== null) {
        return panel;
      }
    }
    return null;
  }

  /** The row's note naming a panel's sub-agent. */
  #delegationNote(panel: Element): string {
    const agent = panel.getAttribute("data-agent");
    return agent === null
      ? this.#strings.subAgentWorking
      : fillUiString(this.#strings.subAgentDelegatedTo, { agent });
  }

  /**
   * The panel the row's Stop acts on, or `null` for no Stop. The delegation the
   * row names, and no other while it names one. Naming none, the first that can
   * be stopped: a background task's own call settles while the task runs on. A
   * call the run's end interrupted has nothing left to stop.
   */
  #stopTarget(): Element | null {
    const named = this.#delegating();
    if (named !== null) {
      return named.matches(STOPPABLE) ? named : null;
    }
    for (const { element } of this.#steps) {
      const panel = element.querySelector(`.tool-call-subagent > ${STOPPABLE}`);
      if (panel !== null && element.getAttribute("data-status") !== TOOL_CALL_STATUS.INTERRUPTED) {
        return panel;
      }
    }
    return null;
  }

  /** Whether keyboard focus is on the row's Stop. */
  #stopFocused(): boolean {
    return (this.#stop.getRootNode() as Document | ShadowRoot).activeElement === this.#stop;
  }

  /** Draw the row's Stop, and a refused one's words, from the panel it acts on. */
  #refreshStop(panel: Element | null): void {
    if (panel !== null && panel !== this.#stopPanel) {
      if (this.#stopPanel !== null) {
        this.#stopPassedAt = performance.now();
      }
      this.#stopPanel = panel;
    }
    // A hidden button drops its focus to nothing; the row opening is `setOpen`'s.
    if (panel === null && this.#stopFocused()) {
      this.#head.focus({ preventScroll: true });
    }
    this.#stop.hidden = panel === null;
    // Not `disabled` while sending, which would drop the focus the press left.
    const sending = panel?.getAttribute("data-stop") === "sending";
    if (sending) {
      this.#stop.setAttribute("aria-disabled", "true");
    } else {
      this.#stop.removeAttribute("aria-disabled");
    }
    nameState(this.#stop, "tool-group-stop-sending", sending);
    const agent = panel?.getAttribute("data-agent") ?? null;
    // The button draws a mark alone, so it is always named.
    const label =
      agent === null ? this.#strings.stop : fillUiString(this.#strings.subAgentStop, { agent });
    this.#stop.setAttribute("aria-label", label);
    this.#stop.title = label;
    const refusal = panel?.getAttribute("data-stop-refusal") ?? null;
    this.#stopError.textContent = refusal;
    this.#stopError.hidden = refusal === null;
  }

  /** The open questions a user can answer now, each keyed by its task and question id. */
  #answerable(): ReadonlySet<string> {
    const keys = new Set<string>();
    for (const { element } of this.#steps) {
      const panel = element.querySelector(".tool-call-subagent > .subagent[data-answerable]");
      if (panel !== null) {
        keys.add(`${panel.getAttribute("data-task-id")}/${panel.getAttribute("data-answerable")}`);
      }
    }
    return keys;
  }

  /** One note on the row, opened by the CSS with a middle dot. */
  #note(text: string): HTMLSpanElement {
    const note = document.createElement("span");
    note.className = "tool-group-note";
    note.textContent = text;
    return note;
  }

  /** Redraw the row from the cards, for a change the cards do not announce. */
  refresh(): void {
    const strings = this.#strings;
    const steps = this.#steps;
    const statuses = steps.map((step) => step.element.getAttribute("data-status") ?? "");
    const open = steps.filter((_, i) => OPEN_STATUSES.has(statuses[i] as string));
    const count = (status: string): number => statuses.filter((s) => s === status).length;
    const failed = count(TOOL_CALL_STATUS.ERROR);
    const declined = count(TOOL_CALL_STATUS.DECLINED);
    const deferred = count(TOOL_CALL_STATUS.DEFERRED);
    const interrupted = count(TOOL_CALL_STATUS.INTERRUPTED);
    // A step is waiting on the user when its approval is pending on the server,
    // or when a question or confirmation is open on it. The second kind keeps
    // its status at running, so it is read off its own flag.
    const asking = steps.filter((step) => step.element.hasAttribute("data-asking")).length;
    const waiting = deferred + asking;
    // Approved, and held until an approval in another group is answered: nothing works here either.
    const held = open.length > 0 && open.every((step) => step.element.hasAttribute("data-held"));
    const total = steps.length;

    // Opens for a deferred step only. An approval renders inside its card, which
    // a folded group would hide; a question or confirmation renders beside the
    // group, in view, so there is nothing for it to open.
    if (deferred > 0 && !this.#openedForWait) {
      this.#openedForWait = true;
      this.setOpen(true);
    } else if (deferred === 0) {
      this.#openedForWait = false;
    }

    const questions = this.#answerable();
    const fresh = [...questions].some((key) => !this.#openedForQuestions.has(key));
    this.#openedForQuestions = questions;
    if (fresh) {
      this.setOpen(true);
    }

    let state: GroupState = "done";
    if (waiting > 0 || held) {
      state = "waiting";
    } else if (open.length > 0) {
      state = "running";
    } else if (failed > 0) {
      state = "error";
    } else if (count(TOOL_CALL_STATUS.DONE) === 0 && interrupted + declined > 0) {
      // A check says it worked, and here nothing did.
      state = interrupted > 0 ? "interrupted" : "declined";
    }
    this.element.setAttribute("data-state", state);
    // The state is also a part, because `::part()` takes no attribute selector;
    // the whole list is rewritten so the old modifier goes. Held has a name of its own,
    // since nothing in such a group is for the person to answer.
    const part = waiting === 0 && held ? "held" : state;
    this.element.setAttribute("part", `tool-group tool-group-${part}`);
    this.#icon.setAttribute("part", `tool-group-icon tool-group-icon-${part}`);
    this.element.setAttribute("data-count", String(total));

    const only = total === 1 ? steps[0] : undefined;
    this.#setExpandable(only === undefined || hasDetails(only.element, this.#display()));
    if (only !== undefined) {
      this.#label.textContent = only.label;
    } else {
      const template =
        state === "waiting"
          ? strings.toolGroupSteps
          : state === "running"
            ? strings.toolGroupWorking
            : strings.toolGroupWorked;
      this.#label.textContent = fillUiString(template, { count: total });
    }

    const notes: string[] = [];
    const delegating = this.#delegating();
    const current = open[0];
    // The delegation the row's note names, if it names one.
    let named: Element | null = null;
    if (waiting > 0) {
      notes.push(fillUiString(strings.toolGroupWaiting, { count: waiting }));
    } else if (held) {
      notes.push(strings.toolHeld);
    } else if (delegating !== null) {
      named = delegating;
      notes.push(this.#delegationNote(delegating));
    } else if (current !== undefined && total > 1) {
      notes.push(current.label);
    } else if (current?.element.getAttribute("data-preparing") === "") {
      notes.push(strings.toolPreparing);
    }
    const target = this.#stopTarget();
    if (target !== null && target !== named) {
      notes.push(this.#delegationNote(target));
    }
    if (failed > 0) {
      notes.push(fillUiString(strings.toolGroupFailed, { count: failed }));
    }
    if (declined > 0) {
      notes.push(fillUiString(strings.toolGroupDeclined, { count: declined }));
    }
    if (interrupted > 0) {
      notes.push(fillUiString(strings.toolGroupInterrupted, { count: interrupted }));
    }
    const elements = notes.map((text) => this.#note(text));
    // Of the folded row alone, as the pre-approved count is: opened, the card says it.
    if (steps.some((step) => step.element.hasAttribute("data-stopping"))) {
      const note = this.#note(strings.toolStopping);
      note.classList.add("tool-group-note--stopping");
      elements.push(note);
    }
    // A suffix of the folded row alone: an opened group shows the note on each
    // card, so the CSS drops this one while the group is open.
    const preApproved = steps.filter((step) =>
      step.element.hasAttribute("data-answered-by"),
    ).length;
    if (preApproved > 0) {
      const note = this.#note(fillUiString(strings.toolGroupPreApproved, { count: preApproved }));
      note.classList.add("tool-group-note--pre-approved");
      elements.push(note);
    }
    this.#meta.replaceChildren(...elements);
    this.#meta.hidden = elements.length === 0;
    this.#refreshStop(target);
  }
}
