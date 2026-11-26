import { describe, expect, test } from "bun:test";
import * as path from "node:path";
import { analyzeConfig } from "../src/core/engine";

const FIXTURES_DIR = path.resolve(import.meta.dir, "fixtures");
const KNOWN_TEST_BINS = new Set(["sh", "true"]);

describe("end-to-end rules against fixtures", () => {
  test("valid-modular produces zero diagnostics", () => {
    const result = analyzeConfig(
      path.join(FIXTURES_DIR, "valid-modular", "hyprland.conf"),
      {
        binaryCheckOptions: {
          pathLookupFn: (name) => KNOWN_TEST_BINS.has(name),
        },
      },
    );

    expect(result.diagnostics).toEqual([]);
    expect(result.filesScanned).toBe(4);
    expect(result.bindsCount).toBe(5);
    expect(result.varsCount).toBe(1);
  });

  test("conflicts fixture triggers E001, E003, E004, W001, W003, W004 and honors pragmas", () => {
    const result = analyzeConfig(
      path.join(FIXTURES_DIR, "conflicts", "hyprland.conf"),
      {
        binaryCheckOptions: {
          pathLookupFn: (name) => KNOWN_TEST_BINS.has(name),
        },
      },
    );

    const ruleIds = result.diagnostics.map((d) => d.ruleId);
    expect(ruleIds).toContain("E001");
    expect(ruleIds).toContain("E003");
    expect(ruleIds).toContain("E004");
    expect(ruleIds).toContain("W001");
    expect(ruleIds).toContain("W003");
    expect(ruleIds).toContain("W004");

    // Verify exact counts: 1 W001 (the second one has hyprlint-ignore W001)
    // and 1 E003 (the $mainMod, M duplicate has hyprlint-ignore-next-line E003)
    expect(ruleIds.filter((id) => id === "W001")).toHaveLength(1);
    expect(ruleIds.filter((id) => id === "E003")).toHaveLength(1);

    const e003 = result.diagnostics.find((d) => d.ruleId === "E003");
    expect(e003?.related).toHaveLength(1);
    expect(e003?.related?.[0]?.loc.file).toContain("binds-a.conf");
  });

  test("circular fixture triggers E002", () => {
    const result = analyzeConfig(
      path.join(FIXTURES_DIR, "circular", "hyprland.conf"),
    );

    expect(result.diagnostics).toHaveLength(1);
    expect(result.diagnostics[0]?.ruleId).toBe("E002");
  });

  test("submaps fixture triggers W002 and handles unbind without false E003", () => {
    const result = analyzeConfig(
      path.join(FIXTURES_DIR, "submaps", "hyprland.conf"),
      {
        binaryCheckOptions: {
          pathLookupFn: (name) => KNOWN_TEST_BINS.has(name),
        },
      },
    );

    expect(result.diagnostics).toHaveLength(1);
    expect(result.diagnostics[0]?.ruleId).toBe("W002");
    expect(result.bindsCount).toBe(4);
  });
});
