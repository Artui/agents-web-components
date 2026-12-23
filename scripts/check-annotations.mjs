// Every exported signature in src/ states its types: `tsc` under `isolatedDeclarations`, which
// refuses one it would have to infer. Not an option in a tsconfig, because of TS9038 alone: it
// refuses any method keyed by an imported symbol, however well typed, and cannot be suppressed.
import { spawnSync } from "node:child_process";

const { status, stdout } = spawnSync(
  "pnpm",
  [
    "exec",
    "tsc",
    ...["--project", "tsconfig.build.json"],
    ...["--noEmit", "--emitDeclarationOnly", "false"],
    ...["--allowJs", "false", "--isolatedDeclarations"],
    ...["--pretty", "false"],
  ],
  { encoding: "utf8" },
);
const lines = stdout.split("\n").filter((line) => line !== "");
const errors = lines.filter((line) => !line.includes("error TS9038:"));
if (errors.length > 0 || (status !== 0 && lines.length === 0)) {
  console.error(errors.join("\n") || "check-annotations: tsc did not run");
  process.exit(1);
}
