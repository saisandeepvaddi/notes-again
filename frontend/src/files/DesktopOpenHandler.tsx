import { useShortcuts } from "@/shortcuts/useShortcuts";
import { FileTextIcon, FolderOpenIcon, TerminalWindowIcon } from "@phosphor-icons/react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { useCallback, useEffect, useMemo } from "react";
import { usePageCommands, type PaletteCommand } from "@/command-palette/PaletteContext";
import { toast } from "@/components/ui/toast";
import { workspace } from "@/workspace/store";
import { fileName, openFileOnDisk, recentFiles } from "./api";
import { handleOpenRequest, type Router } from "./openRequests";

const MARKDOWN_FILTER = [{ name: "Markdown and text", extensions: ["md", "markdown", "txt"] }];

async function installCommand() {
  try {
    const path = await invoke<string>("install_command");
    toast.add({
      type: "success",
      title: "notesagain is installed",
      description: `Linked at ${path}. Open a new terminal and run notesagain --help.`,
      timeout: 10_000,
    });
  } catch (error) {
    toast.add({ type: "error", priority: "high", description: String(error) });
  }
}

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

  useShortcuts({ "app.open-file": () => void chooseFile() });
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
      {
        id: "install-command",
        label: "Install 'notesagain' command in PATH",
        icon: TerminalWindowIcon,
        keywords: "cli terminal shell command line install path",
        run: () => void installCommand(),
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
