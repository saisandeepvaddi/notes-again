---
name: notes-again-decks
description: Interview the user about the deck they want, then build it in Notes Again (a project of short notes scheduled for spaced repetition), and quiz the user or record their review ratings. Use when the user asks for flashcards, a deck, study notes to remember, a quiz, or to review what is due.
---

# Decks and review

Requires the `notes-again` skill (connection, API, note format). Read it first.

A **deck** in Notes Again is a project whose notes are in review. Each note is one small thing to review. There is no separate card type: a card is a note, and its shape is whatever the interview settles.

## Interview first

Create nothing until the user confirms the plan, even when the request sounds complete ("make a deck of X"). A request names the material, not what the cards should look like.

Interview the user in **rounds**. A round is every question you can ask now without guessing at an answer you have not heard. Number the questions, give your recommended answer to each, word them so "yes" accepts it, then wait. Questions that depend on an open answer go in a later round. Keep asking until nothing is left to assume.

Look facts up yourself (existing projects, tags and notes, the source material, official links). Ask the user only for decisions.

```
**Q1 - Purpose**: Should each card test your memory, or point you to something to practise?

Recommended: practise. These are problems to solve, so a hidden answer adds little.
```

Cover these, skipping what the user already said:

- **Purpose**: recall facts, practise a task elsewhere (solve, read, watch), or reference with no review.
- **Source and scope**: which list or document, all of it or a subset, and how many cards.
- **Title**: the wording, and whether it links to the source.
- **Body**: question with a hidden answer, a plain line, cloze, or empty; what else it carries; whether the user wants to write or check the answers.
- **Organisation**: project name, which tags and what they group by, difficulty.
- **Schedule**: in review or Note only, and how many new cards a day.

## Agree on samples

Show two or three finished cards (title, body, project, tags), picked to cover the awkward cases. When the connection works, create only those, ask the user to open them in the app, and fix them until the user says they look right. Then state the total count and schedule, and wait for a yes before creating the rest.

## Create the cards

Write **one idea per note**. For a deck you compose from a document, 10 to 30 cards is normal; a list the user supplies keeps its own length.

Create each with `POST /api/notes/create`, the deck's `project_id`, the agreed `tag_ids`, `in_review` and difficulty (`"easy"`, `"medium"` default, `"hard"`). Spread first reviews with `first_reminder_at` as agreed. Without the API, save one file per card in `Inbox/<Deck name>/` with the matching frontmatter (see the `notes-again` skill); tell the user that samples and later fixes are limited, because imported files cannot be edited. Quizzing and rating need the API.

How text renders:

- A link in the title: set `name` to `[Idempotent](https://example.com/page)`. The title is clickable in the app.
- Callout title lines (`> [!question] ...`) are headings. Keep links and long text on the lines below them.

A question-and-answer card, when that is what the user chose:

```markdown
> [!question]
> What does idempotent mean for an HTTP method?

> [!success]- Answer
> Repeating the same request leaves the server in the same state as sending it once.

Source: [MDN](https://developer.mozilla.org/en-US/docs/Glossary/Idempotent)
```

Say which parts came from a source and which you wrote and have not verified. Report the deck name, the number of cards and one sample.

## Quiz and review

1. `GET /api/notes/due` lists what is due now (paged with `limit` and `offset`; it has no project filter). For one deck, use `GET /api/notes/list?project_id=N&status=active&sort=due` and keep notes whose pending reminder's `remind_at` is in the past. Work through them, a few at a time.
2. For each: show only the question part, wait for the user's answer, then reveal the answer and judge it honestly.
3. Ask the user to rate it, or propose one and let them overrule it: `again` (missed), `hard`, `good`, `easy`.
4. Record it: find the note's pending reminder (`reminders` entry with `reviewed_at` null) and call

```sh
sh ../notes-again/scripts/na.sh PATCH /api/notes/reminders/REMINDER_ID/now '{"action":"review","rating":"good"}'
```

The server schedules the next review. Preview the intervals with `GET /api/notes/{id}/intervals`. To undo a mistaken rating, send `{"action":"undo_review"}` to the same reminder.

Only record a rating the user gave or agreed to. Never rate on their behalf in bulk.

## Improve a deck

When a card is confusing or two cards overlap, propose a rewrite and apply it with `PATCH /api/notes/{id}` after the user agrees. Split cards that test two things. You cannot delete cards: list the ones to remove and let the user do it.
