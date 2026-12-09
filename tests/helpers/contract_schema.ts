import { Ajv2020 } from "ajv/dist/2020.js";

type Schema = { readonly $id: string; readonly $defs: Readonly<Record<string, unknown>> };

export type Validate = (def: string, body: unknown) => string | null;

export function validatorFor(schema: Schema): Validate {
  const ajv = new Ajv2020({ allErrors: true });
  ajv.addSchema(schema);
  return (def, body) => {
    const validate = ajv.getSchema(`${schema.$id}#/$defs/${def}`);
    if (validate === undefined) {
      throw new Error(`no $defs/${def}`);
    }
    return validate(body) ? null : ajv.errorsText(validate.errors);
  };
}

export function withRequired(schema: Schema, def: string, key: string): Schema {
  const copy = structuredClone(schema) as { $defs: Record<string, { required: string[] }> };
  (copy.$defs[def] as { required: string[] }).required.push(key);
  return copy as unknown as Schema;
}

export interface Case {
  readonly key: string;
  readonly def: string;
  readonly body: unknown;
}

export function requiredKeys(schema: Schema, def: string): string[] {
  return [...((schema.$defs[def] as { required?: string[] }).required ?? [])];
}

export function without(body: unknown, key: string): Record<string, unknown> {
  const { [key]: _dropped, ...rest } = body as Record<string, unknown>;
  return rest;
}
