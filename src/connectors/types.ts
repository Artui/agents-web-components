import type { PanelView } from "../ui/shell/panel_view.js";
import type { EditorStrings } from "../ui/standalone/editor_element.js";

/** A tool in a connector's approved snapshot, as the editor lists it. */
export interface ApprovedConnectorTool {
  readonly name: string;
  readonly schemaHash: string;
  /** Only the connector's view calls it, never a model (django-ag-ui 0.98.0). */
  readonly appOnly: boolean;
}

/** A connector as django-ag-ui's connectors editor answers it, and as `available/` lists one the caller may edit. */
export interface ConnectorEntry {
  readonly id: string;
  readonly name: string;
  readonly url: string;
  /** The URL's host, as the server parsed it. */
  readonly host: string;
  /** Off keeps the sign-in and the tool choices and leaves the connector out of every run. */
  readonly enabled: boolean;
  /** Whether the server holds a credential for the caller, or the shared one. */
  readonly authorized: boolean;
  /** One credential for everyone, kept by the connector, rather than one per person (0.94.0). */
  readonly sharedCredential: boolean;
  /** The tools on in the run. */
  readonly allowedTools: readonly string[];
  /** The tools the caller last reviewed, each as the test hashed it. */
  readonly approvedTools: readonly ApprovedConnectorTool[];
  /** The tools whose calls skip the question. */
  readonly alwaysAllowedTools: readonly string[];
  /** Why the host says it may not be used, or `null`; an empty one is a reason too (django-ag-ui 0.140.0). */
  readonly unavailableReason: string | null;
}

/**
 * A connector the caller sees but may not edit, as django-ag-ui's
 * `connectors/available/` (0.94.0) lists it: no URL, which can carry a key, and
 * only the names of the tools an editor turned on.
 */
export interface ReadOnlyConnector {
  readonly id: string;
  readonly name: string;
  readonly host: string;
  readonly enabled: boolean;
  readonly editable: false;
  readonly sharedCredential: boolean;
  /** Whether the server holds the caller's credential, or the shared one. */
  readonly authorized: boolean;
  readonly tools: readonly string[];
  /** The tools an editor let only its view call (django-ag-ui 0.98.0). */
  readonly appTools: readonly string[];
  /** Why the host says it may not be used, as on a {@link ConnectorEntry}. */
  readonly unavailableReason: string | null;
}

/** A row of the panel's list: one the caller edits, or one it only connects to. */
export type ListedConnector = ConnectorEntry | ReadOnlyConnector;

/** One tool a connector's server lists now, against the approved snapshot. */
export interface ConnectorTool {
  readonly name: string;
  readonly description: string;
  readonly schemaHash: string;
  /** In the snapshot as listed, in it under another hash, or not in it. */
  readonly status: "approved" | "changed" | "new";
  readonly allowed: boolean;
  /**
   * Whether a run may skip the question: `false` too for an always-allow that is stored but ended,
   * since the tool no longer only reads. `null` where the test does not say.
   */
  readonly alwaysAllowed: boolean | null;
  /** Whether the host's policy lets the caller always allow it. */
  readonly canAlwaysAllow: boolean;
  /** The `ui://` view the server declares for it, or `null` (django-ag-ui 0.96.0). */
  readonly viewUri: string | null;
  /** Approved under its hash, but the server names another view than the approved one. */
  readonly viewChanged: boolean;
  /** Whether the test carried `viewUri`: one before views does not, and Save sends none back. */
  readonly viewListed: boolean;
}

