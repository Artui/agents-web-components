import { isObject } from "./core/is_object.js";

/** `value` as JSON with each object's keys in code-unit order, so only content tells two apart. */
export function canonicalJson(value: unknown): string {
  return JSON.stringify(value, (_key, member: unknown) =>
    isObject(member)
      ? Object.fromEntries(Object.entries(member).sort(([a], [b]) => (a < b ? -1 : 1)))
      : member,
  );
}
