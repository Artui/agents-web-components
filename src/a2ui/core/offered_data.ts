/** One column of {@link OfferedData}. */
export interface OfferedColumn {
  /** The field of a row that holds its value. */
  readonly key: string;
  /** What the column is called, as the viewer reads it. */
  readonly label: string;
}

/** The data behind a component that shows some, such as a table's or a chart's: rows under named columns. */
export interface OfferedData {
  /** What the component calls it; `""` when it has no title. */
  readonly title: string;
  /** What may be exported, in order. A field of a row that no column names never is. */
  readonly columns: readonly OfferedColumn[];
  /** Raw values by a column's key, not text made for the screen. A row may lack a key. */
  readonly rows: readonly Readonly<Record<string, unknown>>[];
}
