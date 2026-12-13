# Release hardening

Pass over the app before the first stable release (started 2026-12-13). Kept light on purpose; the deep passes are left for a local model.

## Done

- [x] Dependency advisories: updated, unused packages removed, no `latest` ranges.
- [x] Release workflows: third-party actions and `web-ext` pinned.
- [x] Desktop window only shows the app's own address.
- [x] Server refuses writes sent by other sites, sends frame and sniffing headers, caps signed-out request bodies.

## Needs the owner

- [ ] `notesagain.com` forwards every path to GitHub, so the Firefox add-on cannot update itself. Deploy `site/` or change `update_url`.
- [ ] GitHub: enable private vulnerability reporting, secret scanning, push protection and Dependabot alerts, then add `SECURITY.md`.
- [ ] Try by hand: ChatGPT and OpenRouter sign-in, Android on a device, the released installers, phone AI settings.

## Left for a later pass

- [ ] Full file-by-file security audit (`security-audit` skill, unit review). Only the desktop window, sign-in, tokens, phone access, imports, file editing and Markdown rendering were looked at.
- [ ] Code cleanup (`thermo-nuclear-code-quality-review`, `deslop`), pointed at the whole tree.
- [ ] UX and accessibility (`impeccable audit`, `web-design-guidelines`).
- [ ] A script policy (`script-src`) for the web pages; needs hashes for the inline theme scripts.

## Accepted

- `decode-uri-component` on the phone: the fix is a new major version that `query-string` under `expo-router` does not take.
- `rsa`, `curve25519-dalek`, `crypto-bigint` advisories: only used to verify signatures.
- `libsqlite3-sys` RUSTSEC-2026-0459: waits for a newer `sqlx`; needs a crafted database and `-wal` pair on disk.
- Remaining `katex`, `@grpc/grpc-js`, Expo CLI advisories: pinned by their parents, and not run on note content in the shipped app (`micromark-extension-math` parses math in the editor only).
