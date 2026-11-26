export interface ColorOptions {
  noColor?: boolean;
  isTTY?: boolean;
  env?: Record<string, string | undefined>;
}

export interface Painter {
  readonly enabled: boolean;
  red(text: string): string;
  yellow(text: string): string;
  green(text: string): string;
  cyan(text: string): string;
  dim(text: string): string;
  bold(text: string): string;
}

const ANSI_CODES = {
  red: "\x1b[31m",
  yellow: "\x1b[33m",
  green: "\x1b[32m",
  cyan: "\x1b[36m",
  dim: "\x1b[2m",
  bold: "\x1b[1m",
  reset: "\x1b[0m",
} as const;

export function shouldUseColor(options?: ColorOptions): boolean {
  if (options?.noColor === true) {
    return false;
  }

  const env = options?.env ?? process.env;
  const noColorEnv = env["NO_COLOR"];
  if (noColorEnv !== undefined && noColorEnv !== "") {
    return false;
  }

  const isTTY = options?.isTTY ?? Boolean(process.stdout.isTTY);
  return isTTY;
}

function wrap(enabled: boolean, code: string, text: string): string {
  if (!enabled || text.length === 0) {
    return text;
  }
  return `${code}${text}${ANSI_CODES.reset}`;
}

export function createPainter(enabled: boolean): Painter {
  return {
    enabled,
    red: (text: string) => wrap(enabled, ANSI_CODES.red, text),
    yellow: (text: string) => wrap(enabled, ANSI_CODES.yellow, text),
    green: (text: string) => wrap(enabled, ANSI_CODES.green, text),
    cyan: (text: string) => wrap(enabled, ANSI_CODES.cyan, text),
    dim: (text: string) => wrap(enabled, ANSI_CODES.dim, text),
    bold: (text: string) => wrap(enabled, ANSI_CODES.bold, text),
  };
}
