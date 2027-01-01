import type { UiStrings } from "../ui_strings.js";

/** The text the routines view and its form draw: a slice of the chat's {@link UiStrings}. */
export type RoutinesStrings = Pick<
  UiStrings,
  | "cancel"
  | "create"
  | "editRoutineTitle"
  | "makeRoutine"
  | "newRoutine"
  | "newRoutineTitle"
  | "noRoutines"
  | "noRoutinesBody"
  | "pause"
  | "resume"
  | "routineAt"
  | "routineDaily"
  | "routineDestructive"
  | "routineEvery"
  | "routineEveryHours"
  | "routineGrant"
  | "routineGrantDestructive"
  | "routineHourly"
  | "routineInZone"
  | "routineInterval"
  | "routineDelete"
  | "routineDeleteFailed"
  | "routineDeleteKept"
  | "routineDeletePrompt"
  | "routineDeleted"
  | "routineDeleting"
  | "routineLastAt"
  | "routineLastCancelled"
  | "routineLastFailed"
  | "routineLastFinished"
  | "routineLastLapsed"
  | "routineLastNever"
  | "routineLastPending"
  | "routineLastTimedOut"
  | "routineLastUnknown"
  | "routineLastWaiting"
  | "routineName"
  | "routineNext"
  | "routineNextYours"
  | "routineOnDays"
  | "routinePaused"
  | "routinePausedBecause"
  | "routinePausedStatus"
  | "routinePrompt"
  | "routinePromptHint"
  | `routineRefused:${string}`
  | "routineResumedStatus"
  | "routineSaveFailed"
  | "routineRefusedElsewhere"
  | "routineSaved"
  | "routineSchedule"
  | "routineSettled"
  | "routineStarted"
  | "routineTimezone"
  | "routineTools"
  | "routineToolsHint"
  | "routineToolsUnread"
  | "routineWeekdays"
  | "routineWeekly"
  | "routines"
  | "routinesLoading"
  | "routinesUnavailable"
  | "runNow"
  | "save"
  | "routineHour"
  | "routineMinute"
>;

/**
 * The routines view's English text, the same values as the chat's table (a
 * test holds them equal), kept apart so an editor element ships without that table.
 */
export const DEFAULT_ROUTINES_STRINGS: RoutinesStrings = {
  cancel: "Cancel",
  create: "Create",
  editRoutineTitle: "Edit routine",
  makeRoutine: "Make this a routine",
  newRoutine: "New routine",
  newRoutineTitle: "New routine",
  noRoutines: "No routines yet",
  noRoutinesBody:
    "A routine asks the agent the same thing on a schedule. Each run is a conversation of its own.",
  pause: "Pause",
  resume: "Resume",
  routineAt: "At",
  routineDaily: "Every day at {time}",
  routineDestructive: "Destructive",
  routineEvery: "Every (hours)",
  routineEveryHours: "Every {n} hours",
  routineGrant: "Grant",
  routineGrantDestructive:
    "{name} is destructive: every run may use it without asking you. Grant it anyway?",
  routineHourly: "Every hour",
  routineInZone: "{schedule} ({zone})",
  routineInterval: "Every few hours",
  routineDelete: "Delete",
  routineDeleteFailed: "The routine could not be deleted.",
  routineDeleteKept: "The conversations it started are kept.",
  routineDeletePrompt: "Delete {name}?",
  routineDeleted: "Deleted {name}",
  routineDeleting: "Deleting...",
  routineLastAt: "{state}, {time}",
  routineLastCancelled: "Cancelled",
  routineLastFailed: "Failed",
  routineLastFinished: "Finished",
  routineLastLapsed: "Lapsed",
  routineLastNever: "Not run yet",
  routineLastPending: "Running",
  routineLastTimedOut: "Timed out",
  routineLastUnknown: "Ran",
  routineLastWaiting: "Waiting for an answer",
  routineName: "Name",
  routineNext: "Next {time}",
  routineNextYours: "Next {time}, your time",
  routineOnDays: "{days} at {time}",
  routinePaused: "Paused",
  routinePausedBecause: "Paused: {reason}",
  routinePausedStatus: "{name} is paused",
  routinePrompt: "Prompt",
  routinePromptHint: "What the agent is asked each time the routine runs.",
  routineResumedStatus: "{name} is on again",
  routineSaveFailed: "The routine could not be saved.",
  routineRefusedElsewhere: "{name}: {reason}",
  routineSaved: "Saved {name}",
  routineSchedule: "When it runs",
  routineSettled: "{name}: {state}",
  routineStarted: "{name} is running",
  routineTimezone: "Timezone",
  routineTools: "Pre-approved tools",
  routineToolsHint: "A run uses these without asking. Every other tool still waits for you.",
  routineToolsUnread: "This agent's tools could not be read, so none can be added here.",
  routineWeekdays: "Weekdays at {time}",
  routineWeekly: "On days of the week",
  routines: "Routines",
  routinesLoading: "Loading routines...",
  routinesUnavailable: "Routines could not be loaded.",
  runNow: "Run now",
  save: "Save",
  routineHour: "Hour",
  routineMinute: "Minute",
};
