/** Whether the host says that the person is new, or `null` where it leaves that to the chat. */
export function saidNewcomer(element: Element): boolean | null {
  const said = element.getAttribute("data-newcomer");
  return said === "true" ? true : said === "false" ? false : null;
}
