import {
  type HeaderControl,
  ICON_CHECKPOINTS,
  ICON_CHEVRON_DOWN,
  ICON_CONNECTORS,
  ICON_HISTORY,
  ICON_HOW_IT_WORKS,
  ICON_MAXIMIZE,
  ICON_NAMED_AGENTS,
  ICON_NEW_CHAT,
  ICON_ROUTINES,
  ICON_SKILLS,
} from "../../constants.js";
import type { UiStrings } from "../ui_strings.js";
import { headerButton } from "./header_button.js";
import { headerHeading } from "./header_heading.js";
import { HeaderOverflow } from "./header_overflow.js";
import { iconElement } from "./icon_element.js";

/** What {@link buildHeader} needs from the element that owns the header. */
export interface HeaderOptions {
  /** The element itself, asked whether a host slotted an icon. */
  readonly host: HTMLElement;
  /** The title node, kept by the element so a later `title-text` can update it. */
  readonly title: HTMLElement;
  readonly titleText: string;
  readonly iconUrl: string | null;
  readonly strings: UiStrings;
  /** Whether the server indexes runs, so there is anything to continue. */
  readonly withCheckpoints: boolean;
  /** The opt-in theme toggle, or `null` when the host did not ask for one. */
  readonly themeToggle: HTMLButtonElement | null;
  readonly signal: AbortSignal;
  /** Opens the skill editor; `null` when the host did not configure one. */
  readonly onSkills: (() => void) | null;
  /** Opens the routines view; `null` when the host did not configure one. */
  readonly onRoutines: (() => void) | null;
  /** Opens a routine from the conversation; `null` without a routines endpoint. */
  readonly onMakeRoutine: (() => void) | null;
  /** Opens the connectors panel; `null` when the host did not configure one. */
  readonly onConnectors: (() => void) | null;
  /** Opens the named agents panel; `null` when the host did not configure one. */
  readonly onNamedAgents: (() => void) | null;
  /** Whether the connectors entry is a header button rather than a More row. */
  readonly connectorsButton: boolean;
  readonly onHowItWorks: () => void;
  readonly onHistory: () => void;
  readonly onCheckpoints: () => void;
  readonly onNewChat: () => void;
  readonly onCollapse: () => void;
  readonly onMaximize: () => void;
  readonly onToggleTheme: () => void;
}

/** The header, and the one control the element still needs a handle on. */
export interface BuiltHeader {
  readonly header: HTMLElement;
  /**
   * The checkpoints button, built whether or not it is shown: the click-away
   * handler for the checkpoints popover has to exclude it either way.
   */
  readonly checkpoints: HTMLButtonElement;
  /** The maximize control, out of the header until the element offers it for its placement. */
  readonly maximize: HTMLButtonElement;
  readonly collapse: HTMLButtonElement;
  /** Every control by the name a host leaves it out by; `null` is one this chat has no use for. */
  readonly named: Readonly<Record<HeaderControl, HTMLButtonElement | null>>;
  /** The More button and its menu; the element puts the menu after the header and refits. */
  readonly overflow: HeaderOverflow;
}

/**
 * Build the panel's title bar: the optional icon, the title over the host's
 * subtitle slot, the host's header-actions slot, and the controls.
 *
 * Every control calls back into the element's public methods, so a host
 * chrome driving them imperatively takes exactly the path the built-in button
 * takes.
 */
