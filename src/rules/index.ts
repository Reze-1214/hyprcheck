import type { BinaryCheckOptions } from "../core/command-extract";
import type { ParsedFile } from "../core/parser";
import type { ResolveResult } from "../core/resolver";
import type { Diagnostic } from "../types/diagnostic";
import { checkDuplicateBinds } from "./duplicate-bind";
import { checkMissingBinaries } from "./missing-binary";
import { checkUnclosedSubmap } from "./unclosed-submap";
import { checkUnusedVars } from "./unused-var";

export interface RunRulesInput {
  parsedFiles: Map<string, ParsedFile>;
  loaderDiagnostics: Diagnostic[];
  resolveResult: ResolveResult;
  binaryCheckOptions?: BinaryCheckOptions;
}

function isSuppressed(
  diag: Diagnostic,
  parsedFiles: Map<string, ParsedFile>,
): boolean {
  const parsed = parsedFiles.get(diag.loc.file);
  if (parsed === undefined) {
    return false;
  }
  const rules = parsed.suppressionsByLine.get(diag.loc.line);
  if (rules === undefined) {
    return false;
  }
  return rules.has("*") || rules.has(diag.ruleId);
}

function compareDiagnostics(a: Diagnostic, b: Diagnostic): number {
  if (a.severity !== b.severity) {
    return a.severity === "error" ? -1 : 1;
  }
  const fileCmp = a.loc.file.localeCompare(b.loc.file, "en");
  if (fileCmp !== 0) {
    return fileCmp;
  }
  if (a.loc.line !== b.loc.line) {
    return a.loc.line - b.loc.line;
  }
  return a.ruleId.localeCompare(b.ruleId, "en");
}

/**
 * Runs all lint rules, merges loader/resolver diagnostics, and applies pragma suppressions.
 */
export function runRules(input: RunRulesInput): Diagnostic[] {
  const rawDiagnostics: Diagnostic[] = [
    ...input.loaderDiagnostics,
    ...input.resolveResult.diagnostics,
    ...checkDuplicateBinds(input.resolveResult.binds),
    ...checkMissingBinaries(
      input.resolveResult.binds,
      input.resolveResult.execs,
      input.binaryCheckOptions,
    ),
    ...checkUnclosedSubmap(input.resolveResult.unclosedSubmap),
    ...checkUnusedVars(input.resolveResult.vars),
  ];

  const filtered = rawDiagnostics.filter(
    (diag) => !isSuppressed(diag, input.parsedFiles),
  );

  filtered.sort(compareDiagnostics);
  return filtered;
}
