import type { AnswerEventDetail } from "../answer/types.js";
import type {
  ANSWER_DONE_EVENT,
  ANSWER_ERROR_EVENT,
  ANSWER_LOADED_EVENT,
  ANSWER_REGENERATED_EVENT,
  ANSWER_STOPPED_EVENT,
  ANSWER_STORED_EVENT,
  ANSWER_STREAMING_EVENT,
  CHAT_ABOUT_EVENT,
  FEEDBACK_EVENT,
  LINK_EVENT,
  WIDGET_ACTED_EVENT,
  WIDGET_DELETED_EVENT,
  WIDGET_ERROR_EVENT,
  WIDGET_LOADED_EVENT,
  WIDGET_PINNED_EVENT,
  WIDGET_REFRESHED_EVENT,
  WIDGET_SHARED_EVENT,
  WIDGETS_LOADED_EVENT,
} from "../constants.js";
import type { FeedbackDetail } from "../core/events/feedback_detail.js";
import type { LinkDetail } from "../core/events/link_detail.js";
import type { WidgetInclude, WidgetReference } from "../ui/place/widget_reference.js";
import type {
  WidgetActedDetail,
  WidgetDeletedDetail,
  WidgetErrorDetail,
  WidgetLoadedDetail,
  WidgetPinnedDetail,
  WidgetRefreshedDetail,
  WidgetSharedDetail,
  WidgetsLoadedDetail,
} from "../widget/types.js";
import type { Bare, Flag, Numeric, OnByDefault } from "./attribute_values.js";

export interface AnswerAttributes {
  "data-answer-note": string;
  "data-cancel-on-stop": Flag;
  "data-message-actions": string;
  "data-stall-seconds": Numeric;
  open: boolean;
  skill: string;
  src: string;
  subject: string;
  version: string | number;
}

export interface AnswerEvents {
  [ANSWER_DONE_EVENT]: AnswerEventDetail;
  [ANSWER_ERROR_EVENT]: AnswerEventDetail;
  [ANSWER_LOADED_EVENT]: AnswerEventDetail;
  [ANSWER_REGENERATED_EVENT]: AnswerEventDetail;
  [ANSWER_STOPPED_EVENT]: AnswerEventDetail;
  [ANSWER_STORED_EVENT]: AnswerEventDetail;
  [ANSWER_STREAMING_EVENT]: AnswerEventDetail;
  [FEEDBACK_EVENT]: FeedbackDetail;
  [LINK_EVENT]: LinkDetail;
}

/** What one widget and the list of them both read. */
interface CardAttributes {
  "block-remote-images": Bare;
  "chat-about": Bare | WidgetInclude;
  "data-csrf-cookie": string;
  "data-csrf-header": string;
  "data-csrf-token": string;
  "data-export-button": OnByDefault;
  "data-header-buttons": string;
  "data-print-button": OnByDefault;
  "data-print-page-header": string;
  "data-widgets-url": string;
  "refresh-seconds": Numeric;
}

export interface WidgetAttributes extends CardAttributes {
  "widget-id": string;
}

export interface WidgetEvents {
  [CHAT_ABOUT_EVENT]: WidgetReference;
  [LINK_EVENT]: LinkDetail;
  [WIDGET_ACTED_EVENT]: WidgetActedDetail;
  [WIDGET_ERROR_EVENT]: WidgetErrorDetail;
  [WIDGET_LOADED_EVENT]: WidgetLoadedDetail;
  [WIDGET_PINNED_EVENT]: WidgetPinnedDetail;
  [WIDGET_REFRESHED_EVENT]: WidgetRefreshedDetail;
}

export interface WidgetsAttributes extends CardAttributes {
  "data-delete-button": OnByDefault;
  "data-print-all-button": OnByDefault;
  "data-print-all-text": string;
  "data-share-button": OnByDefault;
  pinned: Bare;
}

/** The list's own, and those of its cards, which pass through it. */
export interface WidgetsEvents extends WidgetEvents {
  [WIDGET_DELETED_EVENT]: WidgetDeletedDetail;
  [WIDGET_SHARED_EVENT]: WidgetSharedDetail;
  [WIDGETS_LOADED_EVENT]: WidgetsLoadedDetail;
}
