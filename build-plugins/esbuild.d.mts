import type { Plugin } from "esbuild";

/** Resolve zod's namespace statically in `@ag-ui/*`, keeping English messages. */
export declare const zodNamespaceImport: Plugin;

/** Resolve `@ag-ui/proto` to a stub that throws a named error; the chat reads SSE only. */
export declare const protoStub: Plugin;
