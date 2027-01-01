import { nameState } from "../name_state.js";

/**
 * Keep `fields` as they are while what they hold is being written: they take no edit, which the
 * form would lose when it closes, and are drawn as off.
 */
export function holdFields(fields: HTMLElement, held: boolean): void {
  fields.inert = held;
  nameState(fields, "editor-held", held);
}
