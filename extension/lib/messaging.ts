import { browser } from "wxt/browser";
import type { CaptureDefaults } from "./settings";
import { deserializeError, type Lookups, type NoteDraft, type SerializedError } from "./api/types";

export type BackgroundRequest =
  | { type: "lookups" }
  | { type: "save"; draft: NoteDraft }
  | { type: "previous-capture"; sourceUrl: string }
  | { type: "open-options" };

export interface LookupsResult extends Lookups {
  imageAccess?: boolean;
  imageMode?: "offline" | "links";
  lastProject: string;
  lastNoteOnly: boolean;
  capture: CaptureDefaults;
}

export interface SaveResult {
  id: number;
  name: string;
  openUrl: string;
  mediaSaved: number;
  mediaFailed: number;
}

export type BackgroundResponse<T> = { ok: true; data: T } | { ok: false; error: SerializedError };

export async function callBackground<T>(request: BackgroundRequest): Promise<T> {
  const response = (await browser.runtime.sendMessage(request)) as
    | BackgroundResponse<T>
    | undefined;
  if (!response) {
    throw deserializeError({
      kind: "http",
      message: "The extension background didn't respond. Try again.",
    });
  }
  if (!response.ok) {
    throw deserializeError(response.error);
  }
  return response.data;
}
