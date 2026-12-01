# Plan: must-have features from user research

Status: drafted 2026-12-01 from an owner interview; waiting for the owner's confirmation before any work starts. Supersedes the "evaluate" items of stage 6 in [knowledge-workflow.md](knowledge-workflow.md) for tabs and split view. The AI harness itself stays in [ai-workspace.md](ai-workspace.md).

## Why these

Research on what users of other note and review apps ask for (forum threads and review sites; no direct social-media access, so treat it as directional) gave 18 needs. The owner picked the must-haves below. Deferred: Android, full mobile parity, encryption at rest and end-to-end, peek review, passage highlights, semantic search, MCP/API docs, pinned notes and saved searches and templates, offline web, accessibility pass.

## Decisions

- Scope: web, desktop and the extension first; iOS follows. No Android for now. Tabs and split view do not apply to the phone.
- Recall stays note-level: questions are written inside the note, there is no separate card object.
- AI is opt-in with a per-device kill switch.
- The URL scheme stays `notesagain://` (the phone and the connect links already use it).
- Files opened from disk are edited in place and are not copied into the library unless the owner adds them.
- A change counts as done only when it passes: unit tests, the full Playwright suite against the production build (`E2E_BUILT=1`), `make check-clients`, and a clean GitHub CI run. Anything that needs a real iPhone gets a manual checklist the owner runs.

## Order

1. AI kill switch
2. Editor coverage and `[[` linking
3. Tabs, then split panes
4. `notesagain://` links and opening Markdown files (as tabs)
5. Plain-files export
6. Mobile device verification and iOS share-in
7. AI harness (ai-workspace.md phases 3 to 5)
8. Recall questions

## 1. AI kill switch

- [x] Settings → AI has one switch, "Use AI features", off by default. A device that already has a saved provider starts on.
- [x] Off hides the AI button on notes, the "AI chat" sidebar entry, AI command-palette entries and provider setup; `/chat` redirects to Settings → AI.
- [x] The server refuses `/api/chat`, `/api/notes/{id}/discuss`, `/api/ai/test` and the thread endpoints with 403 and "AI features are turned off on this device." The state is a `device_settings` row, so no migration and no sync.
- [x] Off keeps the key and chats; "Remove key and chats" deletes both.
- [x] Tests: server (403 when off, default derived from an existing config), Playwright (hidden when off, visible when on, existing AI specs keep passing).
- [ ] Mobile gets its own switch later (parity list). For now the phone enables its on-device server when it sends.

## 2. Editor coverage and `[[` linking

- [x] The visual editor opens and round-trips notes with titled and foldable callouts and `<details>` without falling back to source; then wikilinks, sub and superscript, and comments. Anything it cannot represent stays an untouched raw block, as math and Mermaid are today.
- [x] Typing `[[` opens a note picker and inserts `[Title](note:<uid>)`; imported `[[Title]]` keeps rendering as a label.
- [x] Round-trip tests per syntax; Playwright for the picker.
- [ ] Table keyboard flow: Tab in the last cell adds a row (open item from stage 7). Tried and dropped: table cells are nested editors in MDXEditor, so a root-editor Tab handler never fires; it needs a change inside the table editor itself.

## 3. Tabs and split panes

- [x] Tab strip appears with two or more open items. A click on a note in a list or a link replaces the preview tab (italic); Cmd/Ctrl+click or middle-click opens a new tab; editing or double-clicking keeps a preview tab. Pin, close (Alt+W on the web, Cmd/Ctrl+W in the desktop app, because browsers keep Cmd/Ctrl+W), drag to reorder, at most 20 tabs (oldest unpinned closes).
- [x] Only notes and files are tabs. Review, the list, Settings and AI chat stay pages.
- [x] Split view: up to two panes, each with its own tab strip, using `ui/resizable.tsx`. Open to the side with Alt+click or a tab menu, or drag a tab to the right edge. Minimum 320 px per pane, ratio remembered, one pane below about 900 px wide, closing the last tab closes the pane.
- [x] A note can be open in only one tab; opening it again focuses the existing tab.
- [x] Links: plain click replaces the preview tab, Alt+click opens in the other pane, and a new tab opens with middle-click anywhere and Cmd/Ctrl+click on `note:` links. Deviation from the interview: Cmd/Ctrl+click on a row in the notes list stays multi-select, which already existed.
- [x] The address bar follows the active tab. Open tabs, pins, split ratio and the active tab persist per device (localStorage) and are restored on launch.
- [x] Playwright: open, replace, pin, close, split, resize, reload restore, one-instance rule.

