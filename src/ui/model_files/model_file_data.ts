/** The longest `data:` URL header read; a media type is at most 127 characters. */
const MAX_HEADER = 256;

/** What a file's activity content holds, read as untrusted input. */
export interface ModelFileData {
  /** The type the URL and the content agree on, lower case, or `null` when they do not. */
  readonly mediaType: string | null;
  /** The bytes, as base64 that is known to decode. */
  readonly base64: string;
  readonly size: number;
}

/**
 * Read a `pydantic_ai_file` activity's content, or `null` when it holds no
 * bytes that decode.
 *
 * Only a base64 `data:` URL is read: any other URL is the model's to choose, so
 * it is neither fetched nor linked. The declared `media_type` is optional, but
 * one that names another type than the URL leaves the file with no type at all,
 * rather than one of the two picked.
 */
export function modelFileData(content: unknown): ModelFileData | null {
  const { url, media_type: declared } = (content ?? {}) as {
    readonly url?: unknown;
    readonly media_type?: unknown;
  };
  if (typeof url !== "string") {
    return null;
  }
  const comma = url.slice(0, MAX_HEADER).indexOf(",");
  const header = /^data:([^;]*)(?:;[^;]*)*;base64$/i.exec(url.slice(0, Math.max(comma, 0)));
  const base64 = url.slice(comma + 1);
  if (header === null || !decodes(base64)) {
    return null;
  }
  const named = essence(header[1] as string);
  // A declared type that is not text is never coerced: doing so can throw, or make it agree.
  const agreed =
    declared === undefined ||
    declared === null ||
    (typeof declared === "string" && essence(declared) === named);
  const padding = base64.endsWith("==") ? 2 : base64.endsWith("=") ? 1 : 0;
  return {
    mediaType: agreed ? named : null,
    base64,
    size: (base64.length / 4) * 3 - padding,
  };
}

/** A media type without its parameters, or `null` for anything not shaped like one. */
function essence(value: string): string | null {
  const type = value.replace(/;.*$/s, "").trim().toLowerCase();
  return /^[a-z0-9][\w.+-]*\/[a-z0-9][\w.+-]*$/.test(type) ? type : null;
}

/**
 * Whether `atob` takes `base64`, without decoding what may be megabytes. The
 * search is for a wrong character, since matching the whole string would keep a
 * backtrack point for each one.
 */
function decodes(base64: string): boolean {
  const end = base64.indexOf("=");
  const body = end === -1 ? base64 : base64.slice(0, end);
  const padding = base64.slice(body.length);
  return (
    body !== "" &&
    base64.length % 4 === 0 &&
    ["", "=", "=="].includes(padding) &&
    !/[^A-Za-z0-9+/]/.test(body)
  );
}
