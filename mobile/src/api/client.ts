import { recordRequestFailure } from "@web/diagnostics/log";
import { fetch } from "expo/fetch";
import type { z } from "zod";
import { currentConnection, saveConnection } from "./connection-store";

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

type UnauthorizedListener = () => void;
let onUnauthorized: UnauthorizedListener | null = null;

export function setUnauthorizedListener(listener: UnauthorizedListener | null) {
  onUnauthorized = listener;
}

export function normalizeServerUrl(input: string): string {
  const trimmed = input
    .trim()
    .replace(/\/+$/, "")
    .replace(/\/api$/, "");
  return /^[a-z][a-z\d+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
}

async function errorDetail(response: Response): Promise<string | null> {
  const body: unknown = await response.json().catch(() => null);
  return typeof body === "object" &&
    body !== null &&
    "detail" in body &&
    typeof body.detail === "string"
    ? body.detail
    : null;
}

interface RequestOptions {
  method?: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  body?: unknown;
  serverUrl?: string;
  token?: string | null;
  signal?: AbortSignal;
  raw?: boolean;
}

async function send(
  serverUrl: string,
  path: string,
  options: RequestOptions,
  headers: Record<string, string>,
): Promise<Response> {
  try {
    return (await fetch(`${serverUrl}/api${path}`, {
      method: options.method ?? "GET",
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      credentials: "omit",
      signal: options.signal,
    })) as unknown as Response;
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") throw error;
    recordRequestFailure(options.method ?? "GET", path, "network");
    throw new ApiError("Couldn't reach the server. Check your connection.", 0);
  }
}

export async function request(path: string, options: RequestOptions = {}): Promise<unknown> {
  const connection = currentConnection();
  const serverUrl = options.serverUrl ?? connection?.serverUrl;
  if (!serverUrl) throw new ApiError("Not connected to a server", 0);
  const token = options.token !== undefined ? options.token : connection?.token;

  const headers: Record<string, string> = {
    Accept: options.raw ? "text/plain, text/markdown, */*" : "application/json",
  };
  if (options.body !== undefined) headers["Content-Type"] = "application/json";
  if (token) headers.Authorization = `Bearer ${token}`;

  let response: Response;
  try {
    response = await send(serverUrl, path, options, headers);
  } catch (error) {
    const fallback = options.serverUrl === undefined ? connection?.fallbackUrl : null;
    if (!connection || !fallback || !(error instanceof ApiError)) throw error;
    response = await send(fallback, path, options, headers);
    await saveConnection({ ...connection, serverUrl: fallback, fallbackUrl: connection.serverUrl });
  }

  if (response.status === 401 && options.serverUrl === undefined) onUnauthorized?.();
  if (!response.ok) {
    if (response.status !== 401) {
      recordRequestFailure(options.method ?? "GET", path, response.status);
    }
    throw new ApiError(
      (await errorDetail(response)) ?? `Request failed (${response.status})`,
      response.status,
    );
  }
  if (response.status === 204) return null;
  if (options.raw) return await response.text();
  try {
    return await response.json();
  } catch {
    throw new ApiError("The server sent something that isn't Notes Again data.", response.status);
  }
}

export async function streamRequest(path: string, body: unknown, signal: AbortSignal): Promise<Response> {
  const connection = currentConnection();
  if (!connection) throw new ApiError("Not connected to a server", 0);
  const headers: Record<string, string> = { Accept: "text/event-stream", "Content-Type": "application/json" };
  if (connection.token) headers.Authorization = `Bearer ${connection.token}`;
  const response = await send(connection.serverUrl, path, { method: "POST", body, signal }, headers);
  if (response.status === 401) onUnauthorized?.();
  return response;
}

export async function api<T extends z.ZodType>(
  schema: T,
  path: string,
  options?: RequestOptions,
): Promise<z.infer<T>> {
  const data = await request(path, options);
  const parsed = schema.safeParse(data);
  if (!parsed.success) {
    throw new ApiError("The server sent data this app doesn't understand.", 0);
  }
  return parsed.data;
}

function authHeaders(extra: Record<string, string> = {}) {
  const connection = currentConnection();
  if (!connection) throw new ApiError("Not connected to a server", 0);
  const headers = { ...extra };
  if (connection.token) headers.Authorization = `Bearer ${connection.token}`;
  return { connection, headers };
}

export async function fetchFile(path: string): Promise<Response> {
  const { connection, headers } = authHeaders();
  let response: Response;
  try {
    response = (await fetch(`${connection.serverUrl}/api${path}`, {
      headers,
      credentials: "omit",
    })) as unknown as Response;
  } catch {
    throw new ApiError("Couldn't reach the server. Check your connection.", 0);
  }
  if (response.status === 401) onUnauthorized?.();
  if (!response.ok) throw new ApiError("Attachment unavailable.", response.status);
  return response;
}

export async function uploadFile(path: string, body: Blob, name: string): Promise<unknown> {
  const { connection, headers } = authHeaders({
    Accept: "application/json",
    "Content-Type": "application/octet-stream",
    "X-File-Name": encodeURIComponent(name),
  });
  let response: Response;
  try {
    response = (await fetch(`${connection.serverUrl}/api${path}`, {
      method: "POST",
      headers,
      body,
      credentials: "omit",
      signal: AbortSignal.timeout(120_000),
    })) as unknown as Response;
  } catch {
    throw new ApiError("Couldn't reach the server. Check your connection.", 0);
  }
  if (response.status === 401) onUnauthorized?.();
  if (!response.ok) {
    throw new ApiError(
      (await errorDetail(response)) ?? `Request failed (${response.status})`,
      response.status,
    );
  }
  return response.json();
}
