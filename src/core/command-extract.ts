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
  "if", "then", "else", "elif", "fi", "for", "while", "do", "done", "case", "esac",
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

function advanceByList(
  tokens: string[],
  startIndex: number,
  twoArgFlags: ReadonlySet<string>,
  stopAtDashDash: boolean,
): number {
  if (stopAtDashDash) {
    const dashIdx = tokens.indexOf("--", startIndex);
    if (dashIdx !== -1) {
      return dashIdx + 1;
    }
  }
  let idx = startIndex;
  while (idx < tokens.length) {
    const tok = tokens[idx] ?? "";
    if (tok === "--") {
      return idx + 1;
    }
    if (twoArgFlags.has(tok)) {
      idx += 2;
      continue;
    }
    if (tok.startsWith("-") || (!stopAtDashDash && ENV_ASSIGNMENT_PATTERN.test(tok))) {
      idx += 1;
      continue;
    }
    break;
  }
  return idx;
}

const ENV_TWO_ARG_FLAGS = new Set(["-u", "-C", "-S", "--unset"]);
const UWSM_TWO_ARG_FLAGS = new Set(["-t", "-s", "-a", "-p"]);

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
      idx = advanceByList(tokens, idx + 1, ENV_TWO_ARG_FLAGS, false);
      continue;
    }
    if (tok === "uwsm" && tokens[idx + 1] === "app") {
      idx = advanceByList(tokens, idx + 2, UWSM_TWO_ARG_FLAGS, true);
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

function splitShellSegments(command: string): string[] {
  const segments: string[] = [];
  let start = 0;
  let quote: "'" | '"' | null = null;
  let i = 0;

  const pushSeg = (end: number): void => {
    const seg = command.slice(start, end).trim();
    if (seg.length > 0) segments.push(seg);
  };

  while (i < command.length) {
    const ch = command.charAt(i);
    if (quote !== null) {
      if (ch === "\\" && quote === '"') i += 2;
      else {
        if (ch === quote) quote = null;
        i += 1;
      }
      continue;
    }

    if (ch === "\\") {
      i += 2;
      continue;
    }
    if (ch === "'" || ch === '"') {
      quote = ch;
      i += 1;
      continue;
    }

    if (ch === ";" || ch === "|") {
      pushSeg(i);
      i += ch === "|" && command.charAt(i + 1) === "|" ? 2 : 1;
      start = i;
      continue;
    }

    if (ch === "&" && command.charAt(i - 1) !== ">" && command.charAt(i - 1) !== "<") {
      pushSeg(i);
      i += command.charAt(i + 1) === "&" ? 2 : 1;
      start = i;
      continue;
    }

    i += 1;
  }

  pushSeg(command.length);
  return segments;
}

/**
 * Extracts all distinct executable targets across unquoted shell chains (`;`, `&&`, `||`, `|`, `&`).
 */
export function extractBinaries(command: string): string[] {
  const cleaned = stripLeadingWindowRules(command);
  const seen = new Set<string>();
  const targets: string[] = [];

  for (const segment of splitShellSegments(cleaned)) {
    const bin = extractBinary(segment);
    if (bin !== null && !seen.has(bin)) {
      seen.add(bin);
      targets.push(bin);
    }
  }

  return targets;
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
