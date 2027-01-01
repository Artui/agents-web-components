/**
 * A box of a view's stage that the sheet knows as `mcp-app-view-<name>` and a host's own styles as
 * `::part(mcp-app-<name>)`: `stage`, `exit`, `loading`, `provenance`, `refused`.
 */
export function viewPart<Tag extends "div" | "button">(
  tag: Tag,
  name: string,
): HTMLElementTagNameMap[Tag] {
  const node = document.createElement(tag);
  node.className = `mcp-app-view-${name}`;
  node.setAttribute("part", `mcp-app-${name}`);
  return node;
}
