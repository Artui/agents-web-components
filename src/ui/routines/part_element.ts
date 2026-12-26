/** An element with the class its rules read, the part a host styles it by, and its text. */
export function partElement<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
  part: string,
  text = "",
): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  element.className = className;
  element.setAttribute("part", part);
  element.textContent = text;
  return element;
}
