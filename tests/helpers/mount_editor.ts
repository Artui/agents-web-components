import { defineConnectors } from "../../src/connectors/define_connectors.js";
import { CONNECTORS_TAG, ROUTINES_TAG, SKILLS_TAG } from "../../src/constants.js";
import { defineRoutines } from "../../src/routines/define_routines.js";
import { defineSkills } from "../../src/skills/define_skills.js";
import { EDITOR_URLS } from "./editors_server.js";

export type EditorKind = keyof typeof EDITOR_URLS;

const TAGS: Readonly<Record<EditorKind, readonly [string, string]>> = {
  routines: [ROUTINES_TAG, "data-routines-url"],
  skills: [SKILLS_TAG, "data-skill-editor-url"],
  connectors: [CONNECTORS_TAG, "data-connectors-url"],
};

/** An editor element with its URL set, and what a test reads and presses in it. */
export interface MountedEditor {
  readonly el: HTMLElement & { refresh(): Promise<void>; reload(): void; strings: object };
  /** The first control or box with this part. */
  part<T extends HTMLElement = HTMLElement>(name: string): T;
  parts(name: string): HTMLElement[];
  /** The control with this part in the row of `id`. */
  inRow(id: string, name: string): HTMLElement;
  title(): string | null;
  status(): string | null;
  /** The rows' names, as drawn. */
  names(): (string | null)[];
}

/** Put the editor `kind` on the page, or read one a chat draws in its panel. */
export function mountEditor(kind: EditorKind, drawnBy?: HTMLElement): MountedEditor {
  defineRoutines();
  defineSkills();
  defineConnectors();
  const [tag, attribute] = TAGS[kind];
  const el = drawnBy ?? document.createElement(tag);
  if (drawnBy === undefined) {
    el.setAttribute(attribute, EDITOR_URLS[kind]);
    document.body.append(el);
  }
  const root = el.shadowRoot as ShadowRoot;
  const parts = (name: string) => [...root.querySelectorAll<HTMLElement>(`[part~='${name}']`)];
  return {
    el: el as MountedEditor["el"],
    part: <T extends HTMLElement>(name: string) => parts(name)[0] as T,
    parts,
    inRow: (id, name) => root.querySelector(`[data-row='${id}'] [part~='${name}']`) as HTMLElement,
    title: () => parts("panel-view-title")[0]?.textContent ?? null,
    status: () => parts("panel-view-status")[0]?.textContent ?? null,
    names: () => parts(`${kind.slice(0, -1)}-name`).map((name) => name.textContent),
  };
}

/** Let every answer already out be read and drawn. */
export async function settleEditor(): Promise<void> {
  for (let i = 0; i < 4; i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
}
