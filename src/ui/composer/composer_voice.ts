import { LazyFeature } from "../../core/lazy_feature.js";
import type { TranscribeHandler } from "../../core/transcribe_audio.js";
import type { MaybeAsync } from "../../core/when_ready.js";
import type { UiStrings } from "../ui_strings.js";
import type { VoiceInput } from "./voice_input.js";
import type { voiceMic as VoiceMic } from "./voice_mic.js";

/** What the composer's mic needs from the element that owns it. */
export interface ComposerVoiceHost {
  /** The custom element, whose `data-transcribe-url` names the built-in endpoint. */
  readonly element: HTMLElement;
  /** The `data-transcribe-url` route, or `null` when unset or undeclared. */
  readonly surfaceUrl: () => string | null;
  /** Where the mic button mounts, in the composer's tool row. */
  readonly slot: HTMLElement;
  /** The composer a transcript is written into. */
  readonly input: HTMLTextAreaElement;
  /** The resolved string table. */
  readonly strings: () => UiStrings;
  /** The host's `transcribeHandler`, read when the mic is wired. */
  readonly transcribeHandler: () => TranscribeHandler | null;
  /** The headers a request to `url` carries. */
  readonly headersFor: (url: string) => MaybeAsync<Record<string, string>>;
  /** The cookie policy every request carries, when one is configured. */
  readonly credentialsOption: () => { credentials?: RequestCredentials };
  /** React to the composer's value changing, as typing does. */
  readonly onInput: () => void;
  /** The line over the composer, which says why a recording came to nothing or stopped. */
  readonly hint: HTMLElement;
  /** Say something to a screen reader. */
  readonly announce: (message: string) => void;
}

/**
 * The composer's mic: mounted when transcription is possible. The control is
 * its own chunk, loaded once a connect finds transcription configured.
 *
 * Owned one-to-one by an `<ag-ui-chat>`, and holding no state outside the
 * instance.
 */
export class ComposerVoice {
  readonly #host: ComposerVoiceHost;
  readonly #chunk = new LazyFeature<typeof VoiceMic>(
    async () => (await import("./voice_mic.js")).voiceMic,
  );
  /** Voice-input control; created once a connect finds transcription available and its chunk lands. */
  #voice: VoiceInput | null = null;
  /** Bumped by every wire and dispose, so a mic that lands late mounts only for its own connect. */
  #generation = 0;

  constructor(host: ComposerVoiceHost) {
    this.#host = host;
  }

  /**
   * Reveal the composer's 🎤 mic button when transcription is possible — either
   * a custom `transcribeHandler` is set or `data-transcribe-url` provides the
   * built-in POST endpoint. The control records via `MediaRecorder` and drops
   * the transcript into the composer; with neither configured the mic stays
   * hidden and the chat is text-only.
   *
   * Called on every connect, so it starts by taking down the mic the last
   * connection mounted, which was released when the element left. A load that
   * fails warns, and the next connect tries again.
   */
  wire(): void {
    this.#voice?.element.remove();
    this.#voice = null;
    this.#generation += 1;
    const generation = this.#generation;
    const url = this.#host.surfaceUrl();
    const handler = this.#host.transcribeHandler();
    if (handler === null && url === null) {
      return;
    }
    this.#chunk.get().then(
      (voiceMic) => {
        if (generation === this.#generation) {
          this.#voice = voiceMic(this.#host, handler, url);
        }
      },
      (error: unknown) => {
        console.warn("<ag-ui-chat>: loading the mic failed", error);
      },
    );
  }

  /** Release the mic, so the browser's recording indicator clears; a mic still loading mounts nothing. */
  dispose(): void {
    this.#generation += 1;
    this.#voice?.dispose();
  }
}
