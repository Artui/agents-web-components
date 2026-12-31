import { warnOnCrossOriginCredentials, withCredentials } from "../core/utils.js";
import type { MaybeAsync } from "../core/when_ready.js";
import { csrfHeaders } from "../ui/standalone/csrf_headers.js";

/** The longest a request may take before it counts as unanswered. */
const ANSWER_TIMEOUT_MS = 60_000;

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

/** What an answer that never came stands as. */
export const UNANSWERED = { body: null, status: null, retryAfter: null } as const;

/** What `ask` is answered, or `none` once it takes too long; either way `signal` still cancels it. */
export async function inTime<T>(
  signal: AbortSignal,
  ask: (signal: AbortSignal) => Promise<T>,
  none: NoInfer<T>,
  ms: number = ANSWER_TIMEOUT_MS,
): Promise<T> {
  const own = new AbortController();
  const stop = (): void => own.abort();
  if (signal.aborted) {
    stop();
  }
  signal.addEventListener("abort", stop);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<T>((resolve) => {
    timer = setTimeout(() => {
      resolve(none);
      stop();
    }, ms);
  });
  const answer = await Promise.race([ask(own.signal), late]);
  clearTimeout(timer);
  signal.removeEventListener("abort", stop);
  return answer;
}

/** Whether an id is a path segment that climbs or stays, which would leave the widgets URL. */
export function isDotSegment(id: string): boolean {
  return id === "." || id === "..";
}

/** The widgets URL with the slash its routes are laid under. */
export function withSlash(url: string): string {
  return url.endsWith("/") ? url : `${url}/`;
}

/** An address as a link resolves it, so two spellings of one URL are equal; it never throws. */
function resolved(url: string): string {
  const link = document.createElement("a");
  link.href = withSlash(url);
  return link.href;
}

/** Whether a widget's event came from an element of the same widgets URL. */
export function isOfMount(event: Event, url: string): boolean {
  const [from] = event.composedPath();
  const its = from instanceof Element ? from.getAttribute("data-widgets-url") : null;
  return its !== null && resolved(its) === resolved(url);
}

/** Tell the page of `type`, from `element` up and out of any shadow root around it. */
export function emit<T>(element: HTMLElement, type: string, detail: T): void {
  element.dispatchEvent(new CustomEvent<T>(type, { detail, bubbles: true, composed: true }));
}

/** Hear events by their type wherever on the page they come from, until `signal` is aborted. */
export function hearOnPage(
  heard: Readonly<Record<string, (event: Event) => void>>,
  signal: AbortSignal,
): void {
  for (const [type, hear] of Object.entries(heard)) {
    document.addEventListener(type, hear, { signal });
  }
}

/** An element whose class and style hook are `name`. */
export function part<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  name: string,
): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  element.className = name;
  element.setAttribute("part", name);
  return element;
}

/** Say on `line`, made by {@link part}, whether what it says is a failure: `::part()` reads no attribute. */
export function markFailed(line: HTMLElement, name: string, failed: boolean): void {
  line.setAttribute("part", failed ? `${name} ${name}-failed` : name);
}

/** Make `box` a question that takes focus itself, named and described by the elements with those ids. */
export function asQuestion(box: HTMLElement, name: string, description: string): void {
  box.classList.add("consent");
  box.setAttribute("role", "group");
  box.setAttribute("aria-labelledby", name);
  box.setAttribute("aria-describedby", description);
  box.tabIndex = -1;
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

/** Change a line only when what it says changed: a live region reads out every write. */
export function write(line: HTMLElement, text: string | null): void {
  if (line.textContent !== (text ?? "")) {
    line.textContent = text;
  }
}
