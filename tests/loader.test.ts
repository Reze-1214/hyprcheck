import { describe, expect, test } from "bun:test";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import {
  EntryFileNotFoundError,
  loadConfigGraph,
  sourceExpansionKey,
} from "../src/core/loader";

const FIXTURES_DIR = path.resolve(import.meta.dir, "fixtures");

describe("loadConfigGraph", () => {
  test("loads modular fixture with alphabetically sorted glob matches", () => {
    const entry = path.join(FIXTURES_DIR, "valid-modular", "hyprland.conf");
    const result = loadConfigGraph(entry);

    expect(result.diagnostics).toEqual([]);
    expect(result.parsedFiles.size).toBe(4);

    const globMatches = result.sourceExpansions.get(`${result.entryFile}:3`) ?? [];
    expect(globMatches.map((p) => path.basename(p))).toEqual([
      "01-apps.conf",
      "02-nav.conf",
    ]);

    expect(result.tree.children).toHaveLength(3);
  });

  test("detects E001 missing-source and W003 empty-glob", () => {
    const entry = path.join(FIXTURES_DIR, "conflicts", "hyprland.conf");
    const result = loadConfigGraph(entry);

    const ruleIds = result.diagnostics.map((d) => d.ruleId);
    expect(ruleIds).toContain("E001");
    expect(ruleIds).toContain("W003");
  });

  test("detects E002 circular-source without stack overflow", () => {
    const entry = path.join(FIXTURES_DIR, "circular", "hyprland.conf");
    const result = loadConfigGraph(entry);

    expect(result.diagnostics).toHaveLength(1);
    expect(result.diagnostics[0]?.ruleId).toBe("E002");
    expect(result.diagnostics[0]?.message).toContain("->");
  });

  test("resolves relative paths from child file, expands ~, and allows sequential re-sourcing", () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), "hyprlint-loader-"));
    try {
      const fakeHome = path.join(tempRoot, "home");
      const subDir = path.join(fakeHome, "sub");
      fs.mkdirSync(subDir, { recursive: true });

      const shared = path.join(fakeHome, "shared.conf");
      const child = path.join(subDir, "child.conf");
      const nestedTarget = path.join(subDir, "nested.conf");
      const entry = path.join(tempRoot, "hyprland.conf");

      fs.writeFileSync(shared, "$sharedVar = 1\n");
      fs.writeFileSync(nestedTarget, "$nestedVar = 2\n");
      fs.writeFileSync(child, "source = ./nested.conf\n");
      fs.writeFileSync(
        entry,
        [
          "source = ~/shared.conf",
          "source = ~/sub/child.conf",
          "source = ~/shared.conf",
        ].join("\n"),
      );

      const result = loadConfigGraph(entry, {
        homeDir: fakeHome,
        env: { HOME: fakeHome },
      });

      expect(result.diagnostics).toEqual([]);
      expect(result.parsedFiles.size).toBe(4);
      expect(result.tree.children).toHaveLength(3);
      expect(
        result.tree.children[1]?.children[0]?.file,
      ).toBe(fs.realpathSync(nestedTarget));

      const entryParsed = result.parsedFiles.get(result.entryFile);
      expect(entryParsed).toBeDefined();
      const firstNode = entryParsed?.nodes[0];
      expect(firstNode?.kind).toBe("source");
      if (firstNode) {
        expect(result.sourceExpansions.get(sourceExpansionKey(firstNode.loc))).toEqual([
          fs.realpathSync(shared),
        ]);
      }
    } finally {
      fs.rmSync(tempRoot, { recursive: true, force: true });
    }
  });

  test("throws EntryFileNotFoundError when entry file does not exist", () => {
    expect(() =>
      loadConfigGraph(path.join(FIXTURES_DIR, "does-not-exist.conf")),
    ).toThrow(EntryFileNotFoundError);
  });
});
