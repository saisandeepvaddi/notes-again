# Notes Again mobile

Expo SDK 57 app (React Native 0.86, Expo Router, TanStack Query, Zod 4). Its own pnpm root. The repo-root [AGENTS.md](../AGENTS.md) conventions apply here too (no code comments; run formatters only on files you touch).

## Expo changes every SDK

Don't trust remembered Expo or React Native APIs. Check the `expo` major in `package.json` and read the versioned docs (`https://docs.expo.dev/versions/v57.0.0/`). The installed `.d.ts` files are the final word. Add dependencies with `npx expo install <pkg>`, not `pnpm add`, so versions match the SDK.

## Layout

- `src/app/`: routes only. `connect` shows when there's no stored connection, `(app)` when there is (`Stack.Protected` in `src/app/_layout.tsx`). `(app)/(tabs)` holds the native tabs. Today and Notes share one stack layout through the `(index,notes)` group. The tabs are Today, Notes, Projects and Settings; Projects (`(projects)`) lists projects and `project/[id]` shows one project's notes, with its own new note, search, sort, pause and delete. Pause and delete for a project or tag come from `hooks/use-group-menu.ts`, shared with `organize`. A native `ActionMenu` sizes to its content, so a card used as its trigger needs an explicit width. Note detail, review and new note sit on the `(app)` stack so they cover the tab bar.
- `src/screens/`: screen bodies the routes render.
- `src/api/`: `client.ts` (fetch + Zod parsing, bearer token, 401 → back to Connect, falls back to a connection's `fallbackUrl` when the server can't be reached), `connection-store.ts` (SecureStore), `connect.ts` (server probe and sign-in), `notes.ts` (note query hooks), `library.ts` (trash, projects and tags, bulk actions, settings, import/export). Query keys use the web app's families (`["notes"]`, `["due-notes"]`, `["trashed-notes"]`, `["projects"]`, `["tags"]`).
- Screens on the `(app)` stack beyond notes and review: `trash`, `organize` (projects & tags), `transfer` (import & export), all reached from Settings. Row actions use `ActionMenu` (`@expo/ui/community/menu`, a native menu on both platforms) because Android's `Alert` shows at most three buttons; keep `Alert` for confirmations.
- `src/components/note-markdown.tsx` is an Expo DOM component (`"use dom"`): note bodies render in a webview with the same `markdown-exit` + Shiki setup and `.markdown-content` styles as the web app's `NoteContent`. It reports its height back through `onHeight`, because `matchContents` collapses inside a ScrollView.
- `src/components/rich-editor/` is the note editor, the same MDXEditor setup as the web app's `MarkdownEditor`, running in an Expo DOM component. Note detail edits in place and autosaves (`use-note-autosave.ts`, 800 ms like the web app); new notes use it with an explicit Save. The native keyboard toolbar drives the editor through `useDOMImperativeHandle`, and the DOM side reports format state, focus, caret and height back. `EditorBridge` holds the native refs (React Compiler rejects refs passed around in plain objects). `lexical` and `@lexical/link` are pinned to the version MDXEditor resolves; a second copy breaks editor commands. Keyboard tracking comes from `react-native-keyboard-controller` (`KeyboardProvider` wraps the root layout).
- `src/theme.ts`: the web app's tokens (DESIGN.md) as hex values for light and dark.
- `src/hooks/use-new-note-draft.ts` stores one unfinished note in the device's documents directory, using a temporary file and replacement. It shares the pure draft schema with web; drafts stay on the device and out of sync. `src/utils/note-save-queue.ts` serializes autosaves; sharing, deletion and guarded navigation must await `flush()` and handle rejection.

## On-device server

`modules/notes-core` is a local Expo module that links the Rust `notes-again-server` crate (`modules/notes-core/rust`, a `staticlib`/`cdylib` with a C ABI for iOS and JNI exports for Android). The native side starts it in desktop mode on `127.0.0.1` as early as it can (an `ExpoAppDelegateSubscriber` at `didFinishLaunching` on iOS, module creation on Android) with a per-launch secret generated natively, and `src/api/local-server.ts` asks for its port and secret, and `connection.tsx` keeps a `local` connection whose token is that secret (the server accepts it as a bearer token). Everything the screens do goes through that local server, so the phone has the desktop's database, scheduling and sync code. Sync settings use the desktop endpoints (`/api/sync/*`, `src/api/sync.ts`). When the app comes back to the foreground it checks `/healthz`, restarts the server if iOS dropped it, and syncs; going to the background also syncs so offline edits are pushed before iOS suspends the app.

