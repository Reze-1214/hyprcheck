import type { AnalysisResult } from "../core/engine";
import type { ResolvedBind } from "../types/ast";
import { shortenHome } from "../utils/path";

function escapeCell(value: string): string {
  return value.replace(/\|/g, "\\|").replace(/\r?\n/g, " ");
}

function formatActionCell(bind: ResolvedBind): string {
  const full =
    bind.params.length > 0
      ? `${bind.dispatcher} ${bind.params}`
      : bind.dispatcher;
  return `\`${escapeCell(full)}\``;
}

/**
 * Formats resolved keybinds into a grouped KEYBINDS.md document.
 */
export function formatMarkdownExport(
  result: AnalysisResult,
  homeDir?: string,
): string {
  const entryDisplay = shortenHome(result.entryFile, homeDir);
  const lines: string[] = [
    "# Hyprland Keybinds",
    "",
    `Generated from \`${entryDisplay}\` (${result.bindsCount} binds across ${result.filesScanned} files).`,
    "",
  ];

  if (result.binds.length === 0) {
    lines.push("No keybinds defined.");
    return lines.join("\n");
  }

  const sections = new Map<string, ResolvedBind[]>();
  for (const bind of result.binds) {
    const groupName = bind.section ?? "General";
    let list = sections.get(groupName);
    if (list === undefined) {
      list = [];
      sections.set(groupName, list);
    }
    list.push(bind);
  }

  for (const [sectionName, groupBinds] of sections) {
    lines.push(`## ${sectionName}`);
    lines.push("");
    lines.push("| Keybind | Action | Description | Submap |");
    lines.push("| :--- | :--- | :--- | :--- |");

    for (const bind of groupBinds) {
      const triggerSuffix = bind.trigger === "press" ? "" : ` (${bind.trigger})`;
      const combo = `\`${escapeCell(bind.displayCombo)}\`${triggerSuffix}`;
      const action = formatActionCell(bind);
      const description = bind.description ? escapeCell(bind.description) : "-";
      const submap = `\`${escapeCell(bind.submap)}\``;
      lines.push(`| ${combo} | ${action} | ${description} | ${submap} |`);
    }

    lines.push("");
  }

  return lines.join("\n").trimEnd() + "\n";
}
