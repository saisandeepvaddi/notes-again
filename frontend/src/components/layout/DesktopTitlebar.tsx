import { invoke, isTauri } from "@tauri-apps/api/core";
import { useEffect } from "react";
import { IS_MAC } from "@/command-palette/PaletteContext";
import { dragsWindow } from "@/lib/windowDrag";

const WINDOW = { label: "main" };

export function DesktopTitlebar() {
  useEffect(() => {
    if (!isTauri() || !IS_MAC) return;
    const root = document.documentElement;
    const apply = async () => {
      const full = await invoke<boolean>("plugin:window|is_fullscreen", WINDOW).catch(() => false);
      if (full) delete root.dataset.titlebar;
      else root.dataset.titlebar = "overlay";
    };
    const onMouseDown = (event: MouseEvent) => {
      if (event.button !== 0 || !root.dataset.titlebar) return;
      if (!(event.target instanceof Element) || !dragsWindow(event.target, event.clientY)) return;
      event.preventDefault();
      const action = event.detail === 2 ? "toggle_maximize" : "start_dragging";
      void invoke(`plugin:window|${action}`, WINDOW).catch(() => {});
    };
    const onResize = () => void apply();
    void apply();
    window.addEventListener("resize", onResize);
    window.addEventListener("mousedown", onMouseDown);
    return () => {
      window.removeEventListener("resize", onResize);
      window.removeEventListener("mousedown", onMouseDown);
      delete root.dataset.titlebar;
    };
  }, []);
  return null;
}
