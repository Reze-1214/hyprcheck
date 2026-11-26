#!/usr/bin/env bun
import * as fs from "node:fs";
import * as path from "node:path";
import {
  CliUsageError,
  HELP_TEXT,
  HYPRLINT_VERSION,
  parseCliArgs,
} from "./cli/args";
import { analyzeConfig, type AnalyzeOptions } from "./core/engine";
import { EntryFileNotFoundError } from "./core/loader";
import {
  formatBindsJson,
  formatCheckJson,
  formatExportJson,
  formatTreeJson,
} from "./formatters/json";
import { formatMarkdownExport } from "./formatters/markdown";
import {
  formatBindsTerminal,
  formatCheckTerminal,
  formatTreeTerminal,
} from "./formatters/terminal";
import type { ResolvedBind } from "./types/ast";
import type { BindsOptions } from "./types/cli";
import { createPainter, shouldUseColor } from "./utils/ansi";
import { expandEnvAndTilde } from "./utils/path";

export interface CliIo {
  stdout: (text: string) => void;
  stderr: (text: string) => void;
  isTTY?: boolean;
  env?: Record<string, string | undefined>;
  homeDir?: string;
}

function filterBinds(binds: ResolvedBind[], options: BindsOptions): ResolvedBind[] {
  let result = binds;
  if (options.submap !== undefined) {
    result = result.filter((b) => b.submap === options.submap);
  }
  if (options.search !== undefined && options.search.trim().length > 0) {
    const query = options.search.trim().toLowerCase();
    result = result.filter((b) => {
      const haystack = [
        b.displayCombo,
        b.key,
        b.dispatcher,
        b.params,
        b.description ?? "",
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(query);
    });
  }
  return result;
}

export function runCli(argv: string[], io?: CliIo): number {
  const out = io?.stdout ?? ((text: string) => process.stdout.write(`${text}\n`));
  const err = io?.stderr ?? ((text: string) => process.stderr.write(`${text}\n`));
  const env = io?.env ?? process.env;
  const isTTY = io?.isTTY ?? Boolean(process.stdout.isTTY);
  const homeDir = io?.homeDir;

  try {
    const opts = parseCliArgs(argv);

    if (opts.command === "help" || opts.command === "version") {
      out(opts.command === "help" ? HELP_TEXT : `hyprlint v${HYPRLINT_VERSION}`);
      return 0;
    }

    const analyzeOpts: AnalyzeOptions = {
      env,
      ...(homeDir !== undefined ? { homeDir } : {}),
    };
    const result = analyzeConfig(opts.config, analyzeOpts);

    if (opts.command === "check") {
      const ignored = new Set(opts.ignore);
      const visibleDiagnostics = result.diagnostics.filter((d) => {
        if (ignored.has(d.ruleId)) {
          return false;
        }
        return opts.severity === "error" ? d.severity === "error" : true;
      });

      if (opts.json) {
        out(formatCheckJson(result, visibleDiagnostics));
      } else {
        const painter = createPainter(
          shouldUseColor({ noColor: opts.noColor, isTTY, env }),
        );
        out(
          formatCheckTerminal(
            result,
            visibleDiagnostics,
            painter,
            HYPRLINT_VERSION,
            homeDir,
          ),
        );
      }

      const hasError = visibleDiagnostics.some((d) => d.severity === "error");
      const hasWarn = visibleDiagnostics.some((d) => d.severity === "warn");
      return hasError || (opts.strict && hasWarn) ? 1 : 0;
    }

    if (opts.command === "binds") {
      const filtered = filterBinds(result.binds, opts);
      if (opts.json) {
        out(formatBindsJson(result, filtered));
      } else {
        const painter = createPainter(
          shouldUseColor({ noColor: opts.noColor, isTTY, env }),
        );
        out(
          formatBindsTerminal(
            result,
            filtered,
            painter,
            HYPRLINT_VERSION,
            homeDir,
          ),
        );
      }
      return 0;
    }

    if (opts.command === "tree") {
      if (opts.json) {
        out(formatTreeJson(result, result.tree));
      } else {
        const painter = createPainter(
          shouldUseColor({ noColor: opts.noColor, isTTY, env }),
        );
        out(
          formatTreeTerminal(
            result.tree,
            result,
            painter,
            HYPRLINT_VERSION,
            homeDir,
          ),
        );
      }
      return 0;
    }

    const exported =
      opts.format === "json"
        ? formatExportJson(result)
        : formatMarkdownExport(result, homeDir);

    if (opts.out !== undefined) {
      const targetOut = path.resolve(
        expandEnvAndTilde(opts.out, { env, ...(homeDir !== undefined ? { homeDir } : {}) }),
      );
      fs.mkdirSync(path.dirname(targetOut), { recursive: true });
      fs.writeFileSync(targetOut, exported.endsWith("\n") ? exported : `${exported}\n`, "utf8");
      return 0;
    }

    out(exported.trimEnd());
    return 0;
  } catch (error) {
    if (error instanceof CliUsageError || error instanceof EntryFileNotFoundError) {
      err(`ERROR: ${error.message}`);
      return 2;
    }
    const message = error instanceof Error ? error.message : String(error);
    err(`ERROR: ${message}`);
    return 2;
  }
}

if (import.meta.main) {
  process.exitCode = runCli(Bun.argv.slice(2));
}
