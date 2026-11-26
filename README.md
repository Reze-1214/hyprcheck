# hyprcheck (`hyprlint`)

Static analyzer and keybind inspector for modular Hyprland `.conf` configurations. Built with Bun and strict TypeScript with zero runtime dependencies.

- Detects broken or circular `source` chains, duplicate keybinds across files/submaps, unresolved variables, unused variables, unclosed submaps, and missing `exec` binaries.
- Resolves variables and `unbind` directives sequentially from top to bottom, matching Hyprland evaluation order.
- Exports active keybinds to terminal tables, JSON, or `KEYBINDS.md`.

## Install & Build

Requires [Bun](https://bun.sh) `>= 1.2`.

```bash
git clone https://github.com/Reze-1214/hyprcheck.git
cd hyprcheck
bun install
bun build src/index.ts --compile --outfile dist/hyprlint
install -Dm755 dist/hyprlint ~/.local/bin/hyprlint
```

Run typecheck and tests during development:

```bash
bun x tsc --noEmit
bun test
```

## Usage

### `check`

Validate `source` graphs, variables, bind collisions, `submap` balance, and `exec` executables.

```bash
hyprlint check
hyprlint check -c ~/.config/hypr/hyprland.conf --strict
hyprlint check --severity error --json
```

Example output (`examples/broken-hypr/hyprland.conf`):

```text
hyprlint v0.1.0  3 files · 7 binds · 2 vars · 17ms

ERROR [E003] duplicate-bind
  Conflict on SHIFT + SUPER + Q (submap: global, trigger: press)
  ├─ examples/broken-hypr/binds.conf:6  bind = $mainMod SHIFT, Q, killactive
  └─ examples/broken-hypr/binds.conf:7  bind = SUPER SHIFT, q, exec, wlogout

WARN  [W001] missing-binary
  Executable "rofi-wayland" not found in $PATH
  └─ examples/broken-hypr/binds.conf:3  bind = $mainMod, D, exec, rofi-wayland -show drun
```

Flags:

- `-c, --config <path>`: Entry config file (default: `~/.config/hypr/hyprland.conf`)
- `--strict`: Exit with code `1` when warnings are present
- `--severity <error|warn>`: Minimum diagnostic severity to output (default: `warn`)
- `--ignore <rules>`: Comma-separated rule IDs to suppress (e.g. `W001,W004`)
- `--json`: Machine-readable JSON output
- `--no-color`: Disable ANSI colors (also respects `NO_COLOR` and non-TTY stdout)

Exit codes:

- `0`: Clean (or warnings only when `--strict` is off)
- `1`: One or more errors (or warnings with `--strict`)
- `2`: Invalid CLI usage or missing entry config file

### `binds`

List and filter resolved keybinds after variable expansion and `unbind` evaluation.

```bash
hyprlint binds
hyprlint binds --submap resize
hyprlint binds --search terminal --json
```

### `tree`

Print the resolved `source` hierarchy.

```bash
hyprlint tree
hyprlint tree --json
```

### `export`

Export active keybinds to Markdown (`KEYBINDS.md`) or JSON.

```bash
hyprlint export --format md --out KEYBINDS.md
hyprlint export --format json --out keybinds.json
```

## Rules & Pragmas

| Code | Name | Severity | Description |
| :--- | :--- | :--- | :--- |
| `E001` | `missing-source` | error | Non-glob `source` target does not exist on disk |
| `E002` | `circular-source` | error | Active `source` chain forms a cycle |
| `E003` | `duplicate-bind` | error | Active binds collide on `(submap, trigger, mods, key)` |
| `E004` | `unresolved-var` | error | Undefined `$var` outside valid shell syntax in `exec` |
| `W001` | `missing-binary` | warn | Executable in `exec`, `exec-once`, or `bind(..., exec)` not found |
| `W002` | `unclosed-submap` | warn | Config ends in a submap other than `global` |
| `W003` | `empty-glob` | warn | Glob `source` pattern matched zero files |
| `W004` | `unused-var` | warn | Declared `$var` is never referenced |

Inline directives:

```hyprlang
# @section Applications
bindd = $mainMod, RETURN, Open terminal, exec, kitty

# Suppress a rule on the next non-empty line
# hyprlint-ignore-next-line E003
bind = SUPER, Q, killactive

# Suppress one or more rules on the same line (supports *)
bind = $mainMod, B, exec, custom-tool # hyprlint-ignore W001
```

## Integration Recipes

### `fzf` Keybind Picker

Pipe `hyprlint binds --json` into `jq` and `fzf` for a searchable keybind reference:

```bash
hyprlint binds --json | jq -r '
  .binds[] |
  "[\(.submap)] \(.displayCombo)\t\(.dispatcher) \(.params)\t\(.description // "")"
' | column -t -s $'\t' | fzf --prompt="hyprbinds> "
```

### Quickshell Keybind Overlay

Load resolved keybinds asynchronously in QML via `Quickshell.Io.Process`:

```qml
import QtQuick
import Quickshell
import Quickshell.Io

Scope {
  id: root
  property var keybinds: []

  Process {
    id: hyprlintProc
    command: ["hyprlint", "binds", "--json"]
    running: true

    stdout: StdioCollector {
      onStreamFinished: {
        try {
          const parsed = JSON.parse(this.text);
          root.keybinds = parsed.binds ?? [];
        } catch (err) {
          console.warn("hyprlint parse error:", err);
        }
      }
    }
  }
}
```
