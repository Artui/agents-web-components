/** Hands an element back what a page set on it before its class was defined. */
export interface EarlyProperties {
  /**
   * At the end of the constructor: put back what the class's own fields wrote their defaults
   * over. An element with no public field has nothing to put back.
   */
  readonly putBack: () => void;
  /**
   * First thing in every `connectedCallback`; only the first does anything. Sets each value again,
   * so that one that hides a setter of the class reaches it. Not in the constructor, where an
   * attribute a setter writes is not reported to the element. One the class refuses is said in the
   * console, so that the element still connects.
   */
  readonly handOver: () => void;
}

/**
 * Remember what a page set on `element` while its tag had no class yet: plain
 * properties of its own, which the upgrade neither moves nor reads. Call it in
 * the first field of the class, ahead of the defaults of the others.
 */
export function earlyProperties(element: HTMLElement): EarlyProperties {
  const own = element as unknown as Record<string, unknown>;
  // The names only: what an element holds under a symbol is not the page's.
  const early = Object.entries(own);
  return {
    putBack: () => {
      for (const [name, value] of early) {
        own[name] = value;
      }
    },
    handOver: () => {
      for (const [name] of early.splice(0)) {
        // As it stands now: the page may have set it again since the upgrade.
        const value = own[name];
        delete own[name];
        try {
          own[name] = value;
        } catch (error) {
          console.error(`<${element.localName}>: "${name}" could not be set`, error);
        }
      }
    },
  };
}
