---
name: notes-again-decks
description: Turn material into a review deck in Notes Again (a project of short, self-testing notes scheduled for spaced repetition), and quiz the user or record their review ratings. Use when the user asks for flashcards, a deck, study notes to remember, a quiz, or to review what is due.
---

# Decks and review

Requires the `notes-again` skill (connection, API, note format). Read it first.

A **deck** in Notes Again is a project whose notes are in review. Each note is one small thing to recall. There is no separate card type: a card is a note with a question and a foldable answer.

## Build a deck

1. Get the material: the user's note, a document, or something you researched (use `notes-again-research` first for new topics).
2. Pick or create a project named for the deck. Reuse an existing project when one fits.
3. Write cards, **one fact or idea per note**, 10 to 30 for a normal source. Fewer, better cards beat many vague ones.
4. Create each with `POST /api/notes/create` and `"in_review": true`, the deck's `project_id`, and a difficulty that fits (`"easy"`, `"medium"` default, `"hard"`). Without the API, save one file per card in `Inbox/<Deck name>/` with `status: in-review` in the frontmatter (see the `notes-again` skill). Quizzing and rating need the API.

Card shape:

```markdown
> [!question] What does idempotent mean for an HTTP method?

> [!success]- Answer
> Repeating the same request leaves the server in the same state as sending it once. `PUT` and `DELETE` are idempotent; `POST` is not.

Source: [MDN](https://developer.mozilla.org/en-US/docs/Glossary/Idempotent)
```

Name each note after the question or term so it is findable (`name`: "Idempotent HTTP methods"). Use cloze style (`The ___ header controls caching.`) only when a question reads worse. Add a source link when the card came from one. Spread first reviews with `first_reminder_at` (a few cards per day) when the deck is large, or leave the default to make them due now.

Tell the user the deck name, the number of cards, and one sample.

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
