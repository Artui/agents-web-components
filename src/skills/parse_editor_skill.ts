import { parseManaged } from "../core/managed.js";
import type { EditorSkill } from "./editor_skill.js";
import { parseScopes } from "./parse_scopes.js";

/**
 * One editor entry from the wire, or `null` when any field is missing or of
 * the wrong type: a half-read skill would save back over the real one. The
 * optional keys but `scope` are never saved back, so a malformed one is
 * dropped alone.
 */
export function parseEditorSkill(value: unknown): EditorSkill | null {
  if (typeof value !== "object" || value === null) {
    return null;
  }
  const entry = value as Record<string, unknown>;
  const { id, name, description, body, userInvocable, modelInvocable, enabled } = entry;
  if (
    typeof id !== "string" ||
    typeof name !== "string" ||
    typeof description !== "string" ||
    typeof body !== "string" ||
    typeof userInvocable !== "boolean" ||
    typeof modelInvocable !== "boolean" ||
    typeof enabled !== "boolean"
  ) {
    return null;
  }
  const { scope } = entry;
  const scopes = parseScopes(entry["scopes"]);
  const managed = parseManaged(entry["managed"]);
  return {
    id,
    name,
    description,
    body,
    userInvocable,
    modelInvocable,
    enabled,
    ...(typeof scope === "string" && scope !== "" ? { scope } : {}),
    ...(scopes === null ? {} : { scopes }),
    ...(entry["editable"] === false ? { editable: false } : {}),
    ...(entry["copyable"] === false ? { copyable: false } : {}),
    ...(managed === null ? {} : { managed }),
  };
}
