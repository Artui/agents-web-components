import type { UiStrings } from "../ui_strings.js";

/** The text the skill editor and its form draw: a slice of the chat's {@link UiStrings}. */
export type SkillEditorStrings = Pick<
  UiStrings,
  | "cancel"
  | "copySkill"
  | "create"
  | "draftSkill"
  | "editSkillTitle"
  | "managedBy"
  | "newSkill"
  | "newSkillTitle"
  | "noSkills"
  | "noSkillsBody"
  | "save"
  | "skillAgentMayLoad"
  | "skillAgentMayLoadHint"
  | "skillBody"
  | "skillBodyHint"
  | "skillCopyHint"
  | "skillDescription"
  | "skillDescriptionHint"
  | "skillInMenu"
  | "skillInMenuHint"
  | "skillMoveUnsaved"
  | "skillName"
  | "skillNameHint"
  | "skillOff"
  | "skillReach"
  | "skillReadOnly"
  | "skillSaveFailed"
  | "skillRefusedElsewhere"
  | "newSkillRefusedElsewhere"
  | "skillSaved"
  | "skillShare"
  | "skillShareAgent"
  | "skillShareCheck"
  | "skillShareFailed"
  | "skillSharePrompt"
  | "skillShareWho"
  | "skillShared"
  | "skillSharing"
  | "skillTurnedOff"
  | "skillTurnedOn"
  | "skillUnreachable"
  | "skillUnshare"
  | "skillUnshareFailed"
  | "skillUnsharePrompt"
  | "skillUnshareWho"
  | "skillUnshared"
  | "skillUnsharing"
  | "skills"
  | "skillsLoading"
  | "skillsUnavailable"
  | "turnOff"
  | "turnOn"
  | "viewSkillTitle"
  | "writeSkill"
  | `skillScope:${string}`
>;

/**
 * The skill editor's English text, the same values as the chat's table (a
 * test holds them equal), kept apart so an editor element ships without that table.
 */
export const DEFAULT_SKILL_EDITOR_STRINGS: SkillEditorStrings = {
  cancel: "Cancel",
  copySkill: "Copy as my own",
  create: "Create",
  draftSkill: "Draft one with the agent",
  editSkillTitle: "Edit skill",
  managedBy: "Managed by {name}",
  newSkill: "New skill",
  newSkillTitle: "New skill",
  noSkills: "No skills yet",
  noSkillsBody:
    "A skill is a set of instructions you or the agent can call up by name, like {example}.",
  save: "Save",
  skillAgentMayLoad: "Agent may load it on its own",
  skillAgentMayLoadHint: "When the description matches the request.",
  skillBody: "Instructions",
  skillBodyHint: "Markdown. A skill grants no tools: approvals still apply.",
  skillCopyHint: "Copy it to make one of your own that you can change.",
  skillDescription: "Description",
  skillDescriptionHint:
    "The agent reads only this until it loads the skill, so say when to use it.",
  skillInMenu: "In the / menu",
  skillInMenuHint: "You pick it from the palette.",
  skillName: "Name",
  skillNameHint: "Lowercase words joined by hyphens. It is what you type after /.",
  skillOff: "Off",
  skillReach: "Who can use it",
  skillReadOnly: "You can use this skill, but not change it.",
  skillSaveFailed: "The skill could not be saved.",
  skillRefusedElsewhere: "/{name}: {reason}",
  newSkillRefusedElsewhere: "New skill: {reason}",
  skillSaved: "Saved /{name}",
  skillTurnedOff: "/{name} is off",
  skillShare: "Share",
  skillSharePrompt: "Share /{name}?",
  skillShareWho:
    "Everyone who sees the shared skills here can use it, and can have the agent repeat its instructions.",
  skillShareCheck: "Check the instructions for private details first.",
  skillShareAgent: "The agent may also load it on its own for any of them.",
  skillSharing: "Sharing...",
  skillShared: "/{name} is shared",
  skillShareFailed: "The skill could not be shared.",
  skillUnshare: "Stop sharing",
  skillUnsharePrompt: "Stop sharing /{name}?",
  skillUnshareWho:
    "Everyone else loses it, and it returns to the person who made it. If that is not you, it leaves your list.",
  skillUnsharing: "Taking it back...",
  skillUnshared: "/{name} is no longer shared",
  skillUnshareFailed: "The skill could not be taken back.",
  skillMoveUnsaved: "Save your changes first. This applies to the skill as it is saved.",
  skillTurnedOn: "/{name} is on again",
  skillUnreachable:
    "With both off nobody can reach this skill. Turn it off instead if that is the intent.",
  skills: "Skills",
  skillsLoading: "Loading skills...",
  skillsUnavailable: "Skills could not be loaded.",
  turnOff: "Turn off",
  turnOn: "Turn on",
  viewSkillTitle: "View skill",
  writeSkill: "Write it yourself",
  "skillScope:personal": "Personal",
  "skillScope:shared": "Company",
};
