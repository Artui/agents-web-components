import { warnOnCrossOriginCredentials, withCredentials } from "../core/utils.js";
import type { MaybeAsync } from "../core/when_ready.js";
import { csrfHeaders } from "../ui/standalone/csrf_headers.js";

/** An element whose own properties and `data-csrf-*` attributes authenticate its requests. */
interface Requester extends Element {
  readonly headers: Record<string, string>;
  readonly getHeaders: (() => MaybeAsync<Record<string, string>>) | null;
  readonly credentials: RequestCredentials | null;
  readonly trustedOrigins: readonly string[];
}

/**
 * `fetch` with `element`'s headers and CSRF token, the request's own laid over
 * them, and its cookie policy. `warned` holds the origins it was told of.
 */
export async function requestAs(
  element: Requester,
  warned: Set<string>,
  url: string,
  init: RequestInit,
): Promise<Response> {
  const headers = new Headers(element.headers);
  // Set, not merged into one object: two spellings of a name there would be sent as a list.
  const lay = (layer: HeadersInit): void =>
    new Headers(layer).forEach((value, name) => {
      headers.set(name, value);
    });
  lay((await element.getHeaders?.()) ?? {});
  lay(csrfHeaders(element));
  init.signal?.throwIfAborted();
  warnOnCrossOriginCredentials(url, [...headers.keys()], element.trustedOrigins, warned);
  lay(init.headers ?? {});
  return fetch(url, withCredentials({ ...init, headers }, element.credentials ?? undefined));
}

/** The widgets URL with the slash its routes are laid under. */
export function withSlash(url: string): string {
  return url.endsWith("/") ? url : `${url}/`;
}

/** An element whose class and style hook are `name`. */
export function part<K extends keyof HTMLElementTagNameMap>(tag: K, name: string) {
  const element = document.createElement(tag);
  element.className = name;
  element.setAttribute("part", name);
  return element;
}

/** A button around a surface, in the look they share. */
export function button(name: string): HTMLButtonElement {
  const element = part("button", name);
  element.type = "button";
  element.classList.add("frame-button");
  return element;
}

/** A JSON Pointer's tokens (RFC 6901), `/` being the root as `""` is, as the data model reads them. */
export function pointerTokens(pointer: string): readonly string[] {
  const path = pointer.replace(/^\//, "");
  return path === ""
    ? []
    : path.split("/").map((token) => token.replaceAll("~1", "/").replaceAll("~0", "~"));
}
