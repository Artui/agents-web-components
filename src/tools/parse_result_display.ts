/** How one field of a result row reads: its output role, and the kind of value it holds. */
export interface ResultField {
  /** The field's role on the producer: `label`, `handle` or `content`. */
  readonly role: string;
  /** What the value is (`moment`, `duration`, `amount`, ...); absent for a plain value. */
  readonly kind?: string;
}

/**
 * How a server tool's result reads to a person (the catalog's `result` key): the
 * payload key its rows sit under, if it is a list, and the roles of a row's fields.
 * A row may hold fields the map leaves out: plain content with no kind is never listed.
 */
export interface ResultDisplay {
  /** The payload key holding the rows; absent when the payload is itself the one row. */
  readonly rows?: string;
  /** Field name to its role and kind. */
  readonly fields: Readonly<Record<string, ResultField>>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

/**
 * Parse a catalog entry's `result`, or undefined when it says nothing usable.
 * Tolerant as the rest of the catalog is: a malformed field costs only itself,
 * and a malformed `rows` or `fields` costs the whole key, never the entry.
 */
export function parseResultDisplay(value: unknown): ResultDisplay | undefined {
  if (!isRecord(value) || !isRecord(value["fields"])) {
    return undefined;
  }
  const rows = value["rows"];
  if (rows !== undefined && typeof rows !== "string") {
    return undefined;
  }
  const fields: Record<string, ResultField> = {};
  for (const [name, field] of Object.entries(value["fields"])) {
    if (!isRecord(field) || typeof field["role"] !== "string") {
      continue;
    }
    const kind = field["kind"];
    fields[name] =
      typeof kind === "string" ? { role: field["role"], kind } : { role: field["role"] };
  }
  if (Object.keys(fields).length === 0) {
    return undefined;
  }
  return rows === undefined ? { fields } : { rows, fields };
}
