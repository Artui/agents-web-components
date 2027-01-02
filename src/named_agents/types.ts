import type { AgUiChat } from "../core/ag_ui_chat.js";
import type { ScheduleStrings } from "../ui/routines/schedule_in_words.js";
import type { PanelView } from "../ui/shell/panel_view.js";
import type { EditorChat, EditorStrings } from "../ui/standalone/editor_element.js";

/** What a named agent may spend: US dollars as text, so that no digit is lost; `null` is no limit. */
export interface NamedAgentLimits {
  readonly runUsd: string | null;
  readonly dayUsd: string | null;
}

/**
 * A named agent as the server lists it (`docs/contract/named-agents.md`). A key the contract does
 * not know, such as `acme_team`, is kept as it was sent.
 */
export interface NamedAgent {
  readonly id: string;
  /** Its fixed name for the server: what a mention and a routine's `actor` hold. */
  readonly handle: string;
  readonly name: string;
  /** What to call it on screen, where the server words that itself. */
  readonly shownName?: string;
  readonly description: string;
  readonly instructions: string;
  /** `paused` is off with a reason. */
  readonly state: "on" | "paused" | "off";
  readonly pausedReason?: string;
  /** Who answers for it, as a name to show. */
  readonly steward?: string;
  /** The tools it may use in work that no person asked for. */
  readonly ownTools?: readonly string[];
  readonly canMention?: boolean;
  readonly canWrite?: boolean;
  readonly canSetLimits?: boolean;
  readonly limits?: NamedAgentLimits;
  readonly [own: string]: unknown;
}

/** A tool an agent may be given; a destructive one still asks a person before each call. */
export interface NamedAgentTool {
  readonly name: string;
  readonly destructive: boolean;
}

/** The list answer. */
export interface NamedAgentList {
  readonly agents: readonly NamedAgent[];
  readonly canCreate: boolean;
  readonly grantable: readonly NamedAgentTool[];
}

/** The body of a create and of a replace. */
export interface NamedAgentDraft {
  readonly name: string;
  readonly description: string;
  readonly instructions: string;
}

/** What a write of the limits replaces, all three at once. */
export interface NamedAgentLimitsDraft extends NamedAgentLimits {
  readonly ownTools: readonly string[];
}

/** A call the server refused, or that failed. */
export interface NamedAgentsRefusal {
  readonly ok: false;
  /** The HTTP status, or `0` when no answer came. */
  readonly status: number;
  /** The server's sentence for the person, where the status is one the contract words. */
  readonly message: string | null;
  /** The key of the request at fault. */
  readonly field: string | null;
  readonly code: string | null;
  /** The values a text for the code needs. */
  readonly params: Readonly<Record<string, string | number>>;
}

export type NamedAgentsResult<T> = { readonly ok: true; readonly value: T } | NamedAgentsRefusal;

/** What a person writes of an agent, one at a time. */
export type NamedAgentWrite = "create" | "texts" | "toggle" | "answer" | "limits";

