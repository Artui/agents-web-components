/** `detail` shape of the {@link CAPABILITIES_ERROR_EVENT} CustomEvent. */
export interface CapabilitiesErrorDetail {
  /** The document's URL, as `data-capabilities-url` named it when the read began. */
  readonly url: string;
  /** The HTTP status, a `200` whose body is not a JSON object included; `0` when none came in time. */
  readonly status: number;
}