/** What a connector's test answered: its tools, or why it has none. */
export type ConnectorTest =
  | {
      readonly kind: "tools";
      readonly tools: readonly ConnectorTool[];
      /** The tools only the connector's view calls, never a model; empty before django-ag-ui 0.98.0. */
      readonly appTools: readonly ConnectorTool[];
      /** Approved tools the server no longer lists. */
      readonly removed: readonly string[];
    }
  | { readonly kind: "refused"; readonly reason: string }
  | { readonly kind: "unreachable" }
  /** The host says the connector may not be used, since the list was read. */
  | { readonly kind: "unavailable"; readonly reason: string }
  /**
   * The server holds a credential it cannot read or could not refresh, or, on a connector whose
   * credential is not shared, none for the caller (django-ag-ui 0.136.0): sign in again.
   */
  | { readonly kind: "signIn" };

/**
 * A server the host suggests in the add form (`data-connector-presets`, a
 * JSON array): its name and URL, which the form fills and locks, and whether
 * it takes a pasted token instead of a sign-in page.
 */
export interface ConnectorPreset {
  readonly name: string;
  readonly url: string;
  readonly token?: boolean;
}

/** Every piece of text the connectors panel draws; a slice of the chat's strings too. */
export interface ConnectorsStrings {
  /** The panel's title, and the chat's entry to it. */
  connectors: string;
  connectorAdd: string;
  connectorNone: string;
  connectorNoneBody: string;
  /** Said while the list loads, once that takes a moment. */
  connectorsLoading: string;
  /** Shown when the list, or in a chat the panel itself, will not load. */
  connectorsUnavailable: string;
  /** A connected row: `{on}` tools on of `{count}`. */
  connectorConnected: string;
  connectorNeedsAuth: string;
  connectorChanged: string;
  /** A row whose only change is a tool's view. */
  connectorViewChanged: string;
  /** A row whose credential the server cannot use. */
  connectorSignInAgain: string;
  connectorRefused: string;
  /** A connector the host says may not be used, with its reason beside it; alone where the reason is empty. */
  connectorCannotBeUsed: string;
  connectorUnreachable: string;
  connectorOff: string;
  connectorConnect: string;
  connectorReview: string;
  connectorTurnOn: string;
  connectorTurnOff: string;
  connectorRemove: string;
  connectorTestAgain: string;
  connectorTesting: string;
  connectorStartFrom: string;
  connectorCustom: string;
  connectorPresetHint: string;
  connectorName: string;
  connectorNameHint: string;
  connectorUrl: string;
  connectorUrlHint: string;
  connectorUrlPlaceholder: string;
  connectorUrlLocked: string;
  connectorToken: string;
  connectorTokenHint: string;
  connectorAddNotice: string;
  connectorCancel: string;
  connectorSaveConnect: string;
  connectorSaveTest: string;
  connectorRequired: string;
  connectorSaveFailed: string;
  /** A refused write whose screen or row is no longer showing. Tokens: `{name}`, `{reason}`. */
  connectorRefusedElsewhere: string;
  /** The waiting screen's title: `{name}`. */
  connectorConnectTitle: string;
  connectorWaiting: string;
  connectorWaitingBody: string;
  connectorOpenAgain: string;
  connectorBlocked: string;
  connectorNotConnected: string;
  /** The waiting screen, once its popup reads closed with no sign-in; a cut-off popup does too. `{name}`. */
  connectorWindowClosed: string;
  /** The waiting screen of a Sign in again, once its popup reads closed and the test could not be made. */
  connectorUnchecked: string;
  connectorNeedsAuthBody: string;
  connectorUnreachableBody: string;
  /** The screen's notice where the credential is gone: `{name}`. */
  connectorSignInAgainBody: string;
  /** The tools screen's sub-title: `{on}` of `{count}` on. */
  connectorToolsOn: string;
  connectorTurnAllOn: string;
  connectorNoTools: string;
  /** A tool's switch: `{name}` in the run. */
  connectorToolInRun: string;
  /** The title over the tools only the connector's view calls. */
  connectorAppTools: string;
  connectorAppToolsNotice: string;
  /** Such a tool's switch: `{name}`. */
  connectorToolForView: string;
  connectorOnEachCall: string;
  connectorAsk: string;
  connectorAlwaysAllow: string;
  connectorAsksEveryTime: string;
  connectorAskNotice: string;
  /** The host's rule, shown where its policy forbids always allow for every tool. */
  connectorAlwaysForbidden: string;
  /** The host's rule where its policy forbids always allow for only some of the listed tools. */
  connectorAlwaysSomeForbidden: string;
  connectorChangedNotice: string;
  connectorToolNew: string;
  connectorToolChanged: string;
  /** The tag on an approved tool whose view changed. */
  connectorToolViewChanged: string;
  /** The tools screen's note where a view changed: the tool keeps working, its view stays hidden. */
  connectorViewChangedNotice: string;
  connectorToolRemoved: string;
  connectorToolRemovedBody: string;
  connectorSave: string;
  connectorApproveChanges: string;
  /** Announced on the list: `{name}`, likewise below. */
  connectorSaved: string;
  connectorSignedIn: string;
  connectorIsOff: string;
  /** The question an editor's Remove asks where each person signs in on their own: `{name}`. */
  connectorRemovePrompt: string;
  /** Under that question: what is deleted with the connector. */
  connectorRemoveBody: string;
  /** The question Remove asks where the credential is everyone's: `{name}`. */
  connectorRemoveSharedPrompt: string;
  /** Under that question: that everyone loses the connector, and what is deleted with it. */
  connectorRemoveSharedBody: string;
  connectorRemoved: string;
  /** A read-only row's state, beside its sign-in. */
  connectorOn: string;
  /** A read-only row the caller signed in to. */
  connectorMemberConnected: string;
  connectorSignOut: string;
  /** The question an editor's Sign out asks where the credential is everyone's: `{name}`. */
  connectorSignOutPrompt: string;
  /** Under that question: what signing out does to everyone else. */
  connectorSignOutShared: string;
  /** A shared credential an editor connected. */
  connectorTeamConnected: string;
  /** A shared credential nobody connected yet, which only an editor can. */
  connectorTeamNotConnected: string;
  /** The read-only screen's note above the tool names. */
  connectorReadOnlyNotice: string;
  connectorReadOnlyNoTools: string;
  connectorReadOnlyTools: string;
  /** The add form's switch for a shared credential. */
  connectorShared: string;
  connectorSharedHint: string;
  /** Announced on the list, or on an editor's screen: `{name}`. */
  connectorSignedOut: string;
  /** Announced on a read-only screen after Connect: `{name}`. */
  connectorMemberSignedIn: string;
}

