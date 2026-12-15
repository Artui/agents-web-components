const UNSUPPORTED = "this bundle leaves out zod's JSON Schema code";

function unsupported(): never {
  throw new Error(UNSUPPORTED);
}

/** Stands in for the method behind a schema's `toJSONSchema()`: made freely, refused when called. */
export function createToJSONSchemaMethod(_schema: unknown, _processors?: unknown): () => never {
  return unsupported;
}

/** Stands in for the two methods under a schema's `~standard.jsonSchema`, the same way. */
export function createStandardJSONSchemaMethod(_schema: unknown, _io: unknown): () => never {
  return unsupported;
}

// What zod's schema classes call to describe themselves, by the names they read. None runs while a
// schema is built or parses, so one refusal stands in for all of them.
export const aggregateChecks = unsupported;
export const anyProcessor = unsupported;
export const arrayProcessor = unsupported;
export const bigintProcessor = unsupported;
export const booleanProcessor = unsupported;
export const catchProcessor = unsupported;
export const customProcessor = unsupported;
export const dateProcessor = unsupported;
export const defaultProcessor = unsupported;
export const enumProcessor = unsupported;
export const fileProcessor = unsupported;
export const functionProcessor = unsupported;
export const intersectionProcessor = unsupported;
export const lazyProcessor = unsupported;
export const literalProcessor = unsupported;
export const mapProcessor = unsupported;
export const nanProcessor = unsupported;
export const neverProcessor = unsupported;
export const nonoptionalProcessor = unsupported;
export const nullProcessor = unsupported;
export const nullableProcessor = unsupported;
export const numberProcessor = unsupported;
export const objectProcessor = unsupported;
export const optionalProcessor = unsupported;
export const pipeProcessor = unsupported;
export const prefaultProcessor = unsupported;
export const promiseProcessor = unsupported;
export const readonlyProcessor = unsupported;
export const recordProcessor = unsupported;
export const setProcessor = unsupported;
export const stringProcessor = unsupported;
export const successProcessor = unsupported;
export const symbolProcessor = unsupported;
export const templateLiteralProcessor = unsupported;
export const transformProcessor = unsupported;
export const tupleProcessor = unsupported;
export const undefinedProcessor = unsupported;
export const unionProcessor = unsupported;
export const unknownProcessor = unsupported;
export const voidProcessor = unsupported;
