import type { RuleId, Severity } from "./diagnostic";

export type CliSubcommand = "check" | "binds" | "tree" | "export" | "help" | "version";

export type ExportFormat = "md" | "json";

export interface CheckOptions {
  command: "check";
  config: string;
  strict: boolean;
  severity: Severity;
  ignore: RuleId[];
  json: boolean;
  noColor: boolean;
}

export interface BindsOptions {
  command: "binds";
  config: string;
  submap?: string;
  search?: string;
  json: boolean;
  noColor: boolean;
}

export interface TreeOptions {
  command: "tree";
  config: string;
  json: boolean;
  noColor: boolean;
}

export interface ExportOptions {
  command: "export";
  config: string;
  format: ExportFormat;
  out?: string;
}

export type MetaCommandOptions =
  | { command: "help" }
  | { command: "version" };

export type CliOptions =
  | CheckOptions
  | BindsOptions
  | TreeOptions
  | ExportOptions
  | MetaCommandOptions;
