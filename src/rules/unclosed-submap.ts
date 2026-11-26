import type { UnclosedSubmap } from "../core/resolver";
import type { Diagnostic } from "../types/diagnostic";

/**
 * W002: Reports when configuration ends inside a non-global submap.
 */
export function checkUnclosedSubmap(
  unclosed: UnclosedSubmap | null,
): Diagnostic[] {
  if (unclosed === null) {
    return [];
  }

  return [
    {
      ruleId: "W002",
      ruleName: "unclosed-submap",
      severity: "warn",
      message: `Submap "${unclosed.name}" was never closed with "submap = reset"`,
      loc: unclosed.loc,
    },
  ];
}
