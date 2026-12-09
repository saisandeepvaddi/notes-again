import { expect, test } from "@playwright/test";

test("the desktop app installs the notesagain command from the palette", async ({ page }) => {
  await page.addInitScript(() => {
    const calls: string[] = [];
    Object.assign(window, {
      isTauri: true,
      tauriCalls: calls,
      __TAURI_INTERNALS__: {
        transformCallback: () => 1,
        unregisterCallback: () => {},
        invoke: async (command: string) => {
          calls.push(command);
          if (command === "install_command") return "/usr/local/bin/notesagain";
          if (command === "take_open_requests") return [];
          return null;
        },
      },
    });
  });
  await page.goto("/notes");
  await expect(page.getByRole("heading", { name: "All Notes" })).toBeVisible();
  await page.keyboard.press("ControlOrMeta+Shift+P");
  await page.getByRole("combobox").fill("path");
  await page.getByRole("option", { name: /Install 'notesagain' command in PATH/ }).click();
  await expect(page.getByText("notesagain is installed")).toBeVisible();
  await expect(page.getByText(/Linked at \/usr\/local\/bin\/notesagain/)).toBeVisible();
});
