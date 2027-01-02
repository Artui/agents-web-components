import { nearestLocale } from "../ui/nearest_locale.js";
import { partElement } from "../ui/routines/part_element.js";
import { RoutinesClient } from "../ui/routines/routines_client.js";
import { scheduleInWords } from "../ui/routines/schedule_in_words.js";
import type { NamedAgent, NamedAgentsViewHost } from "./types.js";

/**
 * The routines that run as `agent`, read into an element as the page opens, or `null` with no
 * routines to read. A read that fails says so there, and nothing else of the page waits for it.
 */
export function scheduledWork(agent: NamedAgent, host: NamedAgentsViewHost): HTMLElement | null {
  const url = host.routinesUrl();
  if (url === null) {
    return null;
  }
  const strings = host.strings();
  const line = (part: string, text: string): HTMLElement =>
    partElement("p", "named-agent-text", `named-agent-text ${part}`, text);
  const place = partElement("div", "named-agent-work", "named-agent-work");
  place.setAttribute("aria-live", "polite");
  place.append(line("named-agent-work-loading", strings.namedAgentWorkLoading));
  void new RoutinesClient(url, host.request).list().then((answer) => {
    if (!answer.ok) {
      place.replaceChildren(
        line("named-agent-work-unavailable", strings.namedAgentWorkUnavailable),
      );
      return;
    }
    const routines = answer.value.routines.filter(({ actor }) => actor === agent.handle);
    if (routines.length === 0) {
      place.replaceChildren(line("named-agent-work-none", strings.namedAgentWorkNone));
      return;
    }
    const rows = partElement("ul", "named-agent-routines", "named-agent-routines");
    for (const { name, schedule, timezone, enabled } of routines) {
      const row = partElement("li", "named-agent-routine", "named-agent-routine");
      const locale = nearestLocale(host.element);
      const when = scheduleInWords(schedule, timezone, strings, locale);
      row.append(
        partElement("span", "named-agent-routine-name", "named-agent-routine-name", name),
        partElement("span", "skill-field-hint", "named-agent-routine-schedule", when),
      );
      if (!enabled) {
        const paused = strings.namedAgentPaused;
        row.append(partElement("span", "named-agent-state", "named-agent-routine-paused", paused));
      }
      rows.append(row);
    }
    place.replaceChildren(rows);
  });
  return place;
}
