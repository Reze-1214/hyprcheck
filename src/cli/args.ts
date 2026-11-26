import { parseArgs } from "node:util";
import type {
  BindsOptions,
  CheckOptions,
  CliOptions,
  ExportFormat,
  ExportOptions,
  TreeOptions,
} from "../types/cli";
import type { RuleId, Severity } from "../types/diagnostic";

export const HYPRLINT_VERSION = "0.1.0";
export const DEFAULT_CONFIG_PATH = "~/.config/hypr/hyprland.conf";

const VALID_RULE_IDS: readonly RuleId[] = [
  "E001", "E002", "E003", "E004",
  "W001", "W002", "W003", "W004",
];

export class CliUsageError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CliUsageError";
  }
}

export const HELP_TEXT = `hyprlint v${HYPRLINT_VERSION} - Static analyzer and keybind inspector for Hyprland configs

Usage:
  hyprlint <command> [options]

Commands:
  check     Validate config graph, variables, binds, and exec binaries
  binds     List and search resolved keybinds
  tree      Print the sourced file hierarchy
  export    Export resolved keybinds as Markdown or JSON

Common options:
  -c, --config <path>      Entry config path (default: ${DEFAULT_CONFIG_PATH})
  -h, --help               Show this help message
  -v, --version            Show version

check options:
  --strict                 Exit with code 1 when warnings are present
  --severity <error|warn>  Minimum severity to display (default: warn)
  --ignore <rules>         Comma-separated rule IDs to suppress (e.g. W001,W004)
  --json                   Output diagnostics as JSON
  --no-color               Disable ANSI colors

binds options:
  --submap <name>          Filter by submap name
  --search <query>         Filter key, dispatcher, params, or description
  --json                   Output binds as JSON
  --no-color               Disable ANSI colors

tree options:
  --json                   Output source tree as JSON
  --no-color               Disable ANSI colors

export options:
  --format <md|json>       Export format (default: md)
  --out <path>             Write output to file instead of stdout`;

function runParseArgs<T extends Record<string, { type: "string" | "boolean"; short?: string }>>(
  args: string[],
  options: T,
) {
  try {
    return parseArgs({
      args,
      options,
      strict: true,
      allowPositionals: false,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    throw new CliUsageError(message);
  }
}

function parseIgnoreList(raw: string | undefined): RuleId[] {
  if (raw === undefined || raw.trim().length === 0) {
    return [];
  }
  const rules: RuleId[] = [];
  for (const part of raw.split(",")) {
    const id = part.trim().toUpperCase();
    if (id.length === 0) {
      continue;
    }
    const matched = VALID_RULE_IDS.find((rule) => rule === id);
    if (matched === undefined) {
      throw new CliUsageError(`Unknown rule ID "${part.trim()}" in --ignore.`);
    }
    rules.push(matched);
  }
  return rules;
}

function parseCheck(args: string[]): CheckOptions | { command: "help" } {
  const { values } = runParseArgs(args, {
    config: { type: "string", short: "c" },
    strict: { type: "boolean" },
    severity: { type: "string" },
    ignore: { type: "string" },
    json: { type: "boolean" },
    "no-color": { type: "boolean" },
    help: { type: "boolean", short: "h" },
  });

  if (values.help === true) {
    return { command: "help" };
  }

  const rawSeverity = values.severity ?? "warn";
  if (rawSeverity !== "error" && rawSeverity !== "warn") {
    throw new CliUsageError(
      `Invalid --severity value "${rawSeverity}". Expected "error" or "warn".`,
    );
  }
  const severity: Severity = rawSeverity;

  return {
    command: "check",
    config: values.config ?? DEFAULT_CONFIG_PATH,
    strict: values.strict === true,
    severity,
    ignore: parseIgnoreList(values.ignore),
    json: values.json === true,
    noColor: values["no-color"] === true,
  };
}

function parseBinds(args: string[]): BindsOptions | { command: "help" } {
  const { values } = runParseArgs(args, {
    config: { type: "string", short: "c" },
    submap: { type: "string" },
    search: { type: "string" },
    json: { type: "boolean" },
    "no-color": { type: "boolean" },
    help: { type: "boolean", short: "h" },
  });

  if (values.help === true) {
    return { command: "help" };
  }

  return {
    command: "binds",
    config: values.config ?? DEFAULT_CONFIG_PATH,
    ...(values.submap !== undefined ? { submap: values.submap } : {}),
    ...(values.search !== undefined ? { search: values.search } : {}),
    json: values.json === true,
    noColor: values["no-color"] === true,
  };
}

function parseTree(args: string[]): TreeOptions | { command: "help" } {
  const { values } = runParseArgs(args, {
    config: { type: "string", short: "c" },
    json: { type: "boolean" },
    "no-color": { type: "boolean" },
    help: { type: "boolean", short: "h" },
  });

  if (values.help === true) {
    return { command: "help" };
  }

  return {
    command: "tree",
    config: values.config ?? DEFAULT_CONFIG_PATH,
    json: values.json === true,
    noColor: values["no-color"] === true,
  };
}

function parseExport(args: string[]): ExportOptions | { command: "help" } {
  const { values } = runParseArgs(args, {
    config: { type: "string", short: "c" },
    format: { type: "string" },
    out: { type: "string" },
    help: { type: "boolean", short: "h" },
  });

  if (values.help === true) {
    return { command: "help" };
  }

  const rawFormat = values.format ?? "md";
  if (rawFormat !== "md" && rawFormat !== "json") {
    throw new CliUsageError(
      `Invalid --format value "${rawFormat}". Expected "md" or "json".`,
    );
  }
  const format: ExportFormat = rawFormat;

  return {
    command: "export",
    config: values.config ?? DEFAULT_CONFIG_PATH,
    format,
    ...(values.out !== undefined ? { out: values.out } : {}),
  };
}

export function parseCliArgs(argv: string[]): CliOptions {
  const first = argv[0];
  if (first === undefined || first === "--help" || first === "-h" || first === "help") {
    return { command: "help" };
  }
  if (first === "--version" || first === "-v" || first === "version") {
    return { command: "version" };
  }

  const rest = argv.slice(1);
  switch (first) {
    case "check":
      return parseCheck(rest);
    case "binds":
      return parseBinds(rest);
    case "tree":
      return parseTree(rest);
    case "export":
      return parseExport(rest);
    default:
      throw new CliUsageError(
        first.startsWith("-")
          ? `Unknown option "${first}"`
          : `Unknown subcommand "${first}"`,
      );
  }
}
