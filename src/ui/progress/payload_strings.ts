import type { UiStrings } from "../ui_strings.js";

/** The text a readable payload and its View raw control draw: a slice of the chat's {@link UiStrings}. */
export type PayloadStrings = Pick<
  UiStrings,
  | "toolPayloadViewRaw"
  | "toolPayloadHideRaw"
  | "toolPayloadYes"
  | "toolPayloadNo"
  | "toolPayloadEmpty"
  | "toolPayloadEmptyText"
  | "toolPayloadEmptyList"
  | "toolPayloadEmptyObject"
  | "toolPayloadItems"
  | "toolPayloadFields"
  | "toolPayloadItemOf"
>;
