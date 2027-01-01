import type { WelcomeForm } from "../../ui/welcome/welcome_form.js";

/** `detail` shape of the {@link WELCOME_EVENT} CustomEvent, and of `chat.welcomeShown`. */
export interface WelcomeDetail {
  /** The form the welcome was shown in, as `data-welcome` names it. */
  readonly form: WelcomeForm;
  /** Whether the person is new here, which is who is shown the facts. */
  readonly newcomer: boolean;
}
