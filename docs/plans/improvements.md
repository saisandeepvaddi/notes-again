# Improvements found in the December 2026 audit

Audited on 2026-12-21 at `desktop-v0.2.0-alpha.7`. Items 1 to 9 were done the same day for `desktop-v0.2.0-alpha.9`, and 10 and 11 right after it; the rest is open.

How it was checked: the built web app on a throwaway database with 3,001 notes, driven in Chromium (light, dark, phone width) with axe, plus reading the code, release files and dependency audits. **Seen** means reproduced; **Code** means read, not run. Not covered: the desktop window itself, Ubuntu, a physical phone, live AI providers, sync under load.

Effort: S is one sitting, M is a phase, L is several phases.

## 1. Broken now (fixed in alpha 9)

| # | Problem | Evidence | Fix | Effort |
|---|---|---|---|---|
| 1 | **Alphas never update themselves.** The updater reads GitHub's `releases/latest`, which skips pre-releases and still serves 0.1.2. Every alpha also calls itself `0.2.0`, so alpha 6 cannot see alpha 7, and alpha users would not be offered the final 0.2.0. | Seen in the published `latest.json` files, `set-desktop-version.mjs` | Keep the pre-release part in the version (the Windows `.msi` needs a numeric form), and give alphas their own update address. Existing alphas need one manual install. | M |
| 2 | **Review says "Session complete" when loading the next batch fails**, with notes still due. | Seen; `ReviewSession.tsx` `advance` | Show an error with Retry, as the phone does. | S |
| 3 | **A new note keeps the last project.** Press `n` in a project, leave without typing, and the next new note anywhere starts in that project, marked "Draft restored". Added in alpha 7. | Seen | A project that came from the filter alone is not a draft. | S |
| 4 | **Starting a note from a project moves an unfinished draft into it.** Added in alpha 7. | Seen | Leave a draft that has text alone, or ask. | S |
| 5 | **Editing during review loses the session.** After `e` and Back, progress and the results list restart at 0. | Seen | Keep session state outside the page component. | S |
| 6 | **Creating a note returns to the unfiltered list**, not the project it was started from. | Seen | Return to the last list. | S |
| 7 | **The Aa menu can't scroll.** It is about 650 px tall and the window can be 400 px, so the lower rows become unreachable. The new border and width rows made it taller. | Measured | Limit height and scroll. | S |
| 8 | The macOS command-line download is missing from alpha 7: GitHub had no free Mac runner. | Seen | Rerun that job. | S |

## 2. Review, the core of the product

| # | Gap | Why it matters | Effort |
|---|---|---|---|
| 9 | **Done: recall step.** Review showed the whole note next to "How well did you remember this?" | You rate recognition, not recall, which weakens both the practice and the schedule. A review session now shows the title first, then Space or "Show note", then the ratings. Owner's rule: only in a review session; notes opened from a list, card or link, and Note only notes, always show in full. | M |
| 10 | **Done: one project, daily limit.** There was no review by project or tag, and no daily limit; a backlog shows as "3,001 left". | Large backlogs put people off. Review a project from the sidebar, its list or the picker on Review; the limit is in Settings > Review, per device. Review by tag is still open. | M |
| 11 | **Done: Again repeats in the session.** On a new note, Again and Hard give the same 24 hours. | It now comes back after 5 other cards as practice, without changing the schedule. | M |
| 12 | **Scheduling is fixed** at 90% retention with stock FSRS weights (`fsrs.rs`). | Offer a retention setting first. Fitting weights to the owner's history can wait until there is enough of it. | S, then L |
| 13 | Nothing flags notes that keep failing. | List them, suggest splitting or rewriting; Ask AI already makes questions. | M |
| 14 | No hidden words (cloze) inside a note. | Fits freeform notes better than separate cards. Do after 9. | M |

## 3. Speed

