/** `detail` shape of the {@link RUN_STARTED_EVENT} CustomEvent. */
export interface RunStartedDetail {
  /** The thread the run belongs to, as its {@link RunFinishedDetail} will name it. */
  readonly threadId: string;
  /**
   * The run as the server named it in its `RUN_STARTED`. A page tool or an
   * approval has the interaction go on in further runs, which are not announced:
   * this stays the id of the first.
   */
  readonly runId: string;
}
