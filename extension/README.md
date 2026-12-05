# Notes Again Capture

Browser extension (Chrome/Edge/Brave and Firefox, Manifest V3) that saves the current page, or a text selection, as a note.

- **Save page**: toolbar button, `Alt+Shift+N`, or right-click the page. Choose **Link only** (the default) or **Readable article** (the main article as editable Markdown).
- **Save selection**: right-click a selection, or `Alt+Shift+S`. Content is the URL, a blank line, then the selection.
- All modes open a dialog where name, Markdown, project and tags can be edited. Switching modes preserves your content edits for each mode. Project and tags are created on the fly if they don't exist ("new" badge).
- Readable articles default to **Note only**, without a review schedule. An explicit review choice is kept, even when remembered preferences arrive later.
- On pages that can't host the dialog (`chrome://`, web stores, PDF viewers) the same form opens in a small popup window.

### Capture options

The options page has a **Saving pages** section (saved automatically, per browser profile) for what the dialog starts with: **Start with** Link only or Readable article (it falls back to Link only when extraction fails or for selections), **Save images with articles**, and which source details go into the frontmatter (captured time, author, publication date, site name; the page address is always kept). Each choice can still be changed for a single clip in the dialog, and edits you make in the dialog are never overwritten when the defaults arrive.

### Readable articles and source details

Mozilla Readability extracts from a copy of the current page's DOM. DOMPurify removes unsafe HTML, and Turndown converts the result into Markdown, preserving headings, lists, links, simple tables, quotes and code whitespace. Relative links become absolute. Extraction uses no LLM or remote extraction service, and it never changes the original page. You review and edit the Markdown before saving; extraction itself does not save anything.

Captures include JSON-quoted YAML frontmatter: `source_url`, `captured_at`, and, when extraction provides them, `source_author`, `source_published_at` and `source_site`. These are part of the note's editable content, not new server columns, so they travel with normal note sync, backups and Markdown exports.

Empty, failed, restricted or oversized pages explain why Readable article is unavailable; Link only and any available selection remain usable. Extraction is bounded to 30,000 elements and 2 million markup characters. It captures available page text, not an exact site reproduction, and does not bypass sign-in or paywalls. Images (up to 20 per note, 10 MB each) and inline SVG diagrams (rasterized to PNG) are downloaded and saved with the note as attachments; a checkbox turns that off. Videos and embeds become links. Many sites only allow the download when you grant "Allow image downloads" in the extension options; images that can't be downloaded stay as remote links or alt text.

### Duplicate warnings

The extension warns when a source URL appears in its last 500 successful captures for the same server and API token. Fragments and common tracking parameters are ignored, but meaningful query parameters are kept. History stores SHA-256 fingerprints and save times in browser-local extension storage, not raw source URLs or tokens. It is not synced and does not query the note library or broaden capture-token permissions.

This is a recent-capture reminder, not library-wide deduplication: it cannot detect saves from other browsers or earlier versions, and deleting a note does not remove its reminder. Changing the token, clearing extension storage or reinstalling forgets the history. Saving again always creates a separate note; it never overwrites existing writing. A history/preferences storage failure after a successful save does not turn that save into a reported failure.

## Install from a release

