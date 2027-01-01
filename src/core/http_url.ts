/**
 * `url` written out as the browser reads it, a relative one against `base`, or `null` where it
 * is no `http:` or `https:` address.
 */
export function httpUrl(url: string, base?: string): string | null {
  try {
    const parsed = new URL(url, base);
    return parsed.protocol === "http:" || parsed.protocol === "https:" ? parsed.href : null;
  } catch {
    return null;
  }
}
