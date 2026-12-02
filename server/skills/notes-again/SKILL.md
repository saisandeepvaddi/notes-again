---
name: notes-again
description: Read, search, create and edit notes in the user's Notes Again library (a self-hosted Markdown notes app with spaced-repetition review). Use when the user mentions Notes Again, their notes, their library, a project or tag of notes, what is due for review, or asks to save, find, summarise or update something in their notes.
---

# Notes Again

Notes Again keeps Markdown notes in projects and tags, and resurfaces chosen notes for review on a schedule. You reach it through its HTTP API with an **agent token**: it can read, create and edit, and it cannot delete, export, change settings or touch AI keys.

## Connect

Two environment variables, created in Notes Again under Settings > AI > Agent skills:

- `NOTES_AGENT_URL`: the app's address, for example `http://127.0.0.1:47821` for the desktop app or your server's URL.
- `NOTES_AGENT_TOKEN`: starts with `nal_`.

Use `scripts/na.sh METHOD /api/path [json]` next to this file; it adds the header and fails on HTTP errors. If either variable is missing, tell the user how to create them and stop. Never print the token, never write it into a note or a file.

```sh
sh scripts/na.sh GET "/api/search?q=raft%20consensus&limit=10"
sh scripts/na.sh GET /api/notes/42
```

Send JSON bodies as one argument. For long Markdown, write the JSON to a file with a tool that escapes it properly and pass `@file.json` as the body.

## What a note is

`id` (number, used in URLs), `uid` (stable across devices, used in links), `name`, `content` (Markdown), `tags`, `project`, `in_review`, `paused_at`, `reminders`.

- **Note only**: `in_review: false`. Reference material, never scheduled.
- **In review**: scheduled for review; has a pending reminder and a difficulty tag.
- **Paused**: in review but on hold.

Default to **Note only** unless the user asked for review or flashcards.

## Find

- `GET /api/search?q=TEXT&limit=20` returns `{notes, projects, tags}`; each note hit has `id`, `uid`, `title`, `snippet`, `project`, `status`.
- Lists return `{items, total}`. `GET /api/notes/list?search=TEXT&project_id=N&tag_id=N&status=active|paused|note-only&sort=due|name|created&order=asc|desc&limit=N&offset=N`
- `GET /api/notes/due` notes due for review now.
- `GET /api/notes/{id}` full note. `GET /api/notes/{id}/markdown` the note as Markdown with frontmatter.
- `GET /api/notes/{id}/backlinks` notes linking here.
- `GET /api/projects/list`, `GET /api/tags/list`.

Search before you create so you do not duplicate a note. Read a note in full before you edit it.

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

- Plain Markdown. Start with a clear title as the `name`; do not repeat it as frontmatter.
- Link related notes as `[Title](note:UID)` using the other note's `uid`. Prefer `note:` links over wikilinks.
- Callouts (`> [!note]`, `> [!question]- foldable`), tables, task lists, footnotes and fenced code all render.
- Cite sources with real URLs. Never invent a quote, number or link.

## Boundaries

You cannot delete anything. If the user wants something removed, say so and let them do it in the app. Do not bulk edit or mass-create without telling the user the count first. Report what you changed with the note ids.

Related skills: `notes-again-research` (researched, sourced notes) and `notes-again-decks` (review decks and quizzes).