Each [release](https://github.com/saisandeepvaddi/notes-again/releases) carries a zip per browser, so you don't need to build anything. The extension is not in the browser stores, so it is loaded in developer mode and does not update itself.

- **Chrome, Edge, Brave**: download `notes-again-extension-chrome.zip` and unzip it into a folder you will keep. Open `chrome://extensions`, turn on Developer mode, choose **Load unpacked** and pick that folder. To update, replace the folder's contents and press reload on the extension's card.
- **Firefox 140 or later, permanent**: if the release has `notes-again-extension-firefox.xpi` (signed by Mozilla), open it in Firefox (or drag it onto `about:addons` > gear > Install Add-on From File) and confirm. It stays installed and updates itself from `https://notesagain.com/firefox/updates.json` once the website is deployed; until then, install a newer `.xpi` over it.
- **Firefox 140 or later, temporary**: download `notes-again-extension-firefox.zip`, open `about:debugging` > This Firefox > **Load Temporary Add-on** and pick the zip. Firefox removes temporary add-ons when it restarts, and regular Firefox won't install an unsigned add-on permanently.

A work computer's browser policy may block developer mode. Then connect it as described under [Set up](#set-up).

## Signing the Firefox add-on

Regular Firefox only keeps add-ons that Mozilla has signed. Release tags sign an **unlisted** build (not shown in the add-on store) once the repository has an API key:

1. Create a Mozilla account at <https://addons.mozilla.org> and accept the developer agreement.
2. Create a key at <https://addons.mozilla.org/developers/addon/api/key/>.
3. Add the two values as repository secrets: `gh secret set AMO_JWT_ISSUER` and `gh secret set AMO_JWT_SECRET` (each prompts for the value).
4. Tag a release. The `extension` job signs and attaches `notes-again-extension-firefox.xpi`.

Signing also adds the version to `updates.json` on the `firefox-updates` release, which `site/_redirects` serves at the add-on's `update_url`. Keep that release. A fork must change `update_url` and the id in `scripts/ci/firefox-updates.mjs` too.

The add-on id is `notes-again-capture@saisandeepvaddi`. It is permanent once signed; a fork must use its own id in `wxt.config.ts`. Mozilla accepts each version number once, so the version comes from the tag (`desktop-v0.2.0-alpha.3` becomes `0.2.0.3`, `desktop-v0.2.0` becomes `0.2.0.100`).

To sign by hand: `EXTENSION_VERSION=0.2.0.1 pnpm zip:firefox`, then `npx web-ext@8 sign --channel unlisted --source-dir dist/firefox-mv3 --upload-source-code dist/*-sources.zip` with `WEB_EXT_API_KEY` and `WEB_EXT_API_SECRET` set.

### Building from source (for Mozilla reviewers)

Node 22 and pnpm 12.4.1: `pnpm install --frozen-lockfile && pnpm build:firefox`. The output is `dist/firefox-mv3`. Set `EXTENSION_VERSION` to the submitted version to reproduce the manifest exactly. The bundler is WXT (Vite); no remote code is loaded.

## Develop

```bash
pnpm install
pnpm dev            # Chrome, with reload
pnpm dev:firefox
pnpm test           # unit tests (vitest)
pnpm test:browser   # build, then test the loaded extension in disposable Chromium
pnpm typecheck
pnpm build          # dist/chrome-mv3
pnpm build:firefox  # dist/firefox-mv3
```

`extension/` is its own pnpm root (`pnpm-workspace.yaml`). Keep it that way: without it pnpm adopts the nearest ancestor workspace and installs into it.

Load unpacked: Chrome `chrome://extensions` > Developer mode > Load unpacked > `dist/chrome-mv3`. Firefox `about:debugging` > This Firefox > Load Temporary Add-on > `dist/firefox-mv3/manifest.json`.

`pnpm test:browser` needs Playwright's Chromium (`pnpm exec playwright install chromium` once, if missing). It uses a temporary browser profile and an in-memory local API fixture, never an installed app's database. It verifies extraction, edited saves, Note only, recent duplicate warnings, link-only and selection capture, and the restricted-page popup; screenshots are written under ignored `test-results/`. Toolbar and context-menu user gestures themselves still need a manual smoke test.

After a rebuild, reload the extension so the browser picks up the new files: Chrome shows a refresh icon on the extension's card in `chrome://extensions`; Firefox's temporary add-ons show a "Reload" button in `about:debugging`. Neither auto-reloads on `pnpm build`; use `pnpm dev` / `pnpm dev:firefox` instead if you want that.

## Set up

1. In the web app open **Settings > API tokens > Create token**, and copy the token (it's shown once).
2. Open the extension's options page and fill in:
   - **Server URL**: the API origin, e.g. `http://localhost:8000`. Saving asks the browser for access to that origin.
   - **API token**: paste the token. Leave it empty only if the server runs with `AUTH_DISABLED=1` (local dev).
   - **App URL** (local dev only): see below.
3. **Test connection**, then save something.

With the desktop app (what the options page starts on): in the app open **Settings > Phone & extension > Create a link for the extension**, then in the extension's options choose **Use the desktop app**. Paste the entire `notesagain://connect?…` link into **Desktop connection link** and click **Save**. This mode hides the manual server/token/App URL fields; the link supplies the app's actual address (including a fallback port) and capture token. **Test connection** checks the configured app. Saving pages only works while the desktop app is running. Valid connection links pasted into the old Server URL or API token fields also switch to the link form automatically.

The token can only save notes: list and create projects/tags and create notes. It can't read, edit or delete anything, and you can revoke it from Settings at any time (the extension will then say so).

## Images

The app decides how clipped images are kept (Settings > Phone & extension): offline copies, up to the chosen size, or links to the original site. Anything not saved stays a link. Against an older app the extension saves up to 20 images of 10 MB.

## Where the links point ("Open in Notes Again")

Connected to the desktop app, the link is `notesagain://note/<uid>` and opens the app itself (the browser may ask first); a browser tab can't sign in to it. With a server it opens the web app:

Two addresses, because they are two different things:

| Setting | Meaning | Production | Local dev |
| --- | --- | --- | --- |
| Server URL | The API the extension saves to | `https://notes.example.com` | `http://localhost:8000` |
| App URL | The web app the "Open" link goes to | leave empty | `http://localhost:5173` (or `5273`) |

In production the API serves the web app from the same origin, so leaving App URL empty makes the link use the Server URL. In local dev the web app runs on Vite's own port, so set App URL. The options page suggests the usual dev ports when the server is on localhost and App URL is empty.

### Running your own deployment

Two ways, pick either:

- **At runtime:** each user opens the options page and enters their Server URL (and App URL if needed). Saving asks the browser for access to that origin.
- **At build time:** bake in your own defaults so users configure nothing. Create `extension/.env` (git-ignored) and build:

  ```bash
  WXT_SERVER_URL=https://notes.example.com   # required for a branded build
  WXT_APP_URL=                               # only if the web app lives elsewhere
  ```

  `pnpm build` / `pnpm build:firefox` then ships with those as the defaults, and Chrome grants access to `WXT_SERVER_URL` up front. Users can still change them in the options page.

## How it talks to the backend

All requests come from the background script, so backend CORS needs no change and https pages can reach an http server.

`lib/api/index.ts` is the single swap point. Today it's implemented over the existing routes (`lib/api/existingRoutes.ts`): `POST /api/projects/create` and `/api/tags/create` (idempotent, case-insensitive), then `POST /api/notes/create`. Switching to a dedicated import endpoint means adding another `CaptureApi` implementation and returning it there.

Known gaps of the existing-routes approach: separate project/tag requests when creating them, and no server-side dedupe by URL (the backend has no source-URL column). Duplicate warnings use the bounded browser-local history described above.

## Security model

- **The extension holds no long-lived secret of its own.** Access is decided by the server: every `/api` request needs a valid credential. The token you paste is a personal API token, scoped to saving notes, stored hashed on the server and revocable from Settings. Pointing the extension at someone else's deployment just gets a 401.
- **Never bake a token into a build.** `WXT_*` values end up in the published bundle; only put non-secret defaults (server and app URLs) there.
- **The token goes only to the server you configured**, and only after the browser has asked you to allow that origin. It's kept in the extension's own storage, which web pages can't read.
- **https is required** for any server that isn't this machine or a private network (localhost, 127.x, 10.x, 172.16-31.x, 192.168.x, `*.local`), because the token travels on every request.
- **Server side**: keep sign-in on (the default username and password, or Firebase). With Firebase (see `docs/firebase-auth.md`), keep "Enable create (sign-up)" off and consider `ALLOWED_EMAILS`, since any account in your Firebase project can read all notes.

## Known limitations

- A page listener on `document` in the **capture** phase still sees keystrokes typed into the dialog. Normal bubble-phase page shortcuts don't.
- Toolbar, shortcut and context-menu triggers need a real user gesture and are not covered by the automated tests.
- Firefox is built and passes `web-ext lint` (0 errors), but hasn't been exercised at runtime yet.
- Before publishing to AMO, review `data_collection_permissions` in `wxt.config.ts`.
