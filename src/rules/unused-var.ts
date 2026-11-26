import type { VarEntry } from "../core/resolver";
import type { Diagnostic } from "../types/diagnostic";

/**
 * W004: Reports declared variables that are never referenced anywhere in the config.
 */
export function checkUnusedVars(vars: Map<string, VarEntry>): Diagnostic[] {
  const diagnostics: Diagnostic[] = [];

  for (const entry of vars.values()) {
    if (!entry.used) {
      diagnostics.push({
        ruleId: "W004",
        ruleName: "unused-var",
        severity: "warn",
        message: `Variable "$${entry.name}" is declared but never used`,
        loc: entry.loc,
      });
    }
  }

  return diagnostics;
}
