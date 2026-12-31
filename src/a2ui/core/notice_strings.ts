/** What a surface says where something on it was not drawn, or was not sent. */
export interface NoticeStrings {
  /** A surface under a catalog not held here. Token: `{catalog}`, its id. */
  readonly noticeCatalog: string;
  /** A component of a type the catalog does not hold. Token: `{component}`, the type. */
  readonly noticeComponent: string;
  /** A component placed inside itself. Tokens: `{component}`, its type, and `{id}`. */
  readonly noticeCycle: string;
  /** Under a surface in a chat whose button was pressed and nothing was sent. */
  readonly noticeUnsent: string;
}

/** The English text; a host's `strings` is merged over it. */
export const DEFAULT_NOTICES: NoticeStrings = {
  noticeCatalog: "This surface uses the catalog {catalog}, which cannot be drawn here.",
  noticeComponent: "This surface uses a {component} component, which cannot be drawn here.",
  noticeCycle: "{component} {id} contains itself.",
  noticeUnsent: "That was not sent. Try again in a moment.",
};
