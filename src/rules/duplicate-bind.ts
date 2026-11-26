import type { ResolvedBind } from "../types/ast";
import type { Diagnostic } from "../types/diagnostic";

/**
 * E003: Detects active binds sharing the same canonical (submap, trigger, mods, key).
 */
export function checkDuplicateBinds(binds: ResolvedBind[]): Diagnostic[] {
  const byCombo = new Map<string, ResolvedBind[]>();

  for (const bind of binds) {
    let list = byCombo.get(bind.comboKey);
    if (list === undefined) {
      list = [];
      byCombo.set(bind.comboKey, list);
    }
    list.push(bind);
  }

  const diagnostics: Diagnostic[] = [];

  for (const group of byCombo.values()) {
    if (group.length < 2) {
      continue;
    }

    const first = group[0];
    if (first === undefined) {
      continue;
    }

    for (let i = 1; i < group.length; i += 1) {
      const dup = group[i];
      if (dup === undefined) {
        continue;
      }

      diagnostics.push({
        ruleId: "E003",
        ruleName: "duplicate-bind",
        severity: "error",
        message: `Conflict on ${dup.displayCombo} (submap: ${dup.submap}, trigger: ${dup.trigger})`,
        loc: dup.loc,
        related: [
          {
            message: "First defined here",
            loc: first.loc,
          },
        ],
      });
    }
  }

  return diagnostics;
}
