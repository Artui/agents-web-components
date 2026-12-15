import type { ProbeReport, RouteResult } from "./types.js";

function route(each: RouteResult): string[] {
  const label = each.url === undefined ? "" : (/ \([^)]*\)$/.exec(each.path)?.[0] ?? "");
  const where = (each.url ?? each.path) + label;
  const status = each.status === undefined ? "" : ` ${each.status}`;
  const lines = [`    ${each.method} ${where}${status}  ${each.state}`];
  if (each.reason !== undefined) {
    lines.push(`      ${each.reason}`);
  }
  if (each.state === "fail" && each.pointer !== undefined) {
    lines.push(`      against ${each.pointer}`);
  }
  for (const error of each.errors) {
    lines.push(`      ${error}`);
  }
  for (const warning of each.warnings) {
    lines.push(`      warning: ${warning}`);
  }
  return lines;
}

/** The report as text: each surface and its routes, the level reached, then warnings and errors. */
export function formatReport(report: ProbeReport, required?: number): string {
  const lines = [`agui-conformance, contract version ${report.contractVersion}`, ""];
  for (const surface of report.surfaces) {
    const level = surface.level === null ? "" : ` (level ${surface.level})`;
    lines.push(`  ${surface.name}${level}  ${surface.state}`);
    lines.push(...surface.routes.flatMap(route));
  }
  lines.push("", `level reached: ${report.level ?? "none"}`);
  if (required !== undefined) {
    const met = report.level !== null && report.level >= required;
    lines.push(`level required: ${required}, ${met ? "met" : "not met"}`);
  }
  lines.push(...report.warnings.map((warning) => `warning: ${warning}`));
  lines.push(...report.errors.map((error) => `error: ${error}`));
  lines.push(report.ok ? "conforms" : "does not conform", "");
  return lines.join("\n");
}
