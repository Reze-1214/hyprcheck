import type {
  AstNode,
  BindNode,
  BindTrigger,
  PragmaDirective,
  SourceLocation,
} from "../types/ast";
import {
  parseCommentDirectives,
  splitBounded,
  stripHyprComment,
} from "../utils/string";

export interface ParsedFile {
  file: string;
  nodes: AstNode[];
  pragmas: PragmaDirective[];
  sectionsByLine: Map<number, string>;
  suppressionsByLine: Map<number, Set<string>>;
}

const VAR_LHS_PATTERN = /^\$([A-Za-z_][A-Za-z0-9_]*)$/;
const BIND_LHS_PATTERN = /^bind([lrenmtisdopcug]*)$/;

function stripMatchingQuotes(value: string): string {
  if (
    value.length >= 2 &&
    ((value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'")))
  ) {
    return value.slice(1, -1).trim();
  }
  return value;
}

function resolveBindTrigger(flags: string): BindTrigger {
  if (flags.includes("m")) {
    return "mouse";
  }
  if (flags.includes("r")) {
    return "release";
  }
  if (flags.includes("o")) {
    return "long-press";
  }
  return "press";
}

function addSuppressions(
  target: Map<number, Set<string>>,
  line: number,
  rules: string[],
): void {
  let set = target.get(line);
  if (set === undefined) {
    set = new Set<string>();
    target.set(line, set);
  }
  for (const rule of rules) {
    set.add(rule);
  }
}

function parseBindNode(
  flag: string,
  flags: string,
  rhs: string,
  inlineComment: string | null,
  isDirectiveComment: boolean,
  loc: SourceLocation,
): BindNode {
  const hasDescription = flags.includes("d");
  const trigger = resolveBindTrigger(flags);
  const parts = splitBounded(rhs, hasDescription ? 5 : 4);
  const fallbackDesc = isDirectiveComment ? null : inlineComment;

  if (hasDescription) {
    const rawDesc = parts[2] ?? "";
    return {
      kind: "bind",
      flag,
      hasDescription: true,
      trigger,
      rawMods: parts[0] ?? "",
      rawKey: parts[1] ?? "",
      description: rawDesc.length > 0 ? rawDesc : fallbackDesc,
      dispatcher: parts[3] ?? "",
      params: parts[4] ?? "",
      loc,
    };
  }

  return {
    kind: "bind",
    flag,
    hasDescription: false,
    trigger,
    rawMods: parts[0] ?? "",
    rawKey: parts[1] ?? "",
    description: fallbackDesc,
    dispatcher: parts[2] ?? "",
    params: parts[3] ?? "",
    loc,
  };
}

/**
 * Parses a hyprlang configuration string into AST nodes, section labels, and ignore pragmas.
 */
export function parseHyprConfig(content: string, filePath: string): ParsedFile {
  const lines = content.split(/\r?\n/);
  const nodes: AstNode[] = [];
  const pragmas: PragmaDirective[] = [];
  const sectionsByLine = new Map<number, string>();
  const suppressionsByLine = new Map<number, Set<string>>();

  let pendingNextLineRules: string[] = [];
  let currentSection: string | null = null;

  for (let idx = 0; idx < lines.length; idx += 1) {
    const raw = lines[idx] ?? "";
    const lineNum = idx + 1;
    const { code, inlineComment } = stripHyprComment(raw);
    const directives = parseCommentDirectives(inlineComment, lineNum);

    if (directives.section !== null) {
      currentSection = directives.section;
    }

    if (directives.pragma !== null) {
      pragmas.push(directives.pragma);
      if (directives.pragma.scope === "next-line") {
        pendingNextLineRules.push(...directives.pragma.rules);
      } else {
        addSuppressions(suppressionsByLine, lineNum, directives.pragma.rules);
      }
    }

    if (code.length === 0) {
      continue;
    }

    if (pendingNextLineRules.length > 0) {
      addSuppressions(suppressionsByLine, lineNum, pendingNextLineRules);
      pendingNextLineRules = [];
    }

    const eqIndex = code.indexOf("=");
    if (eqIndex === -1) {
      continue;
    }

    const lhs = code.slice(0, eqIndex).trim();
    const rhs = code.slice(eqIndex + 1).trim();
    const loc: SourceLocation = { file: filePath, line: lineNum, raw };

    const varMatch = VAR_LHS_PATTERN.exec(lhs);
    if (varMatch !== null) {
      const name = varMatch[1] ?? "";
      nodes.push({ kind: "var", name, value: rhs, loc });
      continue;
    }

    if (lhs === "source") {
      const pattern = stripMatchingQuotes(rhs);
      if (pattern.length > 0) {
        nodes.push({ kind: "source", pattern, loc });
      }
      continue;
    }

    if (lhs === "submap") {
      nodes.push({
        kind: "submap",
        name: rhs.length > 0 ? rhs : "reset",
        loc,
      });
      continue;
    }

    if (lhs === "exec-once" || lhs === "exec") {
      nodes.push({
        kind: "exec",
        once: lhs === "exec-once",
        command: rhs,
        loc,
      });
      continue;
    }

    if (lhs === "unbind") {
      const parts = splitBounded(rhs, 2);
      nodes.push({
        kind: "unbind",
        rawMods: parts[0] ?? "",
        rawKey: parts[1] ?? "",
        loc,
      });
      continue;
    }

    const bindMatch = BIND_LHS_PATTERN.exec(lhs);
    if (bindMatch !== null) {
      const flags = bindMatch[1] ?? "";
      const bindNode = parseBindNode(
        lhs,
        flags,
        rhs,
        inlineComment,
        directives.isDirective,
        loc,
      );
      nodes.push(bindNode);
      if (currentSection !== null) {
        sectionsByLine.set(lineNum, currentSection);
      }
    }
  }

  return {
    file: filePath,
    nodes,
    pragmas,
    sectionsByLine,
    suppressionsByLine,
  };
}
