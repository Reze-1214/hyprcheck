export interface SourceLocation {
  file: string;      // Canonical absolute path
  line: number;      // 1-indexed
  raw: string;       // Original untrimmed line from file
}

export type BindTrigger = "press" | "release" | "long-press" | "mouse";

export interface SourceNode {
  kind: "source";
  pattern: string;
  loc: SourceLocation;
}

export interface VarNode {
  kind: "var";
  name: string;      // Without leading '$', e.g. "mainMod"
  value: string;
  loc: SourceLocation;
}

export interface SubmapNode {
  kind: "submap";
  name: string;      // "reset" returns to "global"
  loc: SourceLocation;
}

export interface BindNode {
  kind: "bind";
  flag: string;             // e.g. "bind", "bindd", "bindel", "bindr"
  hasDescription: boolean;  // true if flag suffix contains 'd'
  trigger: BindTrigger;
  rawMods: string;
  rawKey: string;
  description: string | null; // From bindd field OR trailing inline comment
  dispatcher: string;
  params: string;
  loc: SourceLocation;
}

export interface UnbindNode {
  kind: "unbind";
  rawMods: string;
  rawKey: string;
  loc: SourceLocation;
}

export interface ExecNode {
  kind: "exec";
  once: boolean;     // true for exec-once, false for exec
  command: string;
  loc: SourceLocation;
}

export interface PragmaDirective {
  scope: "line" | "next-line";
  rules: string[];   // e.g. ["W001"] or ["*"]
  line: number;
}

export type AstNode =
  | SourceNode
  | VarNode
  | SubmapNode
  | BindNode
  | UnbindNode
  | ExecNode;

export interface ResolvedBind {
  submap: string;           // "global" by default
  flag: string;
  trigger: BindTrigger;
  mods: string[];           // Canonical, sorted, deduplicated: ["SHIFT", "SUPER"]
  key: string;              // Canonical key: "Q", "RETURN", "mouse:272"
  comboKey: string;         // Unique collision key: "global|press|SHIFT+SUPER|Q"
  displayCombo: string;     // Human display: "SHIFT + SUPER + Q"
  dispatcher: string;
  params: string;           // Variables already substituted
  description: string | null;
  section: string | null;   // Optional from `# @section <Name>`
  loc: SourceLocation;
}

export interface SourceTreeNode {
  file: string;
  children: SourceTreeNode[];
}
