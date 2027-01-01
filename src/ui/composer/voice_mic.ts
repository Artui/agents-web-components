import { type TranscribeHandler, transcribeAudio } from "../../core/transcribe_audio.js";
import { whenReady } from "../../core/when_ready.js";
import type { ComposerVoiceHost } from "./composer_voice.js";
import { VoiceInput } from "./voice_input.js";

/**
 * The mic `<ag-ui-chat>` loads once a connect finds transcription configured:
 * the one module its chunk starts from, so the control and the built-in
 * transcription handler arrive together. It mounts the mic in the composer's
 * tool row. The caller has checked that `handler` or `url` is set.
 */
export function voiceMic(
  host: ComposerVoiceHost,
  handler: TranscribeHandler | null,
  url: string | null,
): VoiceInput {
  const voice = new VoiceInput({
    transcribe: handler ?? defaultTranscribeHandler(host, url as string),
    onText: (text) => insertText(host, text),
    onFailure: failureLine(host),
    strings: host.strings(),
  });
  host.slot.appendChild(voice.element);
  return voice;
}

/** The built-in transcription handler for `data-transcribe-url`. */
function defaultTranscribeHandler(host: ComposerVoiceHost, url: string): TranscribeHandler {
  return (audio) =>
    whenReady(host.headersFor(url), (headers) =>
      transcribeAudio(audio, { url, headers, ...host.credentialsOption() }),
    );
}

/** Say a failure on the composer's hint line, and take it down again if the line still says it. */
function failureLine({ hint, announce }: ComposerVoiceHost): (message: string | null) => void {
  let said: string | null = null;
  return (message) => {
    if (message !== null) {
      hint.textContent = message;
      hint.hidden = false;
      announce(message);
    } else if (hint.textContent === said) {
      hint.hidden = true;
    }
    said = message;
  };
}

/** Drop a voice transcript into the composer (appended to any typed text). */
function insertText(host: ComposerVoiceHost, text: string): void {
  const input = host.input;
  const current = input.value.trim();
  input.value = current === "" ? text : `${current} ${text}`;
  host.onInput();
  input.focus();
}
