import { FileTextIcon, FolderOpenIcon } from "@phosphor-icons/react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { useCallback, useEffect, useMemo } from "react";
import { usePageCommands, type PaletteCommand } from "@/command-palette/PaletteContext";
import { workspace } from "@/workspace/store";
import { fileName, openFileOnDisk, recentFiles } from "./api";
import { handleOpenRequest, type Router } from "./openRequests";

const MARKDOWN_FILTER = [{ name: "Markdown and text", extensions: ["md", "markdown", "txt"] }];

function Handler() {
  const navigate = useNavigate();
  const router: Router = useMemo(
    () => ({
      note: (noteId) => void navigate({ to: "/notes/$noteId", params: { noteId: String(noteId) } }),
      file: (path) => void navigate({ to: "/file", search: { path } }),
      newNote: () => void navigate({ to: "/notes/new" }),
      search: (q) => void navigate({ to: "/notes", search: { q: q || undefined } }),
    }),
    [navigate],
  );
  const handle = useCallback((raw: string) => void handleOpenRequest(raw, router), [router]);

  useEffect(() => {
    let off: (() => void) | undefined;
    let active = true;
    void (async () => {
      const { listen } = await import("@tauri-apps/api/event");
      const stop = await listen<string>("open-request", (event) => handle(event.payload));
      if (!active) {
        stop();
        return;
      }
      off = stop;
      const pending = await invoke<string[]>("take_open_requests").catch(() => []);
      pending.forEach(handle);
    })();
    return () => {
      active = false;
      off?.();
    };
  }, [handle]);

  const chooseFile = useCallback(async () => {
    const picked = await invoke<string | null>("plugin:dialog|open", {
      options: { multiple: false, directory: false, filters: MARKDOWN_FILTER, title: "Open file" },
    }).catch(() => null);
    if (!picked) return;
    try {
      await openFileOnDisk(picked, true);
      workspace.openFile(picked, "tab");
      router.file(picked);
    } catch (error) {
      void handleOpenRequest(picked, router);
      void error;
    }
  }, [router]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (
        (event.metaKey || event.ctrlKey) &&
        !event.shiftKey &&
        !event.altKey &&
        event.key.toLowerCase() === "o"
      ) {
        event.preventDefault();
        void chooseFile();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [chooseFile]);

  const recent = useQuery({ queryKey: ["recent-files"], queryFn: recentFiles, staleTime: 5_000 });
  const commands = useMemo<PaletteCommand[]>(
    () => [
      {
        id: "open-file",
        label: "Open file…",
        icon: FolderOpenIcon,
        keywords: "markdown md document disk",
        run: () => void chooseFile(),
      },
      ...(recent.data ?? []).slice(0, 20).map((item): PaletteCommand => ({
        id: `recent-file:${item.path}`,
        label: `Open recent file: ${fileName(item.path)}`,
        icon: FileTextIcon,
        keywords: `recent file ${item.path}`,
        run: () => handle(item.path),
      })),
    ],
    [chooseFile, handle, recent.data],
  );
  usePageCommands("desktop-files", commands);
  return null;
}

export function DesktopOpenHandler() {
  return isTauri() ? <Handler /> : null;
}
