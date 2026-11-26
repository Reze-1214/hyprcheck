import type { PragmaDirective } from "../types/ast";

export interface StrippedLine {
  code: string;
  inlineComment: string | null;
}

export interface CommentDirectives {
  pragma: PragmaDirective | null;
  section: string | null;
  isDirective: boolean;
}

const PRAGMA_PATTERN =
  /(?:^|\s)hyprlint-ignore(-next-line)?\s+([^\s,]+(?:\s*,\s*[^\s,]+)*)/;
const SECTION_PATTERN = /^@section\s+(.+)$/;

/**
 * Strips hyprlang inline comments while preserving escaped `##` as literal `#`.
 */
export function stripHyprComment(line: string): StrippedLine {
  const codeChars: string[] = [];
  let i = 0;

  while (i < line.length) {
    const ch = line.charAt(i);
    if (ch === "#") {
      if (line.charAt(i + 1) === "#") {
        codeChars.push("#");
        i += 2;
        continue;
      }
      const comment = line.slice(i + 1).trim();
      return {
        code: codeChars.join("").trim(),
        inlineComment: comment.length > 0 ? comment : null,
      };
    }
    codeChars.push(ch);
    i += 1;
  }

  return {
    code: codeChars.join("").trim(),
    inlineComment: null,
  };
}

/**
 * Splits a string on at most `maxParts - 1` commas so trailing parameters can keep commas.
 */
export function splitBounded(input: string, maxParts: number): string[] {
  if (maxParts <= 1) {
    return [input.trim()];
  }

  const parts: string[] = [];
  let start = 0;

  for (let i = 0; i < input.length; i += 1) {
    if (input.charAt(i) === "," && parts.length < maxParts - 1) {
      parts.push(input.slice(start, i).trim());
      start = i + 1;
    }
  }

  parts.push(input.slice(start).trim());
  return parts;
}

/**
 * Extracts hyprlint ignore pragmas and `@section` labels from an inline comment.
 */
export function parseCommentDirectives(
  comment: string | null,
  line: number,
): CommentDirectives {
  if (comment === null) {
    return { pragma: null, section: null, isDirective: false };
  }

  const trimmed = comment.trim();
  let pragma: PragmaDirective | null = null;
  let section: string | null = null;

  const pragmaMatch = PRAGMA_PATTERN.exec(trimmed);
  if (pragmaMatch !== null) {
    const rawRules = pragmaMatch[2] ?? "";
    const rules = rawRules
      .split(",")
      .map((rule) => rule.trim().toUpperCase())
      .filter((rule) => rule.length > 0);

    if (rules.length > 0) {
      pragma = {
        scope: pragmaMatch[1] !== undefined ? "next-line" : "line",
        rules,
        line,
      };
    }
  }

  const sectionMatch = SECTION_PATTERN.exec(trimmed);
  if (sectionMatch !== null) {
    const label = (sectionMatch[1] ?? "").trim();
    if (label.length > 0) {
      section = label;
    }
  }

  return {
    pragma,
    section,
    isDirective: pragma !== null || section !== null,
  };
}

/**
 * Tokenizes a shell command line while respecting single quotes, double quotes, and escapes.
 */
export function tokenizeShellCommand(input: string): string[] {
  const tokens: string[] = [];
  let current = "";
  let hasToken = false;
  let quote: "'" | '"' | null = null;
  let i = 0;

  while (i < input.length) {
    const ch = input.charAt(i);

    if (quote === "'") {
      if (ch === "'") {
        quote = null;
      } else {
        current += ch;
      }
      i += 1;
      continue;
    }

    if (quote === '"') {
      if (ch === "\\") {
        const next = input.charAt(i + 1);
        if (next === '"' || next === "\\" || next === "$") {
          current += next;
          i += 2;
          continue;
        }
      }
      if (ch === '"') {
        quote = null;
      } else {
        current += ch;
      }
      i += 1;
      continue;
    }

    if (ch === "'" || ch === '"') {
      quote = ch;
      hasToken = true;
      i += 1;
      continue;
    }

    if (ch === "\\") {
      const next = input.charAt(i + 1);
      if (next.length > 0) {
        current += next;
        hasToken = true;
        i += 2;
        continue;
      }
    }

    if (/\s/.test(ch)) {
      if (hasToken) {
        tokens.push(current);
        current = "";
        hasToken = false;
      }
      i += 1;
      continue;
    }

    current += ch;
    hasToken = true;
    i += 1;
  }

  if (hasToken) {
    tokens.push(current);
  }

  return tokens;
}

