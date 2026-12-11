import type { LazyStyles } from "../styles.js";
import { SUBAGENT_CONTROL_STYLES } from "./subagent_control_styles.js";
import { SubAgentProgress, type SubAgentProgressHost } from "./subagent_progress.js";

/** The chat's sub-agent progress, once loaded: the tracker and the sheet slot it fills. */
export interface SubAgentFeed {
  readonly progress: SubAgentProgress;
  readonly styles: LazyStyles;
}

/**
 * The sub-agent progress `<ag-ui-chat>` loads on a run's first delegation: the
 * one module its chunk starts from, so the panels and their rules arrive together.
 */
export function subAgentFeed(host: SubAgentProgressHost): SubAgentFeed {
  return { progress: new SubAgentProgress(host), styles: { subagents: SUBAGENT_CONTROL_STYLES } };
}
