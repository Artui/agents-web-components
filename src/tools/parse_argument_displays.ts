/** The WC contract key a server stamps on an argument a readable view leaves out. */
const X_HIDDEN_KEY = "x-hidden";

/** One choice of an enumerated argument: the value on the wire and, if the server named it, its label. */
export interface ArgumentChoice {
  readonly const: unknown;
  readonly title?: string;
}

/**
 * How one argument, or a field nested in one, reads to a person: the JSON
 * Schema keys a server projects into a catalog entry's `arguments`, and that
 * a client tool's own `parameters.properties` carries under the same names.
 */
export interface ArgumentDisplay {
  /** The label, in place of the prettified key. */
  readonly title?: string;
  /** A JSON Schema `format`; `date` and `date-time` draw through `Intl`. */
  readonly format?: string;
  /** The `oneOf: [{const, title}]` choices, a constant drawn as its title. */
  readonly choices?: readonly ArgumentChoice[];
  /** `x-hidden`: left out of the readable list, kept in the raw view. */
  readonly hidden?: boolean;
  /** An object's fields, field name to its display. */
  readonly properties?: ArgumentDisplays;
  /** What each element of a list reads as. */
  readonly items?: ArgumentDisplay;
}

/** Argument name to its display, a `Map` so a key such as "constructor" finds nothing inherited. */
export type ArgumentDisplays = ReadonlyMap<string, ArgumentDisplay>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

/** The well-formed `{const, title?}` choices, or none when `oneOf` is not a list of them. */
function parseChoices(oneOf: unknown): ArgumentChoice[] {
  if (!Array.isArray(oneOf)) {
    return [];
  }
  const choices: ArgumentChoice[] = [];
  for (const option of oneOf) {
    if (!isRecord(option) || !Object.hasOwn(option, "const")) {
      continue;
    }
    const title = option["title"];
    choices.push(
      typeof title === "string" ? { const: option["const"], title } : { const: option["const"] },
    );
  }
  return choices;
}

/** What a property says of itself, apart from what it holds. */
function parseOwn(property: Record<string, unknown>): ArgumentDisplay {
  const title = property["title"];
  const format = property["format"];
  const choices = parseChoices(property["oneOf"]);
  return {
    ...(typeof title === "string" ? { title } : {}),
    ...(typeof format === "string" ? { format } : {}),
    ...(choices.length > 0 ? { choices } : {}),
    ...(property[X_HIDDEN_KEY] === true ? { hidden: true } : {}),
  };
}

/** One property of the schema while it is read, with the properties it holds and those holding it. */
interface Node {
  readonly source: Record<string, unknown>;
  readonly display: { -readonly [Key in keyof ArgumentDisplay]: ArgumentDisplay[Key] };
  readonly fields: [string, Node][];
  items: Node | null;
  readonly holders: Node[];
}

/**
 * Every property under `root`, each read once and the root first. So a client tool's schema that
 * refers back to itself ends, and one that is very deep does not overflow the stack.
 */
function readNodes(root: Record<string, unknown>): Node[] {
  const known = new Map<Record<string, unknown>, Node>();
  const nodes: Node[] = [];
  const nodeOf = (property: unknown, holder: Node | null): Node | null => {
    if (!isRecord(property)) {
      return null;
    }
    let node = known.get(property);
    if (node === undefined) {
      const display = parseOwn(property);
      node = { source: property, display, fields: [], items: null, holders: [] };
      known.set(property, node);
      nodes.push(node);
    }
    if (holder !== null) {
      node.holders.push(holder);
    }
    return node;
  };
  nodeOf(root, null);
  // Grows as it is read.
  for (const node of nodes) {
    const fields = node.source["properties"];
    for (const [key, property] of isRecord(fields) ? Object.entries(fields) : []) {
      const field = nodeOf(property, node);
      if (field !== null) {
        node.fields.push([key, field]);
      }
    }
    node.items = nodeOf(node.source["items"], node);
  }
  return nodes;
}

/**
 * Read argument displays off a `name -> property` record: a catalog entry's
 * `arguments` or a client tool's `parameters.properties`.
 *
 * An object's fields are read under `properties` and a list's elements under
 * `items`, to every level. A schema that refers back to itself gives displays
 * that do too.
 *
 * Tolerant per key: a malformed value costs that key, a malformed property
 * costs that property, and anything but a record yields undefined, so the
 * caller keeps the entry it came with.
 */
export function parseArgumentDisplays(data: unknown): ArgumentDisplays | undefined {
  const nodes = readNodes({ properties: data });
  // A property that says nothing a reader would see is left out, unless one it holds does.
  const telling = new Set(nodes.filter(({ display }) => Object.keys(display).length > 0));
  for (const { holders } of telling) {
    for (const holder of holders) {
      telling.add(holder);
    }
  }
  for (const { display, fields, items } of telling) {
    const told = fields.filter(([, field]) => telling.has(field));
    if (told.length > 0) {
      display.properties = new Map(told.map(([key, field]) => [key, field.display]));
    }
    if (items !== null && telling.has(items)) {
      display.items = items.display;
    }
  }
  return (nodes[0] as Node).display.properties;
}
