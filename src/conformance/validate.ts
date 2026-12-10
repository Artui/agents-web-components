import { Ajv2020 } from "ajv/dist/2020.js";
import type { Validation } from "./types.js";
import { contractDir, readSchemas } from "./utils.js";

/**
 * Validate `body` against `def` in the contract schema `schemaFile` (`threads.schema.json`)
 * of this release, every schema loaded so a cross-file `$ref` resolves. An empty `def`
 * checks the whole schema. Throws on a schema or `$defs` key the release does not have.
 */
export function validateBody(
  schemaFile: string,
  def: string,
  body: unknown,
  dir: string = contractDir(),
): Validation {
  const schemas = readSchemas(dir);
  const schema = schemas.get(schemaFile) as { $id?: string } | undefined;
  if (schema?.$id === undefined) {
    throw new Error(`no contract schema ${schemaFile}`);
  }
  const ajv = new Ajv2020({ allErrors: true, strict: false });
  for (const each of schemas.values()) {
    ajv.addSchema(each);
  }
  const pointer = def === "" ? schemaFile : `${schemaFile}#/$defs/${def}`;
  const validate = ajv.getSchema(def === "" ? schema.$id : `${schema.$id}#/$defs/${def}`);
  if (validate === undefined) {
    throw new Error(`no ${pointer}`);
  }
  if (validate(body)) {
    return { ok: true, pointer, errors: [] };
  }
  const raised = validate.errors as readonly { instancePath: string; message?: string }[];
  const errors = raised.map((error) => `${error.instancePath || "/"} ${String(error.message)}`);
  return { ok: false, pointer, errors };
}
