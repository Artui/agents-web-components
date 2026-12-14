import { isObject } from "../a2ui/core/is_object.js";
import type { PathOutcome } from "./types.js";
import { pointerTokens } from "./utils.js";

/**
 * A copy of a widget's data with each path's outcome in place, as the server
 * applies them to what it keeps: every `ok` path is filled, the shallowest
 * first, then every other one is emptied, so nothing read before stays. An
 * object's key goes, an array's item becomes `null` and the root becomes `{}`.
 * A `client` path is left as it is: its data is still to come.
 *
 * The data model's own write cannot do this: there a `null` removes, and an
 * array closes over the item it loses.
 */
export function applyOutcomes(data: unknown, outcomes: readonly PathOutcome[]): unknown {
  const paths = outcomes
    .map((outcome) => ({ tokens: pointerTokens(outcome.path), outcome }))
    .sort((a, b) => a.tokens.length - b.tokens.length);
  let shown: unknown = structuredClone(data);
  for (const { tokens, outcome } of paths) {
    if (outcome.status === "ok") {
      shown = filled(shown, tokens, structuredClone(outcome.value));
    }
  }
  for (const { tokens, outcome } of paths) {
    if (outcome.status !== "ok" && outcome.status !== "client") {
      shown = emptied(shown, tokens);
    }
  }
  return shown;
}

/** `node` with `value` at the path: a missing object is made, a missing array item is not. */
function filled(node: unknown, [token, ...rest]: readonly string[], value: unknown): unknown {
  if (token === undefined) {
    return value;
  }
  if (Array.isArray(node)) {
    if (isItem(node, token)) {
      node[Number(token)] = filled(node[Number(token)], rest, value);
    }
    return node;
  }
  const made = isObject(node) ? node : {};
  const inner = Object.hasOwn(made, token) ? (made as Record<string, unknown>)[token] : undefined;
  // defineProperty, so a `__proto__` token is an own key and never a prototype.
  return Object.defineProperty(made, token, {
    value: filled(inner, rest, value),
    writable: true,
    enumerable: true,
    configurable: true,
  });
}

/** `node` less what is at the path. */
function emptied(node: unknown, [token, ...rest]: readonly string[]): unknown {
  if (token === undefined) {
    return {};
  }
  if (Array.isArray(node)) {
    if (isItem(node, token)) {
      node[Number(token)] = rest.length === 0 ? null : emptied(node[Number(token)], rest);
    }
  } else if (isObject(node) && Object.hasOwn(node, token)) {
    const held = node as Record<string, unknown>;
    if (rest.length === 0) {
      delete held[token];
    } else {
      emptied(held[token], rest);
    }
  }
  return node;
}

function isItem(items: readonly unknown[], token: string): boolean {
  return /^(0|[1-9]\d*)$/.test(token) && Number(token) < items.length;
}
