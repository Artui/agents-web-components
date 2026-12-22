import type { UiStrings } from "../ui_strings.js";

/** How far from its foot a list still counts as at it: the transcript scroller's own slack. */
const FOOT_SLACK_PX = 4;

/** The faded foot of a cut report. The mask in child_session_report_styles.ts is as tall. */
const FADE_PX = 32;

/**
 * Put a report's drawn `body` behind a cut, with the button that opens and closes it.
 *
 * The stylesheet owns the height, so the cut falls on what is drawn and never on
 * the markdown. The button shows only while the body is taller than the cut, which
 * is measured again whenever the body's size changes: a resized or reopened panel,
 * a late font or image. An opened report stays open through all of them.
 *
 * What the cut hides stays reachable: focus landing past it or in its fade, or the
 * browser scrolling to it (find in page), opens the report where it stands.
 */
export function cutReport(
  body: HTMLElement,
  strings: Pick<UiStrings, "childReportMore" | "childReportLess">,
): readonly HTMLElement[] {
  const view = document.createElement("div");
  view.className = "child-report-view";
  view.setAttribute("data-cut", "");
  view.append(body);
  const toggle = document.createElement("button");
  toggle.type = "button";
  toggle.className = "child-report-toggle";
  toggle.setAttribute("part", "child-report-toggle");
  toggle.setAttribute("aria-expanded", "false");
  toggle.textContent = strings.childReportMore;
  toggle.hidden = true;
  // The cut's height as last drawn; an open report is measured against it.
  let limit = 0;
  let isOpen = false;

  const list = (): Element | null => view.closest(".messages");
  const atFoot = (): boolean => {
    const scroller = list();
    return (
      scroller !== null &&
      scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight <= FOOT_SLACK_PX
    );
  };
  // Make a change with `held` staying where it is on screen, or the list at its foot.
  // The transcript turns the browser's own scroll anchoring off, so nothing else does.
  const keep = (held: Element | "foot", change: () => void): void => {
    const wasAtFoot = atFoot();
    const top = held === "foot" ? 0 : held.getBoundingClientRect().top;
    change();
    const scroller = list();
    if (scroller !== null) {
      scroller.scrollTop =
        held === "foot"
          ? scroller.scrollHeight
          : scroller.scrollTop + held.getBoundingClientRect().top - top;
      // Growing below the reader leaves the foot with nothing scrolled, and the transcript
      // would throw them down with its next message: tell it to look again. Not for a
      // hidden list, whose sizes are all 0 and so read as the foot.
      if (wasAtFoot && scroller.clientHeight > 0) {
        scroller.dispatchEvent(new Event("scroll"));
      }
    }
  };
  const setOpen = (open: boolean, held: Element | "foot"): void => {
    isOpen = open;
    keep(held, () => {
      view.toggleAttribute("data-cut", !open);
      view.scrollTop = 0;
      toggle.setAttribute("aria-expanded", String(open));
      toggle.textContent = open ? strings.childReportLess : strings.childReportMore;
    });
  };

  toggle.addEventListener("click", () => {
    // Opening holds the top wherever the list stands; closing holds its foot, else the button.
    setOpen(!isOpen, !isOpen ? view : atFoot() ? "foot" : toggle);
  });
  body.addEventListener("focusin", (event) => {
    const { bottom } = (event.target as Element).getBoundingClientRect();
    const foot = bottom - body.getBoundingClientRect().top;
    if (!isOpen && !toggle.hidden && foot > view.clientHeight - FADE_PX) {
      setOpen(true, body);
    }
  });
  view.addEventListener("scroll", () => {
    if (!isOpen) {
      setOpen(true, body);
    }
  });

  const observer = new ResizeObserver(() => {
    // Leaving the document is a change of size too. A card that left while it had no
    // size is not reported, and takes its observer with it: nothing else holds one.
    if (!body.isConnected) {
      observer.disconnect();
      return;
    }
    if (!isOpen) {
      limit = view.clientHeight;
    }
    const fits = body.offsetHeight <= limit + 1;
    if (fits !== toggle.hidden) {
      keep(atFoot() ? "foot" : view, () => {
        toggle.hidden = fits;
      });
    }
  });
  observer.observe(body);
  return [view, toggle];
}
