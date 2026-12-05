import { browser, type Browser } from "wxt/browser";
import { defineBackground } from "wxt/utils/define-background";
import { createCaptureApi } from "../lib/api";
import { CaptureError, serializeError } from "../lib/api/types";
import { fetchAllMedia, usedMedia, withoutMedia } from "../lib/capture/media";
import type { OpenDialogMessage, PendingWindowContext } from "../lib/capture/types";
import { captureKey, previousCapture, rememberCapture } from "../lib/capture/history";
import {
  type BackgroundRequest,
  type BackgroundResponse,
  type LookupsResult,
  type SaveResult,
} from "../lib/messaging";
import { DESKTOP_APP_URL, loadSettings, saveSettings } from "../lib/settings";
import { cleanUrl, hostPermissionPattern, noteUrl, normalizeBaseUrl, usesDesktopApp } from "../lib/url";

const MENU_PAGE = "nl-save-page";
const MENU_SELECTION = "nl-save-selection";

async function getApi() {
  const settings = await loadSettings();
  let baseUrl: string;
  try {
    baseUrl = normalizeBaseUrl(settings.serverUrl);
  } catch {
    throw new CaptureError("config", "Set the server URL in the extension options.");
  }
  if (baseUrl === DESKTOP_APP_URL && !settings.apiToken.trim()) {
    throw new CaptureError(
      "config",
      "Connect the extension first: open the options and paste the link from the desktop app.",
    );
  }
  if (!(await browser.permissions.contains({ origins: [hostPermissionPattern(baseUrl)] }))) {
    throw new CaptureError(
      "config",
      `The extension doesn't have access to ${baseUrl} yet. Open the options and save the server URL to grant it.`,
    );
  }
  return { api: createCaptureApi({ baseUrl, token: settings.apiToken.trim() }), settings, baseUrl };
}

async function handle(request: BackgroundRequest): Promise<unknown> {
  switch (request.type) {
    case "previous-capture": {
      const settings = await loadSettings();
      return previousCapture(
        await captureKey(
          normalizeBaseUrl(settings.serverUrl),
          settings.apiToken.trim(),
          request.sourceUrl,
        ),
      );
    }
    case "lookups": {
      const { api, settings } = await getApi();
      const [lookups, images] = await Promise.all([api.lookups(), api.imageSettings()]);
      return {
        ...lookups,
        imageMode: images.mode,
        lastProject: settings.lastProject,
        lastNoteOnly: settings.lastNoteOnly,
        capture: settings.capture,
        imageAccess: await browser.permissions.contains({ origins: ["https://*/*", "http://*/*"] }),
      } satisfies LookupsResult;
    }
    case "save": {
      const { api, settings, baseUrl } = await getApi();
      const used = usedMedia(request.draft.content, request.draft.media ?? []);
      const images = used.length ? await api.imageSettings() : null;
      const wanted =
        images?.mode === "links" ? used.filter((item) => item.src.startsWith("data:")) : used;
      const fetched =
        images && wanted.length
          ? await fetchAllMedia(wanted.slice(0, images.maxCount), fetch, 4, images.maxBytes)
          : new Map();
      const content = used.length
        ? withoutMedia(request.draft.content, used, new Set(fetched.keys()))
        : request.draft.content;
      const saved = await api.saveNote({ ...request.draft, content, media: undefined });
      let mediaSaved = 0;
      for (const entry of fetched.values()) {
        const ok = await api.attach(saved.id, {
          uid: entry.item.uid,
          name: entry.name,
          blob: entry.blob,
        });
        if (ok) mediaSaved += 1;
      }
      await Promise.allSettled([
        saveSettings({
          lastProject: request.draft.project ?? "",
          lastNoteOnly: request.draft.noteOnly ?? false,
        }),
        captureKey(baseUrl, settings.apiToken.trim(), request.draft.sourceUrl).then(
          rememberCapture,
        ),
      ]);
      return {
        ...saved,
        openUrl: noteUrl(
          settings.appUrl,
          baseUrl,
          saved.id,
          (await usesDesktopApp(settings.connectionMode, baseUrl)) ? saved.uid : undefined,
        ),
        mediaSaved,
        mediaFailed: wanted.length - mediaSaved,
      } satisfies SaveResult;
    }
    case "open-options":
      await browser.runtime.openOptionsPage();
      return null;
  }
}

async function openFallbackWindow(context: PendingWindowContext) {
  const id = crypto.randomUUID();
  await browser.storage.session.set({ [`pending:${id}`]: context });
  await browser.windows.create({
    url: browser.runtime.getURL(`/capture-window.html?id=${id}`),
    type: "popup",
    width: 480,
    height: 720,
  });
}

async function openCapture(
  tab: Browser.tabs.Tab | undefined,
  mode: "page" | "selection",
  selectionText?: string,
) {
  if (!tab) {
    [tab] = await browser.tabs.query({ active: true, currentWindow: true });
  }
  if (tab?.id !== undefined) {
    try {
      await browser.scripting.executeScript({ target: { tabId: tab.id }, files: ["/capture.js"] });
      const reply = (await browser.tabs.sendMessage(tab.id, {
        type: "open-dialog",
        mode,
        selectionText,
        tabTitle: tab.title,
      } satisfies OpenDialogMessage)) as { ok?: boolean } | undefined;
      if (!reply?.ok) throw new Error("The page could not show the dialog.");
      return;
    } catch (err) {
      console.debug("[notes-again] in-page dialog unavailable, using a window instead:", err);
    }
  }
  await openFallbackWindow({
    mode: mode === "selection" && selectionText ? "selection" : "page",
    url: cleanUrl(tab?.url ?? ""),
    title: tab?.title ?? "",
    selection: selectionText,
  });
}

function createMenus() {
  void browser.contextMenus.removeAll().then(() => {
    browser.contextMenus.create({
      id: MENU_SELECTION,
      title: "Save selection to Notes Again",
      contexts: ["selection"],
    });
    browser.contextMenus.create({
      id: MENU_PAGE,
      title: "Save this page to Notes Again",
      contexts: ["page"],
    });
  });
}

export default defineBackground(() => {
  browser.runtime.onInstalled.addListener(createMenus);

  browser.action.onClicked.addListener((tab) => void openCapture(tab, "page"));

  browser.contextMenus.onClicked.addListener((info, tab) => {
    const mode = info.menuItemId === MENU_SELECTION ? "selection" : "page";
    void openCapture(tab, mode, info.selectionText);
  });

  browser.commands.onCommand.addListener((command, tab) => {
    if (command === "save-page") {
      void openCapture(tab, "page");
    } else if (command === "save-selection") {
      void openCapture(tab, "selection");
    }
  });

  browser.runtime.onMessage.addListener((message: BackgroundRequest, _sender, sendResponse) => {
    handle(message).then(
      (data) => sendResponse({ ok: true, data } satisfies BackgroundResponse<unknown>),
      (err: unknown) =>
        sendResponse({ ok: false, error: serializeError(err) } satisfies BackgroundResponse<never>),
    );
    return true;
  });
});
