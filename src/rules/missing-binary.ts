import {
  createBinaryChecker,
  extractBinaries,
  type BinaryCheckOptions,
} from "../core/command-extract";
import type { ResolvedExec } from "../core/resolver";
import type { ResolvedBind, SourceLocation } from "../types/ast";
import type { Diagnostic } from "../types/diagnostic";

function checkCommandTarget(
  command: string,
  loc: SourceLocation,
  isAvailable: (target: string) => boolean,
  diagnostics: Diagnostic[],
): void {
  const targets = extractBinaries(command);
  for (const target of targets) {
    if (!isAvailable(target)) {
      const detail = target.includes("/")
        ? `Executable "${target}" not found or not executable`
        : `Executable "${target}" not found in $PATH`;

      diagnostics.push({
        ruleId: "W001",
        ruleName: "missing-binary",
        severity: "warn",
        message: detail,
        loc,
      });
    }
  }
}

/**
 * W001: Checks that executables invoked by exec, exec-once, and exec binds exist.
 */
export function checkMissingBinaries(
  binds: ResolvedBind[],
  execs: ResolvedExec[],
  options?: BinaryCheckOptions,
): Diagnostic[] {
  const isAvailable = createBinaryChecker(options);
  const diagnostics: Diagnostic[] = [];

  for (const execNode of execs) {
    checkCommandTarget(execNode.command, execNode.loc, isAvailable, diagnostics);
  }

  for (const bind of binds) {
    const dispatcher = bind.dispatcher.toLowerCase();
    if (dispatcher !== "exec" && dispatcher !== "execr") {
      continue;
    }
    checkCommandTarget(bind.params, bind.loc, isAvailable, diagnostics);
  }

  return diagnostics;
}
