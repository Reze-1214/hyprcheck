import type { SourceLocation } from "../types/ast";
import type { Diagnostic } from "../types/diagnostic";

export interface VarEntry {
  name: string;
  value: string;
  loc: SourceLocation;
  used: boolean;
}

const MOD_ALIASES: Record<string, string> = {
  MOD4: "SUPER",
  WIN: "SUPER",
  LOGO: "SUPER",
  SUPER_L: "SUPER",
  SUPER_R: "SUPER",
  CTRL: "CONTROL",
  CONTROL_L: "CONTROL",
  CONTROL_R: "CONTROL",
  MOD1: "ALT",
  ALT_L: "ALT",
  ALT_R: "ALT",
  SHIFT_L: "SHIFT",
  SHIFT_R: "SHIFT",
};

const KEY_ALIASES: Record<string, string> = {
  return: "RETURN",
  escape: "ESCAPE",
  space: "SPACE",
  tab: "TAB",
  backspace: "BACKSPACE",
  prior: "PAGE_UP",
  next: "PAGE_DOWN",
  page_up: "PAGE_UP",
  page_down: "PAGE_DOWN",
};

const SHELL_SPECIAL_CHARS = new Set(["@", "*", "?", "$", "-"]);

function isIdentStart(ch: string): boolean {
  return (ch >= "A" && ch <= "Z") || (ch >= "a" && ch <= "z") || ch === "_";
}

function isIdentPart(ch: string): boolean {
  return isIdentStart(ch) || (ch >= "0" && ch <= "9");
}

function isDigit(ch: string): boolean {
  return ch >= "0" && ch <= "9";
}

export function expandKnownVars(input: string, vars: Map<string, string>): string {
  if (!input.includes("$") || vars.size === 0) {
    return input;
  }

  let result = "";
  let i = 0;

  while (i < input.length) {
    const ch = input.charAt(i);
    if (ch !== "$") {
      result += ch;
      i += 1;
      continue;
    }

    const next = input.charAt(i + 1);
    if (!isIdentStart(next)) {
      result += ch;
      i += 1;
      continue;
    }

    let end = i + 2;
    while (end < input.length && isIdentPart(input.charAt(end))) {
      end += 1;
    }

    const name = input.slice(i + 1, end);
    const val = vars.get(name);
    result += val !== undefined ? val : `$${name}`;
    i = end;
  }

  return result;
}

/**
 * Expands Hyprland `$var` references via token scanning to prevent prefix collisions,
 * while ignoring shell syntax (`$1`, `$(...)`, `${...}`) and process.env names in exec.
 */
export function expandVariables(
  input: string,
  vars: Map<string, VarEntry>,
  env: Record<string, string | undefined>,
  loc: SourceLocation,
  diagnostics: Diagnostic[],
  isExecContext: boolean,
): string {
  if (!input.includes("$")) {
    return input;
  }

  let result = "";
  let i = 0;

  while (i < input.length) {
    const ch = input.charAt(i);
    if (ch !== "$") {
      result += ch;
      i += 1;
      continue;
    }

    const next = input.charAt(i + 1);
    if (next.length === 0) {
      result += "$";
      i += 1;
      continue;
    }

    if (isExecContext && (next === "(" || next === "{")) {
      result += ch + next;
      i += 2;
      continue;
    }

    if (isExecContext && (isDigit(next) || SHELL_SPECIAL_CHARS.has(next))) {
      result += ch + next;
      i += 2;
      continue;
    }

    if (!isIdentStart(next)) {
      result += ch;
      i += 1;
      continue;
    }

    let end = i + 2;
    while (end < input.length && isIdentPart(input.charAt(end))) {
      end += 1;
    }

    const name = input.slice(i + 1, end);
    const varEntry = vars.get(name);
    if (varEntry !== undefined) {
      varEntry.used = true;
      result += varEntry.value;
      i = end;
      continue;
    }

    if (env[name] !== undefined) {
      result += `$${name}`;
      i = end;
      continue;
    }

    diagnostics.push({
      ruleId: "E004",
      ruleName: "unresolved-var",
      severity: "error",
      message: `Unresolved variable "$${name}"`,
      loc,
    });
    result += `$${name}`;
    i = end;
  }

  return result;
}

export function normalizeMods(rawMods: string): string[] {
  const parts = rawMods
    .trim()
    .split(/[\s+]+/)
    .filter((part) => part.length > 0);

  const unique = new Set<string>();
  for (const part of parts) {
    const upper = part.toUpperCase();
    unique.add(MOD_ALIASES[upper] ?? upper);
  }

  return Array.from(unique).sort((a, b) => a.localeCompare(b, "en"));
}

export function normalizeKey(rawKey: string): string {
  const trimmed = rawKey.trim();
  if (trimmed.length === 1 && /^[a-zA-Z]$/.test(trimmed)) {
    return trimmed.toUpperCase();
  }
  const alias = KEY_ALIASES[trimmed.toLowerCase()];
  if (alias !== undefined) {
    return alias;
  }
  return trimmed;
}

export function buildComboKey(
  submap: string,
  trigger: string,
  mods: string[],
  key: string,
): string {
  return `${submap}|${trigger}|${mods.join("+")}|${key}`;
}

export function buildDisplayCombo(mods: string[], key: string): string {
  if (mods.length === 0) {
    return key;
  }
  return `${mods.join(" + ")} + ${key}`;
}
