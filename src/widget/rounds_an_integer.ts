/** A JSON text's strings, which hold no number, and its numbers. */
const TOKENS = /"[^"\\]*(?:\\.[^"\\]*)*"|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/g;

/**
 * Whether a JSON text holds an integer that JavaScript would write as another
 * one once parsed, as 9007199254740993 becomes 9007199254740992. Read from the
 * text: the parsed number no longer says what it was.
 */
export function roundsAnInteger(json: string): boolean {
  return [...json.matchAll(TOKENS)].some(([token]) => {
    if (token.startsWith('"')) {
      return false;
    }
    const { digits, power } = decimal(token);
    const shown = decimal(String(Number(token)));
    return power >= 0 && (digits !== shown.digits || power !== shown.power);
  });
}

/** A number as its signed digits, with no zero at either end, and their power of ten: an integer's is not negative. */
function decimal(number: string): { readonly digits: string; readonly power: number } {
  const [mantissa = "", exponent = "0"] = number.split(/e/i);
  const [whole = "", fraction = ""] = mantissa.split(".");
  const all = (whole + fraction).replace(/^(-?)0+/, "$1");
  const digits = all.replace(/0+$/, "");
  return digits === "" || digits === "-"
    ? { digits: "0", power: 0 }
    : { digits, power: Number(exponent) - fraction.length + all.length - digits.length };
}
