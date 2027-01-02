/**
 * The ./jsx typings and the tag map are written by hand, so this holds them to the source: the
 * elements defined, the attributes each reads and the events there are. That the types say what
 * they should is `tests/jsx_elements.tsx`, which `pnpm type-check` reads.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { AgUiAgents } from "../src/agents/ag_ui_agents.js";
import { AgUiAnswer } from "../src/answer/ag_ui_answer.js";
import { AgUiConnectors } from "../src/connectors/ag_ui_connectors.js";
import * as constants from "../src/constants.js";
import { AgUiChat } from "../src/core/ag_ui_chat.js";
import { AgUiInbox } from "../src/inbox/ag_ui_inbox.js";
import { AgUiNamedAgents } from "../src/named_agents/ag_ui_named_agents.js";
import { AgUiRoutines } from "../src/routines/ag_ui_routines.js";
import { AgUiSkills } from "../src/skills/ag_ui_skills.js";
import { AgUiThreads } from "../src/threads/ag_ui_threads.js";
import { AgUiWidget } from "../src/widget/ag_ui_widget.js";
import { AgUiWidgets } from "../src/widget/ag_ui_widgets.js";

const CLASSES = {
  AgUiAgents,
  AgUiAnswer,
  AgUiChat,
  AgUiConnectors,
  AgUiInbox,
  AgUiNamedAgents,
  AgUiRoutines,
  AgUiSkills,
  AgUiThreads,
  AgUiWidget,
  AgUiWidgets,
};

/** Attributes React 19 cannot set safely, because a property of the same name is not their string. */
const LEFT_OUT: Readonly<Record<string, readonly string[]>> = {
  "ag-ui-chat": ["anchor"],
};

/** Where each element but the chat reads its attributes; the chat's are the documented ones. */
const READERS: readonly {
  readonly tags: readonly string[];
  readonly paths: readonly string[];
  /** Read off something else: the chat or provider it is bound to, or a node it drew. */
  readonly elsewhere: readonly string[];
}[] = [
  {
    tags: ["ag-ui-agents"],
    paths: ["src/agents/", "src/core/utils.ts"],
    elsewhere: [],
  },
  { tags: ["ag-ui-threads"], paths: ["src/threads/"], elsewhere: [] },
  { tags: ["ag-ui-inbox"], paths: ["src/inbox/"], elsewhere: ["data-inbox-url", "data-scrolls"] },
  { tags: ["ag-ui-answer"], paths: ["src/answer/", "src/core/read_stall_ms.ts"], elsewhere: [] },
  {
    tags: ["ag-ui-widget", "ag-ui-widgets"],
    paths: ["src/widget/", "src/ui/standalone/csrf_headers.ts"],
    elsewhere: ["data-a2ui-id"],
  },
  {
    tags: ["ag-ui-routines"],
    paths: ["src/routines/", "src/ui/routines/", "src/ui/standalone/", "src/core/utils.ts"],
    elsewhere: ["data-capabilities-url"],
  },
  {
    tags: ["ag-ui-skills"],
    paths: [
      "src/skills/ag_ui_skills.ts",
      "src/ui/skill_editor/",
      "src/ui/standalone/",
      "src/core/utils.ts",
    ],
    elsewhere: ["data-capabilities-url"],
  },
  {
    tags: ["ag-ui-connectors"],
    paths: ["src/connectors/", "src/ui/standalone/", "src/core/utils.ts"],
    elsewhere: ["data-capabilities-url"],
  },
  {
    tags: ["ag-ui-named-agents"],
    paths: ["src/named_agents/", "src/ui/standalone/", "src/core/utils.ts"],
    elsewhere: ["data-capabilities-url"],
  },
];

const SOURCES = new Map(
  readdirSync("src", { recursive: true, encoding: "utf8" })
    .filter((name) => name.endsWith(".ts"))
    .map((name) => join("src", name).replaceAll("\\", "/"))
    .map((path) => [path, readFileSync(path, "utf8")]),
);
const TYPINGS = [...SOURCES]
  .filter(([path]) => path.startsWith("src/jsx/"))
  .map(([, source]) => source)
  .join("\n");
const NAMED = constants as Readonly<Record<string, unknown>>;

/** The element each tag is drawn as, with its two interfaces, as src/jsx.ts lists them. */
const DRAWN = new Map(
  [
    ...(SOURCES.get("src/jsx.ts") ?? "").matchAll(
      /"(ag-ui-[a-z-]+)": ElementProps<(\w+), (\w+), (\w+)>;/g,
    ),
  ].map(([, tag = "", name = "", attributes = "", events = ""]) => [
    tag,
    { name, attributes: keysOf(attributes), events: keysOf(events) },
  ]),
);

/** The keys of an interface of src/jsx/, those it extends included; a constant's as its value. */
function keysOf(name: string): string[] {
  const found = new RegExp(
    `interface ${name}(?: extends (\\w+))? \\{([^}]*(?:\\{[^}]*\\}[^}]*)*)\\n\\}`,
  ).exec(TYPINGS);
  const own = [...(found?.[2] ?? "").matchAll(/^ {2}(?:"([^"]+)"|\[(\w+)\]|(\w+)):/gm)].map(
    ([, quoted, constant, bare]) => quoted ?? bare ?? String(NAMED[constant ?? ""]),
  );
  return [...own, ...(found?.[1] === undefined ? [] : keysOf(found[1]))];
}

