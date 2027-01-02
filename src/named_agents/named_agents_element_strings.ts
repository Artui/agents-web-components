import { DEFAULT_ROUTINES_STRINGS } from "../ui/routines/routines_strings.js";
import type { EditorDefaults } from "../ui/standalone/editor_element.js";
import { DEFAULT_NAMED_AGENTS_STRINGS } from "./named_agents_strings.js";
import type { AgUiNamedAgentsStrings } from "./types.js";

/** The element's English text; a host's `strings` is merged over it. */
export const DEFAULT_AG_UI_NAMED_AGENTS_STRINGS: EditorDefaults<AgUiNamedAgentsStrings> = {
  ...DEFAULT_NAMED_AGENTS_STRINGS,
  routineDaily: DEFAULT_ROUTINES_STRINGS.routineDaily,
  routineEveryHours: DEFAULT_ROUTINES_STRINGS.routineEveryHours,
  routineHourly: DEFAULT_ROUTINES_STRINGS.routineHourly,
  routineInZone: DEFAULT_ROUTINES_STRINGS.routineInZone,
  routineOnDays: DEFAULT_ROUTINES_STRINGS.routineOnDays,
  routineWeekdays: DEFAULT_ROUTINES_STRINGS.routineWeekdays,
  back: "Back to the agents",
};