/** Every piece of text `<ag-ui-connectors>` draws; set `strings` to translate it. */
export type AgUiConnectorsStrings = ConnectorsStrings & EditorStrings;

/** What the `strings` setter takes: any of {@link AgUiConnectorsStrings}. */
export type AgUiConnectorsStringsInput = Partial<AgUiConnectorsStrings>;

/** What the connectors view needs of the element drawing it: the chat, or `<ag-ui-connectors>`. */
export interface ConnectorsViewHost {
  /** The panel the view draws into. */
  readonly view: PanelView;
  strings(): ConnectorsStrings & Pick<EditorStrings, "tryAgain">;
  /** `fetch` as the element authenticates, read at the moment of each request. */
  request(url: string, init: RequestInit): Promise<Response>;
  /** The element's `data-connector-presets`, unparsed, or `null`. */
  presets(): string | null;
  /** Back from the list: the chat returns to its conversation. */
  onClose(): void;
  /** A Connect completed: the viewer is signed in to connector `id`. */
  readonly onSignedIn?: (id: string) => void;
}

/**
 * How an approval card's Always allow write ended: saved; refused by the host's
 * policy (a `403`, or a `409` for a connector that may not be used, with the server's
 * rule when it gave one); or failed, which is every other answer, no answer, and a
 * tool the connector has not approved.
 */
export type AlwaysAllowOutcome =
  | { readonly kind: "saved" }
  | { readonly kind: "forbidden"; readonly rule: string | null }
  | { readonly kind: "failed" };
