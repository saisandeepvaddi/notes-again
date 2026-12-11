import { postFetcher } from "@/utils/fetchers";
import { diagnosticEntries, offlineReport } from "./log";

function appLabel() {
  const agent = navigator.userAgent;
  const system = /iPhone|iPad/.test(agent)
    ? "iOS"
    : /Android/.test(agent)
      ? "Android"
      : /Mac/.test(agent)
        ? "macOS"
        : /Windows/.test(agent)
          ? "Windows"
          : "Linux";
  const browser = /Firefox/.test(agent)
    ? "Firefox"
    : /Edg\//.test(agent)
      ? "Edge"
      : /Chrome/.test(agent)
        ? "Chrome"
        : "WebKit";
  return `web, ${browser} on ${system}`;
}

async function buildReport(): Promise<string> {
  const app = appLabel();
  try {
    const entries = diagnosticEntries().map(({ at, level, message }) => ({ at, level, message }));
    const data: unknown = await postFetcher("/diagnostics")(JSON.stringify({ app, entries }));
    return (data as { report: string }).report;
  } catch {
    return offlineReport(app);
  }
}

export async function copyDiagnostics() {
  const text = buildReport();
  if (typeof ClipboardItem !== "undefined" && navigator.clipboard?.write) {
    const blob = text.then((value) => new Blob([value], { type: "text/plain" }));
    await navigator.clipboard.write([new ClipboardItem({ "text/plain": blob })]);
    return;
  }
  await navigator.clipboard.writeText(await text);
}