| # | Finding | Fix | Effort |
|---|---|---|---|
| 15 | **Long notes freeze Edit.** A 121 KB note with 400 code blocks, tables and callouts blocked the page for 6 to 8 s, against about 0.3 s in Read. This is an extreme note; ordinary ones had no long tasks. | Open very long notes in Read, load Edit on request, and only build blocks near the screen. | S, then L |
| 16 | **The server doesn't compress anything.** Pages transfer 1.4 to 3.7 MB; the main script alone is 1.18 MB. No effect on the desktop, noticeable on a self-hosted server over the internet. | Compress responses and store pre-compressed assets. Leave event streams alone. | S |
| 17 | The main script is one 1.18 MB file. | Find what can load later. | M |

The API is fast: due notes, statistics and search each answered in 10 ms or less.

## 4. Security

No critical problem was found. Script injection through a note was blocked in the test.

| # | Finding | Fix | Effort |
|---|---|---|---|
| 18 | GitHub secret scanning, push protection and Dependabot are off on a public repo, and there is no `SECURITY.md`. | Turn on; needs the owner's yes. | S |
| 19 | No script policy (`script-src`) on the web app, and the desktop has `csp: null`. The sanitizer is the only barrier, and the desktop page can call native commands. | Add one with hashes for the four inline scripts. | M |
| 20 | Remote images in notes load automatically, so a clipped or imported note can tell its source when it is opened. | "Load remote images: always / ask". | M |
| 21 | Notes may carry inline styles that place content outside the note (a test block covered the list). | Drop positioning styles in `sanitize.ts`. | S |
| 22 | Dependency alerts: mobile 12 (2 high), frontend 3 (1 high). The high ones are in build tools or unused Firebase code; most are already listed as accepted in [release-hardening.md](release-hardening.md). | Update what the parents allow. Add `cargo audit`, which is not installed here. | S |

## 5. Polish and accessibility

| # | Finding | Effort |
|---|---|---|
| 23 | Tables in Edit always show row, column and delete controls, so a 2-row table looks like 4. Show them on hover or focus. | S |
| 24 | Callouts in Edit show the preview and the raw text together with large gaps. Show the source only while editing it. | S |
| 25 | Screen readers: three unnamed buttons and five unnamed fields in the editor; the new-note page has no heading; the sidebar is not a landmark. | S |
| 26 | The active sidebar item's green text is 4.2:1 in light mode; 4.5:1 is the minimum. Some code colours are lower (3.5:1). | S |
| 27 | Statistics shows empty chart areas before the first review. | S |
| 28 | Phone: check VoiceOver labels and large text, open since the hardening phase. | M |

## 6. Features worth considering

| # | Idea | Effort |
|---|---|---|
| 29 | Phone parity: display options first, then the end-of-review list, suggestion cards, Chat, Markdown export. | L |
| 30 | Saved filters in the sidebar ("Rust, hard, due"). | M |
| 31 | Highlight a passage while reading and turn it into a question. | L |
| 32 | Resize the note column by dragging its edge (the width slider already stores the value). | M |
| 33 | An MCP server for the owner's agents, next to the current skills and API token. | M |

## 7. Engineering

| # | Finding | Effort |
|---|---|---|
| 34 | Checks don't run on push; every workflow is manual, and a tag builds without running the tests. Gate releases on the test workflows. | S |
| 35 | Desktop link opening, the updater and Ubuntu have no automated or manual test. A short per-release checklist would have caught item 1. | S |
| 36 | `NoteDetail.tsx` is 982 lines and holds most note behaviour. Split it when it is next changed. | M |
| 37 | `docs/handoff.md` dates from 2026-11-09 and describes finished stages as next. | S |

## Suggested order

1. **Fixes:** 1 to 9 (done).
2. **Better review:** 10, 11, and the retention setting in 12.
3. **Quick wins:** 16, 18, 21, 23 to 27, 34.
4. **Then choose:** long notes (15), script policy (19), phone parity (29).