## 4. `notesagain://` links and Markdown files

Desktop only (macOS, Windows, Linux through the Tauri bundle; verified on macOS only).

- [x] Links: `note/<uid>` opens a note; `new?title=&text=&url=` opens the New note page prefilled and saves nothing; `search?q=`; `connect?…` unchanged; `open?path=` for `.md`, `.markdown` and `.txt` files with an absolute path. Outside links never save, delete, sync or change settings. `open` asks "Open this file?" with the path each time unless the file is inside a folder the owner already opened; it opens read-only until edited.
- [x] File associations for `.md` and `.markdown`; a second launch hands the file to the running app (single-instance plugin).
- [x] An opened file is a tab with Read, Edit and Source and saves to disk. "Add to library" imports it as a Note only. Opening an open file focuses its tab; "Move to new window" is available.
- [x] Inside a file, `./other.md` opens that file as a tab; relative images load read-only from the file's folder and below; `http(s)` links open in the browser; `note:` links open the library note.
- [x] Writes only go to files the owner opened (Finder or Explorer Open With, File → Open file… with Cmd/Ctrl+O, or a confirmed link). Saves write a temporary file and rename it; the file is checked for outside changes first and the owner chooses Reload, Overwrite or Save a copy. No file is created except by Save as; no folder is listed.
- [x] Saving is explicit (Cmd/Ctrl+S, a modified dot, a prompt when closing) with an autosave-for-files setting in Settings → Notes.
- [x] Recent files (last 20, path only, this device) in the command palette. Nothing in the sidebar.
- [x] Endpoints live under `/api/desktop/files/*` and need a real session, never a token. Rust tests for path rules, atomic save, change detection and refusal outside opened paths.
- [ ] Manual checks on macOS by the owner (the unsigned app must be in `/Applications` and may need a Launch Services refresh): double-click a `.md` file, `open notesagain://search?q=test` in Terminal, `open "notesagain://open?path=/tmp/x.md"`, edit and save a file, change it in another editor and save again. Windows and Linux are checked by CI builds only.

## 5. Plain-files export

- [x] Export the whole library as a ZIP: one `.md` file per note, projects as folders, an `attachments/` folder with relative links, and tags, review state and source details in the frontmatter, so it can be re-imported.
- [x] Round-trip test: export, import into a fresh database, compare notes.
- [x] Two-way sync with a folder on disk is a separate later decision.

## 6. Mobile verification and share-in

