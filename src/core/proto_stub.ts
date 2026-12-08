export const AGUI_MEDIA_TYPE = "application/vnd.ag-ui.event+proto";

const UNSUPPORTED = "this bundle reads AG-UI over SSE only";

export class AGUIUnknownEventTypeError extends Error {
  constructor() {
    super(UNSUPPORTED);
    this.name = "AGUIUnknownEventTypeError";
  }
}

/** Stands in for the protobuf decoder, which the vendored bundles leave out. */
export function decode(_data: Uint8Array): never {
  throw new Error(UNSUPPORTED);
}

/** Stands in for the protobuf encoder, which the vendored bundles leave out. */
export function encode(_event: unknown): never {
  throw new Error(UNSUPPORTED);
}
