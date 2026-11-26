import type { AnalysisResult } from "../core/engine";
import type { ResolvedBind, SourceTreeNode } from "../types/ast";
import type { Diagnostic } from "../types/diagnostic";

export interface JsonMeta {
  entryFile: string;
  filesScanned: number;
  bindsCount: number;
  varsCount: number;
  durationMs: number;
}

export interface JsonBind {
  submap: string;
  flag: string;
  trigger: string;
  mods: string[];
  key: string;
  displayCombo: string;
  dispatcher: string;
  params: string;
  description: string | null;
  section: string | null;
  source: {
    file: string;
    line: number;
  };
}

function buildMeta(result: AnalysisResult): JsonMeta {
  return {
    entryFile: result.entryFile,
    filesScanned: result.filesScanned,
    bindsCount: result.bindsCount,
    varsCount: result.varsCount,
    durationMs: result.durationMs,
  };
}

function serializeBind(bind: ResolvedBind): JsonBind {
  return {
    submap: bind.submap,
    flag: bind.flag,
    trigger: bind.trigger,
    mods: bind.mods,
    key: bind.key,
    displayCombo: bind.displayCombo,
    dispatcher: bind.dispatcher,
    params: bind.params,
    description: bind.description,
    section: bind.section,
    source: {
      file: bind.loc.file,
      line: bind.loc.line,
    },
  };
}

export function formatCheckJson(
  result: AnalysisResult,
  diagnostics: Diagnostic[],
): string {
  return JSON.stringify(
    {
      meta: buildMeta(result),
      diagnostics,
    },
    null,
    2,
  );
}

export function formatBindsJson(
  result: AnalysisResult,
  binds: ResolvedBind[],
): string {
  return JSON.stringify(
    {
      meta: buildMeta(result),
      binds: binds.map(serializeBind),
    },
    null,
    2,
  );
}

export function formatTreeJson(
  result: AnalysisResult,
  tree: SourceTreeNode,
): string {
  return JSON.stringify(
    {
      meta: buildMeta(result),
      tree,
    },
    null,
    2,
  );
}

export function formatExportJson(result: AnalysisResult): string {
  return JSON.stringify(
    {
      meta: buildMeta(result),
      binds: result.binds.map(serializeBind),
      diagnostics: result.diagnostics,
    },
    null,
    2,
  );
}
