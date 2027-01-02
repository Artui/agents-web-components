/**
 * docs/theming.md's slot table, checked against the slots the chat creates.
 *
 * Documented slots are public API (renaming one is breaking), and a host cannot
 * project into a slot it does not know exists: a name guessed wrong fails
 * silently. The table had drifted to five of the header's glyph slots while
 * nine more shipped, so this reads the table itself, not every backtick on the
 * page, where a deleted row would still be found in some other paragraph.
 *
 * Slot names are read from the source: the literal first argument of each
 * helper that builds a slot, and every literal name given to a slot the file
 * creates itself. The counts below are the tripwire for a slot built any other
 * way, as in the parts table's test.
 */

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/** Other elements, each with slots of its own, documented on its own page. */
const OTHER_ELEMENTS = [
  "src/answer",
  "src/threads",
  "src/inbox",
  "src/a2ui",
  "src/mcp_apps",
  "src/widget",
];

/** Helpers whose first argument names the slot, and how it maps to the name. */
const HELPERS: Record<string, (argument: string) => string> = {
  headerButton: (modifier) => `icon-${modifier}`,
  glyphSlot: (name) => name,
  iconElement: (name) => name,
  slottedField: (name) => name,
};

/** Slot names a call site assembles, or reads off the host without a slot element. */
const DYNAMIC: Record<string, readonly string[]> = {
  // theme_glyph themeGlyph(scheme, …): the scheme's slot around the shared one.
  themeGlyph: ["icon-theme-light", "icon-theme-dark", "theme"],
  // message_avatar: the role's child is cloned per message, never slotted.
  message_avatar: ["user-avatar", "assistant-avatar"],
};

/**
 * Every `createElement("slot")` in the chat's tree, and how many of them are
 * named by a literal in the same file; the rest are the helpers' own, and
 * those of managed_mark and agent_mark, whose names end with a skill's or an agent's id.
 */
const CREATED = { slots: 19, named: 12 };

function files(dir: string): { path: string; text: string }[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      return OTHER_ELEMENTS.includes(path) ? [] : files(path);
    }
    return entry.name.endsWith(".ts") ? [{ path, text: readFileSync(path, "utf8") }] : [];
  });
}

const SOURCES = files("src");

function helperSlots(): { slots: string[]; calls: number; literal: number } {
  const slots: string[] = [];
  let calls = 0;
  let literal = 0;
  for (const [helper, toSlot] of Object.entries(HELPERS)) {
    for (const { text } of SOURCES) {
      calls += [...text.matchAll(new RegExp(`[^\\w]${helper}\\(`, "g"))].length;
      for (const match of text.matchAll(new RegExp(`[^\\w]${helper}\\(\\s*"([a-z-]+)"`, "g"))) {
        literal += 1;
        slots.push(toSlot(match[1] ?? ""));
      }
    }
  }
  return { slots, calls, literal };
}

function namedSlots(): { slots: string[]; created: number } {
  const slots: string[] = [];
  let created = 0;
  for (const { text } of SOURCES) {
    created += [...text.matchAll(/createElement\("slot"\)/g)].length;
    const names = [...text.matchAll(/(?:const|let) (\w+) = document\.createElement\("slot"\)/g)];
    for (const variable of new Set(names.map((match) => match[1] ?? ""))) {
      for (const match of text.matchAll(
        new RegExp(`[^\\w.]${variable}\\.name = "([a-z-]+)"`, "g"),
      )) {
        slots.push(match[1] ?? "");
      }
    }
  }
  return { slots, created };
}

/** The first cell's names on each row of the table under "| Slot | Where |". */
function documented(page: string): string[] {
  const lines = page.split("\n");
  const start = lines.findIndex((line) => line.startsWith("| Slot | Where |"));
  const rows: string[] = [];
  for (const line of lines.slice(start + 2)) {
    if (!line.startsWith("|")) {
      break;
    }
    rows.push(line.split("|")[1] ?? "");
  }
  return rows.flatMap((cell) => [...cell.matchAll(/`([a-z][a-z-]*)`/g)].map((m) => m[1] ?? ""));
}

const THEMING = readFileSync("docs/theming.md", "utf8");

describe("docs/theming.md's slot table", () => {
  it("lists every slot the chat creates, and no other", () => {
    const created = new Set([
      ...helperSlots().slots,
      ...namedSlots().slots,
      ...Object.values(DYNAMIC).flat(),
    ]);
    const table = new Set(documented(THEMING));

    expect({
      undocumented: [...created].filter((slot) => !table.has(slot)).sort(),
      stale: [...table].filter((slot) => !created.has(slot)).sort(),
    }).toEqual({ undocumented: [], stale: [] });
  });

  it("reads a name from every slot the source builds", () => {
    const helpers = helperSlots();
    const named = namedSlots();
    // A helper called with a computed name, or a slot named some other way,
    // moves these: the name it builds has to join DYNAMIC.
    expect({ helperCalls: helpers.calls, slots: named.created, named: named.slots.length }).toEqual(
      { helperCalls: helpers.literal + Object.keys(HELPERS).length, ...CREATED },
    );
  });

  it("finds the table, and fails on a missing row", () => {
    const row = "| `empty` |";
    expect(THEMING).toContain(row);
    expect(documented(THEMING)).toContain("empty");
    const without = THEMING.split("\n")
      .filter((line) => !line.startsWith(row))
      .join("\n");
    expect(documented(without)).not.toContain("empty");
  });
});
