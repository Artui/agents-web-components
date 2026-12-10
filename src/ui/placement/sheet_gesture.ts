/** What the sheet's drag needs from its host. It reads no attributes: every live value is a getter. */
export interface SheetGestureOptions {
  /** The grab handle above the header. */
  readonly handle: HTMLElement;
  /** The panel's header; a press on one of its controls stays that control's. */
  readonly header: HTMLElement;
  /** The strip the closed sheet rests as; a swipe up on it, or on the handle, opens. */
  readonly strip: HTMLElement;
  /** Whether the sheet rests on its strip, read at each press. */
  readonly peeking: () => boolean;
  /** A swipe up from the strip ended: open at the first detent. */
  readonly open: () => void;
  /** The scrolling messages list, which hands a downward pan at its top to the sheet. */
  readonly list: HTMLElement;
  /** The sheet itself, measured at the press so a drag starts from the height on screen. */
  readonly panel: HTMLElement;
  /** The resting heights as ascending fractions of the basis, read at each release. */
  readonly detents: () => readonly number[];
  /** Whether a drag below the lowest detent closes the sheet rather than snapping back. */
  readonly dismissible: () => boolean;
  /** The height of detent 1, in CSS px. */
  readonly basis: () => number;
  /** The sheet's height during a drag, in CSS px, per move. */
  readonly drag: (height: number) => void;
  /** The drag ended at this detent, which may be the one it started at. */
  readonly settle: (detent: number) => void;
  /** The drag ended below the lowest detent of a dismissible sheet. */
  readonly close: () => void;
  /** Aborting removes every listener, mid-drag included, and calls nothing. */
  readonly signal: AbortSignal;
}

/** Travel, in px, before a press on the handle or header becomes a drag rather than a press. */
const DRAG_THRESHOLD = 4;

/** Release speed, in px/ms, above which the sheet goes one detent in the drag's direction. */
const FLICK_SPEED = 0.5;

/** How far back from the release, in ms, its speed is measured over. */
const VELOCITY_WINDOW = 100;

/** The shortest span, in ms, that says anything about speed: a few px in less reads as a flick. */
const MIN_ELAPSED = 1;

/** The header's own controls, as in panel_drag.ts: a drag started on one would steal its press. */
const CONTROLS = "button, a[href], input, select, textarea, [contenteditable]";

interface Sample {
  readonly y: number;
  readonly t: number;
}

/**
 * Let the user resize a bottom sheet by dragging its handle or header, or by
 * pulling down on the messages list while it is scrolled to the top.
 *
 * JS animates nothing: each move hands the host a height, and the release
 * hands it a detent (or a close) for the CSS transition to settle on. A tap
 * that never crosses the threshold calls nothing; a drag calls drag() one or
 * more times, then exactly one of settle() or close(). On the strip there is
 * no height to drag: a press that travels up past the threshold calls open().
 */
