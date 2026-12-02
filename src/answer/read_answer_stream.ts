import { runHttpRequest, transformHttpEventStream, verifyEvents } from "@ag-ui/client";
import {
  type BaseEvent,
  EventType,
  type RunErrorEvent,
  type TextMessageContentEvent,
  type TextMessageStartEvent,
} from "@ag-ui/core";

/**
 * Read an AG-UI event stream for the answer it writes: the text of the last
 * assistant message, reported as it grows and resolved when the run ends.
 *
 * The stream is parsed and verified by the client's own pipeline, the one a
 * detached run's replay goes through, so a run's POST and its `events/` log
 * read alike. A `RUN_ERROR`, a broken stream, or one that ends before
 * `RUN_FINISHED` rejects, so a cut connection never passes for an answer.
 */
export function readAnswerStream(
  response: () => Promise<Response>,
  onText: (text: string) => void,
): Promise<string> {
  return new Promise((resolve, reject) => {
    const texts = new Map<string, string>();
    let last = "";
    let finished = false;
    transformHttpEventStream(runHttpRequest(response))
      .pipe(verifyEvents())
      .subscribe({
        next: (event: BaseEvent) => {
          if (event.type === EventType.TEXT_MESSAGE_START) {
            const start = event as TextMessageStartEvent;
            if (start.role === "assistant") {
              texts.set(start.messageId, "");
            }
          } else if (event.type === EventType.TEXT_MESSAGE_CONTENT) {
            const content = event as TextMessageContentEvent;
            const text = texts.get(content.messageId);
            if (text !== undefined) {
              last = text + content.delta;
              texts.set(content.messageId, last);
              onText(last);
            }
          } else if (event.type === EventType.RUN_FINISHED) {
            finished = true;
          } else if (event.type === EventType.RUN_ERROR) {
            reject(new Error((event as RunErrorEvent).message));
          }
        },
        error: (error: unknown) => reject(error),
        complete: () => {
          if (finished) {
            resolve(last);
          } else {
            reject(new Error("the answer's stream ended before its run finished"));
          }
        },
      });
  });
}
