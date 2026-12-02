# Plan: AI workspace

Status: approved by the owner on 2026-11-30 (key storage and action scope below). Supersedes the Discuss and library-chat parts of [knowledge-workflow.md](knowledge-workflow.md) stages 3 and 5, which stay as the baseline.

## Why

Discuss and Chat work in mocked tests but could not be tried for real: on the web the API key lives in memory and vanishes on reload (Keychain only exists in the Mac app), only OpenAI and Anthropic are supported, answers are one-shot with fixed retrieval, and nothing is saved. The aim is one assistant that is easy to set up, can look things up in the notebook itself, and can propose changes you approve.

## Decisions

- Key storage: per-device, on the server, encrypted with a secret file kept next to the database (not in it), never synced, never in exports. A raw database backup alone does not reveal keys. Desktop keeps Keychain as an option.
- Actions: read and propose. The model may search and read notes through tools; every write (edit, new note, tags) is a proposal shown as a card with a diff that the owner accepts or rejects. Nothing is written on its own and schedules are never changed by the model.
- Providers: OpenAI, Anthropic, and any OpenAI-compatible endpoint (base URL, key optional), which covers local models for free testing. Base URLs must be https, or http on loopback or a private network.

## Phases

### 1. Setup that works

- [x] Server stores one provider config per device, encrypted (`/api/ai/config` get without key, put, delete).
- [x] Requests use the stored config; the browser never holds the key after saving.
- [x] OpenAI-compatible provider with base URL; optional key.
- [x] Test connection button with a clear result in Settings (Chat shows the form until a provider is saved).
- [x] Tests: encryption round trip, config never returned or logged, base URL validation, mock upstream.

### 2. One assistant, persisted

- [x] Library chats saved per device (`ai_threads`, `/api/ai/threads`), listed, reopened, deleted; not synced. Renaming and saving note-page Discuss turns are not done.
- [ ] One chat surface: a docked panel on the note page (scope: this note) and the Chat page (scope chips: note, selected notes, project, tag, library), same component.
- [ ] Larger, configurable output limit and conversation window; show usage.

### 3. Tools instead of fixed retrieval

- [ ] Provider tool calling for OpenAI, Anthropic and compatible servers, with a bounded loop (step and token budgets, cancel).
- [ ] Read tools: `search_notes`, `read_note`, `list_notes` (by project, tag, due), `due_today`. Results are untrusted data in the prompt.
- [ ] Sources panel lists every note the tools actually read; citations validated as today.

### 4. Proposals you approve

- [ ] Write tools only create proposals: `propose_edit` (diff against the current text), `propose_note`, `propose_tags`. Accepting applies a normal edit, so revisions and sync work unchanged; stale proposals (note changed since) are refused.
- [ ] Review helpers: generate questions from a note, grade a typed answer and suggest a rating you confirm.

### 5. Mobile

- [ ] Same stored config and chat on iOS through the on-device server.

## Guardrails

Keys never appear in logs, errors, notes, sync or exports. Note and clip text is untrusted. Tool loops are bounded and cancellable. Disclose what leaves the device. Use mock upstreams in tests; a live provider check is manual.

## Progress log

- 2026-11-30: Phase 1 on web and desktop: `/api/ai/config` (get, put, delete) and `/api/ai/test`; config sealed with ChaCha20-Poly1305 in `device_settings`, secret in `<db>.ai-key` (0600) beside the database; Discuss and Chat send `stored: true`. The macOS Keychain commands and the browser credential store are no longer used by the web app (mobile still uses its own). Server and Playwright tests use a mock upstream; not verified against a live provider or a local Ollama. Mobile still needs to adopt the stored config (Phase 5).
- 2026-11-30: Phase 2 (part): library chats persist and can be reopened or deleted from "Earlier chats". Still open: one shared chat component with the note panel, larger output limit, rename.
- 2026-12-02: Agent skills. `server/skills/` ships three SKILL.md folders (`notes-again`, `notes-again-research`, `notes-again-decks`) plus `scripts/na.sh`, embedded in the server and offered in Settings > AI (download ZIP, mint an `agent` token, copy the two environment variables). The `agent` token scope is an allow-list that reads, creates, edits and records reviews but never deletes, exports or reaches settings (unit and integration tests in `auth/tokens.rs` and `tests/auth.rs`). Not yet run by a real agent against a real library; try it in Claude Code with the unzipped skills and report what the agent gets wrong.
- 2026-12-02: Easier install. Skills moved to the repo-root `skills/` with a Claude Code marketplace (`.claude-plugin/`, validated with `claude plugin validate`) so `npx skills add saisandeepvaddi/notes-again` and `/plugin install notes-again@notes-again` work from GitHub; Settings > AI shows both commands plus the ZIP. Desktop gets one switch ("Let my AI agents use Notes Again"): token, `~/.config/notes-again/agent.json`, an `Inbox` folder that imports Markdown files and a read-only `Library` mirror, and a button that installs the skills into `~/.claude/skills`. Server and web users mint a token and copy one command. The `notesagain://new` link stays as the no-setup fallback. Tests: `server/tests/agent_access.rs` (inbox, duplicate uid, mirror) and the agent-scope tests. Not verified: the `npx skills` and `/plugin` installs against the real GitHub repo (they need this commit pushed), the desktop switch and folders in the real app, a real agent using the folders. The marketplace plugin's source is the repo root, so Claude Code caches the whole repo; split it into a subfolder plugin if that proves slow.
