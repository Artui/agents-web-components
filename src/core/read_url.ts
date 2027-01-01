/**
 * The address attribute `name` holds on `element`, or `null` where it names nothing: absent,
 * empty or only whitespace. A blank one fetched would ask for the page's own address.
 */
export function readUrl(element: Pick<Element, "getAttribute">, name: string): string | null {
  const value = element.getAttribute(name);
  return value === null || value.trim() === "" ? null : value;
}
