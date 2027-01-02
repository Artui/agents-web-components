import type { LazyStyles } from "../styles.js";
import { HOW_IT_WORKS_STYLES } from "./how_it_works_styles.js";
import { type HowItWorksHost, HowItWorksView } from "./how_it_works_view.js";

/** The chat's How this works panel: its view and the sheet slot it fills. */
export interface HowItWorksPanel {
  readonly view: HowItWorksView;
  readonly styles: LazyStyles;
}

/** The panel `<ag-ui-chat>` loads on first open: the one module its chunk starts from. */
export function howItWorksPanel(host: HowItWorksHost): HowItWorksPanel {
  return { view: new HowItWorksView(host), styles: { howItWorks: HOW_IT_WORKS_STYLES } };
}
