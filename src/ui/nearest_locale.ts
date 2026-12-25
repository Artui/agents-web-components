/**
 * The language `element` is in: its nearest `lang` attribute, looked for past
 * every shadow root it is drawn in, else the browser's. A value `Intl` would throw
 * for, such as `de_DE`, counts as none.
 */
export function nearestLocale(element: Element): string {
  let node: Element | null = element;
  while (node !== null) {
    const lang = node.closest<HTMLElement>("[lang]");
    if (lang !== null) {
      return isLocale(lang.lang) ? lang.lang : navigator.language;
    }
    // closest() stops at a shadow root, so the walk goes on from its host.
    const root = node.getRootNode();
    node = root instanceof ShadowRoot ? root.host : null;
  }
  return navigator.language;
}

function isLocale(lang: string): boolean {
  try {
    return Intl.getCanonicalLocales(lang).length > 0;
  } catch {
    return false;
  }
}
