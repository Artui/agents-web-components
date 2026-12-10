/** `detail` shape of the {@link SHEET_DETENT_EVENT} CustomEvent. */
export interface SheetDetentDetail {
  /** The fraction of the sheet's full height it rests at, one of its detents. */
  readonly detent: number;
}
