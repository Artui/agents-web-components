import { isContainer } from "./is_container.js";

/** True when `root` holds more than `levels` objects and lists inside one another. */
export function isDeeper(root: unknown, levels: number): boolean {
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
