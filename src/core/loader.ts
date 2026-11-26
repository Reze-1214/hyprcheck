import * as fs from "node:fs";
import * as path from "node:path";
import type { SourceLocation, SourceTreeNode } from "../types/ast";
import type { Diagnostic } from "../types/diagnostic";
import {
  expandEnvAndTilde,
  hasGlobMagic,
  resolveSourcePath,
  safeRealpath,
  shortenHome,
  type PathResolutionOptions,
} from "../utils/path";
import { expandKnownVars } from "./normalizer";
import { parseHyprConfig, type ParsedFile } from "./parser";

export class EntryFileNotFoundError extends Error {
  readonly filePath: string;

  constructor(filePath: string) {
    super(`Entry config file not found: ${filePath}`);
    this.name = "EntryFileNotFoundError";
    this.filePath = filePath;
  }
}

export interface LoaderOptions extends PathResolutionOptions {}

export interface LoadResult {
  entryFile: string;
  parsedFiles: Map<string, ParsedFile>;
  sourceExpansions: Map<string, string[]>;
  tree: SourceTreeNode;
  diagnostics: Diagnostic[];
}

export function sourceExpansionKey(loc: SourceLocation): string {
  return `${loc.file}:${loc.line}`;
}

function isRegularFile(filePath: string): boolean {
  try {
    return fs.statSync(filePath).isFile();
  } catch {
    return false;
  }
}

function isDirectory(dirPath: string): boolean {
  try {
    return fs.statSync(dirPath).isDirectory();
  } catch {
    return false;
  }
}

function expandGlobPattern(absPattern: string): string[] {
  const magicMatch = /[*?[]/.exec(absPattern);
  const magicIndex = magicMatch?.index ?? absPattern.length;
  const staticPrefix = absPattern.slice(0, magicIndex);
  const lastSep = staticPrefix.lastIndexOf(path.sep);

  const baseDir = lastSep <= 0 ? path.sep : absPattern.slice(0, lastSep);
  const globPattern = absPattern.slice(lastSep + 1);

  if (!isDirectory(baseDir) || globPattern.length === 0) {
    return [];
  }

  const glob = new Bun.Glob(globPattern);
  const matches = Array.from(
    glob.scanSync({
      cwd: baseDir,
      absolute: true,
      onlyFiles: true,
      followSymlinks: true,
    }),
  );

  matches.sort((a, b) => a.localeCompare(b, "en"));
  return matches;
}

function formatCycleChain(
  stack: string[],
  target: string,
  homeDir?: string,
): string {
  const startIdx = stack.indexOf(target);
  const cycle = startIdx >= 0 ? [...stack.slice(startIdx), target] : [...stack, target];
  return cycle.map((p) => shortenHome(p, homeDir)).join(" -> ");
}

/**
 * Recursively loads a Hyprland configuration graph starting from `entryPath`.
 */
export function loadConfigGraph(
  entryPath: string,
  options?: LoaderOptions,
): LoadResult {
  const expandedEntry = expandEnvAndTilde(entryPath, options);
  const resolvedEntry = path.resolve(expandedEntry);

  if (!isRegularFile(resolvedEntry)) {
    throw new EntryFileNotFoundError(resolvedEntry);
  }

  const entryFile = safeRealpath(resolvedEntry) ?? resolvedEntry;
  const parsedFiles = new Map<string, ParsedFile>();
  const sourceExpansions = new Map<string, string[]>();
  const diagnostics: Diagnostic[] = [];
  const activeStack: string[] = [];
  const knownVars = new Map<string, string>();

  function visitFile(canonicalFile: string): SourceTreeNode {
    let parsed = parsedFiles.get(canonicalFile);
    if (parsed === undefined) {
      const content = fs.readFileSync(canonicalFile, "utf8");
      parsed = parseHyprConfig(content, canonicalFile);
      parsedFiles.set(canonicalFile, parsed);
    }

    activeStack.push(canonicalFile);
    const children: SourceTreeNode[] = [];

    try {
      for (const node of parsed.nodes) {
        if (node.kind === "var") {
          knownVars.set(node.name, expandKnownVars(node.value, knownVars));
          continue;
        }
        if (node.kind !== "source") {
          continue;
        }

        const expandedPattern = expandKnownVars(node.pattern, knownVars);
        const resolvedTarget = resolveSourcePath(
          expandedPattern,
          canonicalFile,
          options,
        );
        const expKey = sourceExpansionKey(node.loc);

        if (hasGlobMagic(resolvedTarget)) {
          const matches = expandGlobPattern(resolvedTarget);
          if (matches.length === 0) {
            diagnostics.push({
              ruleId: "W003",
              ruleName: "empty-glob",
              severity: "warn",
              message: `Glob pattern "${node.pattern}" matched no files`,
              loc: node.loc,
            });
            sourceExpansions.set(expKey, []);
            continue;
          }

          const targets: string[] = [];
          for (const matchPath of matches) {
            const targetReal = safeRealpath(matchPath) ?? matchPath;
            if (activeStack.includes(targetReal)) {
              diagnostics.push({
                ruleId: "E002",
                ruleName: "circular-source",
                severity: "error",
                message: `Circular source detected: ${formatCycleChain(activeStack, targetReal, options?.homeDir)}`,
                loc: node.loc,
              });
              continue;
            }
            targets.push(targetReal);
            children.push(visitFile(targetReal));
          }
          sourceExpansions.set(expKey, targets);
          continue;
        }

        if (!isRegularFile(resolvedTarget)) {
          diagnostics.push({
            ruleId: "E001",
            ruleName: "missing-source",
            severity: "error",
            message: `Sourced file not found: "${node.pattern}"`,
            loc: node.loc,
          });
          sourceExpansions.set(expKey, []);
          continue;
        }

        const targetReal = safeRealpath(resolvedTarget) ?? resolvedTarget;
        if (activeStack.includes(targetReal)) {
          diagnostics.push({
            ruleId: "E002",
            ruleName: "circular-source",
            severity: "error",
            message: `Circular source detected: ${formatCycleChain(activeStack, targetReal, options?.homeDir)}`,
            loc: node.loc,
          });
          sourceExpansions.set(expKey, []);
          continue;
        }

        sourceExpansions.set(expKey, [targetReal]);
        children.push(visitFile(targetReal));
      }
    } finally {
      activeStack.pop();
    }

    return {
      file: canonicalFile,
      children,
    };
  }

  const tree = visitFile(entryFile);

  return {
    entryFile,
    parsedFiles,
    sourceExpansions,
    tree,
    diagnostics,
  };
}
