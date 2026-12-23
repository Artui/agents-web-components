import { fillUiString } from "../ui/fill_ui_string.js";
import type { WidgetExport } from "./types.js";

/** What no file name may hold somewhere, with the marks that turn text around and could hide an ending. */
const UNSAFE = /[\p{Cc}\p{Cs}\p{Bidi_Control}\\/:*?"<>|]+/gu;

/** The longest name, in characters, that leaves room for an ending on any system. */
const LONGEST = 80;

/**
 * The file an export is saved as, without its ending: the widget's title and the
 * item's, less what a file name may not hold. `incomplete` is what one that lacks
 * data is called, so that the file still says so once it is passed on.
 */
export function exportFileName(exported: WidgetExport, incomplete: string): string {
  const titles = new Set([exported.title, exported.data.title]);
  const clean = [...titles]
    .filter((title) => title !== "")
    .join(" - ")
    .replace(UNSAFE, " ")
    .replace(/\s+/g, " ");
  const name =
    [...clean]
      .slice(0, LONGEST)
      .join("")
      .replace(/^[. ]+|[. ]+$/g, "") || "widget";
  return exported.withheld || exported.unread
    ? fillUiString(incomplete, { title: name }).replace(UNSAFE, " ")
    : name;
}
