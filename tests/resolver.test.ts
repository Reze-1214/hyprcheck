import { describe, expect, test } from "bun:test";
import { parseHyprConfig } from "../src/core/parser";
import { normalizeKey, normalizeMods, resolveConfig } from "../src/core/resolver";
import { checkDuplicateBinds } from "../src/rules/duplicate-bind";

function resolveSingle(content: string, env: Record<string, string | undefined> = {}) {
  const filePath = "/virtual/hyprland.conf";
  const parsed = parseHyprConfig(content, filePath);
  return resolveConfig({
    entryFile: filePath,
    parsedFiles: new Map([[filePath, parsed]]),
    env,
  });
}

describe("normalizeMods & normalizeKey", () => {
  test("canonicalizes modifier aliases, case, and order", () => {
    const a = normalizeMods("SUPER SHIFT");
    const b = normalizeMods("SHIFT+MOD4");
    const c = normalizeMods("win + shift + shift_l");

    expect(a).toEqual(["SHIFT", "SUPER"]);
    expect(b).toEqual(["SHIFT", "SUPER"]);
    expect(c).toEqual(["SHIFT", "SUPER"]);
  });

  test("normalizes single letters and common key aliases while preserving special keys", () => {
    expect(normalizeKey("q")).toBe("Q");
    expect(normalizeKey("Return")).toBe("RETURN");
    expect(normalizeKey("Escape")).toBe("ESCAPE");
    expect(normalizeKey("Space")).toBe("SPACE");
    expect(normalizeKey("Prior")).toBe("PAGE_UP");
    expect(normalizeKey("Next")).toBe("PAGE_DOWN");
    expect(normalizeKey("mouse:272")).toBe("mouse:272");
    expect(normalizeKey("XF86AudioRaiseVolume")).toBe("XF86AudioRaiseVolume");
  });
});

describe("resolveConfig", () => {
  test("expands chained variables without prefix collision", () => {
    const res = resolveSingle([
      "$mod = SUPER",
      "$modShift = $mod SHIFT",
      "bind = $modShift, Q, killactive",
      "bind = $mod, Return, exec, kitty",
    ].join("\n"));

    expect(res.diagnostics).toEqual([]);
    expect(res.binds[0]?.mods).toEqual(["SHIFT", "SUPER"]);
    expect(res.binds[0]?.displayCombo).toBe("SHIFT + SUPER + Q");
    expect(res.binds[1]?.mods).toEqual(["SUPER"]);
    expect(res.binds[1]?.key).toBe("RETURN");
    expect(res.vars.get("mod")?.used).toBe(true);
    expect(res.vars.get("modShift")?.used).toBe(true);
  });

  test("unbind removes matching bind only in current submap", () => {
    const res = resolveSingle([
      "bind = SUPER, Q, killactive",
      "submap = resize",
      "bind = SUPER, Q, resizeactive, 10 0",
      "submap = reset",
      "unbind = SUPER, q",
      "bind = SUPER, Q, exec, wlogout",
    ].join("\n"));

    expect(res.binds).toHaveLength(2);
    expect(res.binds[0]?.submap).toBe("resize");
    expect(res.binds[1]?.submap).toBe("global");
    expect(res.binds[1]?.params).toBe("wlogout");
    expect(checkDuplicateBinds(res.binds)).toEqual([]);
  });

  test("same key across different submaps or triggers does not trigger E003", () => {
    const res = resolveSingle([
      "bind = SUPER, Q, killactive",
      "bindr = SUPER, Q, exec, notify-send released",
      "submap = nav",
      "bind = SUPER, Q, movefocus, l",
      "submap = reset",
    ].join("\n"));

    expect(res.binds).toHaveLength(3);
    expect(checkDuplicateBinds(res.binds)).toEqual([]);
  });

  test("ignores shell variables and syntax inside exec without E004", () => {
    const res = resolveSingle(
      [
        "exec-once = $HOME/bin/start.sh",
        'exec = sh -c "echo $1 $(date) ${XDG_RUNTIME_DIR:-/tmp}"',
        "bind = SUPER, P, exec, notify-send $HOME",
      ].join("\n"),
      { HOME: "/home/tester" },
    );

    expect(res.diagnostics).toEqual([]);
  });

  test("reports E004 for undefined Hyprland variables", () => {
    const res = resolveSingle("bind = $missingMod, Q, killactive", {});
    expect(res.diagnostics).toHaveLength(1);
    expect(res.diagnostics[0]?.ruleId).toBe("E004");
  });
});
