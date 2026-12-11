/**
 * A feature the element builds on first use, from a chunk it loads then: the
 * first {@link get} starts the load and every later one shares it, so two
 * triggers build one instance. A failed load is forgotten, so the next use
 * tries again. Held per element, never at module scope.
 */
export class LazyFeature<T> {
  readonly #load: () => Promise<T>;
  #pending: Promise<T> | null = null;
  #value: T | null = null;

  constructor(load: () => Promise<T>) {
    this.#load = load;
  }

  /** The feature, once a load has finished; `null` before. */
  get current(): T | null {
    return this.#value;
  }

  /** The feature, loading it on the first call. */
  get(): Promise<T> {
    this.#pending ??= this.#load().then(
      (value) => {
        this.#value = value;
        return value;
      },
      (error: unknown) => {
        this.#pending = null;
        throw error;
      },
    );
    return this.#pending;
  }
}
