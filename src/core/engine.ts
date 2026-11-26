import type { ResolvedBind, SourceTreeNode } from "../types/ast";
import type { Diagnostic } from "../types/diagnostic";
import { runRules } from "../rules/index";
import type { BinaryCheckOptions } from "./command-extract";
import { loadConfigGraph, type LoaderOptions } from "./loader";
import { resolveConfig } from "./resolver";

export interface AnalyzeOptions extends LoaderOptions {
  binaryCheckOptions?: BinaryCheckOptions;
}

export interface AnalysisResult {
  entryFile: string;
  filesScanned: number;
  bindsCount: number;
  varsCount: number;
  binds: ResolvedBind[];
  diagnostics: Diagnostic[];
  tree: SourceTreeNode;
  durationMs: number;
}

/**
 * Orchestrates load -> parse -> resolve -> lint for a Hyprland configuration entry file.
 */
export function analyzeConfig(
  entryPath: string,
  options?: AnalyzeOptions,
): AnalysisResult {
  const start = performance.now();

  const loadResult = loadConfigGraph(entryPath, options);
  const resolveResult = resolveConfig({
    entryFile: loadResult.entryFile,
    parsedFiles: loadResult.parsedFiles,
    sourceExpansions: loadResult.sourceExpansions,
    ...(options?.env !== undefined ? { env: options.env } : {}),
  });

  const binaryCheckOptions: BinaryCheckOptions = {
    ...(options?.homeDir !== undefined ? { homeDir: options.homeDir } : {}),
    ...(options?.env !== undefined ? { env: options.env } : {}),
    ...options?.binaryCheckOptions,
  };

  const diagnostics = runRules({
    parsedFiles: loadResult.parsedFiles,
    loaderDiagnostics: loadResult.diagnostics,
    resolveResult,
    binaryCheckOptions,
  });

  const durationMs = Math.max(0, Math.round(performance.now() - start));

  return {
    entryFile: loadResult.entryFile,
    filesScanned: loadResult.parsedFiles.size,
    bindsCount: resolveResult.binds.length,
    varsCount: resolveResult.vars.size,
    binds: resolveResult.binds,
    diagnostics,
    tree: loadResult.tree,
    durationMs,
  };
}
