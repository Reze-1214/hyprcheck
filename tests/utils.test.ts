import { describe, expect, test } from "bun:test";
import { createPainter, shouldUseColor } from "../src/utils/ansi";
import {
  expandEnvAndTilde,
  hasGlobMagic,
  resolveSourcePath,
  shortenHome,
} from "../src/utils/path";
import {
  parseCommentDirectives,
  splitBounded,
  stripHyprComment,
} from "../src/utils/string";

describe("stripHyprComment", () => {
  test("strips single # comment and preserves ## as literal #", () => {
    const res = stripHyprComment("  col.active_border = rgba(##ff0000ee) # red border ");
    expect(res.code).toBe("col.active_border = rgba(#ff0000ee)");
    expect(res.inlineComment).toBe("red border");
  });

  test("handles multiple ## sequences before a comment", () => {
    const res = stripHyprComment("exec = notify-send '##1' '##2' # note");
    expect(res.code).toBe("exec = notify-send '#1' '#2'");
    expect(res.inlineComment).toBe("note");
  });

  test("handles full-line comments and trailing empty #", () => {
    expect(stripHyprComment("# just a comment")).toEqual({
      code: "",
      inlineComment: "just a comment",
    });
    expect(stripHyprComment("bind = SUPER, Q, killactive #   ")).toEqual({
      code: "bind = SUPER, Q, killactive",
      inlineComment: null,
    });
  });
});

describe("splitBounded", () => {
  test("splits bind into at most 4 parts, keeping commas in params", () => {
    const parts = splitBounded(
      'SUPER, P, exec, notify-send "Info" "Satu, dua, tiga"',
      4,
    );
    expect(parts).toEqual([
      "SUPER",
      "P",
      "exec",
      'notify-send "Info" "Satu, dua, tiga"',
    ]);
  });

  test("splits bindd into at most 5 parts, keeping commas in params", () => {
    const parts = splitBounded(
      "SUPER, D, Launch menu, exec, rofi -show drun -theme a,b",
      5,
    );
    expect(parts).toEqual([
      "SUPER",
      "D",
      "Launch menu",
      "exec",
      "rofi -show drun -theme a,b",
    ]);
  });

  test("preserves empty mods and optional missing params", () => {
    expect(splitBounded(", Print, exec, grim", 4)).toEqual([
      "",
      "Print",
      "exec",
      "grim",
    ]);
    expect(splitBounded("SUPER, Q, killactive", 4)).toEqual([
      "SUPER",
      "Q",
      "killactive",
    ]);
  });
});

describe("parseCommentDirectives", () => {
  test("parses same-line hyprlint-ignore pragma", () => {
    const res = parseCommentDirectives("hyprlint-ignore W001,E003", 12);
    expect(res.isDirective).toBe(true);
    expect(res.section).toBeNull();
    expect(res.pragma).toEqual({
      scope: "line",
      rules: ["W001", "E003"],
      line: 12,
    });
  });

  test("parses next-line hyprlint-ignore-next-line pragma and wildcard", () => {
    expect(parseCommentDirectives("hyprlint-ignore-next-line e003", 5)).toEqual({
      pragma: { scope: "next-line", rules: ["E003"], line: 5 },
      section: null,
      isDirective: true,
    });
    expect(parseCommentDirectives("hyprlint-ignore *", 8)).toEqual({
      pragma: { scope: "line", rules: ["*"], line: 8 },
      section: null,
      isDirective: true,
    });
  });

  test("parses @section directive and leaves ordinary comments unmarked", () => {
    expect(parseCommentDirectives("@section Navigation", 3)).toEqual({
      pragma: null,
      section: "Navigation",
      isDirective: true,
    });
    expect(parseCommentDirectives("Open terminal", 4)).toEqual({
      pragma: null,
      section: null,
      isDirective: false,
    });
  });
});

describe("path utils", () => {
  test("expands tilde, $HOME, and $XDG_CONFIG_HOME", () => {
    const opts = {
      homeDir: "/home/tester",
      env: { HOME: "/home/tester", XDG_CONFIG_HOME: "/home/tester/.xdg" },
    };
    expect(expandEnvAndTilde("~/.config/hypr/binds.conf", opts)).toBe(
      "/home/tester/.config/hypr/binds.conf",
    );
    expect(expandEnvAndTilde("$HOME/scripts/run.sh", opts)).toBe(
      "/home/tester/scripts/run.sh",
    );
    expect(expandEnvAndTilde("$XDG_CONFIG_HOME/hypr/env.conf", opts)).toBe(
      "/home/tester/.xdg/hypr/env.conf",
    );
  });

  test("resolves relative paths against current file directory", () => {
    const resolved = resolveSourcePath(
      "../shared/vars.conf",
      "/home/tester/.config/hypr/conf.d/binds.conf",
      { homeDir: "/home/tester", env: {} },
    );
    expect(resolved).toBe("/home/tester/.config/hypr/shared/vars.conf");
  });

  test("detects glob magic and shortens home paths", () => {
    expect(hasGlobMagic("/home/tester/.config/hypr/conf.d/*.conf")).toBe(true);
    expect(hasGlobMagic("/home/tester/.config/hypr/binds.conf")).toBe(false);
    expect(shortenHome("/home/tester/.config/hypr/hyprland.conf", "/home/tester")).toBe(
      "~/.config/hypr/hyprland.conf",
    );
    expect(shortenHome("/etc/hypr/hyprland.conf", "/home/tester")).toBe(
      "/etc/hypr/hyprland.conf",
    );
  });
});

describe("ansi utils", () => {
  test("respects NO_COLOR, --no-color, and non-TTY", () => {
    expect(shouldUseColor({ isTTY: true, env: {} })).toBe(true);
    expect(shouldUseColor({ isTTY: false, env: {} })).toBe(false);
    expect(shouldUseColor({ isTTY: true, noColor: true, env: {} })).toBe(false);
    expect(shouldUseColor({ isTTY: true, env: { NO_COLOR: "1" } })).toBe(false);
  });

  test("createPainter wraps text only when enabled", () => {
    const plain = createPainter(false);
    expect(plain.red("ERROR")).toBe("ERROR");

    const colored = createPainter(true);
    expect(colored.red("ERROR")).toBe("\x1b[31mERROR\x1b[0m");
  });
});
