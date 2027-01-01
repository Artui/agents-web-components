import { RowTimes } from "../../core/row_times.js";
import type { RunRow } from "../../core/run_index.js";
import { FocusTrap } from "../shell/focus_trap.js";
import { textButton } from "../shell/text_button.js";
import { DEFAULT_UI_STRINGS, type UiStrings } from "../ui_strings.js";
import { ListNotice } from "./list_notice.js";
import { type RelativeTimeFormatter, relativeTime } from "./relative_time.js";

/** How the host continues a picked run. */
export type CheckpointVerb = "resume" | "fork";

/** The run's first message, or `null` where the row has no words to show. */
function previewOf(run: RunRow): string | null {
  return run.preview !== undefined && run.preview !== null && run.preview !== ""
    ? run.preview
    : null;
}

/**
 * A preview reduced to what the row puts on screen, for comparing two rows.
 *
 * Whitespace is collapsed because the rendered row collapses it anyway, so two
 * previews that differ only there are one label to the eye. Case is kept: two
 * spellings a person can tell apart are two labels, and an id beside them would
 * answer a question nobody asked.
 */
function asShown(preview: string): string {
  return preview.replace(/\s+/g, " ").trim();
}

/**
 * The checkpoint panel: continuable runs, each offering **fork**, and **resume**
 * on the newest run of the conversation on screen.
 *
 * Deliberately separate from the thread drawer: a thread is a conversation you
 * switch to, a checkpoint is a run you continue from, and one thread holds
 * many. One list would make "resume" read as "open", when resuming starts a new
 * run seeded from a snapshot.
 *
 * The host feeds only rows the server marked `continuable`, a run without a
 * snapshot having nothing to resume from. Pure DOM, like {@link SkillsMenu}:
 * append {@link element}, toggle it, feed {@link setRuns}, act on
 * {@link onPick}.
 */
export class CheckpointMenu {
  /** The panel root. Append to the chat shell; hidden until opened. */
  readonly element: HTMLDivElement;

  readonly #onPick: (runId: string, verb: CheckpointVerb) => void;
  readonly #list: HTMLDivElement;
  readonly #heading: HTMLSpanElement;
  readonly #times = new RowTimes((timestamp) => this.#formatTime(timestamp));
  /** Keeps Tab in the panel, and restores focus on close. */
  readonly #focusTrap: FocusTrap;
  #formatRelativeTime: () => RelativeTimeFormatter | null = () => null;
  #strings: UiStrings;
  #runs: readonly RunRow[] = [];
  #resumable: string | null = null;
  /** Says over the rows that they are being read, or could not be. */
  readonly #notice = new ListNotice();
  /** Reads the runs again, while they are known to have failed. */
  #again: (() => Promise<void>) | null = null;

