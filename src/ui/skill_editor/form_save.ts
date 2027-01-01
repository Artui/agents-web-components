import { BusyButton } from "../busy/busy_button.js";
import { showWrite } from "../busy/show_write.js";
import { holdFields } from "./hold_fields.js";

/**
 * Makes `save` the button that sends `form`. What it returns draws the two while something is
 * written, `save` being its own: the fields are held, and the focus one of them had goes to `save`.
 */
export function formSave(
  save: HTMLButtonElement,
  form: HTMLElement,
): (now: string | undefined) => void {
  const button = new BusyButton(save);
  return (now) => {
    showWrite([{ button, sends: "save" }], now);
    if (now === "save") {
      save.focus();
    }
    holdFields(form, now !== undefined);
  };
}
