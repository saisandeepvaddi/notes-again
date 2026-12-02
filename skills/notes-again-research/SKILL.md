---
name: notes-again-research
description: Research a topic and save the result as sourced Markdown notes in the user's Notes Again library. Use when the user asks you to research, investigate, compare, summarise sources or "look into" something and keep it in their notes.
---

# Research into Notes Again

Requires the `notes-again` skill (connection, API, note format). Read it first.

## Process

1. **Scope.** Restate the question in one line. If it is ambiguous in a way that changes the research, ask once; otherwise proceed.
2. **Check the library.** Search Notes Again for the topic (`GET /api/search?q=...`). Read matching notes. Extend or link to them instead of duplicating; say what is already known.
3. **Research.** Use whatever web or file tools you have. Prefer primary sources, note the date of each, and keep the URL of everything you rely on. When sources disagree, record both.
4. **Write the notes.** One note per idea, not one giant dump:
   - A **summary note** (the answer first, then supporting detail, then open questions).
   - Optionally a few **concept notes** for things worth remembering on their own.
   - Link them: summary links to concepts with `[Title](note:UID)`, using the `uid` returned when you create each note.
5. **File them.** Through the API, or by saving files in `Inbox/<Project>/` when only the folders are available (links between notes need uids, so with folders link by title instead). Put them in one project named for the topic (reuse an existing project if it fits) and add one to three existing tags. Create **Note only** notes (`"in_review": false`) unless the user asked for review.
6. **Report.** List the notes you created with their ids and titles, the main finding in two sentences, and what you could not confirm.

## Summary note shape

```markdown
## Answer
Two or three sentences that stand alone.

## Details
- Claim, with the source: [Source title](https://example.com) (2026-03)

## Disagreement and gaps
What sources dispute, what is unverified.

## Sources
1. [Title](https://example.com), publisher, date
```

## Rules

- Every factual claim traces to a source you actually opened. No source, no claim; put it under gaps.
- Quote sparingly and mark quotes. Summarise in your own words.
- Do not store secrets, tokens or private data you came across.
- Create at most 8 notes in one run unless the user asked for more, and tell them the count.
- Never delete or overwrite the user's existing notes to make room; add a new note and link it.