export function enableSheetGesture(options: SheetGestureOptions): void {
  const { handle, header, strip, list, signal } = options;
  let start = 0;
  let originY = 0;
  let floor = Number.NEGATIVE_INFINITY;
  let samples: Sample[] = [];

  // A drag from the list may only shrink the sheet (floor = originY): pulling back up scrolls.
  const begin = (y: number, t: number, fromList: boolean): void => {
    start = options.panel.offsetHeight;
    originY = y;
    floor = fromList ? y : Number.NEGATIVE_INFINITY;
    samples = [{ y, t }];
  };
  const heightAt = (y: number): number =>
    Math.min(Math.max(start - (Math.max(y, floor) - originY), 0), options.basis());
  const recent = (now: number): Sample[] =>
    samples.filter((sample) => now - sample.t <= VELOCITY_WINDOW);
  const move = (y: number, t: number): void => {
    samples = recent(t);
    samples.push({ y, t });
    options.drag(heightAt(y));
  };
  // Pruned again at the release: a drag held still before letting go has no speed left.
  const speedAt = (t: number): number => {
    const kept = recent(t);
    const first = kept[0];
    const last = kept[kept.length - 1] as Sample;
    if (first === undefined || last.t - first.t < MIN_ELAPSED) {
      return 0;
    }
    return (last.y - first.y) / (last.t - first.t);
  };
  const release = (y: number, t: number): void => {
    const speed = speedAt(t);
    const fraction = heightAt(y) / options.basis();
    const target = restingPoint(fraction, speed, options.detents(), options.dismissible());
    if (target === 0) {
      options.close();
    } else {
      options.settle(target);
    }
  };

  // The handle is a button with its own click; a drag that ends on it must not also press it.
  const swallow = (click: Event): void => {
    click.stopImmediatePropagation();
    click.preventDefault();
  };
  const suppressClick = (target: EventTarget): void => {
    target.addEventListener("click", swallow, { capture: true, once: true, signal });
    setTimeout(() => target.removeEventListener("click", swallow, { capture: true }), 0);
  };

  // One pointer owns a drag: a second press, or another pointer's up, must not end it twice.
  let pressed = false;
  const onPointerDown = (event: PointerEvent): void => {
    if (pressed || event.button !== 0 || onControl(event, header)) {
      return;
    }
    pressed = true;
    const id = event.pointerId;
    const pressY = event.clientY;
    const pressedOn = event.currentTarget as EventTarget;
    const peeking = options.peeking();
    let dragging = false;
    const done = new AbortController();
    const scoped = { signal: done.signal };
    signal.addEventListener("abort", () => done.abort(), scoped);
    begin(pressY, event.timeStamp, false);
    window.addEventListener(
      "pointermove",
      (next: PointerEvent) => {
        if (next.pointerId !== id) {
          return;
        }
        if (peeking) {
          dragging ||= pressY - next.clientY >= DRAG_THRESHOLD;
        } else if (dragging || Math.abs(next.clientY - pressY) >= DRAG_THRESHOLD) {
          dragging = true;
          move(next.clientY, next.timeStamp);
        }
      },
      scoped,
    );
    const end = (up: PointerEvent): void => {
      if (up.pointerId !== id) {
        return;
      }
      pressed = false;
      done.abort();
      if (dragging) {
        suppressClick(pressedOn);
        if (peeking) {
          options.open();
        } else {
          release(up.clientY, up.timeStamp);
        }
      }
    };
    // On window: a fast drag outruns the handle. pointercancel is routine on touch (a system gesture).
    window.addEventListener("pointerup", end, scoped);
    window.addEventListener("pointercancel", end, scoped);
    event.preventDefault();
  };
  handle.addEventListener("pointerdown", onPointerDown, { signal });
  header.addEventListener("pointerdown", onPointerDown, { signal });
  strip.addEventListener("pointerdown", onPointerDown, { signal });

  // A pan on the list sends pointercancel, so the handoff is touch events, decided on the first
  // move: once a scroll has begun, later moves are not cancelable. The first finger owns it.
  let touch: "pending" | "sheet" | "list" = "list";
  let finger = 0;
  let lastY = 0;
  let lastT = 0;
  let pulled = false;
  const ours = (touches: TouchList): Touch | undefined =>
    Array.from(touches).find((point) => point.identifier === finger);
  list.addEventListener(
    "touchstart",
    (event: TouchEvent) => {
      if (touch === "sheet") {
        return;
      }
      const point = event.touches[0] as Touch;
      touch = event.touches.length === 1 && list.scrollTop <= 0 ? "pending" : "list";
      finger = point.identifier;
      lastY = point.clientY;
      lastT = event.timeStamp;
    },
    { signal, passive: true },
  );
  list.addEventListener(
    "touchmove",
    (event: TouchEvent) => {
      if (touch === "list") {
        return;
      }
      const y = (ours(event.touches) as Touch).clientY;
      if (touch === "pending") {
        touch = y > lastY && event.cancelable ? "sheet" : "list";
        pulled = false;
        begin(lastY, lastT, true);
      }
      if (touch === "sheet") {
        event.preventDefault();
        if (pulled || y - originY >= DRAG_THRESHOLD) {
          pulled = true;
          move(y, event.timeStamp);
        }
      }
    },
    { signal, passive: false },
  );
  const touchEnd = (event: TouchEvent): void => {
    const point = ours(event.changedTouches);
    if (point === undefined) {
      return;
    }
    if (touch === "sheet" && pulled) {
      release(point.clientY, event.timeStamp);
    }
    touch = "list";
  };
  list.addEventListener("touchend", touchEnd, { signal });
  list.addEventListener("touchcancel", touchEnd, { signal });
}

/**
 * Where a release at this fraction and speed (px/ms, positive downward) rests: a
 * detent, or 0 for closed. A flick goes one detent past the release point in its
 * direction; otherwise the nearest detent wins, with closed a candidate at 0 when
 * the sheet is dismissible, so a sheet released nearer closed than its lowest
 * detent closes and one released just below it snaps back.
 */
function restingPoint(
  fraction: number,
  speed: number,
  detents: readonly number[],
  dismissible: boolean,
): number {
  const stops = dismissible ? [0, ...detents] : [...detents];
  if (speed > FLICK_SPEED) {
    const below = stops.filter((stop) => stop < fraction);
    return below.length > 0 ? (below[below.length - 1] as number) : (stops[0] as number);
  }
  if (speed < -FLICK_SPEED) {
    return stops.find((stop) => stop > fraction) ?? (stops[stops.length - 1] as number);
  }
  return stops.reduce((best, stop) =>
    Math.abs(stop - fraction) < Math.abs(best - fraction) ? stop : best,
  );
}

/** Whether the press landed on a control inside the header, by composed path so slotted controls count. */
function onControl(event: PointerEvent, header: HTMLElement): boolean {
  const path = event.composedPath();
  const index = path.indexOf(header);
  return (
    index > 0 &&
    path.slice(0, index).some((node) => node instanceof Element && node.matches(CONTROLS))
  );
}
