/** True for what JSON writes key by key: not a `Date`, nor a boxed number a view can post. */
export function isContainer(value: unknown): value is object {
  return (
    Array.isArray(value) ||
    (Object.prototype.toString.call(value) === "[object Object]" &&
      typeof (value as { toJSON?: unknown }).toJSON !== "function")
  );
}
