/** What `data-print-all-text` can keep of the text beside the widgets in Print all. */
export const PRINT_ALL_TEXTS = ["heading", "title", "time", "notes"] as const;

/** The text kept; `null` where it says to keep all of it. */
export type PrintAllText = ReadonlySet<(typeof PRINT_ALL_TEXTS)[number]>;
