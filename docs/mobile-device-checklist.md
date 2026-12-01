# iPhone checklist

Things that cannot be verified without a real phone. Run through this after building to your own iPhone, and write the result next to each line.

## Build and install

1. Connect the iPhone, trust the computer, and turn on Developer Mode (Settings → Privacy & Security).
2. From the repo root: `sh mobile/scripts/build-ios-device.sh`. It builds the Rust library for iOS, installs the pods, generates `ios/` and runs a Release build to the connected device with your Apple ID's automatic signing. The first run asks for a team in Xcode.
3. Open the app once while online so iOS can finish provisioning.

## Speed (write the numbers down)

- [ ] Cold start to a usable Today screen: ____ s (budget 2 s with a small library, 4 s with 10,000 notes).
- [ ] Open a long note and start typing: ____ s.
- [ ] Scroll the notes list with a large library (import the desktop's library first): smooth / janky.
- [ ] Airplane mode: the app opens, notes open, edits save and sync later.

## Sync with the desktop

- [ ] Pair with the desktop (Settings → Phone & extension → Pair a phone), then edit a note on each device and confirm both edits arrive.
- [ ] Edit the same note on both while offline; the "Changed in two places" picker appears and keeps both.
- [ ] Attach a photo on the phone; it appears on the desktop (and the other way round).

## Reading and writing

- [ ] A clipped article renders: callouts, tables, code, math, Mermaid.
- [ ] The editor keeps a note with a callout, `<details>`, a comment and a link exactly as written (edit the last paragraph and compare the source on the desktop).
- [ ] The keyboard toolbar works in the editor.

## Share into the app

- [ ] In Safari, share a page → Notes Again: a Note only appears with the URL, title and source details.
- [ ] Share selected text: it is added to that note.
- [ ] Share a photo: it becomes an attachment on a new Note only.

## AI

- [ ] Settings → AI: turning it off hides the AI entries and a chat request is refused.
- [ ] With a key: Discuss this note answers and the answer can be saved as a note.
