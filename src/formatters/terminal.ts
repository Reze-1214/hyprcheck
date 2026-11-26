import type { AnalysisResult } from "../core/engine";
import type { ResolvedBind, SourceTreeNode } from "../types/ast";
import type { Diagnostic } from "../types/diagnostic";
import type { Painter } from "../utils/ansi";
import { shortenHome } from "../utils/path";

function pluralize(count: number, singular: string): string {
  return count === 1 ? singular : `${singular}s`;
}

function formatLocation(file: string, line: number, homeDir?: string): string {
  return `${shortenHome(file, homeDir)}:${line}`;
}

function formatDiagnosticBlock(
  diag: Diagnostic,
  painter: Painter,
  homeDir?: string,
): string[] {
  const badge =
    diag.severity === "error"
      ? painter.red(painter.bold("ERROR"))
      : painter.yellow(painter.bold("WARN "));

  const header = `${badge} ${painter.bold(`[${diag.ruleId}]`)} ${diag.ruleName}`;
  const messageLine = `  ${diag.message}`;

  const entries: Array<{ locLabel: string; raw: string }> = [];
  if (diag.related !== undefined) {
    for (const rel of diag.related) {
      entries.push({
        locLabel: formatLocation(rel.loc.file, rel.loc.line, homeDir),
        raw: rel.loc.raw.trim(),
      });
    }
  }
  entries.push({
    locLabel: formatLocation(diag.loc.file, diag.loc.line, homeDir),
    raw: diag.loc.raw.trim(),
  });

  const maxLocLen = entries.reduce(
    (max, entry) => Math.max(max, entry.locLabel.length),
    0,
  );

  const lines = [header, messageLine];
  for (let i = 0; i < entries.length; i += 1) {
    const entry = entries[i];
    if (entry === undefined) {
      continue;
    }
    const branch = i === entries.length - 1 ? "└─" : "├─";
    const paddedLoc = entry.locLabel.padEnd(maxLocLen + 2);
    lines.push(
      `  ${painter.dim(branch)} ${painter.dim(paddedLoc)}${entry.raw}`,
    );
  }

  return lines;
}

export function formatCheckTerminal(
  result: AnalysisResult,
  diagnostics: Diagnostic[],
  painter: Painter,
  version: string,
  homeDir?: string,
): string {
  const summaryMeta = `${result.filesScanned} ${pluralize(result.filesScanned, "file")} · ${result.bindsCount} ${pluralize(result.bindsCount, "bind")} · ${result.varsCount} ${pluralize(result.varsCount, "var")} · ${result.durationMs}ms`;
  const lines = [
    `${painter.bold(`hyprlint v${version}`)}  ${painter.dim(summaryMeta)}`,
    "",
  ];

  if (diagnostics.length === 0) {
    lines.push(`${painter.green(painter.bold("OK"))}  No issues found.`);
    return lines.join("\n");
  }

  for (const diag of diagnostics) {
    lines.push(...formatDiagnosticBlock(diag, painter, homeDir));
    lines.push("");
  }

  const errors = diagnostics.filter((d) => d.severity === "error").length;
  const warnings = diagnostics.filter((d) => d.severity === "warn").length;
  lines.push(
    `${errors} ${pluralize(errors, "error")}, ${warnings} ${pluralize(warnings, "warning")}`,
  );

  return lines.join("\n");
}

export function formatBindsTerminal(
  result: AnalysisResult,
  binds: ResolvedBind[],
  painter: Painter,
  version: string,
  homeDir?: string,
): string {
  const meta = `${binds.length} ${pluralize(binds.length, "bind")} · ${result.filesScanned} ${pluralize(result.filesScanned, "file")}`;
  const lines = [
    `${painter.bold(`hyprlint v${version}`)}  ${painter.dim(meta)}`,
    "",
  ];

  if (binds.length === 0) {
    lines.push("No matching binds found.");
    return lines.join("\n");
  }

  const rows = binds.map((bind) => {
    const triggerTag = bind.trigger === "press" ? "" : ` [${bind.trigger}]`;
    const action =
      bind.params.length > 0
        ? `${bind.dispatcher} ${bind.params}`
        : bind.dispatcher;
    return {
      submap: bind.submap,
      combo: `${bind.displayCombo}${triggerTag}`,
      action,
      desc: bind.description,
      loc: formatLocation(bind.loc.file, bind.loc.line, homeDir),
    };
  });

  const submapWidth = Math.max(
    6,
    ...rows.map((r) => r.submap.length),
  );
  const comboWidth = Math.max(
    5,
    ...rows.map((r) => r.combo.length),
  );
  const actionWidth = Math.max(
    6,
    ...rows.map((r) => r.action.length),
  );

  lines.push(
    painter.dim(
      `${"SUBMAP".padEnd(submapWidth)}  ${"COMBO".padEnd(comboWidth)}  ${"ACTION".padEnd(actionWidth)}  SOURCE`,
    ),
  );

  for (const row of rows) {
    const submapCol = row.submap.padEnd(submapWidth);
    const comboCol = painter.bold(row.combo.padEnd(comboWidth));
    const actionCol = row.action.padEnd(actionWidth);
    const descSuffix =
      row.desc !== null ? `  ${painter.cyan(`# ${row.desc}`)}` : "";
    lines.push(
      `${painter.dim(submapCol)}  ${comboCol}  ${actionCol}  ${painter.dim(row.loc)}${descSuffix}`,
    );
  }

  return lines.join("\n");
}

function renderTreeChildren(
  nodes: SourceTreeNode[],
  prefix: string,
  painter: Painter,
  lines: string[],
  homeDir?: string,
): void {
  for (let i = 0; i < nodes.length; i += 1) {
    const child = nodes[i];
    if (child === undefined) {
      continue;
    }
    const isLast = i === nodes.length - 1;
    const connector = isLast ? "└── " : "├── ";
    const nextPrefix = `${prefix}${isLast ? "    " : "│   "}`;
    lines.push(
      `${painter.dim(prefix + connector)}${shortenHome(child.file, homeDir)}`,
    );
    renderTreeChildren(child.children, nextPrefix, painter, lines, homeDir);
  }
}

export function formatTreeTerminal(
  tree: SourceTreeNode,
  result: AnalysisResult,
  painter: Painter,
  version: string,
  homeDir?: string,
): string {
  const meta = `${result.filesScanned} ${pluralize(result.filesScanned, "file")}`;
  const lines = [
    `${painter.bold(`hyprlint v${version}`)}  ${painter.dim(meta)}`,
    "",
    painter.bold(shortenHome(tree.file, homeDir)),
  ];

  renderTreeChildren(tree.children, "", painter, lines, homeDir);
  return lines.join("\n");
}
