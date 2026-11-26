import { describe, expect, test } from "bun:test";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import {
  createBinaryChecker,
  extractBinaries,
  extractBinary,
} from "../src/core/command-extract";

describe("extractBinary", () => {
  test("extracts binary across wrappers, window rules, env assignments, and paths", () => {
    expect(extractBinary("kitty")).toBe("kitty");
    expect(extractBinary("env DRI_PRIME=1 gamemoderun steam")).toBe("steam");
    expect(extractBinary("[workspace 2 silent] firefox")).toBe("firefox");
    expect(extractBinary("uwsm app -- alacritty")).toBe("alacritty");
    expect(extractBinary("uwsm app -t service -- waybar")).toBe("waybar");
    expect(extractBinary("~/.config/hypr/scripts/vol.sh --up")).toBe(
      "~/.config/hypr/scripts/vol.sh",
    );
    expect(extractBinary('sh -c "pkill waybar"')).toBe("sh");
  });

  test("returns null for shell built-ins and subshells", () => {
    expect(extractBinary("true")).toBeNull();
    expect(extractBinary("cd /tmp && ls")).toBeNull();
    expect(extractBinary("(sleep 1 && kitty)")).toBeNull();
    expect(extractBinary("$BROWSER")).toBeNull();
  });

  test("extractBinaries extracts all executables across pipelines and chains", () => {
    expect(extractBinaries("pkill rofi || rofi -show drun")).toEqual([
      "pkill",
      "rofi",
    ]);
    expect(extractBinaries('grim -g "$(slurp)" - | wl-copy')).toEqual([
      "grim",
      "wl-copy",
    ]);
    expect(extractBinaries("waybar >/dev/null 2>&1 &")).toEqual(["waybar"]);
  });
});

describe("createBinaryChecker", () => {
  test("uses injected pathLookupFn and checks executable paths", () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "hyprlint-bin-"));
    try {
      const scriptPath = path.join(tempDir, "run.sh");
      fs.writeFileSync(scriptPath, "#!/bin/sh\nexit 0\n");
      fs.chmodSync(scriptPath, 0o755);

      const nonExecPath = path.join(tempDir, "plain.txt");
      fs.writeFileSync(nonExecPath, "not executable");
      fs.chmodSync(nonExecPath, 0o644);

      const checker = createBinaryChecker({
        homeDir: tempDir,
        env: { HOME: tempDir },
        pathLookupFn: (name) => name === "kitty",
      });

      expect(checker("kitty")).toBe(true);
      expect(checker("missing-cmd")).toBe(false);
      expect(checker("~/run.sh")).toBe(true);
      expect(checker("~/plain.txt")).toBe(false);
    } finally {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });
});
