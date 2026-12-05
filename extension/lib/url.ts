const TRACKING_PARAMS = /^(utm_[a-z]+|fbclid|gclid|dclid|msclkid|mc_eid|igshid|_hsenc|_hsmi)$/i;

export function cleanUrl(raw: string): string {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return raw.trim();
  }
  const tracking: string[] = [];
  url.searchParams.forEach((_value, key) => {
    if (TRACKING_PARAMS.test(key)) tracking.push(key);
  });
  tracking.forEach((key) => url.searchParams.delete(key));
  return url.toString();
}

export function isPrivateHost(hostname: string): boolean {
  const host = hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host === "::1") {
    return true;
  }
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (!m) {
    return false;
  }
  const [a, b] = [Number(m[1]), Number(m[2])];
  return a === 127 || a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
}

export function normalizeBaseUrl(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) {
    throw new Error("Enter a URL.");
  }
  const hasScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed);
  const parse = (value: string) => {
    try {
      return new URL(value);
    } catch {
      throw new Error(`"${input}" is not a valid URL.`);
    }
  };
  let url = parse(hasScheme ? trimmed : `https://${trimmed}`);
  if (!hasScheme && isPrivateHost(url.hostname)) {
    url = parse(`http://${trimmed}`);
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("Only http:// and https:// URLs are supported.");
  }
  if (url.protocol === "http:" && !isPrivateHost(url.hostname)) {
    throw new Error(`Use https:// for ${url.hostname}. Your API token would otherwise be sent unencrypted.`);
  }
  return url.origin;
}

export function hostPermissionPattern(baseUrl: string): string {
  const url = new URL(baseUrl);
  return `${url.protocol}//${url.hostname}/*`;
}

export function noteUrl(
  appUrl: string,
  serverUrl: string,
  noteId: number,
  desktopUid?: string,
): string {
  if (desktopUid) return `notesagain://note/${desktopUid}`;
  const base = appUrl.trim() || serverUrl;
  return `${base.replace(/\/+$/, "")}/notes/${noteId}`;
}

export async function usesDesktopApp(
  mode: "desktop" | "server" | undefined,
  baseUrl: string,
): Promise<boolean> {
  const url = new URL(baseUrl);
  if (url.hostname !== "127.0.0.1" && url.hostname !== "localhost") return false;
  try {
    const status = (await (await fetch(`${baseUrl}/api/auth/status`)).json()) as { mode?: string };
    if (status.mode) return status.mode === "desktop";
  } catch {}
  return mode === "desktop" || url.port === "47821";
}
