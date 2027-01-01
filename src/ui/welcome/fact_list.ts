/** `facts` as a list, each as text, or `null` for none. */
export function factList(facts: readonly string[]): HTMLElement | null {
  if (facts.length === 0) {
    return null;
  }
  const list = document.createElement("ul");
  list.className = "welcome-facts";
  list.setAttribute("part", "welcome-facts");
  for (const fact of facts) {
    const item = document.createElement("li");
    item.className = "welcome-fact";
    item.setAttribute("part", "welcome-fact");
    item.textContent = fact;
    list.append(item);
  }
  return list;
}
