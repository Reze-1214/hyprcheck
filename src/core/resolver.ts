import type {
  BindNode,
  ExecNode,
  ResolvedBind,
  SourceLocation,
  UnbindNode,
  VarNode,
} from "../types/ast";
import type { Diagnostic } from "../types/diagnostic";
import { sourceExpansionKey } from "./loader";
import {
  buildComboKey,
  buildDisplayCombo,
  expandVariables,
  normalizeKey,
  normalizeMods,
  type VarEntry,
} from "./normalizer";
import type { ParsedFile } from "./parser";

export type { VarEntry } from "./normalizer";
export { normalizeKey, normalizeMods } from "./normalizer";

export interface ResolvedExec {
  once: boolean;
  command: string;
  loc: SourceLocation;
}

export interface UnclosedSubmap {
  name: string;
  loc: SourceLocation;
}

export interface ResolveInput {
  entryFile: string;
  parsedFiles: Map<string, ParsedFile>;
  sourceExpansions?: Map<string, string[]>;
  env?: Record<string, string | undefined>;
}

export interface ResolveResult {
  binds: ResolvedBind[];
  execs: ResolvedExec[];
  vars: Map<string, VarEntry>;
  diagnostics: Diagnostic[];
  unclosedSubmap: UnclosedSubmap | null;
}

function isExecDispatcher(dispatcher: string): boolean {
  const normalized = dispatcher.trim().toLowerCase();
  return normalized === "exec" || normalized === "execr";
}

function modsEqual(a: string[], b: string[]): boolean {
  if (a.length !== b.length) {
    return false;
  }
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) {
      return false;
    }
  }
  return true;
}

/**
 * Evaluates AST nodes sequentially across the sourced graph, expanding variables,
 * normalizing keys/modifiers, and tracking submap + unbind state.
 */
export function resolveConfig(input: ResolveInput): ResolveResult {
  const vars = new Map<string, VarEntry>();
  const activeBinds: ResolvedBind[] = [];
  const execs: ResolvedExec[] = [];
  const diagnostics: Diagnostic[] = [];
  const env = input.env ?? process.env;
  const sourceEnv: Record<string, string | undefined> = {
    ...env,
    HOME: env["HOME"] ?? "",
    XDG_CONFIG_HOME: env["XDG_CONFIG_HOME"] ?? "",
  };
  const expansions = input.sourceExpansions ?? new Map<string, string[]>();
  const activeStack = new Set<string>();

  let currentSubmap = "global";
  let lastSubmapLoc: SourceLocation | null = null;

  function expand(text: string, loc: SourceLocation, isExec: boolean): string {
    return expandVariables(text, vars, env, loc, diagnostics, isExec);
  }

  function handleVar(node: VarNode): void {
    const expanded = expand(node.value, node.loc, false);
    vars.set(node.name, {
      name: node.name,
      value: expanded,
      loc: node.loc,
      used: false,
    });
  }

  function handleBind(node: BindNode, section: string | null): void {
    const mods = normalizeMods(expand(node.rawMods, node.loc, false));
    const key = normalizeKey(expand(node.rawKey, node.loc, false));
    const dispatcher = expand(node.dispatcher, node.loc, false).trim();
    const params = expand(node.params, node.loc, isExecDispatcher(dispatcher));

    activeBinds.push({
      submap: currentSubmap,
      flag: node.flag,
      trigger: node.trigger,
      mods,
      key,
      comboKey: buildComboKey(currentSubmap, node.trigger, mods, key),
      displayCombo: buildDisplayCombo(mods, key),
      dispatcher,
      params,
      description: node.description,
      section,
      loc: node.loc,
    });
  }

  function handleUnbind(node: UnbindNode): void {
    const mods = normalizeMods(expand(node.rawMods, node.loc, false));
    const key = normalizeKey(expand(node.rawKey, node.loc, false));

    for (let i = activeBinds.length - 1; i >= 0; i -= 1) {
      const bind = activeBinds[i];
      if (
        bind !== undefined &&
        bind.submap === currentSubmap &&
        bind.key === key &&
        modsEqual(bind.mods, mods)
      ) {
        activeBinds.splice(i, 1);
      }
    }
  }

  function handleExec(node: ExecNode): void {
    execs.push({
      once: node.once,
      command: expand(node.command, node.loc, true),
      loc: node.loc,
    });
  }

  function walkFile(filePath: string): void {
    if (activeStack.has(filePath)) {
      return;
    }
    const parsed = input.parsedFiles.get(filePath);
    if (parsed === undefined) {
      return;
    }

    activeStack.add(filePath);
    try {
      for (const node of parsed.nodes) {
        switch (node.kind) {
          case "source": {
            expandVariables(
              node.pattern,
              vars,
              sourceEnv,
              node.loc,
              diagnostics,
              false,
            );
            const targets = expansions.get(sourceExpansionKey(node.loc)) ?? [];
            for (const target of targets) {
              walkFile(target);
            }
            break;
          }
          case "var":
            handleVar(node);
            break;
          case "submap":
            if (node.name === "reset") {
              currentSubmap = "global";
              lastSubmapLoc = null;
            } else {
              currentSubmap = node.name;
              lastSubmapLoc = node.loc;
            }
            break;
          case "bind":
            handleBind(node, parsed.sectionsByLine.get(node.loc.line) ?? null);
            break;
          case "unbind":
            handleUnbind(node);
            break;
          case "exec":
            handleExec(node);
            break;
        }
      }
    } finally {
      activeStack.delete(filePath);
    }
  }

  walkFile(input.entryFile);

  const unclosedSubmap: UnclosedSubmap | null =
    currentSubmap !== "global" && lastSubmapLoc !== null
      ? { name: currentSubmap, loc: lastSubmapLoc }
      : null;

  return {
    binds: activeBinds,
    execs,
    vars,
    diagnostics,
    unclosedSubmap,
  };
}
