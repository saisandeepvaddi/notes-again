import { defineConfig } from "wxt";
import { hostPermissionPattern } from "./lib/url";

export default defineConfig({
  outDir: "dist",
  modules: ["@wxt-dev/module-react"],
  manifestVersion: 3,
  imports: false,
  zip: { excludeSources: ["test-results/**", "playwright-report/**", "web-ext-artifacts/**"] },
  manifest: ({ browser }) => ({
    name: "Notes Again Capture",
    ...(process.env.EXTENSION_VERSION && { version: process.env.EXTENSION_VERSION }),
    homepage_url: "https://github.com/saisandeepvaddi/notes-again",
    description: "Save the current page or a text selection as a note in Notes Again.",
    permissions: ["activeTab", "scripting", "contextMenus", "storage"],
    host_permissions: [
      "http://localhost/*",
      "http://127.0.0.1/*",
      ...(process.env.WXT_SERVER_URL ? [hostPermissionPattern(process.env.WXT_SERVER_URL)] : []),
    ],
    optional_host_permissions: ["https://*/*", "http://*/*"],
    action: { default_title: "Save this page to Notes Again" },
    commands: {
      "save-page": {
        suggested_key: { default: "Alt+Shift+N" },
        description: "Save this page as a note",
      },
      "save-selection": {
        suggested_key: { default: "Alt+Shift+S" },
        description: "Save the selected text as a note",
      },
    },
    ...(browser === "firefox" && {
      browser_specific_settings: {
        gecko: {
          id: "notes-again-capture@saisandeepvaddi",
          strict_min_version: "140.0",
          update_url: "https://notesagain.com/firefox/updates.json",
          data_collection_permissions: { required: ["websiteContent", "authenticationInfo"] },
        },
      },
    }),
  }),
});
