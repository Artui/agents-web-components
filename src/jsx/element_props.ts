import type { DetailedHTMLProps, HTMLAttributes } from "react";

/** The event a handler gets: the browser's own, since React wraps none of a custom element's. */
type ElementEvent<E, D> = CustomEvent<D> & { readonly currentTarget: E };

/** `on` and the event's name as it is dispatched, which is how React 19 finds a custom event. */
type Handlers<E, Events> = {
  [Name in keyof Events & string as `on${Name}`]?:
    | ((event: ElementEvent<E, Events[Name]>) => void)
    | undefined;
};

/** The JSX props of element `E`: what every HTML element takes, `Attributes` and `Events`. */
export type ElementProps<E extends HTMLElement, Attributes, Events> = DetailedHTMLProps<
  HTMLAttributes<E>,
  E
> & { class?: string | undefined } & {
  [Name in keyof Attributes]?: Attributes[Name] | undefined;
} & Handlers<E, Events>;
