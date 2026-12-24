---
name: notes-again
description: Read, search, create and edit notes in the user's Notes Again library (a self-hosted Markdown notes app with spaced-repetition review). Use when the user mentions Notes Again, their notes, their library, a project or tag of notes, what is due for review, or asks to save, find, summarise or update something in their notes.
---

# Notes Again

Notes Again keeps Markdown notes in projects and tags, and resurfaces chosen notes for review on a schedule. It can be reached through an HTTP API with an **agent token** (read, create and edit, never delete, export or change settings), through two folders on the desktop, or through a link.

## Reach the app

Pick the first that works. Run `sh scripts/na.sh where` to see what is configured.

1. **API (read, search, create, edit, review).** Needs a connection: the file `~/.config/notes-again/agent.json` that Notes Again writes when the user turns on Settings > AI > Agent skills > "Let my AI agents use Notes Again" (desktop), or the variables `NOTES_AGENT_URL` and `NOTES_AGENT_TOKEN` (any server; token starts with `nal_`). Use `scripts/na.sh METHOD /api/path [json]`; it adds the header and fails on HTTP errors. Never print the token or write it into a note or file.
2. **Folders (desktop, no token).** When the folder `~/Notes Again Agent/` exists: read the user's notes as Markdown files in `Library/` (a read-only mirror: search it with grep, never edit it), and add notes by saving a Markdown file in `Inbox/`. Notes Again imports it within seconds and moves it to `Inbox/.imported/` (or `Inbox/.failed/` with an `.error.txt` explaining why). See "Inbox files" below. Edits to existing notes need the API.
3. **Link (create only).** `open "notesagain://new?title=T&text=BODY"` (macOS; `xdg-open` on Linux, `start` on Windows) opens a pre-filled note the user saves. URL-encode the values and keep it short. Use it only when 1 and 2 are not available.

If none works, tell the user to open Notes Again > Settings > AI and switch on agent access, and stop.

```sh
sh scripts/na.sh GET "/api/search?q=raft%20consensus&limit=10"
sh scripts/na.sh GET /api/notes/42
```

Send JSON bodies as one argument. For long Markdown, write the JSON to a file with a tool that escapes it properly and pass `@file.json` as the body.

## Inbox files

A file in `Inbox/` becomes one note. Optional frontmatter, written exactly like this:

```markdown
---
title: "Leader election"
project: "Raft"
tags: ["distributed-systems", "consensus"]
status: note-only
difficulty: medium
---

Body in Markdown.
```

- `tags` must be a JSON array. `status` is `note-only` (default if omitted), `in-review` or `paused`. `difficulty` is `easy`, `medium` or `hard`, and only matters in review.
- A first `# Heading` becomes the title if there is no `title`. Without either, the file name is the title.
- A subfolder name is the project: `Inbox/Raft/leader-election.md`.
- Write the file once, completely. Do not rewrite a file after saving; it is imported and moved. Images need absolute URLs; local images are not copied.
- Keep one note per file, under 2 MB. A file whose `uid` is already in the library is refused.

## What a note is

`id` (number, used in URLs), `uid` (stable across devices, used in links), `name`, `content` (Markdown), `tags`, `project`, `in_review`, `paused_at`, `reminders`.

- **Note only**: `in_review: false`. Reference material, never scheduled.
- **In review**: scheduled for review; has a pending reminder and a difficulty tag.
- **Paused**: in review but on hold.

Default to **Note only** unless the user asked for review or flashcards.

## Find

- `GET /api/search?q=TEXT&limit=20` returns `{notes, projects, tags}`; each note hit has `id`, `uid`, `title`, `snippet`, `project`, `status`.
- Lists return `{items, total}`. `GET /api/notes/list?search=TEXT&project_id=N&tag_id=N&status=active|paused|note-only&sort=due|name|created&order=asc|desc&limit=N&offset=N`
- `GET /api/notes/due` notes due for review now; `project_id=N` limits it to one project.
- `GET /api/notes/{id}` full note. `GET /api/notes/{id}/markdown` the note as Markdown with frontmatter.
- `GET /api/notes/{id}/backlinks` notes linking here.
- `GET /api/projects/list`, `GET /api/tags/list`.

Search before you create so you do not duplicate a note (grep `Library/` or use the search endpoint). Read a note in full before you edit it.

## Create

`POST /api/notes/create`

```json
{
  "name": "Title",
  "content": "# Title\n\nBody in Markdown",
  "project_id": 3,
  "tag_ids": [5, 8],
  "in_review": false
}
```

- `in_review` defaults to **true**; pass `false` for Note only. Difficulty (`"easy"|"medium"|"hard"`) only matters for notes in review and defaults to medium.
- `first_reminder_at` (ISO 8601, UTC) sets the first review; otherwise a note in review is due immediately.
- Projects and tags: look them up with the list endpoints, create missing ones with `POST /api/projects/create` or `/api/tags/create` (`{"name": "..."}`), and reuse existing names. Do not create near-duplicates.

## Edit

`PATCH /api/notes/{id}` with `{"name": "...", "content": "..."}`. It replaces both fields, so send the whole current text with your change applied. Older text is kept in the note's history, but still confirm before rewriting a note the user wrote by hand. Prefer appending a section over rewriting.

Other changes: `PATCH /api/notes/{id}/project` `{"project_id": N|null}`, `PATCH /api/notes/{id}/status` `{"status": "active"|"paused"|"note-only"}`, `PATCH /api/notes/{id}/difficulty` `{"difficulty": "easy"|"medium"|"hard"}`, `POST /api/notes/{id}/tags/{tag_id}`.

## Write good notes

- Plain Markdown. Start with a clear title as the `name`; do not repeat it as frontmatter. A `name` may be a Markdown link (`[Title](https://…)`) and stays clickable.
- Link related notes as `[Title](note:UID)` using the other note's `uid`. Prefer `note:` links over wikilinks.
- Callouts (`> [!note]`, `> [!question]- foldable`), tables, task lists, footnotes and fenced code all render.
- Cite sources with real URLs. Never invent a quote, number or link.

## Boundaries

You cannot delete anything. If the user wants something removed, say so and let them do it in the app. Do not bulk edit or mass-create without telling the user the count first. Report what you changed with the note ids.

Related skills: `notes-again-research` (researched, sourced notes), `notes-again-decks` (review decks and quizzes) and `notes-again-server` (set up and look after a sync server).
