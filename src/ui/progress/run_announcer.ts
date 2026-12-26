import { ANNOUNCE_CLEAR_MS } from "../../constants.js";

/**
 * The screen-reader-only status region, and the one short thing it says at a
 * time about how a run is going.
 *
 * The transcript cannot do this job. It is rewritten on every animation frame
 * while an answer streams, so as a live region it re-announced the whole
 * answer tens of times per turn -- not merely unhelpful but actively hostile.
 * The published fix for this exact bug (Microsoft's Bot Framework WebChat
 * #3236) is architectural rather than a matter of tuning attributes: demote the
 * visible transcript out of live-region duty and put one synthesised status per
 * event into a separate invisible region. MDN and Scott O'Hara prescribe the
 * same empty-region-then-inject shape.
 *
 * Roughly four calls land per turn -- responding, answered, a card is waiting,
 * stopped or failed -- so the user is told what happened and reads the answer
 * itself by navigating the log, at their own pace, rather than having it
 * shouted at them a token at a time.
 *
 * Owned one-to-one by an `<ag-ui-chat>`, and holding no state outside the
 * instance. The element places {@link region} in its shadow root.
 */
export class RunAnnouncer {
  /** The invisible `role="status"` region the statuses are written into. */
  readonly region: HTMLDivElement = document.createElement("div");
  /** Pending clear of {@link region}, or repeat of its words; see {@link announce}. */
  #timer: ReturnType<typeof setTimeout> | null = null;
  /** The words last announced. */
  #said = "";

  /** Stamp the region's live-region semantics, before the element places it. */
  mount(): void {
    this.region.className = "sr-only";
    this.region.setAttribute("role", "status");
    this.region.setAttribute("aria-live", "polite");
    // Atomic: each announcement replaces the last and is read whole. Without
    // it a reader may announce only the changed words between two statuses.
    this.region.setAttribute("aria-atomic", "true");
  }

  /**
   * Say one short thing to a screen reader, without touching the transcript.
   *
   * A reader announces a live region when its content *changes*, so the region
   * is cleared after each status, which also keeps a stale one from being read
   * later. The same words again before that are no change, so they are taken out
   * now and said once the region has been empty for as long.
   */
  announce(message: string): void {
    const again = this.#timer !== null && message === this.#said;
    this.dispose();
    this.#said = message;
    this.region.textContent = again ? "" : message;
    this.#timer = setTimeout(() => {
      this.#timer = null;
      if (again) {
        this.announce(message);
      } else {
        this.region.textContent = "";
      }
    }, ANNOUNCE_CLEAR_MS);
  }

  /** Cancel what is pending, so no timer outlives the element's connection. */
  dispose(): void {
    if (this.#timer !== null) {
      clearTimeout(this.#timer);
      this.#timer = null;
    }
  }
}
