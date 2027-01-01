import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { ELEMENT_TAG } from "../../src/constants.js";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import type { ThreadMeta } from "../../src/core/conversation_store.js";
import { defineChat } from "../../src/core/define_chat.js";
import { CheckpointMenu } from "../../src/ui/history/checkpoint_menu.js";
import { ThreadDrawer } from "../../src/ui/history/thread_drawer.js";
import { inkContrast } from "../helpers/ink_contrast.js";

const again = async (): Promise<void> => {};
const ROW: ThreadMeta = { threadId: "t1", title: "Flights", updatedAt: Date.now(), preview: "" };

/** The sheet of a chat this wide, with `panel` in place of its own. */
function put(panel: HTMLElement, width: string, theme: string): ShadowRoot {
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  el.setAttribute("endpoint", "/agent/");
  el.setAttribute("placement", "embedded");
  el.setAttribute("theme", theme);
  el.style.width = width;
  el.style.height = "500px";
  document.body.append(el);
  const root = el.shadowRoot as ShadowRoot;
  root.querySelector(`.${panel.className}`)?.replaceWith(panel);
  return root;
}

const find = (root: ShadowRoot, part: string): HTMLElement =>
  root.querySelector(`[part~="${part}"]`) as HTMLElement;

describe("what a list says beside its rows (real browser)", () => {
  let drawer: ThreadDrawer;
  let menu: CheckpointMenu;

  beforeAll(() => {
    defineChat();
  });

  beforeEach(() => {
    sessionStorage.clear();
    const ignore = (): void => {};
    drawer = new ThreadDrawer({
      onSelect: ignore,
      onNew: ignore,
      onRename: ignore,
      onDelete: ignore,
    });
    menu = new CheckpointMenu(ignore);
  });

  afterEach(() => {
    document.body.replaceChildren();
  });

  it.each(["260px", "470px"])("keeps the drawer's failure inside the panel at %s", (width) => {
    const root = put(drawer.element, width, "light");
    drawer.open();
    drawer.setThreads([ROW], "", again);
    const panel = find(root, "drawer-panel");
    const button = find(root, "load-failure-retry").getBoundingClientRect();
    expect(panel.scrollWidth).toBeLessThanOrEqual(panel.clientWidth);
    expect(button.height).toBeGreaterThan(0);
    expect(find(root, "load-failure").getBoundingClientRect().bottom).toBeLessThanOrEqual(
      find(root, "drawer-list").getBoundingClientRect().top,
    );
  });

  it("takes no room in either panel while it says nothing", () => {
    const root = put(drawer.element, "470px", "light");
    drawer.setThreads([ROW], "");
    expect(find(root, "list-notice").offsetHeight).toBe(0);

    const other = put(menu.element, "470px", "light");
    menu.setRuns([]);
    menu.open();
    const title = find(other, "checkpoints-header").getBoundingClientRect();
    const list = find(other, "checkpoints-list").getBoundingClientRect();
    const gap = Number.parseFloat(getComputedStyle(menu.element).rowGap);
    // The panel opens at a scale, so the distance is compared in layout pixels.
    const scale = title.height / find(other, "checkpoints-header").offsetHeight;
    expect((list.top - title.bottom) / scale).toBeCloseTo(gap, 0);
  });

  it("keeps the checkpoints' failure inside the panel", () => {
    const root = put(menu.element, "260px", "light");
    menu.open();
    menu.setFailed(again);
    expect(menu.element.scrollWidth).toBeLessThanOrEqual(menu.element.clientWidth);
    expect(find(root, "load-failure-retry").offsetHeight).toBeGreaterThan(0);
  });

  it.each(["light", "dark"])("draws a refusal legibly in a %s panel, in its width", (theme) => {
    const root = put(drawer.element, "260px", theme);
    drawer.open();
    drawer.setThreads([ROW], "");
    drawer.setRefused("t1", "delete", "x".repeat(200));
    const line = find(root, "drawer-row-refused");
    expect(line.scrollWidth).toBeLessThanOrEqual(line.clientWidth);
    expect(inkContrast(line)).toBeGreaterThanOrEqual(4.5);
  });
});
