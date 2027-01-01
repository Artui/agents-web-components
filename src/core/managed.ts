/** Where a page reads more about a managed row. `url` is an absolute `https:` or `http:` one. */
export interface ManagedLink {
  readonly url: string;
  readonly label: string;
}

/** Who manages a skill or a widget, as the server says it: a label, which locks nothing. */
export interface Managed {
  /** As a person reads it: "Managed by Northwind". */
  readonly by: string;
  /** Plain text: why, or what to do to have the row changed. */
  readonly reason?: string;
  readonly link?: ManagedLink;
  /** The app's own keys, as served: nothing here reads them. */
  readonly custom?: Readonly<Record<string, unknown>>;
}

type Entry = Readonly<Record<string, unknown>>;

function isEntry(value: unknown): value is Entry {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * A row's `managed` from the wire, or `null` for an ordinary row. A `reason`, `link` or
 * `custom` of another form is left out alone. The link is hostile input: only an absolute
 * web address is kept, written out as the browser reads it.
 */
export function parseManaged(value: unknown): Managed | null {
  if (!isEntry(value)) {
    return null;
  }
  const { by, reason, link, custom } = value;
  if (typeof by !== "string" || by.trim() === "") {
    return null;
  }
  const to = isEntry(link) ? parseLink(link) : null;
  return {
    by,
    ...(typeof reason === "string" && reason.trim() !== "" ? { reason } : {}),
    ...(to === null ? {} : { link: to }),
    ...(isEntry(custom) ? { custom } : {}),
  };
}

function parseLink({ url, label }: Entry): ManagedLink | null {
  if (typeof url !== "string" || typeof label !== "string" || label.trim() === "") {
    return null;
  }
  // The parser alone would take "https:page" too, which a base URL makes a relative one.
  return /^https?:\/\//i.test(url) && URL.canParse(url) ? { url: new URL(url).href, label } : null;
}
