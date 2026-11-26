import { describe, expect, test } from "bun:test";
import { parseHyprConfig } from "../src/core/parser";

describe("parseHyprConfig", () => {
  test("parses bind variants, triggers, empty mods, and missing params", () => {
    const input = [
      "bind = , Print, exec, grim",
      "bind = SUPER, Q, killactive",
      "bindd = SUPER, D, Open launcher, exec, rofi -show drun",
      "bindel = , XF86AudioRaiseVolume, exec, wpctl set-volume @DEFAULT_AUDIO_SINK@ 5%+",
      "bindr = SUPER, SUPER_L, exec, pkill rofi",
      "bindm = SUPER, mouse:272, movewindow",
      "bindo = SUPER, L, exec, swaylock",
    ].join("\n");

    const parsed = parseHyprConfig(input, "/tmp/test.conf");
    expect(parsed.nodes).toHaveLength(7);

    expect(parsed.nodes[0]).toMatchObject({
      kind: "bind",
      flag: "bind",
      hasDescription: false,
      trigger: "press",
      rawMods: "",
      rawKey: "Print",
      dispatcher: "exec",
      params: "grim",
    });

    expect(parsed.nodes[1]).toMatchObject({
      kind: "bind",
      flag: "bind",
      trigger: "press",
      rawMods: "SUPER",
      rawKey: "Q",
      dispatcher: "killactive",
      params: "",
    });

    expect(parsed.nodes[2]).toMatchObject({
      kind: "bind",
      flag: "bindd",
      hasDescription: true,
      trigger: "press",
      description: "Open launcher",
      dispatcher: "exec",
      params: "rofi -show drun",
    });

    expect(parsed.nodes[3]).toMatchObject({
      kind: "bind",
      flag: "bindel",
      trigger: "press",
    });
    expect(parsed.nodes[4]).toMatchObject({
      kind: "bind",
      flag: "bindr",
      trigger: "release",
    });
    expect(parsed.nodes[5]).toMatchObject({
      kind: "bind",
      flag: "bindm",
      trigger: "mouse",
    });
    expect(parsed.nodes[6]).toMatchObject({
      kind: "bind",
      flag: "bindo",
      trigger: "long-press",
    });
  });

  test("parses var, source, submap, unbind, exec, and exec-once", () => {
    const input = [
      "$mainMod = SUPER",
      "source = ./extra.conf",
      "exec-once = waybar",
      "exec = notify-send 'reloaded'",
      "submap = resize",
      "unbind = $mainMod, Q",
      "submap = reset",
    ].join("\n");

    const parsed = parseHyprConfig(input, "/tmp/test.conf");
    expect(parsed.nodes.map((n) => n.kind)).toEqual([
      "var",
      "source",
      "exec",
      "exec",
      "submap",
      "unbind",
      "submap",
    ]);

    expect(parsed.nodes[0]).toMatchObject({
      kind: "var",
      name: "mainMod",
      value: "SUPER",
    });
    expect(parsed.nodes[2]).toMatchObject({
      kind: "exec",
      once: true,
      command: "waybar",
    });
    expect(parsed.nodes[3]).toMatchObject({
      kind: "exec",
      once: false,
      command: "notify-send 'reloaded'",
    });
    expect(parsed.nodes[5]).toMatchObject({
      kind: "unbind",
      rawMods: "$mainMod",
      rawKey: "Q",
    });
  });

  test("uses inline comment fallback description and prevents pragma/section leakage", () => {
    const input = [
      "# @section Apps",
      "bind = SUPER, RETURN, exec, kitty # Launch terminal",
      "bind = SUPER, B, exec, missing-bin # hyprlint-ignore W001",
      "# hyprlint-ignore-next-line E003",
      "",
      "bindd = SUPER, D, , exec, wofi # Fallback from comment",
    ].join("\n");

    const parsed = parseHyprConfig(input, "/tmp/test.conf");
    expect(parsed.nodes).toHaveLength(3);

    expect(parsed.nodes[0]).toMatchObject({
      kind: "bind",
      description: "Launch terminal",
    });
    expect(parsed.nodes[1]).toMatchObject({
      kind: "bind",
      description: null,
    });
    expect(parsed.nodes[2]).toMatchObject({
      kind: "bind",
      description: "Fallback from comment",
    });

    expect(parsed.sectionsByLine.get(2)).toBe("Apps");
    expect(parsed.sectionsByLine.get(6)).toBe("Apps");
    expect(parsed.suppressionsByLine.get(3)?.has("W001")).toBe(true);
    expect(parsed.suppressionsByLine.get(6)?.has("E003")).toBe(true);
  });

  test("handles quoted source paths and empty submap reset", () => {
    const input = [
      'source = "./binds.conf"',
      "submap = resize",
      "submap =",
    ].join("\n");

    const parsed = parseHyprConfig(input, "/tmp/test.conf");
    expect(parsed.nodes[0]).toMatchObject({
      kind: "source",
      pattern: "./binds.conf",
    });
    expect(parsed.nodes[1]).toMatchObject({ kind: "submap", name: "resize" });
    expect(parsed.nodes[2]).toMatchObject({ kind: "submap", name: "reset" });
  });
});
