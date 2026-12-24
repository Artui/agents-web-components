import { afterEach, describe, expect, it } from "vitest";
import { SkillsMenu } from "../src/ui/composer/skills_menu.js";
import { settleChunks } from "./helpers/settle_chunks.js";

afterEach(() => {
  document.body.replaceChildren();
});

function menu(): { menu: SkillsMenu; loaded: unknown[] } {
  const loaded: unknown[] = [];
  const input = document.createElement("textarea");
  input.value = "/";
  const m = new SkillsMenu({
    pick: () => {},
    loaded: (styles) => loaded.push(styles),
    input,
  });
  document.body.append(m.chips, m.palette);
  return { menu: m, loaded };
}

describe("SkillsMenu before and after its drawing lands", () => {
  it("mounts its two rows hidden, with their parts, and loads nothing until a surface is on", async () => {
    const { menu: m, loaded } = menu();
    m.setSkills([{ name: "sum", title: "Sum", prompt: "Sum it.", chip: true }]);
    m.enableChips(false);
    await settleChunks();
    expect(loaded).toHaveLength(0);
    expect(m.chips.hidden).toBe(true);
    expect(m.palette.getAttribute("part")).toBe("skill-palette");
    expect(m.isOpen()).toBe(false);
    expect(m.onKeydown(new KeyboardEvent("keydown", { key: "Escape" }))).toBe(false);
  });

  it("lands with no manage row when none was set, and hands over its rules", async () => {
    const { menu: m, loaded } = menu();
    m.setSkills([{ name: "sum", title: "Sum", prompt: "Sum it." }]);
    m.enableSlash(true);
    m.onInput("/");
    await settleChunks();
    expect(loaded).toEqual([{ skillsMenu: expect.stringContaining(".skill-palette") }]);
    expect(m.isOpen()).toBe(true);
    expect(m.palette.querySelector(".skill-item--manage")).toBeNull();
  });
});
