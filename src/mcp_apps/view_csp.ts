/** The origins a view declared under `_meta.ui.csp`, each list cleaned of unsafe entries. */
export interface McpAppViewCspDomains {
  readonly connectDomains: readonly string[];
  readonly resourceDomains: readonly string[];
  readonly frameDomains: readonly string[];
  readonly baseUriDomains: readonly string[];
}

/** A view's CSP: the declared origins kept, and the policy built from them. */
export interface McpAppViewCsp {
  readonly domains: McpAppViewCspDomains;
  readonly policy: string;
  /** Declared `connectDomains` left out of a connector's view: the host did not allow them. */
  readonly refusedConnectDomains: readonly string[];
}

/** What narrows a connector's view: the host's allow-list for it, and the page's own origin. */
export interface McpAppViewCspLimit {
  /** The `connectDomains` the host allows this connector's view, as django-ag-ui stamped them. */
  readonly connectDomains: readonly string[];
  /** The host page's origin, struck from every list. */
  readonly hostOrigin: string;
}

/** A CSP host source: an optional scheme, the host (with a leading wildcard), port and path. */
const SOURCE = /^(?:[a-z][a-z0-9+.-]*:\/\/)?([^/:]*)(?::(?:\d+|\*))?(?:\/.*)?$/i;
/** A CSP scheme source, which reaches every host on that scheme. */
const SCHEME = /^[a-z][a-z0-9+.-]*:$/i;

/**
 * An entry that could add a source or a directive rather than name one origin:
 * whitespace starts another source, `;` another directive, a quote a keyword.
 */
const UNSAFE_DOMAIN = /[\s;'",]/;

function domains(declared: unknown, key: keyof McpAppViewCspDomains): readonly string[] {
  const list =
    typeof declared === "object" && declared !== null
      ? (declared as Readonly<Record<string, unknown>>)[key]
      : undefined;
  if (!Array.isArray(list)) {
    return [];
  }
  return list.filter(
    (entry): entry is string =>
      typeof entry === "string" && entry !== "" && !UNSAFE_DOMAIN.test(entry),
  );
}

/**
 * Whether a source would let the view reach `origin`'s host: `*`, a bare scheme,
 * the host itself or a wildcard over it, on any scheme or port.
 */
function reachesHost(source: string, origin: URL): boolean {
  const match = SCHEME.test(source) ? null : SOURCE.exec(source);
  if (match === null) {
    return SCHEME.test(source);
  }
  const host = (match[1] as string).toLowerCase();
  const hostname = origin.hostname.toLowerCase();
  if (host === "" || host === "*") {
    return true;
  }
  return host.startsWith("*.") ? hostname.endsWith(host.slice(1)) : host === hostname;
}

function narrowed(cleaned: McpAppViewCspDomains, limit: McpAppViewCspLimit): McpAppViewCspDomains {
  const origin = new URL(limit.hostOrigin);
  const keep = (list: readonly string[]): readonly string[] =>
    list.filter((source) => !reachesHost(source, origin));
  return {
    connectDomains: keep(cleaned.connectDomains).filter((source) =>
      limit.connectDomains.includes(source),
    ),
    resourceDomains: keep(cleaned.resourceDomains),
    frameDomains: keep(cleaned.frameDomains),
    baseUriDomains: keep(cleaned.baseUriDomains),
  };
}

function directive(name: string, sources: readonly string[]): string {
  return [name, ...sources].join(" ");
}

/**
 * The CSP for a view, from the `csp` of its resource's `_meta.ui`.
 *
 * Undeclared, it is the restrictive default of the MCP Apps specification
 * (2026-01-26, apps.mdx "Host Behavior"), with the sandbox's own rules on top:
 * `object-src 'none'`, `frame-src` only to declared `frameDomains`, and
 * `base-uri` only to declared `baseUriDomains`. A declared domain holding
 * whitespace, `;`, a quote or a comma is dropped, so a server cannot widen the
 * policy by writing one into a domain. No `permissions` are granted, and the
 * view's `domain` is never read.
 *
 * With `limit`, the view is a connector's: its `connectDomains` keep only the
 * entries the host allows it (matched exactly), every list drops a source that
 * reaches the host page's own host, and the dropped `connectDomains` are
 * returned as `refusedConnectDomains` for the view to name.
 */
export function viewCsp(declared: unknown, limit?: McpAppViewCspLimit): McpAppViewCsp {
  const declaredDomains: McpAppViewCspDomains = {
    connectDomains: domains(declared, "connectDomains"),
    resourceDomains: domains(declared, "resourceDomains"),
    frameDomains: domains(declared, "frameDomains"),
    baseUriDomains: domains(declared, "baseUriDomains"),
  };
  const cleaned = limit === undefined ? declaredDomains : narrowed(declaredDomains, limit);
  const refusedConnectDomains = declaredDomains.connectDomains.filter(
    (source) => !cleaned.connectDomains.includes(source),
  );
  const { connectDomains, resourceDomains, frameDomains, baseUriDomains } = cleaned;
  const policy = [
    "default-src 'none'",
    directive("script-src", ["'self'", "'unsafe-inline'", ...resourceDomains]),
    directive("style-src", ["'self'", "'unsafe-inline'", ...resourceDomains]),
    directive("img-src", ["'self'", "data:", ...resourceDomains]),
    directive("font-src", ["'self'", "data:", ...resourceDomains]),
    directive("media-src", ["'self'", "data:", ...resourceDomains]),
    directive("connect-src", connectDomains.length > 0 ? connectDomains : ["'none'"]),
    directive("frame-src", frameDomains.length > 0 ? frameDomains : ["'none'"]),
    directive("base-uri", baseUriDomains.length > 0 ? baseUriDomains : ["'self'"]),
    "object-src 'none'",
  ].join("; ");
  return { domains: cleaned, policy, refusedConnectDomains };
}

/**
 * `html` with `policy` as the first element of its `<head>`. Parsed rather than
 * spliced, so a script before `<head>`, or a `<head>` inside a comment, cannot
 * run ahead of the policy.
 */
export function withCspMeta(html: string, policy: string): string {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const meta = doc.createElement("meta");
  meta.setAttribute("http-equiv", "Content-Security-Policy");
  meta.setAttribute("content", policy);
  doc.head.prepend(meta);
  return `<!doctype html>${doc.documentElement.outerHTML}`;
}