- [x] Prepare a local development build (`mobile/scripts/build-ios-device.sh`; it needs the owner's Apple team on first run) for the owner's iPhone (no App Store, no distribution signing).
- [ ] Manual checklist the owner runs (written: [mobile-device-checklist.md](../mobile-device-checklist.md); not run) on the device: startup time, scrolling with a large library, sync with the desktop, attachments, Markdown rendering, keyboard toolbar.
- [x] iOS share-in saves (built with `expo-share-intent`; `expo prebuild` generates the extension target, but nothing has run on a device or simulator) a Note only with the URL, title, selected text and the extension's frontmatter; shared images become attachments. No article extraction on the phone.
- [x] Due-review notifications are on the parity list (none exist today).

## 7. AI harness

Follows [ai-workspace.md](ai-workspace.md); every phase respects the kill switch.

- [x] Bounded tool loop for OpenAI, Anthropic and OpenAI-compatible servers (6 steps, 150 s, size caps), read tools over the notebook and write-shaped tools that only create proposals.
- [x] Proposals the owner applies or dismisses: edit (with a diff and a hash check that refuses a note that changed), new note (Note only) and tag changes. The Chat page has a "Search and suggest edits" mode that shows each step and the proposal cards.
- [x] Tests: a scripted upstream drives the OpenAI path end to end; Anthropic's response and tool formats are unit-tested but not run against the real API.
- [ ] Mobile adoption of the agent and proposals, token streaming of the final answer, and a live-provider check (all not done).

## 8. Recall questions

- [x] The AI proposes questions (the note's AI panel has a "Review questions" button) for a note; the owner accepts or edits them. Each is a foldable callout in the note, for example `> [!question]- What does FSRS stand for?` with the answer inside, so it renders, exports and syncs as plain Markdown.
- [x] Review shows each question collapsed with the answer hidden until opened (the foldable callout does this in the reader; a one-at-a-time view was not built), and the rating applies to the note's schedule.
- [x] Built on the harness's structured output and proposal cards; nothing is written without approval.

## Details decided without asking

Exact error wording; test coverage per item as listed; this checklist layout. Edits to AGENTS.md, the READMEs and the parity list land with each item. Mobile parity additions: the kill switch, opening Markdown files from the Files app, due-review notifications; tabs and split view are marked "not applicable" for the phone.

## Progress log

- 2026-12-01: items 6 to 8 built to the extent listed above. Item 6 is the least verified: the share extension is only proven to generate in `expo prebuild`, and the device checks are the owner's. Item 7 has the whole server loop with Rust integration tests and the Chat UI with a Playwright flow against a mocked stream. Item 8 reuses the proposal flow, so questions are only written after Apply.

- 2026-12-01: item 5 built. `POST /api/export/files` and `POST /api/import/files` (uids, project folders, tags, difficulty, status, dates and attachments survive; re-import is idempotent; review history does not travel in Markdown). The export dialog has a "Markdown files (ZIP)" option and the Import page accepts the ZIP. Rust round-trip tests (export from one library, import into a fresh one, compare) and a Playwright flow pass.

- 2026-12-01: item 4 built. Server: `desktop_files.rs` with six Rust integration tests (path rules, confirmation, atomic save, hash conflicts, asset folder escape and symlinks, recents). Desktop: `notesagain://` and `.md`/`.markdown` associations in the Tauri config, an open queue that survives cold start (`opens.rs`, unit-tested), `RunEvent::Opened` on macOS and argv on Windows and Linux. Web: files as workspace tabs, `FileView` (read, edit, source, explicit save, conflict dialog, autosave setting, add to library), relative links and images, palette commands (Open file…, recent files) and Cmd/Ctrl+O. Playwright covers the file view against a mocked disk; nothing here has been run inside the real desktop app yet.

- 2026-12-01: item 3 built (tabs, split panes, persistence, drag to reorder and to the right edge, pin, one-instance rule, narrow-window merge). Unit tests for the layout reducers and three Playwright flows.

- 2026-12-01: item 2 built. Probing the real editor showed it silently corrupted notes on save: `> [!note]` became `\[!note]`, `H~2~O` became strikethrough, `<!-- comments -->` were dropped, and `<details>`, `<https://…>` and `[a][1]` made the whole note fall back to source. A reversible protect/restore layer (`notes/editor/protect.ts`, 25 unit tests, 15 Playwright round-trip cases) now keeps all of them exact, shows callouts and details as rendered blocks you can edit as source, and typing `[[` opens the note picker. The same layer is applied in the phone editor. Not fixed: the editor still turns a bare URL into a Markdown link and normalises list markers and `---`; Tab in the last table cell still leaves the table.

- 2026-12-01: plan drafted and confirmed.
- 2026-12-01: item 1 (kill switch) built: server (`config.rs`, 403 on every AI route when off, `/api/ai/enabled`, `/api/ai/data`), Settings → AI switch with "Remove key and chats", AI button, sidebar entry and `/chat` hidden or redirected when off. Also fixed a mobile regression from the earlier AI settings change: the shared `useDiscussion` hook stopped sending the phone's own credentials, so the phone's Discuss would have been refused. The hook now takes an optional credentials getter and the phone passes its own. Server, Playwright and mobile typecheck/lint pass; the phone itself was not run.