- Build the library before a native build: `modules/notes-core/scripts/build-ios.sh` (XCFramework with device and arm64/x86_64 simulator slices, gitignored; rerun `pod install` after it changes slices) or `build-android.sh` (`jniLibs`, needs `cargo-ndk` and the NDK). `.github/workflows/mobile-native.yml` builds both.
- `ios/` and `android/` are generated by `npx expo prebuild` and not committed.
- `requireOptionalNativeModule` keeps Expo Go working: without the module the app uses the old remote connection flow (`connect`, `scan`).

## Share into the app

`expo-share-intent` (config plugin in `app.json`, iOS only) adds a "Save to Notes Again" share extension. `src/share/share-note.ts` turns a shared URL, text or images into a Note only (URL notes get the extension's `source_url` and `captured_at` frontmatter); `src/share/share-in.tsx` saves it through the on-device server, attaches shared images and opens the note. The extension needs an Apple team and App Group at build time, so it is only checked by running `expo prebuild` (it generates the `SavetoNotesAgain` target), not on a device. `mobile/scripts/build-ios-device.sh` builds to a connected iPhone and [docs/mobile-device-checklist.md](../docs/mobile-device-checklist.md) is what to verify there.

## Sharing code with the web app

`@web/*` maps to `../frontend/src/*`. Import only pure modules from it. `metro.config.js` resolves bare imports in those files (like `zod`) from `mobile/node_modules`, and `tsconfig.json` maps `zod` to the app's copy so types line up. A shared file that picks up a `@/` import or a web-only package breaks the mobile bundle.

## Design

Follow [DESIGN.md](../DESIGN.md), sized for touch: 44pt minimum targets, 15–17pt body text, Geist for chrome and headings, Geist Mono for code, and the reading font for note titles and note bodies, green only for action, selection and focus, flat cards with hairline borders, pill badges for difficulty, rating and tags. The reading font is a per-device choice in Settings (`useReadingFont`, Geist or Literata): text that shows note content takes `<AppText reading>`, title inputs use `family.semibold`, and the DOM markdown and editor components get it as the `font` prop.

## Known platform quirks

- A `RefreshControl` whose `refreshing` follows a query sticks over the large title on iOS when the refetch happens off screen. Use `usePullRefresh` so only a pull shows the spinner.
- iOS 26: a header button that returns `null` and later renders again can stay blank. Keep it mounted and disable it instead (`Select` on Notes).
- iOS 26: setting `headerStyle.backgroundColor` hides large titles. The header picks up the paper color from the navigation theme instead.
- A simulator build made with `CODE_SIGNING_ALLOWED=NO` has no keychain, so everything in SecureStore silently fails to save. Pass `CODE_SIGN_IDENTITY=-` when testing a setting.
- `<Link asChild>` drops a `Pressable`'s function `style`, so rows navigate with `router.push`.

## Verify

`pnpm check:ios-export` runs a production iOS export and checks that the note renderer and editor HTML reference existing bundled resources. Metro sets `EXPO_NO_BUNDLE_SPLITTING=1` by default because Expo CLI 57.0.33 renames DOM artifacts without updating their dependency references; re-evaluate this opt-out on an SDK/CLI upgrade.

`pnpm check:ios-ui` builds an unsigned release app and runs `mobile/e2e/WritingSafetyTests.swift` through XCTest on a newly created, disposable simulator. It needs Xcode, an installed iPhone runtime, CocoaPods' Ruby `xcodeproj` gem, generated `ios/`, pods and the Rust XCFramework. The script deletes only the simulator it created and prints the retained build/test artifact directory. The tests refuse to run on a simulator not named for writing-safety auditing. Set `IOS_UI_BUILD_DIR` to reuse an existing DerivedData directory. The runner checks shared Markdown through the simulator clipboard, not the test runner's separate pasteboard access.

`pnpm typecheck`, `pnpm lint`, and `npx expo-doctor` after dependency or `app.json` changes (pnpm 12's own `pnpm doctor` shadows the script). Run the app against a throwaway backend (`DB_PATH=/tmp/x.db ADMIN_PASSWORD=… cargo run --manifest-path server/Cargo.toml -- serve --host 0.0.0.0 --port 8300`) and check the screen you changed in a simulator.
