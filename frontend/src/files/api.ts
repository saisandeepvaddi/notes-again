import { z } from "zod";
import {
  ApiError,
  deleteFetcher,
  getFetcher,
  getURL,
  postFetcher,
  putFetcher,
} from "@/utils/fetchers";

const OpenedSchema = z.object({
  path: z.string(),
  name: z.string(),
  content: z.string(),
  hash: z.string(),
  modified_ms: z.number(),
});
export type OpenedFile = z.infer<typeof OpenedSchema>;

const RecentSchema = z.array(z.object({ path: z.string(), at: z.string() }));

export const CONFIRM_PREFIX = "confirm:";

export function confirmPath(error: unknown): string | null {
  return error instanceof ApiError &&
    error.status === 409 &&
    error.message.startsWith(CONFIRM_PREFIX)
    ? error.message.slice(CONFIRM_PREFIX.length)
    : null;
}

export function saveProblem(error: unknown): "changed" | "missing" | null {
  if (!(error instanceof ApiError) || error.status !== 409) return null;
  if (error.message.startsWith("changed:")) return "changed";
  if (error.message.startsWith("missing:")) return "missing";
  return null;
}

export const openFileOnDisk = (path: string, confirmed: boolean) =>
  postFetcher("/desktop/files/open")(JSON.stringify({ path, confirmed })).then((value) =>
    OpenedSchema.parse(value),
  );

export const saveFileToDisk = (input: {
  path: string;
  content: string;
  expectedHash?: string;
  force?: boolean;
}) =>
  putFetcher("/desktop/files/save")(
    JSON.stringify({
      path: input.path,
      content: input.content,
      expected_hash: input.expectedHash ?? null,
      force: input.force ?? false,
    }),
  ).then((value) => z.object({ hash: z.string(), modified_ms: z.number() }).parse(value));

export const saveFileAs = (path: string, content: string) =>
  postFetcher("/desktop/files/save-as")(JSON.stringify({ path, content })).then((value) =>
    OpenedSchema.parse(value),
  );

export const recentFiles = () =>
  getFetcher("/desktop/files/recent")().then((value) => RecentSchema.parse(value));

export const clearRecentFiles = () => deleteFetcher("/desktop/files/recent")();

export const fileAssetUrl = (file: string, rel: string) =>
  `${getURL()}/desktop/files/asset?file=${encodeURIComponent(file)}&rel=${encodeURIComponent(rel)}`;

export const fileName = (path: string) => path.split(/[\\/]/).pop() || path;
