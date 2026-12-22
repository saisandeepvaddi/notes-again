# Notes Again desktop

A Tauri 2 shell around the regular app. It runs its own copy of the server, compiled into the app, on `127.0.0.1` with a database in the OS app-data folder, so it works with no server at all.

## How it starts

1. The window opens on `src/index.html`, a loading screen.
2. `src-tauri/src/backend.rs` starts the `server` crate (`notes_again_server::start_desktop`) on its own Tokio runtime with a random per-launch `DESKTOP_SECRET`. It binds `127.0.0.1:47821` (a random free port if that's taken) and returns the port once it accepts requests. The fixed port lets the browser extension find the app.
3. The window navigates to `/api/auth/desktop?secret=…`, which sets an HttpOnly cookie and redirects to the SPA. Every API request needs that cookie (`AUTH_MODE=desktop`), so other programs on the machine can't read your notes through the port.
4. Links that leave `127.0.0.1` open in the system browser.
5. Quitting shuts the server down with the app, since it runs inside the same process.

## While it runs

- Closing the window keeps Notes Again in the tray (menu bar on macOS) so sync and reminders continue; quit from the tray menu or with Cmd+Q. Where no tray is available, closing quits.
- The tray menu opens the app, starts a new note, opens Review (with the due count), syncs now and checks for updates. On macOS the due count also shows next to the icon.
- A notification says when notes become due, at most once every three hours, and not while the window has focus.
- Cmd/Ctrl+Alt+Shift+N opens a new note from anywhere (`QUICK_CAPTURE` in `src-tauri/src/lib.rs`).
- Launching it again focuses the running window instead of starting a second copy, so one server owns the database.
- Window size and position are restored on the next launch.

## Sync

Settings → Sync connects to a self-hosted server with its username and password (traded for an app token named after this computer) or a pasted app token or connect link. The local backend then syncs in the background: within about 10 seconds of a local change, and every minute otherwise. Offline, everything keeps working and changes wait until the server is reachable. A note edited in both places gets a "Changed in two places" banner; Compare versions shows a side-by-side merge where you pick or combine the text. See `server/src/sync/` for the protocol.

## Backups

The app takes a snapshot of the database at launch and every 24 hours, keeping the last 7. Settings → Data & backups lists them, with Download for each. There you can also:

- **Choose the snapshot folder.** Point it at a folder in iCloud Drive, Dropbox or on a network drive to keep copies off this computer. The choice is stored for this device only (the `device_settings` table) and never syncs.
- **Restore a snapshot.** The server records the request next to the database and asks the app to restart its in-process server (`restart_backend` in `src-tauri/src/lib.rs`); the restore runs before the database opens again, the previous database is kept as `notes-again.db.before-restore-<time>`, and the window reloads.

If the app syncs with a server, the server holds another full copy.

## Phone and browser extension

Settings → Phone & extension (`src/settings/devices/` in the frontend, `server/src/lan.rs` on the server):

- **Browser extension**: "Create a link for the extension" makes a capture-only token and a `notesagain://connect` link holding the app's local address. In the extension's options, choose "Use the desktop app", paste the full link into "Desktop connection link" and Save. "Test connection" checks that the configured app is reachable; keep it running when capturing pages.
- **Phone**: "Let my phone connect" opens a second listener on the local network (port 47822, or a free one), and "Pair a phone" shows a QR code with an `app` token, the certificate fingerprint and two `https://` addresses: the computer's LAN IP and its `<hostname>.local` name, which the phone falls back to when the IP changes. Turning it off closes the listener and revokes every token it paired. The setting is per device (`device_settings`) and comes back on at the next launch.

The network listener only answers `/healthz`, `/api/auth/status` and API calls with a bearer token; it drops cookies, so the desktop's own launch cookie never works there, and it serves no web app. Tokens can't manage tokens, read `/api/system`, change phone access, or touch the desktop's sync settings. The listener serves HTTPS with a self-signed certificate the app generates once and keeps (`device_settings`); the QR code carries its SHA-256 fingerprint, and the phone's sync client accepts only that certificate, so nobody else on the network can read the traffic or pose as this computer. Because the app isn't code-signed, macOS and Windows ask whether Notes Again may accept incoming connections the first time this is turned on (and possibly after an update); choose Allow.

## Links and files

- `notesagain://note/<uid>` opens a note, `notesagain://new?title=…&text=…&url=…` opens the New note page pre-filled (it saves nothing), `notesagain://search?q=…` opens search and `notesagain://open?path=…` opens a Markdown file after asking you. Links from outside never save, delete or change anything.
- The app is registered for `.md` and `.markdown`. Double-click a file, or use File → Open file… (Cmd/Ctrl+O, or "Open file…" in the command palette). It opens as a tab, read-only at first, and saves back to the file with Cmd/Ctrl+S (Settings → Notes can turn on autosave for files). If another program changed the file meanwhile you choose Reload, Overwrite or Save a copy. "Add to library" copies it into your notes as a Note only. Relative links to other `.md` files and relative images work from the file's folder.
- The app only writes to files you opened, writes through a temporary file, and never creates files except through Save a copy.

## Where things live

| | macOS | Windows | Linux |
|---|---|---|---|
| Database and backups | `~/Library/Application Support/com.notesagain.desktop/` | `%APPDATA%\com.notesagain.desktop\` | `~/.local/share/com.notesagain.desktop/` |
| Backend log | `~/Library/Logs/com.notesagain.desktop/backend.log` | `%LOCALAPPDATA%\com.notesagain.desktop\logs\` | `~/.local/share/com.notesagain.desktop/logs/` |

## Develop

Needs Rust and pnpm.

```sh
pnpm install
pnpm dev
```

`pnpm dev` builds the SPA, then runs the shell against `frontend/dist/client` straight from the repo. Rebuild the SPA (`pnpm --dir ../frontend build`) to see frontend changes.

## Build

```sh
pnpm build
```

This builds the SPA, then `tauri build` compiles the app (the server is linked in) and bundles the SPA from `frontend/dist/client` as a resource. Installers land in `src-tauri/target/release/bundle/`; on Apple silicon the `.dmg` is about 9 MB.

Tauri doesn't cross-compile: build on each OS you target. `.github/workflows/desktop.yml` does that on GitHub's runners: a universal macOS build (Apple silicon and Intel), Windows and Linux. It builds on pull requests, uploads installers as artifacts when run by hand, and publishes a release on a `desktop-v*` tag.

## Releases and updates

Push a tag such as `desktop-v0.2.0`. The workflow sets that version in `tauri.conf.json` and `Cargo.toml`, builds every platform, and publishes a GitHub Release with the installers and `latest.json`. A tag such as `desktop-v0.2.0-alpha.8` makes a pre-release that keeps its full version, so each alpha is newer than the last (the `.msi` gets `0.2.0.8`, because Windows only takes numbers). Alphas have no `.rpm`, whose versions can't contain a dash. Don't push workflow changes to `main` while a release is building: publishing alpha 8 failed right after one.

The app checks `releases/latest/download/latest.json` 20 seconds after launch and then daily (`src-tauri/src/updates.rs`). A newer version shows up as "Restart to update to …" in the tray menu, with a notification; choosing it downloads, installs and relaunches. "Check for updates…" checks on demand. GitHub's `latest` skips pre-releases, so alphas read the copy on the `desktop-alpha-updates` release instead; every release refreshes it, which also moves alphas on to the final version. Keep that release. Alphas up to `0.2.0-alpha.7` can't see newer ones and need one manual install. Copies built locally never offer updates. macOS, Windows and the AppImage update themselves; `.deb` and `.rpm` installs update through the new package.

Updates are signed with the Tauri updater key, which is separate from OS code signing and free. The public key is in `tauri.conf.json`; the private key is the `TAURI_SIGNING_PRIVATE_KEY` repository secret (and `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`, empty here). Losing the private key means installed apps can't update anymore, so keep a copy. `tauri.release.conf.json` turns on the updater artifacts only for releases, so pull-request builds don't need the key.

Releases aren't code-signed. On macOS, open the app the first time with right-click → Open (macOS 15 and later: System Settings → Privacy & Security → Open Anyway); Windows SmartScreen asks to confirm with More info → Run anyway. Updates installed by the app don't ask again.

### Forks

To publish your own builds, generate a key with `pnpm tauri signer generate -w ~/.tauri/notes-again.key`, put the public key and your repository's `releases/latest/download/latest.json` URL in `plugins.updater` in `tauri.conf.json`, and add the private key as the `TAURI_SIGNING_PRIVATE_KEY` secret. To sign and notarize for macOS or sign for Windows, add Tauri's signing variables (`APPLE_CERTIFICATE`, `APPLE_CERTIFICATE_PASSWORD`, `APPLE_SIGNING_IDENTITY`, `APPLE_ID`, `APPLE_PASSWORD`, `APPLE_TEAM_ID`, or Windows' `certificateThumbprint`/`signCommand`) as secrets and pass them to the `tauri-action` step's `env`; see [Tauri's distribution guides](https://v2.tauri.app/distribute/).

## Icons

`app-icon.png` and `src-tauri/icons/tray.png` come from `node scripts/build-icons.mjs` at the repo root. Regenerate the platform icons with `pnpm icons`, then delete `src-tauri/icons/android` and `src-tauri/icons/ios`.

## Command line

The app binary is also the `notesagain` command, and releases carry it as a standalone download too ([setup](../README.md#command-line)). To link the bundled one onto your PATH (macOS, and Linux `.deb`/`.rpm`), run **Install 'notesagain' command in PATH** from the command palette (`Cmd/Ctrl+Shift+P`), or from a terminal:

```sh
"/Applications/Notes Again.app/Contents/MacOS/notes-again-desktop" install-cli
```

| Command | What it does |
|---|---|
| `notesagain` | Opens the app |
| `notesagain idea.md` | Opens Markdown or text files in the app (also note ids and `notesagain://` links) |
| `notesagain new "Title" -p Project -t tag` | Creates a note from `--file` or piped text; add `--review` to schedule it, `--open` to show it |
| `notesagain list [--due] [-p Project]` | Lists notes; `--json` for scripts |
| `notesagain search words` | Searches titles and text; `--json` for scripts |
| `notesagain show 12` | Prints a note as Markdown |
| `notesagain import path… [--dry-run]` | Imports folders, `.md`, `.zip` or `.json`; a subfolder becomes a project |
| `notesagain export out.zip` | Exports to a ZIP of Markdown, a `.json` file or an empty folder; never overwrites |
| `notesagain backup` | Saves a snapshot |
| `notesagain where` | Prints the library file in use |

Everything except opening works with the app closed. `--db <file>` or `DB_PATH` selects another library. The command cannot delete notes.

