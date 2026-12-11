export interface DiagnosticEntry {
  at: string;
  level: string;
  message: string;
  safe: string;
}

const CAPACITY = 50;
const entries: DiagnosticEntry[] = [];

function push(level: string, message: string, safe: string) {
  entries.push({ at: new Date().toISOString().slice(0, 19), level, message, safe });
  if (entries.length > CAPACITY) entries.shift();
}

export function recordError(source: string, error: unknown) {
  const name = error instanceof Error ? error.name : typeof error;
  const message = error instanceof Error ? error.message : String(error);
  if (name === "AbortError" || message.startsWith("ResizeObserver loop")) return;
  push("error", `${source}: ${name}: ${message.slice(0, 500)}`, `${source}: ${name}`);
}

export function recordRequestFailure(method: string, path: string, outcome: number | "network") {
  const clean = path.split("?")[0].replace(/\/[0-9a-f]{24,}/gi, "/:id");
  const line = `${method} ${clean} -> ${outcome}`;
  push("request", line, line);
}

export const diagnosticEntries = (): DiagnosticEntry[] => [...entries];

export const clearDiagnostics = () => {
  entries.length = 0;
};

export function offlineReport(app: string): string {
  return [
    "Notes Again diagnostics (the server could not be reached)",
    `App ${app}`,
    "",
    `App errors (${entries.length})`,
    ...entries.map((entry) => `${entry.at} ${entry.level} ${entry.safe}`),
  ].join("\n");
}