export function buildHeader(options: HeaderOptions): BuiltHeader {
  const { strings } = options;
  const header = document.createElement("div");
  header.className = "header";
  header.setAttribute("part", "header");

  const title = options.title;
  title.className = "header-title";
  title.setAttribute("part", "title");
  title.textContent = options.titleText;

  // Optional header icon: a slot (any markup) with a `data-icon-url` <img>
  // fallback. Rendered only when one of the two is provided, so the header has
  // no phantom gap otherwise.
  if (options.host.querySelector('[slot="icon"]') !== null || options.iconUrl !== null) {
    header.append(iconElement("icon", "icon", null, options.iconUrl));
  }

  // A coarse slot for host-provided header actions, between title and controls.
  const headerActions = document.createElement("slot");
  headerActions.name = "header-actions";

  const controls = document.createElement("div");
  controls.className = "header-controls";
  controls.setAttribute("part", "header-controls");

  const history = headerButton("history", strings.chatHistory, ICON_HISTORY);
  history.addEventListener("click", options.onHistory);

  const checkpoints = headerButton("checkpoints", strings.checkpoints, ICON_CHECKPOINTS);
  checkpoints.addEventListener("click", options.onCheckpoints);

  const newChat = headerButton("new", strings.newChat, ICON_NEW_CHAT);
  newChat.addEventListener("click", options.onNewChat);

  // The element repaints this mark for its placement and data-collapse-icon.
  const collapse = headerButton("collapse", strings.collapse, ICON_CHEVRON_DOWN);
  collapse.addEventListener("click", options.onCollapse);

  const maximize = headerButton("maximize", strings.maximize, ICON_MAXIMIZE);
  maximize.addEventListener("click", options.onMaximize);

  // Offered only with a skill editor endpoint: without one it would open nothing.
  let skills: HTMLButtonElement | null = null;
  if (options.onSkills !== null) {
    skills = headerButton("skills", strings.skills, ICON_SKILLS);
    skills.addEventListener("click", options.onSkills);
  }
  // Offered only with a routines endpoint, the same way.
  let routines: HTMLButtonElement | null = null;
  if (options.onRoutines !== null) {
    routines = headerButton("routines", strings.routines, ICON_ROUTINES);
    routines.addEventListener("click", options.onRoutines);
  }
  // Menu-only, and only while the conversation has a prompt to suggest.
  let make: HTMLButtonElement | null = null;
  if (options.onMakeRoutine !== null) {
    make = headerButton("make-routine", strings.makeRoutine, ICON_ROUTINES);
    make.addEventListener("click", options.onMakeRoutine);
  }
  // A More row by default; a header button only when the host asks for one.
  let connectors: HTMLButtonElement | null = null;
  if (options.onConnectors !== null) {
    connectors = headerButton("connectors", strings.connectors, ICON_CONNECTORS);
    connectors.addEventListener("click", options.onConnectors);
  }
  // Menu-only.
  let namedAgents: HTMLButtonElement | null = null;
  if (options.onNamedAgents !== null) {
    namedAgents = headerButton("named-agents", strings.namedAgents, ICON_NAMED_AGENTS);
    namedAgents.addEventListener("click", options.onNamedAgents);
  }
  // Menu-only, and only while the chat has a welcome.
  const how = headerButton("how-it-works", strings.howItWorks, ICON_HOW_IT_WORKS);
  how.addEventListener("click", options.onHowItWorks);
  const inRow = options.connectorsButton ? connectors : null;
  // Optional built-in theme toggle: off unless the host opts in, so
  // it never competes with a host-supplied switch in `slot="header-actions"`.
  const toggle = options.themeToggle;
  if (toggle !== null) {
    toggle.type = "button";
    toggle.className = "header-btn header-btn--theme";
    toggle.setAttribute("part", "header-button theme-toggle");
    toggle.title = strings.toggleTheme;
    toggle.setAttribute("aria-label", strings.toggleTheme);
    toggle.addEventListener("click", options.onToggleTheme, { signal: options.signal });
  }
  // Checkpoints only when the server indexes runs: without data-runs-url the
  // button would open a permanently empty panel.
  const shown = options.withCheckpoints ? checkpoints : null;
  const present = (xs: readonly (HTMLButtonElement | null)[]): HTMLButtonElement[] =>
    xs.filter((x): x is HTMLButtonElement => x !== null);
  const row = present([
    skills,
    routines,
    inRow,
    history,
    shown,
    newChat,
    toggle,
    maximize,
    collapse,
  ]);
  header.append(headerHeading(options.host, title, options.signal), headerActions, controls);
  const overflow = new HeaderOverflow({
    header,
    title,
    controls,
    row,
    // The first to leave the row as it narrows; new chat and the window controls never do.
    movable: present([toggle, inRow, skills, routines, shown, history]),
    menuOnly: present([make, namedAgents, inRow === null ? connectors : null, how]),
    unoffered: present([make, maximize, how]),
    label: strings.moreControls,
    signal: options.signal,
  });
  overflow.fit();
  const named = {
    skills,
    routines,
    connectors,
    "named-agents": namedAgents,
    history,
    checkpoints: shown,
    new: newChat,
    theme: toggle,
    maximize,
    collapse,
    "make-routine": make,
    "how-it-works": how,
  };
  return { header, checkpoints, maximize, collapse, named, overflow };
}
