import type { A2uiHostCatalog } from "./a2ui_host_catalog.js";
import type { A2uiErrorMessage } from "./core/a2ui_error_message.js";
import type { NoticeStrings } from "./core/notice_strings.js";

/** What a surface's notices and the save control under it say; `A2uiOptions.strings` replaces any of it. */
export interface A2uiStrings extends NoticeStrings {
  /** The button under the surface, and the form's name. */
  readonly saveOpen: string;
  /** The button once the surface was saved, since another save makes another widget. */
  readonly saveAgain: string;
  readonly saveChecking: string;
  readonly saveUnavailable: string;
  readonly saveTitle: string;
  /** The title a surface with no text of its own starts with. */
  readonly saveUntitled: string;
  readonly saveScope: string;
  readonly savePersonal: string;
  readonly saveShared: string;
  readonly saveMode: string;
  readonly saveLive: string;
  readonly saveSnapshot: string;
  /** Said where a snapshot is about to be shared. */
  readonly saveSharedSnapshot: string;
  readonly saveSubmit: string;
  readonly saveClose: string;
  /** A save pressed while the run that draws the surface again is going. */
  readonly saveWaiting: string;
  readonly saveWorkingLive: string;
  readonly saveWorkingSnapshot: string;
  readonly saveDoneLive: string;
  readonly saveDoneSnapshot: string;
  /** Above the list of data paths a live widget keeps as they were saved. */
  readonly saveFrozen: string;
  /** A frozen path that is the whole of the data. */
  readonly saveFrozenAll: string;
  /** Above the list of actions the widget binds nothing to. */
  readonly saveUnbound: string;
  readonly saveTitleMissing: string;
  /** The scope was refused, and the server neither said why nor named a reason known here. */
  readonly saveScopeRefused: string;
  /** A live widget that cannot be shared, since the server could not bind all of its data. */
  readonly saveFrozenPath: string;
  readonly saveModeRefused: string;
  /** The button that picks a snapshot after a live save was refused for its mode. */
  readonly saveOfferSnapshot: string;
  readonly saveForbidden: string;
  readonly saveNotFound: string;
  readonly saveTooMany: string;
  /** `{minutes}` is the wait the server asked for, rounded up. */
  readonly saveTooManyUntil: string;
  readonly saveBusy: string;
  /** No answer came, so whether the widget was saved is not known. */
  readonly saveUnanswered: string;
  /** The server is still working on the save whose answer was lost. */
  readonly saveStillRunning: string;
  /** The save whose answer was lost was made, and the form was changed since. */
  readonly saveAlreadyMade: string;
  readonly saveFailed: string;
  /** Under `pinOnSave`, a widget that was saved and not pinned. Token: `{title}`. */
  readonly savePinFailed: string;
}

/** How `registerA2ui` is set up. */
export interface A2uiOptions {
  /**
   * The host's own components, offered to the agent beside the basic ones.
   * `registerA2ui` throws when one takes a basic component's name, when a schema
   * or a renderer lacks the other, or when the id is empty or the basic catalog's.
   */
  readonly catalog?: A2uiHostCatalog;
  /**
   * Load no image from another origin than the page's. Without it, an Image
   * loads any http or https URL the agent names as soon as it is drawn, with no
   * click, so text planted in what the agent reads can have it draw an image
   * whose address carries private data to another server.
   *
   * With it such an Image draws nothing and sends nothing; one from the page's
   * own origin, or a `data:` one, still loads. A component of {@link catalog}
   * loads what its own renderer loads.
   */
  readonly blockRemoteImages?: boolean;
  /**
   * Pin each widget a person saves, for that person, with the request its own Pin
   * button makes. `ag-ui-widget-saved` fires first, then `ag-ui-widget-pinned` on the
   * chat once the server kept the pin, which a pinned `<ag-ui-widgets>` list follows.
   * A pin that fails leaves the widget saved, says so under the surface, and fires
   * no second event.
   */
  readonly pinOnSave?: boolean;
  /**
   * Hears each A2UI `error` message a live surface raises, once per draw of
   * the surface: a redraw with new content reports again. Neither the A2UI
   * middleware nor django-ag-ui carries an error back to the agent yet, so it
   * goes to the host; the default is `console.warn`.
   */
  readonly onError?: (message: A2uiErrorMessage) => void;
  /**
   * Words for the notices of a surface, and for the control that saves one as a
   * widget, merged over the English ones.
   */
  readonly strings?: Partial<A2uiStrings>;
}