  constructor(
    onPick: (runId: string, verb: CheckpointVerb) => void,
    strings: UiStrings = DEFAULT_UI_STRINGS,
  ) {
    this.#onPick = onPick;
    this.#strings = strings;

    this.element = document.createElement("div");
    this.element.className = "checkpoints";
    this.element.setAttribute("part", "checkpoints");
    this.element.setAttribute("role", "dialog");
    this.element.setAttribute("aria-label", strings.checkpoints);
    // Focusable as a fallback: with no continuable runs the panel holds no
    // controls at all, and a dialog that cannot take focus strands the
    // keyboard user outside it with no way back except Tab-ing blind.
    this.element.tabIndex = -1;
    this.element.hidden = true;
    this.#focusTrap = new FocusTrap(this.element);

    const header = document.createElement("div");
    header.className = "checkpoints-header";
    header.setAttribute("part", "checkpoints-header");
    this.#heading = document.createElement("span");
    this.#heading.className = "checkpoints-title";
    this.#heading.setAttribute("part", "checkpoints-title");
    this.#heading.textContent = strings.checkpoints;
    header.append(this.#heading);

    this.#list = document.createElement("div");
    this.#list.className = "checkpoints-list";
    this.#list.setAttribute("part", "checkpoints-list");

    this.element.append(header, this.#notice.element, this.#list);
    this.element.addEventListener("keydown", (event) => this.#onKeydown(event));
  }

  /**
   * Replace the rows. The host passes only `continuable` runs, and the id of the
   * one that offers Resume: resuming any run but its thread's newest would cut
   * the turns after it. Without one, no row offers it.
   */
  setRuns(runs: readonly RunRow[], resumable: string | null = null): void {
    this.#runs = runs;
    this.#resumable = resumable;
    this.#again = null;
    if (this.#notice.clear()) {
      this.element.focus();
    }
    this.#render();
  }

  /** The runs are being read: without rows, say so once it takes a moment, and not that there are none. */
  setLoading(): void {
    if (this.#runs.length === 0) {
      this.#notice.loading(this.#strings.checkpointsLoading);
      this.#render();
    }
  }

  /**
   * The runs could not be read: the rows there are stay, under a line that says so, whose button
   * calls `again`, which must not reject.
   */
  setFailed(again: () => Promise<void>): void {
    this.#again = again;
    this.#drawFailure();
    this.#render();
  }

  #drawFailure(): void {
    if (this.#again !== null) {
      const { checkpointsUnavailable, checkpointsOutdated, tryAgain } = this.#strings;
      this.#notice.failed(
        this.#runs.length === 0 ? checkpointsUnavailable : checkpointsOutdated,
        tryAgain,
        this.#again,
      );
    }
  }

  /**
   * Where to read the host's timestamp formatter, `null` for the built-in. Read
   * at every write, since a host may set the property at any time.
   *
   * The built-in is deliberately locale-neutral -- it words the time from the
   * component's strings, without `Intl`, so it never disagrees with a host's own
   * formatting by guessing a locale. That is a defensible default and a poor
   * requirement, so this is the way out.
   */
  readRelativeTimeFormatter(read: () => RelativeTimeFormatter | null): void {
    this.#formatRelativeTime = read;
  }

  /** This row's timestamp, through the host's formatter when it set one. */
  #formatTime(timestamp: number): string {
    const format = this.#formatRelativeTime();
    return format !== null ? format(timestamp) : relativeTime(timestamp, Date.now(), this.#strings);
  }

  /** Re-localize a panel built before the host's strings resolved. */
  setStrings(strings: UiStrings): void {
    this.#strings = strings;
    this.element.setAttribute("aria-label", strings.checkpoints);
    this.#heading.textContent = strings.checkpoints;
    this.#drawFailure();
    this.#render();
  }

  open(): void {
    if (this.open_) {
      return;
    }
    // Remember what had focus so it is restored on close, then move focus into
    // the panel so a keyboard user lands inside the dialog rather than being
    // left behind it. The thread drawer already does this; a dialog that takes
    // no focus is one a keyboard user cannot reach and a screen reader does not
    // announce, however correct its role and label.
    this.#focusTrap.capture();
    this.element.hidden = false;
    this.#followTimes();
    (this.#focusTrap.focusables()[0] ?? this.element).focus();
  }

  close(): void {
    if (!this.open_) {
      return;
    }
    this.element.hidden = true;
    this.#followTimes();
    this.#focusTrap.restore();
  }

  /** Stop the clock of the rows' times: the chat left the page. Its next draw starts it again. */
  stopTimes(): void {
    this.#times.follow(false);
  }

  /** Keep the rows' times current while they are open and on the page. */
  #followTimes(): void {
    this.#times.follow(this.open_ && this.element.isConnected);
  }

  /** Escape closes; Tab is trapped so focus cannot wander behind the dialog. */
  #onKeydown(event: KeyboardEvent): void {
    if (event.key === "Escape") {
      event.stopPropagation();
      this.close();
      return;
    }
    this.#focusTrap.onKeydown(event);
  }

  get open_(): boolean {
    return !this.element.hidden;
  }

