import * as fs from "node:fs";
import * as path from "node:path";
import { expandEnvAndTilde, type PathResolutionOptions } from "../utils/path";
import { tokenizeShellCommand } from "../utils/string";

export type PathLookupFn = (binaryName: string) => boolean;

export interface BinaryCheckOptions extends PathResolutionOptions {
  pathLookupFn?: PathLookupFn;
  cwd?: string;
}

const ENV_ASSIGNMENT_PATTERN = /^[A-Za-z_][A-Za-z0-9_]*=/;

const SIMPLE_WRAPPERS = new Set([
  "gamemoderun",
  "mangohud",
  "prime-run",
  "nohup",
  "setsid",
  "dbus-run-session",
  "exec",
]);

const SHELL_BUILTINS = new Set([
  "cd", "export", "true", "false", "unset", "source", ".", "eval", "set",
  "exit", "return", "[", "[[", ":", "echo", "printf", "test", "wait",
  "shift", "read", "local", "readonly", "alias", "command", "type",
  "if", "for", "while", "case",
]);

function stripLeadingWindowRules(command: string): string {
  const trimmed = command.trim();
  if (!trimmed.startsWith("[")) {
    return trimmed;
  }
  const closeIdx = trimmed.indexOf("]");
  if (closeIdx === -1) {
    return trimmed;
  }
  return trimmed.slice(closeIdx + 1).trim();
}

function advanceEnvToken(tokens: string[], startIndex: number): number {
  let idx = startIndex + 1;
  while (idx < tokens.length) {
    const tok = tokens[idx] ?? "";
    if (tok === "--") {
      return idx + 1;
    }
    if (tok === "-u" || tok === "-C" || tok === "-S" || tok === "--unset") {
      idx += 2;
      continue;
    }
    if (tok.startsWith("-") || ENV_ASSIGNMENT_PATTERN.test(tok)) {
      idx += 1;
      continue;
    }
    break;
  }
  return idx;
}

function advanceUwsmApp(tokens: string[], startIndex: number): number {
  const dashDashIdx = tokens.indexOf("--", startIndex + 2);
  if (dashDashIdx !== -1) {
    return dashDashIdx + 1;
  }

  let idx = startIndex + 2;
  while (idx < tokens.length) {
    const tok = tokens[idx] ?? "";
    if (tok === "-t" || tok === "-s" || tok === "-a" || tok === "-p") {
      idx += 2;
      continue;
    }
    if (tok.startsWith("-")) {
      idx += 1;
      continue;
    }
    break;
  }
  return idx;
}

/**
 * Extracts the target executable name or path from a Hyprland exec command string.
 * Returns null for shell built-ins, subshells, or unresolvable expressions.
 */
export function extractBinary(command: string): string | null {
  const cleaned = stripLeadingWindowRules(command);
  if (cleaned.length === 0 || cleaned.startsWith("(") || cleaned.startsWith("{")) {
    return null;
  }

  const tokens = tokenizeShellCommand(cleaned);
  let idx = 0;

  while (idx < tokens.length) {
    const tok = tokens[idx] ?? "";

    if (ENV_ASSIGNMENT_PATTERN.test(tok)) {
      idx += 1;
      continue;
    }
    if (tok === "env") {
      idx = advanceEnvToken(tokens, idx);
      continue;
    }
    if (tok === "uwsm" && tokens[idx + 1] === "app") {
      idx = advanceUwsmApp(tokens, idx);
      continue;
    }
    if (SIMPLE_WRAPPERS.has(tok)) {
      idx += 1;
      while (idx < tokens.length && (tokens[idx] ?? "").startsWith("-")) {
        idx += 1;
      }
      continue;
    }
    break;
  }

  const target = tokens[idx];
  if (target === undefined || target.length === 0) {
    return null;
  }
  if (SHELL_BUILTINS.has(target) || target.startsWith("$") || target.startsWith("(")) {
    return null;
  }
  return target;
}

function isExecutableFile(filePath: string): boolean {
  try {
    const stat = fs.statSync(filePath);
    if (!stat.isFile()) {
      return false;
    }
    fs.accessSync(filePath, fs.constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

export function createBinaryChecker(
  options?: BinaryCheckOptions,
): (target: string) => boolean {
  const cache = new Map<string, boolean>();
  const env = options?.env ?? process.env;
  const pathDirs = (env["PATH"] ?? "")
    .split(path.delimiter)
    .filter((dir) => dir.length > 0);
  const cwd = options?.cwd ?? process.cwd();

  return (target: string): boolean => {
    const cached = cache.get(target);
    if (cached !== undefined) {
      return cached;
    }

    let exists: boolean;
    if (
      target.includes("/") ||
      target.startsWith("~") ||
      target.startsWith("$HOME") ||
      target.startsWith("${HOME}")
    ) {
      const expanded = expandEnvAndTilde(target, options);
      const resolved = path.isAbsolute(expanded)
        ? expanded
        : path.resolve(cwd, expanded);
      exists = isExecutableFile(resolved);
    } else if (options?.pathLookupFn !== undefined) {
      exists = options.pathLookupFn(target);
    } else {
      exists = pathDirs.some((dir) => isExecutableFile(path.join(dir, target)));
    }

    cache.set(target, exists);
    return exists;
  };
}