/** The text of the named agents panel. */
export interface NamedAgentsStrings {
  /** The panel's title and the chat's More row. */
  namedAgents: string;
  namedAgentsLoading: string;
  namedAgentsUnavailable: string;
  /** The heading of an empty list. */
  namedAgentNone: string;
  namedAgentNoneBody: string;
  /** The + in the bar, and the title of the form it opens. */
  namedAgentNew: string;
  /** The search box, which a list of ten or more has. */
  namedAgentSearch: string;
  namedAgentNoMatches: string;
  /** The states, on a row and on the agent's own page. */
  namedAgentOn: string;
  namedAgentOff: string;
  namedAgentPaused: string;
  /** What a screen reader calls the switch. Token: `{name}`. */
  namedAgentSwitch: string;
  /** Said after a turn on. Token: `{name}`. */
  namedAgentTurnedOn: string;
  /** Said after a turn off. Token: `{name}`. */
  namedAgentTurnedOff: string;
  /** Puts a mention of the agent in the message box. */
  namedAgentAsk: string;
  /** What a screen reader calls that button on a row. Token: `{name}`. */
  namedAgentAskNamed: string;
  /** On an agent's page, why Ask it is off while a text or a limit is not saved. */
  namedAgentAskUnsaved: string;
  /** The labels of the three texts, as fields and as headings, each with its hint. */
  namedAgentName: string;
  namedAgentDescription: string;
  namedAgentDescriptionHint: string;
  namedAgentInstructions: string;
  namedAgentInstructionsHint: string;
  /** Under a field that is too long. Tokens: `{limit}`, `{count}`. */
  namedAgentTooLong: string;
  /** In place of instructions that are empty, for a person who may not write them. */
  namedAgentEmpty: string;
  /** Under the new agent's form: when it works. */
  namedAgentNewWorks: string;
  /** Under the new agent's form: whose requests it remembers. */
  namedAgentNewMemory: string;
  namedAgentCreate: string;
  namedAgentCancel: string;
  namedAgentSave: string;
  /** Said after a create. Token: `{name}`. */
  namedAgentCreated: string;
  /** Said after a save of the texts. Token: `{name}`. */
  namedAgentSaved: string;
  /** A write that failed with no words of the server's. */
  namedAgentSaveFailed: string;
  /** A `401` or `403` with no words of the server's: signed out, or a page too old. */
  namedAgentNotAllowed: string;
  /** Said of a write refused after its form or page is gone. Tokens: `{name}`, `{reason}`. */
  namedAgentRefusedElsewhere: string;
  /** The question under the server's words when nobody answers for an agent. Token: `{name}`. */
  namedAgentAnswerPrompt: string;
  namedAgentAnswerAgree: string;
  /** The section with the routines that run as the agent. */
  namedAgentWork: string;
  namedAgentWorkLoading: string;
  namedAgentWorkNone: string;
  namedAgentWorkUnavailable: string;
  /** The section with the tools it may use in work no person asked for. */
  namedAgentOwnTools: string;
  namedAgentOwnToolsHint: string;
  namedAgentOwnToolsNone: string;
  /** Beside a destructive tool. */
  namedAgentToolAsks: string;
  /** Beside a tool the agent holds and the server no longer offers. */
  namedAgentToolGone: string;
  namedAgentLimits: string;
  namedAgentRunLimit: string;
  namedAgentDayLimit: string;
  namedAgentLimitHint: string;
  namedAgentDayLimitHint: string;
  /** An amount where it is only read. Token: `{amount}`. */
  namedAgentAmount: string;
  namedAgentNoLimit: string;
  namedAgentLimitsSave: string;
  /** Said after a save of the limits and tools. Token: `{name}`. */
  namedAgentLimitsSaved: string;
  /** Who answers for the agent. */
  namedAgentSteward: string;
  namedAgentStewardNone: string;
  /** Its name for the server, at the foot of its page. */
  namedAgentHandle: string;
  /** A page's own words for a refusal, by its `code`. Tokens: the refusal's `params`. */
  [code: `namedAgentRefused:${string}`]: string | undefined;
}

/** What the panel draws: its own text, and the routines' words for a schedule. */
export type NamedAgentsText = NamedAgentsStrings & ScheduleStrings;

/** Every piece of text `<ag-ui-named-agents>` draws; set `strings` to translate it. */
export type AgUiNamedAgentsStrings = NamedAgentsText & EditorStrings;

/** What the `strings` setter takes: any of {@link AgUiNamedAgentsStrings}. */
export type AgUiNamedAgentsStringsInput = Partial<AgUiNamedAgentsStrings>;

/** The part of `<ag-ui-chat>` the element drives. */
export type NamedAgentsChat = EditorChat & Pick<AgUiChat, "mention">;

/** What the view needs from the element that owns it. */
export interface NamedAgentsViewHost {
  readonly view: PanelView;
  /** The element whose language schedules are written in. */
  readonly element: HTMLElement;
  readonly strings: () => NamedAgentsText & Pick<EditorStrings, "tryAgain">;
  /** `fetch` as the element authenticates. */
  readonly request: (url: string, init: RequestInit) => Promise<Response>;
  /** The routines editor's URL, or `null` where there is none to read. */
  readonly routinesUrl: () => string | null;
  /** Put a mention of the agent in the chat's message box; no page kept the event for itself. */
  readonly onAsk: (agent: NamedAgent) => void;
  /** Leave the view for the conversation. */
  readonly onClose: () => void;
}
