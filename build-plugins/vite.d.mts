/**
 * The subset of a Vite (Rollup, Rolldown) plugin these two use, written out so
 * the types need neither package installed.
 */
export interface BuildPlugin {
  readonly name: string;
  readonly enforce: "pre";
  transform?(code: string, id: string): { code: string; map: null } | null;
  resolveId?(source: string): string | null;
}

/** Resolve zod's namespace statically in `@ag-ui/*`, keeping English messages. */
export declare function zodNamespaceImport(): BuildPlugin;

/** Resolve `@ag-ui/proto` to a stub that throws a named error; the chat reads SSE only. */
export declare function protoStub(): BuildPlugin;
