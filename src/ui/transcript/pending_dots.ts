import { TOOL_CALL_STATUS } from "../../constants.js";
import type { UiStrings } from "../ui_strings.js";

/** How long text counts as streaming after its last delta: a model that stops mid-sentence is silent too. */
const TEXT_PAUSE_MS = 2000;

/** How long the end of a text or of reasoning may stay bare, so the dots do not flash before what follows it. */
const SETTLE_MS = 300;

/** How long a run may send no event before the dots say that it is still going, whatever else moves. */
const QUIET_MS = 30_000;

const PENDING_CARD = `.tool-call[data-status="${TOOL_CALL_STATUS.PENDING}"]`;

/** A card that says it is finishing its last step, after Stop. */
const STOPPING = ".tool-call[data-stopping]";

/** What the dots need from the transcript they stand in. */
export interface PendingDotsHost {
  /** The message list, whose every change is watched. */
  readonly messages: HTMLElement;
  /** The open answer group, opened if there is none. */
  readonly group: () => HTMLElement;
  /** The resolved string table, read as the dots are drawn. */
  readonly strings: () => UiStrings;
  /** Told once the dots or their line were added, which grows the list. */
  readonly grew: () => void;
  /** Told whether any prompt is open, each time one opens or closes and when the run is over. */
  readonly asking: (asking: boolean) => void;
}

/**
 * The dots at the foot of the open answer, and the one rule for when they show:
 * while the run is live, no person is being waited for, and nothing at the foot
 * already moves, or the run has gone quiet under what does: a call that hangs
 * spins as one that works. Not under a card that says it is finishing its last
 * step, which is the answer already. They stay last whatever is appended.
 *
 * The rule is read again on every change to the message list, so nothing that
 * draws there has to call it. Only what the list does not show is told to it:
 * the run's start and end, its events, its text, and a prompt that is open.
 *
 * Owned one-to-one by a `Transcript`, and holding no state outside the instance.
 */
export class PendingDots {
  readonly #host: PendingDotsHost;
  /** The `pending` slot around the dots, while they show. */
  #slot: HTMLSlotElement | null = null;
  #live = false;
  /** The calls a person is being asked about; `undefined` is a prompt that names none. */
  readonly #asking = new Set<string | undefined>();
  /** Runs while text counts as streaming, or has only just ended. */
  #held: ReturnType<typeof setTimeout> | undefined;
  /** Runs from each event to the point where the run has gone quiet. */
  #untilQuiet: ReturnType<typeof setTimeout> | undefined;
  #quiet = false;

  constructor(host: PendingDotsHost) {
    this.#host = host;
    new MutationObserver(() => this.#update()).observe(host.messages, {
      attributeFilter: ["data-status", "data-streaming"],
      childList: true,
      subtree: true,
    });
  }

  /** The run, or a further round of it, was asked for: it is live until {@link stop}. */
  start(): void {
    this.#live = true;
    this.#release();
    this.heard();
    this.#update();
  }

  /** The run is over, however it ended, and so is any prompt it left open. */
  stop(): void {
    this.#live = false;
    this.#asking.clear();
    this.#host.asking(false);
    this.#release();
    clearTimeout(this.#untilQuiet);
    this.#hide();
  }

  /** An event arrived, so the run is not quiet. Taking the line away has the rule read again. */
  heard(): void {
    clearTimeout(this.#untilQuiet);
    this.#quiet = false;
    this.#slot?.querySelector(".pending-quiet")?.remove();
    this.#untilQuiet = setTimeout(() => {
      this.#quiet = true;
      this.#update();
    }, QUIET_MS);
  }

  /** Text arrived, or the round's stream ended and what follows is this page's to do. */
  streamed(): void {
    this.#hold(TEXT_PAUSE_MS);
  }

  /**
   * A text or the reasoning ended, and the next event is likely on its way.
   * Dots that already show stay: a text that carried nothing never took them down.
   */
  settling(): void {
    if (this.#slot === null) {
      this.#hold(SETTLE_MS);
    }
  }

  /** A prompt opened on `callId`, or closed. The wait for a person is not the run's silence. */
  setAsking(callId: string | undefined, asking: boolean): void {
    if (asking) {
      this.#asking.add(callId);
    } else {
      this.#asking.delete(callId);
      this.heard();
    }
    this.#host.asking(this.#asking.size > 0);
    this.#update();
  }

  /** The last element of `group` that is not the dots. */
  lastDrawn(group: HTMLElement): Element | null {
    const last = group.lastElementChild;
    return last !== null && last === this.#slot ? last.previousElementSibling : last;
  }

  #hide(): void {
    this.#slot?.remove();
    this.#slot = null;
  }

  #hold(ms: number): void {
    this.#release();
    this.#held = setTimeout(() => {
      this.#held = undefined;
      this.#update();
    }, ms);
    this.#update();
  }

  #release(): void {
    clearTimeout(this.#held);
    this.#held = undefined;
  }

  /** The rule. */
  #update(): void {
    if (!this.#live) {
      return;
    }
    if (this.#asking.size > 0 || this.#held !== undefined) {
      this.#hide();
      return;
    }
    const group = this.#host.group();
    const foot = this.lastDrawn(group);
    if (moves(foot) && (!this.#quiet || foot.matches(STOPPING) || foot.querySelector(STOPPING))) {
      this.#hide();
      return;
    }
    const slot = this.#slot ?? this.#draw();
    this.#slot = slot;
    const placed = slot.parentElement === group && slot.nextElementSibling === null;
    // Moved only when something stands below it: an insertion starts the dots' animation over.
    if (!placed) {
      group.append(slot);
    }
    const said = this.#sayQuiet(slot);
    if (!placed || said) {
      this.#host.grew();
    }
  }

  /** The line beside the dots once the run is quiet. Returns whether it was added now. */
  #sayQuiet(slot: HTMLSlotElement): boolean {
    if (!this.#quiet || slot.querySelector(".pending-quiet") !== null) {
      return false;
    }
    const line = document.createElement("span");
    line.className = "pending-quiet";
    line.setAttribute("part", "pending-quiet");
    line.textContent = this.#host.strings().stillWorking;
    slot.firstElementChild?.append(line);
    return true;
  }

  /**
   * The whole indicator is the fallback of a `pending` slot, so a host's own
   * loader replaces it. The screen-reader announcement is the announcer's and
   * does not depend on which of the two is drawn.
   */
  #draw(): HTMLSlotElement {
    const pending = document.createElement("div");
    pending.className = "pending";
    pending.setAttribute("part", "pending");
    pending.setAttribute("role", "status");
    pending.setAttribute("aria-label", this.#host.strings().thinking);
    for (let i = 0; i < 3; i += 1) {
      const dot = document.createElement("span");
      dot.className = "pending-dot";
      pending.appendChild(dot);
    }
    const slot = document.createElement("slot");
    slot.name = "pending";
    // A box of its own, so a host's loader is not stretched across the answer
    // column the way a bare child of it would be, and one that asks for the
    // full width still gets it.
    slot.style.display = "flex";
    slot.appendChild(pending);
    return slot;
  }
}

/** Whether `element`, the foot of the answer, shows by its own animation that the run goes on. */
function moves(element: Element | null): element is Element {
  if (element === null) {
    return false;
  }
  return (
    element.matches(`.thoughts[data-streaming], ${PENDING_CARD}`) ||
    (element.matches(".tool-group") &&
      element.querySelector(`.tool-group-list > ${PENDING_CARD}`) !== null)
  );
}
