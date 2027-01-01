/** The deepest value written indented: its text grows with the depth of each line. */
const MAX_INDENTED = 100;

/** True for what JSON writes key by key: not a `Date`, nor a boxed number a view can post. */
function isContainer(value: unknown): value is object {
  return (
    Array.isArray(value) ||
    (Object.prototype.toString.call(value) === "[object Object]" &&
      typeof (value as { toJSON?: unknown }).toJSON !== "function")
  );
}

/** True when `root` holds more than `levels` objects and lists inside one another. */
function isDeeper(root: unknown, levels: number): boolean {
  const left = [{ value: root, level: 1 }];
  for (let next = left.pop(); next !== undefined; next = left.pop()) {
    if (!isContainer(next.value)) {
      continue;
    }
    if (next.level > levels) {
      return true;
    }
    for (const value of Object.values(next.value)) {
      left.push({ value, level: next.level + 1 });
    }
  }
  return false;
}

/** `root` as JSON on one line, without recursion: a browser's own writer runs out of stack. */
function writeLine(root: unknown): string {
  let text = "";
  const open = new Set<object>();
  // The next to write is last. One with `closes` ends that object or list.
  const left: { readonly before: string; readonly value?: unknown; readonly closes?: object }[] = [
    { before: "", value: root },
  ];
  for (let next = left.pop(); next !== undefined; next = left.pop()) {
    text += next.before;
    if (next.closes !== undefined) {
      open.delete(next.closes);
      continue;
    }
    const { value } = next;
    if (!isContainer(value)) {
      text += JSON.stringify(value) ?? "null";
      continue;
    }
    if (open.has(value)) {
      throw new TypeError("A value that holds itself has no JSON.");
    }
    open.add(value);
    const isList = Array.isArray(value);
    text += isList ? "[" : "{";
    left.push({ before: isList ? "]" : "}", closes: value });
    const entries = Object.entries(value).filter((entry) => isList || entry[1] !== undefined);
    for (const [index, [key, held]] of [...entries.entries()].reverse()) {
      const name = isList ? "" : `${JSON.stringify(key)}:`;
      left.push({ before: (index > 0 ? "," : "") + name, value: held });
    }
  }
  return text;
}

/**
 * `value` as `JSON.stringify` writes it with `indent`, except that one over a hundred levels deep
 * is written on one line, and never throws for its depth. One that holds itself does throw.
 */
export function writeJson(value: unknown, indent = 0): string {
  return isDeeper(value, MAX_INDENTED) ? writeLine(value) : JSON.stringify(value, null, indent);
}
