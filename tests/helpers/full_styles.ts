import { CONNECTORS_STYLES } from "../../src/connectors/connectors_styles.js";
import { ROUTINES_STYLES } from "../../src/ui/routines/routines_styles.js";
import { SKILL_EDITOR_STYLES } from "../../src/ui/skill_editor/skill_editor_styles.js";
import { composeStyles } from "../../src/ui/styles.js";

/** The built-in sheet with every panel the element loads on first use, as one string. */
export const STYLES: string = composeStyles({
  skillEditor: SKILL_EDITOR_STYLES,
  routines: ROUTINES_STYLES,
  connectors: CONNECTORS_STYLES,
});