/** Every attribute name read in `source`, a constant's followed to its value in the file. */
function readsOf(source: string): string[] {
  const reads = source.matchAll(
    /(?:getAttribute|hasAttribute|readFlag|readUrl|urlOf)\(\s*(?:[\w.#]+, )?(?:"([^"]+)"|([A-Z][A-Z_]+))/g,
  );
  return [...reads].map(
    ([, literal, constant]) =>
      literal ?? new RegExp(`const ${constant} = "([^"]+)"`).exec(source)?.[1] ?? `${constant}?`,
  );
}

const typed = (tag: string): readonly string[] => DRAWN.get(tag)?.attributes ?? [];
const settable = (tag: string): string[] => [...typed(tag), ...(LEFT_OUT[tag] ?? [])];

describe("the ./jsx typings", () => {
  it("draw every element the package defines, as its class, and the tag map names the same", () => {
    const pairs = (pattern: RegExp): string[] =>
      [...SOURCES.values()].flatMap((source) =>
        [...source.matchAll(pattern)].map(([, tag = "", name]) => `${NAMED[tag] ?? tag} ${name}`),
      );
    const defined = pairs(/customElements\.define\((\w+), (\w+)\)/g).sort();

    expect(defined).toHaveLength(Object.keys(CLASSES).length);
    expect([...DRAWN].map(([tag, { name }]) => `${tag} ${name}`).sort()).toEqual(defined);
    expect(pairs(/interface HTMLElementTagNameMap \{\n\s+"([a-z-]+)": (\w+);/g).sort()).toEqual(
      defined,
    );
  });

  it.each([...DRAWN])("type every attribute %s observes", (tag, { name }) => {
    const { observedAttributes } = CLASSES[name as keyof typeof CLASSES];
    expect(observedAttributes.length).toBeGreaterThan(0);
    expect(observedAttributes.filter((each) => !settable(tag).includes(each))).toEqual([]);
  });

  it("type the attributes documented for the chat, all of them and no others", () => {
    // tests/readme_api_surface.test.ts holds these rows to what the chat reads.
    const [, table = ""] = readFileSync("docs/quickstart.md", "utf8").split(
      "## Attributes and properties\n",
    );
    const documented = [...table.matchAll(/^\| `([a-z-]+)` \|(.*)$/gm)]
      .filter(([, , row]) => !row?.includes("**Written by the element, not by you.**"))
      .map(([, name]) => name);

    expect(settable("ag-ui-chat").sort()).toEqual(documented.sort());
  });

  it.each(READERS)("type every attribute $tags reads, and none it does not", (reader) => {
    const { tags, paths, elsewhere } = reader;
    const files = [...SOURCES].filter(([path]) => paths.some((each) => path.startsWith(each)));
    const reads = new Set(files.flatMap(([, source]) => readsOf(source)));
    const known = tags.flatMap(settable);

    expect([...reads].filter((name) => !known.includes(name)).sort()).toEqual(elsewhere);
    const observed = tags.flatMap(
      (tag) => CLASSES[DRAWN.get(tag)?.name as keyof typeof CLASSES].observedAttributes,
    );
    expect(known.filter((name) => !reads.has(name) && !observed.includes(name))).toEqual([]);
  });

  it("take the placements there are, and for the rest only values the docs list", () => {
    const props = SOURCES.get("src/jsx/chat_props.ts") ?? "";
    const values = [...props.matchAll(/^ {2}"?([a-z-]+)"?: +((?:"[a-z-]+"[^;]*));/gm)].map(
      ([, name = "", union = ""]) =>
        [name, [...union.matchAll(/"([a-z-]+)"/g)].map(([, value = ""]) => value)] as const,
    );
    const [, surfaces = ""] =
      /SURFACES[^=]*= new Map[^(]*\(\[([\s\S]*?)\n\]\)/.exec(
        SOURCES.get("src/ui/placement/surface_for.ts") ?? "",
      ) ?? [];
    const placements = [...surfaces.matchAll(/^ {2,4}\[?\s*"([a-z-]+)",/gm)].map(
      ([, name]) => name,
    );
    const rows = readFileSync("docs/quickstart.md", "utf8").split("\n");

    expect(values.length).toBeGreaterThan(8);
    expect([...(new Map(values).get("placement") ?? [])].sort()).toEqual(placements.sort());
    const others = values.filter(([name]) => name !== "placement");
    const unlisted = others.flatMap(([name, each]) => {
      const row = rows.find((line) => line.startsWith(`| \`${name}\` |`)) ?? "";
      return each.filter((value) => !row.includes(value)).map((value) => `${name} ${value}`);
    });
    expect(unlisted).toEqual([]);
  });

  it("type no attribute whose property React 19 would fail to set", () => {
    const unset = [...DRAWN].flatMap(([tag, { name, attributes }]) => {
      const properties: object = CLASSES[name as keyof typeof CLASSES].prototype;
      const setterOf = (from: object | null, key: string): unknown =>
        from === null
          ? undefined
          : (Object.getOwnPropertyDescriptor(from, key)?.set ??
            setterOf(Object.getPrototypeOf(from) as object | null, key));
      return attributes
        .filter((each) => each in properties && setterOf(properties, each) === undefined)
        .map((each) => `${tag} ${each}`);
    });
    expect(unset).toEqual([]);
  });

  it("type every event the package fires", () => {
    const events = Object.entries(NAMED)
      .filter(([name]) => name.endsWith("_EVENT"))
      .map(([, value]) => value);
    const handled = new Set([...DRAWN.values()].flatMap((element) => element.events));

    expect(events.length).toBeGreaterThan(40);
    expect([...handled].sort()).toEqual(events.sort());
  });
});
