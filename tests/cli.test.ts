import { describe, expect, test } from "bun:test";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { runCli } from "../src/index";

const FIXTURES_DIR = path.resolve(import.meta.dir, "fixtures");

function captureCli(args: string[]) {
  const out: string[] = [];
  const err: string[] = [];
  const code = runCli(args, {
    stdout: (text) => out.push(text),
    stderr: (text) => err.push(text),
    isTTY: false,
    env: { PATH: "/usr/bin:/bin" },
  });
  return {
    code,
    stdout: out.join("\n"),
    stderr: err.join("\n"),
  };
}

describe("CLI subcommands & exit codes", () => {
  test("check returns exit 0 on clean config and exit 1 on errors or --strict warnings", () => {
    const clean = captureCli([
      "check",
      "-c",
      path.join(FIXTURES_DIR, "valid-modular", "hyprland.conf"),
    ]);
    expect(clean.code).toBe(0);
    expect(clean.stdout).toContain("OK  No issues found.");

    const warnOnly = captureCli([
      "check",
      "-c",
      path.join(FIXTURES_DIR, "submaps", "hyprland.conf"),
    ]);
    expect(warnOnly.code).toBe(0);
    expect(warnOnly.stdout).toContain("W002");

    const strictWarn = captureCli([
      "check",
      "--strict",
      "-c",
      path.join(FIXTURES_DIR, "submaps", "hyprland.conf"),
    ]);
    expect(strictWarn.code).toBe(1);

    const errJson = captureCli([
      "check",
      "--json",
      "-c",
      path.join(FIXTURES_DIR, "conflicts", "hyprland.conf"),
    ]);
    expect(errJson.code).toBe(1);
    const parsed = JSON.parse(errJson.stdout) as {
      meta: { filesScanned: number };
      diagnostics: Array<{ ruleId: string }>;
    };
    expect(parsed.meta.filesScanned).toBe(3);
    expect(parsed.diagnostics.some((d) => d.ruleId === "E003")).toBe(true);
  });

  test("binds filters by --submap and --search and outputs JSON", () => {
    const submapRes = captureCli([
      "binds",
      "-c",
      path.join(FIXTURES_DIR, "submaps", "hyprland.conf"),
      "--submap",
      "resize",
      "--json",
    ]);
    expect(submapRes.code).toBe(0);
    const parsed = JSON.parse(submapRes.stdout) as {
      binds: Array<{ submap: string; dispatcher: string }>;
    };
    expect(parsed.binds).toHaveLength(1);
    expect(parsed.binds[0]?.dispatcher).toBe("resizeactive");

    const searchRes = captureCli([
      "binds",
      "-c",
      path.join(FIXTURES_DIR, "valid-modular", "hyprland.conf"),
      "--search",
      "terminal",
    ]);
    expect(searchRes.code).toBe(0);
    expect(searchRes.stdout).toContain("SUPER + RETURN");
    expect(searchRes.stdout).not.toContain("killactive");
  });

  test("tree renders source hierarchy in terminal and JSON", () => {
    const treeText = captureCli([
      "tree",
      "-c",
      path.join(FIXTURES_DIR, "valid-modular", "hyprland.conf"),
    ]);
    expect(treeText.code).toBe(0);
    expect(treeText.stdout).toContain("01-apps.conf");
    expect(treeText.stdout).toContain("theme.conf");

    const treeJson = captureCli([
      "tree",
      "--json",
      "-c",
      path.join(FIXTURES_DIR, "valid-modular", "hyprland.conf"),
    ]);
    expect(treeJson.code).toBe(0);
    const parsed = JSON.parse(treeJson.stdout) as {
      tree: { children: unknown[] };
    };
    expect(parsed.tree.children).toHaveLength(3);
  });

  test("export writes Markdown and JSON to stdout or --out file", () => {
    const mdOut = captureCli([
      "export",
      "-c",
      path.join(FIXTURES_DIR, "valid-modular", "hyprland.conf"),
      "--format",
      "md",
    ]);
    expect(mdOut.code).toBe(0);
    expect(mdOut.stdout).toContain("## Applications");
    expect(mdOut.stdout).toContain("| `SUPER + RETURN` |");

    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "hyprlint-export-"));
    try {
      const outFile = path.join(tempDir, "KEYBINDS.json");
      const jsonOut = captureCli([
        "export",
        "-c",
        path.join(FIXTURES_DIR, "valid-modular", "hyprland.conf"),
        "--format",
        "json",
        "--out",
        outFile,
      ]);
      expect(jsonOut.code).toBe(0);
      const written = JSON.parse(fs.readFileSync(outFile, "utf8")) as {
        meta: { bindsCount: number };
        binds: unknown[];
      };
      expect(written.meta.bindsCount).toBe(5);
      expect(written.binds).toHaveLength(5);
    } finally {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  test("returns exit code 2 for invalid CLI flags, unknown subcommands, or missing entry config", () => {
    expect(captureCli(["unknown-cmd"]).code).toBe(2);
    expect(captureCli(["check", "--bad-flag"]).code).toBe(2);
    expect(captureCli(["check", "--severity", "critical"]).code).toBe(2);
    expect(captureCli(["check", "--ignore", "Z999"]).code).toBe(2);
    expect(captureCli(["check", "-c", "/nonexistent/hyprland.conf"]).code).toBe(2);
    expect(captureCli(["--help"]).code).toBe(0);
    expect(captureCli(["--version"]).code).toBe(0);
  });

  test("check --ignore suppresses specified rules", () => {
    const res = captureCli([
      "check",
      "--ignore",
      "W002",
      "--strict",
      "-c",
      path.join(FIXTURES_DIR, "submaps", "hyprland.conf"),
    ]);
    expect(res.code).toBe(0);
    expect(res.stdout).toContain("OK  No issues found.");
  });
});
