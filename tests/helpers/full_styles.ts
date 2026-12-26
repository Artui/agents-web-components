import { CONNECTORS_STYLES } from "../../src/connectors/connectors_styles.js";
import { SKILLS_MENU_STYLES } from "../../src/ui/composer/skills_menu_styles.js";
import { SUBAGENT_CONTROL_STYLES } from "../../src/ui/progress/subagent_control_styles.js";
import { ROUTINES_STYLES } from "../../src/ui/routines/routines_styles.js";
import { CONTROL_STYLES } from "../../src/ui/shell/control_styles.js";
import { SKILL_EDITOR_STYLES } from "../../src/ui/skill_editor/skill_editor_styles.js";
import { SKILL_ONLY_STYLES } from "../../src/ui/skill_editor/skill_only_styles.js";
import { composeStyles } from "../../src/ui/styles.js";

/** The built-in sheet with every feature the element loads on first use, as one string. */
export const STYLES: string = composeStyles({
  controls: CONTROL_STYLES,
  skillEditor: SKILL_EDITOR_STYLES,
  skillOnly: SKILL_ONLY_STYLES,
  routines: ROUTINES_STYLES,
  connectors: CONNECTORS_STYLES,
  subagents: SUBAGENT_CONTROL_STYLES,
  skillsMenu: SKILLS_MENU_STYLES,
});
