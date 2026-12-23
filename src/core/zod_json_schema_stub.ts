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
export const aggregateChecks: () => never = unsupported;
export const anyProcessor: () => never = unsupported;
export const arrayProcessor: () => never = unsupported;
export const bigintProcessor: () => never = unsupported;
export const booleanProcessor: () => never = unsupported;
export const catchProcessor: () => never = unsupported;
export const customProcessor: () => never = unsupported;
export const dateProcessor: () => never = unsupported;
export const defaultProcessor: () => never = unsupported;
export const enumProcessor: () => never = unsupported;
export const fileProcessor: () => never = unsupported;
export const functionProcessor: () => never = unsupported;
export const intersectionProcessor: () => never = unsupported;
export const lazyProcessor: () => never = unsupported;
export const literalProcessor: () => never = unsupported;
export const mapProcessor: () => never = unsupported;
export const nanProcessor: () => never = unsupported;
export const neverProcessor: () => never = unsupported;
export const nonoptionalProcessor: () => never = unsupported;
export const nullProcessor: () => never = unsupported;
export const nullableProcessor: () => never = unsupported;
export const numberProcessor: () => never = unsupported;
export const objectProcessor: () => never = unsupported;
export const optionalProcessor: () => never = unsupported;
export const pipeProcessor: () => never = unsupported;
export const prefaultProcessor: () => never = unsupported;
export const promiseProcessor: () => never = unsupported;
export const readonlyProcessor: () => never = unsupported;
export const recordProcessor: () => never = unsupported;
export const setProcessor: () => never = unsupported;
export const stringProcessor: () => never = unsupported;
export const successProcessor: () => never = unsupported;
export const symbolProcessor: () => never = unsupported;
export const templateLiteralProcessor: () => never = unsupported;
export const transformProcessor: () => never = unsupported;
export const tupleProcessor: () => never = unsupported;
export const undefinedProcessor: () => never = unsupported;
export const unionProcessor: () => never = unsupported;
export const unknownProcessor: () => never = unsupported;
export const voidProcessor: () => never = unsupported;
