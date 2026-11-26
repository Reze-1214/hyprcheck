import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";

export interface PathResolutionOptions {
  homeDir?: string;
  env?: Record<string, string | undefined>;
}

const HOME_VAR_PATTERN = /\$\{HOME\}|\$HOME(?![A-Za-z0-9_])/g;
const XDG_CONFIG_VAR_PATTERN = /\$\{XDG_CONFIG_HOME\}|\$XDG_CONFIG_HOME(?![A-Za-z0-9_])/g;
const GLOB_MAGIC_PATTERN = /[*?[]/;

export function expandEnvAndTilde(
  rawPath: string,
  options?: PathResolutionOptions,
): string {
  const homeDir = options?.homeDir ?? os.homedir();
  const env = options?.env ?? process.env;

  let expanded = rawPath.trim();

  if (expanded === "~") {
    expanded = homeDir;
  } else if (expanded.startsWith("~/")) {
    expanded = path.join(homeDir, expanded.slice(2));
  }

  const resolvedHome = env["HOME"] && env["HOME"].length > 0 ? env["HOME"] : homeDir;
  const resolvedXdgConfig =
    env["XDG_CONFIG_HOME"] && env["XDG_CONFIG_HOME"].length > 0
      ? env["XDG_CONFIG_HOME"]
      : path.join(resolvedHome, ".config");

  expanded = expanded.replace(HOME_VAR_PATTERN, resolvedHome);
  expanded = expanded.replace(XDG_CONFIG_VAR_PATTERN, resolvedXdgConfig);

  return expanded;
}

export function resolveSourcePath(
  pattern: string,
  currentFile: string,
  options?: PathResolutionOptions,
): string {
  const expanded = expandEnvAndTilde(pattern, options);
  if (path.isAbsolute(expanded)) {
    return path.resolve(expanded);
  }
  return path.resolve(path.dirname(currentFile), expanded);
}

export function hasGlobMagic(targetPath: string): boolean {
  return GLOB_MAGIC_PATTERN.test(targetPath);
}

export function shortenHome(filePath: string, homeDir?: string): string {
  const home = homeDir ?? os.homedir();
  if (filePath === home) {
    return "~";
  }
  const prefix = home.endsWith(path.sep) ? home : `${home}${path.sep}`;
  if (filePath.startsWith(prefix)) {
    return `~/${filePath.slice(prefix.length)}`;
  }
  return filePath;
}

export function safeRealpath(filePath: string): string | null {
  try {
    return fs.realpathSync(filePath);
  } catch {
    return null;
  }
}
