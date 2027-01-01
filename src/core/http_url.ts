/**
 * `url` written out as the browser reads it, or `null` where it is no `http:` or `https:` address.
 * With a `base`, a relative one is read against it, and one of the base's own scheme passes too:
 * a page an app serves from `capacitor:` or `file:` links its other pages that way.
 */
export function httpUrl(url: string, base?: string): string | null {
  try {
    const parsed = new URL(url, base);
    const allowed = ["http:", "https:", ...(base === undefined ? [] : [new URL(base).protocol])];
    return allowed.includes(parsed.protocol) ? parsed.href : null;
  } catch {
    return null;
  }
}
