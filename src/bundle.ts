// The vendored chat: the ./chat entry alone. The package root is its own vendored file
// (src/bundle_root.ts), built in the same split build so the two share one module instance.
export * from "./chat.js";
