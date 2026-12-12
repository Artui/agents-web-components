/**
 * One host component as the catalog describes it to the agent: its properties
 * as JSON Schema, in the basic catalog's shape. A property the agent may bind
 * names one of the catalog's short types, `{ $ref: "DynamicString" }`,
 * `{ $ref: "DynamicNumber" }` or another key of its `types`.
 */
export interface A2uiComponentSchema {
  /** What the component is for, read by the agent when it picks one. */
  readonly description?: string;
  readonly properties: Readonly<Record<string, unknown>>;
  /** The properties the server refuses a component without. */
  readonly required?: readonly string[];
}
