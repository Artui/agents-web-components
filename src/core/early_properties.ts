/** Hands an element back what a page set on it before its class was defined. */
export interface EarlyProperties {
  /** At the end of the constructor: put back what the class's own fields wrote their defaults over. */
  readonly putBack: () => void;
  /**
   * At the first connect: give each value that hides a setter of the class to that setter. Not
   * in the constructor, where an attribute a setter writes is not reported to the element. One
   * the setter refuses is said in the console, so that the element still connects.
   */
  readonly handOver: () => void;
}

/**
 * Remember what a page set on `element` while its tag had no class yet: plain
 * properties of its own, which the upgrade neither moves nor reads. Call it in
 * the first field of the class, ahead of the defaults of the others.
 */
export function earlyProperties(element: HTMLElement): EarlyProperties {
  // The names only: what an element holds under a symbol is not the page's.
  const early: Readonly<Record<string, unknown>> = Object.fromEntries(Object.entries(element));
  return {
    putBack: () => {
      Object.assign(element, early);
    },
    handOver: () => {
      const own = element as unknown as Record<string, unknown>;
      for (const name of Object.keys(early)) {
        const accessor = accessorOf(element, name);
        if (accessor === null) {
          continue;
        }
        // As it stands now: the page may have set it again since the upgrade.
        const value = own[name];
        Reflect.deleteProperty(own, name);
        if (accessor.set === undefined) {
          continue;
        }
        try {
          own[name] = value;
        } catch (error) {
          console.error(`<${element.localName}>: "${name}" could not be set`, error);
        }
      }
    },
  };
}

/** The getter or setter `name` has on the classes of `element`, or `null` for a field or a method. */
function accessorOf(element: HTMLElement, name: string): PropertyDescriptor | null {
  for (
    let owner: unknown = Object.getPrototypeOf(element);
    owner !== null;
    owner = Object.getPrototypeOf(owner)
  ) {
    const found = Object.getOwnPropertyDescriptor(owner, name);
    if (found !== undefined) {
      return found.get === undefined ? null : found;
    }
  }
  return null;
}
