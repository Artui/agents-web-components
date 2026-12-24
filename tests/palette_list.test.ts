import { afterEach, describe, expect, it } from "vitest";
import { PaletteList } from "../src/ui/composer/palette_list.js";

afterEach(() => {
  document.body.replaceChildren();
});

function list(id = "menu", input: HTMLElement = document.createElement("textarea")) {
  const element = document.createElement("div");
  element.id = id;
  element.hidden = true;
  document.body.append(element);
  const chosen: string[] = [];
  const palette = new PaletteList(element, ["Enter"], input);
  const show = (...names: string[]) =>
    palette.show(
      names.map((name) => ({ item: PaletteList.item("row"), choose: () => chosen.push(name) })),
    );
  const press = (key: string) => palette.onKeydown(new KeyboardEvent("keydown", { key }));
  const active = () =>
    [...element.children].findIndex((row) => row.getAttribute("aria-selected") === "true");
  return { element, input, chosen, palette, show, press, active };
}

describe("PaletteList", () => {
  it("takes no key while closed", () => {
    const { press } = list();
    expect(["ArrowDown", "Enter", "Escape"].map(press)).toEqual([false, false, false]);
  });

  it("opens on the first row and goes round with the arrows", () => {
    const { show, press, active, palette } = list();
    show("a", "b", "c");
    expect(palette.isOpen()).toBe(true);
    expect(active()).toBe(0);
    expect(press("ArrowUp")).toBe(true);
    expect(active()).toBe(2);
    expect(press("ArrowDown")).toBe(true);
    expect(active()).toBe(0);
  });

  it("chooses the active row with a pick key, once closed, and leaves another key alone", () => {
    const { show, press, chosen, element } = list();
    show("a", "b");
    press("ArrowDown");
    expect(press("Tab")).toBe(false);
    expect(press("x")).toBe(false);
    expect(press("Enter")).toBe(true);
    expect(chosen).toEqual(["b"]);
    expect(element.hidden).toBe(true);
    expect(element.children).toHaveLength(0);
  });

  it("chooses the row that is clicked", () => {
    const { show, chosen, element } = list();
    show("a", "b");
    (element.children[1] as HTMLElement).click();
    expect(chosen).toEqual(["b"]);
  });

  it("keeps its rows at rest, with Escape the only key it takes", () => {
    const { show, press, palette, active, element } = list();
    show("a", "b");
    palette.rest();
    expect(element.children).toHaveLength(2);
    expect(active()).toBe(-1);
    expect(["ArrowDown", "Enter"].map(press)).toEqual([false, false]);
    expect(press("Escape")).toBe(true);
    expect(palette.isOpen()).toBe(false);
  });

  it("opens on a note that no key chooses", () => {
    const { show, press, palette, element } = list();
    show("a");
    const note = document.createElement("p");
    palette.showNote(note);
    expect([...element.children]).toEqual([note]);
    expect(palette.isOpen()).toBe(true);
    expect(press("Enter")).toBe(false);
  });

  it("opens at the top, wherever the last rows were scrolled to", () => {
    const { show, element } = list();
    show("a", "b");
    element.scrollTop = 40;
    show("c", "d");
    expect(element.scrollTop).toBe(0);
  });

  it("names the active row from the field, and nothing once none is", () => {
    const { show, press, palette, element, input } = list();
    const named = () => [
      input.getAttribute("aria-autocomplete"),
      input.getAttribute("aria-controls"),
      input.getAttribute("aria-activedescendant"),
    ];
    show("a", "b");
    const [first, second] = [...element.children].map(({ id }) => id);
    expect(first).not.toBe(second);
    expect(named()).toEqual(["list", "menu", first]);
    press("ArrowDown");
    expect(named()).toEqual(["list", "menu", second]);
    palette.rest();
    expect(named()).toEqual([null, null, null]);
  });

  it("leaves what another menu says of the same field", () => {
    const one = list("one");
    const two = list("two", one.input);
    one.show("a");
    two.show("b");
    one.palette.close();
    expect(one.input.getAttribute("aria-controls")).toBe("two");
    expect(one.input.getAttribute("aria-activedescendant")).toBe(two.element.children[0]?.id);
    two.palette.close();
    expect(one.input.hasAttribute("aria-controls")).toBe(false);
  });
});
