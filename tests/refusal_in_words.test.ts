import { describe, expect, it } from "vitest";
import { refusalInWords } from "../src/ui/routines/refusal_in_words.js";
import type { RoutinesRefusal } from "../src/ui/routines/routines_client.js";
import {
  DEFAULT_ROUTINES_STRINGS,
  type RoutinesStrings,
} from "../src/ui/routines/routines_strings.js";

const REFUSAL: RoutinesRefusal = {
  ok: false,
  status: 400,
  message: "The server's words.",
  field: "name",
  code: "name_too_long",
  params: { limit: 120 },
  destructive: [],
};

function said(refusal: Partial<RoutinesRefusal>, own: Record<string, unknown> = {}): string {
  const strings = { ...DEFAULT_ROUTINES_STRINGS, ...own } as RoutinesStrings;
  return refusalInWords({ ...REFUSAL, ...refusal }, strings, "The fallback.");
}

describe("refusalInWords", () => {
  const OWN = { "routineRefused:name_too_long": "At most {limit}." };

  it("reads the host's string for the code, its tokens filled from the values sent", () => {
    expect(said({}, OWN)).toBe("At most 120.");
    expect(said({ message: null }, OWN)).toBe("At most 120.");
  });

  it("reads the server's words for a code no string names, and ships none of its own", () => {
    expect(said({})).toBe("The server's words.");
    expect(said({ code: "added_later" }, OWN)).toBe("The server's words.");
    expect(
      Object.keys(DEFAULT_ROUTINES_STRINGS).filter((key) => key.startsWith("routineRefused:")),
    ).toEqual([]);
  });

  it("reads the server's words without a code, and the fallback when there are none", () => {
    expect(said({ code: null }, { "routineRefused:null": "Never." })).toBe("The server's words.");
    expect(said({ code: null, message: null })).toBe("The fallback.");
  });

  it("passes over a string that is not text", () => {
    expect(said({}, { "routineRefused:name_too_long": 7 })).toBe("The server's words.");
  });
});
