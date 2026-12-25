# Notes Again

> **Warning: this project is vibe-coded for personal use.** It is built with AI
> assistance for one person's daily workflow, with no support promises. Read
> the code, back up your data and expect rough edges before you rely on it.

A notebook that makes you remember what you wrote.

Write anything worth keeping as freeform Markdown, file it under projects and
tags, and Notes Again brings each note back for review on an FSRS or SM2
schedule, so it sticks instead of being written once and forgotten.

## How it differs from other notebooks

- **Spaced repetition on real notes.** Not flashcards: a note can be a full
  explanation with code blocks, and you rate recall (Again / Hard / Good / Easy)
  when it comes back. Notes you only want to keep can opt out of review.
- **Yours, on your machine.** One SQLite file, no account, no cloud. The
  desktop app works offline, and your devices sync through a cloud drive folder,
  a server you run, or directly with your phone over Wi-Fi.
- **Plain Markdown in and out.** Copy or download any note (with its images and
  PDFs) as Markdown, import Anki-style decks and keep automatic backups.
- **AI only on your terms.** Optional "Ask AI" and chat use your own account
  with the provider you pick, or a model on your own machine. They send nothing
  until you ask, only suggest changes, and can be switched off entirely.
- **Capture and connect.** A browser extension clips pages or readable
  articles, notes link to each other with backlinks, and every note keeps a
  history you can compare and restore. Get the extension as a zip from the
  [releases page](https://github.com/saisandeepvaddi/notes-again/releases) and
  [load it in developer mode](extension/README.md#install-from-a-release).

<table>
  <tr>
    <td><img src="docs/screenshots/notes-list.png" alt="Notes list as a grid of cards with projects, tags and due dates" width="480"></td>
    <td><img src="docs/screenshots/note.png" alt="A note open with rendered Markdown, a Python code block and a table" width="480"></td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/review.png" alt="A review session showing a Rust note and Again, Hard, Good, Easy buttons" width="480"></td>
    <td><img src="docs/screenshots/note-dark.png" alt="The same note in dark mode" width="480"></td>
  </tr>
</table>

## Status

Working today: notes, projects, tags, review sessions, trash, attachments, note
history, note links and backlinks, single-note AI discussion, sync, and
the web, desktop, iOS and extension clients. Planned: chat across selected
notes or the whole library, favorites and saved searches, reading mode and
templates ([plan](docs/plans/knowledge-workflow.md)). Android is untested.

## Get it

**Desktop app** for macOS, Windows and Linux: download it from the
[latest release](https://github.com/saisandeepvaddi/notes-again/releases/latest).
It runs everything on your computer, needs no server, and checks for updates itself. The
builds aren't code-signed, so macOS and Windows ask you to confirm the first
launch; the release notes say how. Connect it to a server later
(Settings → Sync) to use the same notes on other devices.

## Command line

`notesagain` opens files in the app and creates, searches, imports and exports notes from a terminal. It works with the app closed (except opening) and cannot delete anything.

**macOS and Linux with the desktop app:** it is already inside. Open the command palette (`Cmd/Ctrl+Shift+P`) and run **Install 'notesagain' command in PATH**. macOS may ask for your password to write to `/usr/local/bin`; Linux links into `~/.local/bin`. Or do it from a terminal:

```sh
"/Applications/Notes Again.app/Contents/MacOS/notes-again-desktop" install-cli   # macOS
notes-again-desktop install-cli                                                 # Linux .deb / .rpm
```

**Standalone (Windows, AppImage, or no desktop app):** download `notesagain-…` for your system from the [releases](https://github.com/saisandeepvaddi/notes-again/releases), unpack it and put it in a folder on your PATH. On macOS, if it is blocked the first time, run `xattr -d com.apple.quarantine notesagain`.

```sh
notesagain idea.md                      # open in the desktop app
git log -5 | notesagain new "This week" -p Work
notesagain search binary tree
notesagain import ~/vault --dry-run     # folder, .md, .zip or .json
notesagain export ~/notes.zip           # or .json, or an empty folder
notesagain --help
```

It uses the desktop app's library, or a server's if there is no desktop one. `--db <file>` or `DB_PATH` picks another. All commands: [desktop/README.md](desktop/README.md#command-line).

## Use it from your AI agent

Skills in [`skills/`](skills) teach an agent (Claude Code and others that read `SKILL.md` folders) to search your notes, write and research into them, build review decks and quiz you, and set up a sync server.

```sh
npx skills add saisandeepvaddi/notes-again
```

In Claude Code: `/plugin marketplace add saisandeepvaddi/notes-again`, then `/plugin install notes-again@notes-again`.

In the desktop app, Settings > AI > Agent skills has one switch that connects agents on your computer: they get a token that cannot delete anything, an `Inbox` folder (save a Markdown file and it becomes a note) and a read-only `Library` copy of your notes. On a server, the same page creates a token and a one-line command to save it.

## Run a server

Optional. There is no shared Notes Again service: each person who wants a server
runs their own, for their own notes and devices.

- **Only computers to sync?** You don't need one. In the desktop app, Settings →
  Sync can use a folder in iCloud Drive, Dropbox, OneDrive or Google Drive.
- **A phone and one computer?** They can sync directly over your Wi-Fi.
- **Everything in step from anywhere, or notes in a browser?** Run a server.

It is one process with one SQLite file, always built from the source you clone.
The full guide is [docs/self-hosting.md](docs/self-hosting.md).

**Let your AI agent do it:** install the [skills](#use-it-from-your-ai-agent)
and ask "set up a Notes Again server for me".

### 1. Install

**Guided** (needs git, plus Docker, or Rust, Node 22+ and pnpm; it asks which):

```sh
curl -fsSL https://raw.githubusercontent.com/saisandeepvaddi/notes-again/main/install.sh | sh
```

**With Docker Compose, by hand:**

```sh
git clone https://github.com/saisandeepvaddi/notes-again && cd notes-again
cp .env.example .env      # optional settings, see below
docker compose up -d --build
```

**Without Docker, on your computer** (needs git, [Rust](https://rustup.rs),
Node 22+ and pnpm; settings go in `.env.local`):

```sh
git clone https://github.com/saisandeepvaddi/notes-again && cd notes-again
make run
```

It listens on <http://localhost:8000>, for this machine only. Settings worth
making before the first start:

| Setting | What it does |
| --- | --- |
| `ADMIN_USERNAME`, `ADMIN_PASSWORD` | Your sign-in. Without them, sign in as `admin` with the temporary password printed in the server output (`docker compose logs app`). |
| `WEB_UI=off` | Sync only: the server answers sign-in and sync, and closes the web app and everything else. Best if you use the desktop and phone apps. |
| `BIND_ADDRESS=0.0.0.0` | Lets other devices on your home network connect. |

### 2. Make it reachable

- **Home network:** set `BIND_ADDRESS=0.0.0.0` and use `http://<server-ip>:8000`.
- **Anywhere:** keep the default address and put an HTTPS reverse proxy (Caddy,
  nginx) or a tunnel (Tailscale, Cloudflare) in front of
  `http://localhost:8000`. Never expose port 8000 to the internet directly:
  the server doesn't encrypt traffic itself.

Knowing the address isn't enough to read your notes: every request needs a
sign-in. The "no login" option works only on private networks.

### 3. Connect your devices

- **Desktop and phone apps:** Settings → Sync, then the server address,
  username and password. Start with the device that has your notes.
- **Browser:** open the address, unless you set `WEB_UI=off`.
- **Browser extension and AI agents:** connect them to the desktop app, or to a
  server that has the web app on.

### 4. Look after it

```sh
make update                                         # update (Docker)
docker compose exec app notes-again doctor          # check the setup
docker compose exec app notes-again reset-login     # forgot the password or lost a device
```

`reset-login` signs every device out. Without Docker, use `git pull` and
`make run` to update, `make doctor` and `make reset-login`. The server keeps
daily snapshots on the same disk; see
[Backups](docs/self-hosting.md#backups) for off-site copies and restoring.

## Develop

- Server: Rust (axum + sqlx) on SQLite (`server/`).
- Frontend: TanStack Start in SPA mode, TanStack Router and Query, Tailwind
  (`frontend/`).
- Extension: WXT (`extension/`).
- Mobile: Expo + React Native (`mobile/`).

```sh
make install
make dev-server     # API on :8000, login off
make dev-frontend   # Vite with hot reload on :5273
make check          # lint + typecheck
make test           # server, frontend, extension and e2e tests
```

[AGENTS.md](AGENTS.md) describes the layout and conventions.

## License

[MIT](LICENSE)
