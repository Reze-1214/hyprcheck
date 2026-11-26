import type { SourceLocation } from "./ast";

export type Severity = "error" | "warn";

export type RuleId =
  | "E001" // missing-source
  | "E002" // circular-source
  | "E003" // duplicate-bind
  | "E004" // unresolved-var
  | "W001" // missing-binary
  | "W002" // unclosed-submap
  | "W003" // empty-glob
  | "W004"; // unused-var

export interface DiagnosticRelated {
  message: string;
  loc: SourceLocation;
}

export interface Diagnostic {
  ruleId: RuleId;
  ruleName: string;
  severity: Severity;
  message: string;
  loc: SourceLocation;
  related?: DiagnosticRelated[];
}
