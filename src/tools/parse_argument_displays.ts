/** The WC contract key a server stamps on an argument a readable view leaves out. */
const X_HIDDEN_KEY = "x-hidden";

/** How deep fields are read, the arguments being the first level; the server projects as far. */
const MAX_LEVELS = 3;

/** How many lists inside lists are followed; a list stays at its own level. */
const MAX_LISTS = 3;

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

/**
 * One property's display, or null when it says nothing a reader would see.
 * The limits also end a client tool's schema that refers back to itself.
 */
function parseOne(property: unknown, level: number, lists: number): ArgumentDisplay | null {
  if (!isRecord(property)) {
    return null;
  }
  const title = property["title"];
  const format = property["format"];
  const choices = parseChoices(property["oneOf"]);
  const properties =
    level < MAX_LEVELS ? parseFields(property["properties"], level + 1) : undefined;
  const items = lists < MAX_LISTS ? parseOne(property["items"], level, lists + 1) : null;
  const display: ArgumentDisplay = {
    ...(typeof title === "string" ? { title } : {}),
    ...(typeof format === "string" ? { format } : {}),
    ...(choices.length > 0 ? { choices } : {}),
    ...(property[X_HIDDEN_KEY] === true ? { hidden: true } : {}),
    ...(properties === undefined ? {} : { properties }),
    ...(items === null ? {} : { items }),
  };
  return Object.keys(display).length > 0 ? display : null;
}

/** The displays of a `name -> property` record at `level`, or undefined when none says anything. */
function parseFields(data: unknown, level: number): ArgumentDisplays | undefined {
  if (!isRecord(data)) {
    return undefined;
  }
  const out = new Map<string, ArgumentDisplay>();
  for (const [key, property] of Object.entries(data)) {
    const display = parseOne(property, level, 0);
    if (display !== null) {
      out.set(key, display);
    }
  }
  return out.size > 0 ? out : undefined;
}

/**
 * Read argument displays off a `name -> property` record: a catalog entry's
 * `arguments` or a client tool's `parameters.properties`.
 *
 * An object's fields are read under `properties` and a list's elements under
 * `items`, to three levels of fields and three lists deep.
 *
 * Tolerant per key: a malformed value costs that key, a malformed property
 * costs that property, and anything but a record yields undefined, so the
 * caller keeps the entry it came with.
 */
export function parseArgumentDisplays(data: unknown): ArgumentDisplays | undefined {
  return parseFields(data, 1);
}