  #render(): void {
    this.#times.clear();
    this.#drawList();
    this.#followTimes();
  }

  #drawList(): void {
    this.#list.replaceChildren();
    if (this.#runs.length === 0 && this.#notice.pending) {
      return;
    }
    if (this.#runs.length === 0) {
      const empty = document.createElement("div");
      empty.className = "checkpoints-empty";
      empty.setAttribute("part", "checkpoints-empty");
      empty.textContent = this.#strings.noCheckpoints;
      this.#list.append(empty);
      return;
    }
    const repeated = this.#repeatedPreviews();
    for (const run of this.#runs) {
      this.#list.append(this.#row(run, repeated));
    }
  }

  /**
   * The previews more than one row shows.
   *
   * A preview identifies a run only while it is that run's alone. A real index
   * answered with five runs opening on the same sentence, so those rows read
   * alike, as bare timestamps do. Where the words repeat the short id comes
   * back, and where they do not the row is left as it is.
   */
  #repeatedPreviews(): ReadonlySet<string> {
    const seen = new Set<string>();
    const repeated = new Set<string>();
    for (const run of this.#runs) {
      const preview = previewOf(run);
      if (preview === null) {
        continue;
      }
      const shown = asShown(preview);
      if (seen.has(shown)) {
        repeated.add(shown);
      }
      seen.add(shown);
    }
    return repeated;
  }

  #row(run: RunRow, repeated: ReadonlySet<string>): HTMLDivElement {
    const row = document.createElement("div");
    row.className = "checkpoint-row";
    row.setAttribute("part", "checkpoint-row");

    const preview = previewOf(run);
    const started = run.started_at === null ? null : Date.parse(run.started_at);

    const label = document.createElement("span");
    label.className = "checkpoint-label";
    label.setAttribute("part", "checkpoint-label");
    // What the run was about, if the server says. Otherwise the time, and only
    // then the id — a person recognises the first, reads the second, and
    // recognises nothing at all in the third.
    label.textContent = preview ?? run.run_id;
    if (preview === null && started !== null) {
      this.#times.write(label, started);
    }
    row.append(label);

    if (preview !== null && started !== null) {
      // Demoted to a chip: with words in the label the time is no longer what
      // identifies the run, but it still orders it.
      const when = document.createElement("span");
      when.className = "checkpoint-time";
      when.setAttribute("part", "checkpoint-time");
      this.#times.write(when, started);
      row.append(when);
    }

    // The id, for a row whose label does not identify the run on its own: two
    // runs a few seconds apart both read "just now", and words another row also
    // opens with name neither of them. Picking between either pair is picking
    // blind. Shown rather than left in a tooltip, since a hover is not an
    // identity either — and eight characters beats a full id on the row. A
    // label that already is the id needs no second copy, and a run that arrived
    // without one has nothing better to offer than the words it shares.
    const ambiguous = preview === null ? started !== null : repeated.has(asShown(preview));
    if (ambiguous && run.run_id !== "") {
      const short = document.createElement("span");
      short.className = "checkpoint-id";
      short.setAttribute("part", "checkpoint-id");
      short.textContent = run.run_id.slice(0, 8);
      short.title = run.run_id;
      row.append(short);
    }

    if (run.parent_run_id !== null) {
      // Lineage, so a branch doesn't read as a duplicate of its parent.
      const branch = document.createElement("span");
      branch.className = "checkpoint-branch";
      branch.setAttribute("part", "checkpoint-branch");
      branch.textContent = this.#strings.forkedRun;
      branch.title = run.parent_run_id;
      row.append(branch);
    }

    const actions = document.createElement("span");
    actions.className = "checkpoint-actions";
    actions.setAttribute("part", "checkpoint-actions");
    if (run.run_id === this.#resumable) {
      actions.append(this.#action(run.run_id, "resume", this.#strings.resumeRun));
    }
    actions.append(this.#action(run.run_id, "fork", this.#strings.forkRun));
    row.append(actions);
    return row;
  }

  #action(runId: string, verb: CheckpointVerb, label: string): HTMLButtonElement {
    const names = `checkpoint-action checkpoint-${verb}`;
    const main = verb === "resume" ? " skill-editor-btn--primary" : "";
    const button = textButton(names + main, names, label);
    button.addEventListener("click", () => {
      this.close();
      this.#onPick(runId, verb);
    });
    return button;
  }
}
