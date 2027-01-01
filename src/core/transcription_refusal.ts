/**
 * The transcription endpoint's refusal, whose message is the `error` of its answer: words the server
 * wrote for the person. Any other failure of a transcription may hold detail that is not for them.
 */
export class TranscriptionRefusal extends Error {}
