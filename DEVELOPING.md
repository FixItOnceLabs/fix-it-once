# Developing Fix It Once

## Good to know

- Only your name book is kept between visits. Export your subtitles before you close the page.
- The name book belongs to one browser on one device. Export it as JSON or CSV to move it. The JSON file holds everything.
- Corrections saved by version 0.1 move into the name book the first time it opens. The old copy is left where it was, in the `fix-once` database.
- A blank line inside a subtitle is removed when you edit it, because blank lines separate subtitles.
- VTT files export with their styles, notes and settings. Only line endings change, to the plain kind. Converting between SRT and VTT keeps times and bold, italic and underline, and drops what the other format can't hold.
- Two misspelled words side by side are saved as one phrase.
- Near misses are found by sound, for names in Latin letters with a capital and at least five letters. Everyday English words are never taken for a name, apart from two that together sound exactly like one ("glow berry"). They start unticked in the review list.
- A name split over two subtitles isn't found.
- A series' names are used on top of the main ones, and win where both know a spelling. What you correct while a series is open is saved to it, unless the name is already in the main book. The JSON and CSV files hold every series.
- The sample has its own name book, which is never saved.
- A timing shift stops before zero, and before the line in front of it. Times keep the way they were written.
- Safari deletes what a site saved after about 7 days of use without a visit to it, unless the site is on the Home Screen. So there the backup reminder comes sooner. An app on the Home Screen of an iPhone has its own storage: back up in Safari and import the file in the app.
- In text without spaces, such as Chinese or Thai, a saved word can also match inside a longer word.
- Speech-to-text is only in the hosted version, because the one-file version may not connect to anything. Nothing is saved until you export.
- The name hints are the 32 most useful names: the open series first, then those misspelled most often. Names that are one everyday word, or under four letters, are left out. Strong is 2, because 3 and more wrote names nobody said on real recordings.
- If the browser removes the saved language pack, the app asks to download it again.
- It needs a recent browser: about Chrome or Edge 111, Firefox 128 or Safari 16.4, or later. Older ones show a message.

## Run it

You need Node.js 22.12 or later.

```
npm install
npm run dev
```

`npm run build` writes the finished site to `dist`.

`npm run one-file` writes `fix-it-once.html`, the whole app in one file that opens without a server. Run it again after any change, because people download that file. In Firefox, moving the file to another folder starts a new name book.

## Test it

```
npm test                          # core logic, no browser
npx playwright install chromium   # once
npm run test:pack                 # once, 33 MB: the English language pack
npm run build
npm run test:browser
```

To run the browser tests on `fix-it-once.html` instead of the site, set `ONE_FILE` to `1`.

To test a browser you have installed, set `BROWSER` to `chrome`, `msedge` or `firefox`. In PowerShell:

```
$env:BROWSER = "msedge"; npm run test:browser
```

## Put it online for free

Speech-to-text is several times faster with two cross-origin isolation headers. `public/_headers` sets them, along with a rule that only lets the page connect to itself and to Hugging Face, for the language packs.

**GitHub Pages** hosts the public copy at https://fixitoncelabs.github.io/fix-it-once/. Every push to `main` publishes it, then checks it in Chrome (`.github/workflows/pages.yml`). GitHub Pages can't send headers, so `sw.js` adds them, and a first visit loads twice. To host your own copy this way, choose **GitHub Actions** as the source in the repository's Pages settings.

Cloudflare Pages and Netlify read `public/_headers` themselves, on their free plans:

1. Run `npm run build`.
2. Upload the `dist` folder:
   - **Cloudflare Pages:** in the dashboard, create a Pages project by uploading files. Or run `npx wrangler pages deploy dist`.
   - **Netlify:** drop the folder on https://app.netlify.com/drop.
3. Open the site, press F12 and type `crossOriginIsolated` in the console. It should say `true`.

### Try it on a phone

The phone needs an `https` address, so a file copied to it can't be installed.

1. Open https://fixitoncelabs.github.io/fix-it-once/, or your own copy, on the phone.
2. **Android, in Chrome:** tap **Install** on the start screen, or use the menu, then **Add to Home screen**.
   **iPhone or iPad, in Safari:** tap Share, then **Add to Home Screen**.
3. Open it from the Home Screen once while online. After that it opens without a connection.
4. Turn on flight mode, open it again, and open an SRT file from the phone's file picker.

`npm run build` also writes `sw.js`, which keeps the offline copy. A new version is fetched in the background and used once every window of the old one is closed.

## How the code is arranged

| Folder | What is in it |
|---|---|
| `src/core` | SRT and VTT files, timing shifts, the name book, series, samples, matching, near misses, learning and editing. For speech: changing the sample rate, choosing the hints, and turning words into subtitles. Plain TypeScript with no React or browser code. |
| `src/platform` | What the app needs from the system: saving the name book, opening and saving files, small remembered choices, installing, speech-to-text. `types.ts` has the interfaces, `browser.ts` the web version and `speech/` its worker. |
| `src/hooks`, `src/components`, `src/App.tsx` | The React screens. |

### Moving to a desktop app with Tauri

The core and the screens can stay as they are. You would:

1. Add a Tauri project that loads `dist`.
2. Write `src/platform/tauri.ts` with the same interfaces, using Tauri's file dialogs and a file or its store for the name book. Choose it in `src/platform/index.ts`.
3. Set the rules from `public/_headers` in Tauri's own configuration, because that file is only read by web hosts.

The `Speech` interface can stay on the web worker, or call TinyASR's Rust library directly.

### Speech-to-text

- `public/tinyasr` holds TinyASR's own WebAssembly files from commit `388ffb2` (1 January 2027, Apache 2.0). The project has no version tags. `download.ts` and `core/speech.ts` list the SHA-256 of every file, and a file that doesn't match is refused.
- The language packs come from one fixed version of `TelegramMessenger/TinyASR` on Hugging Face, and are kept in the browser's cache `tinyasr-packs`.
- To update: replace the files, then the commit, the Hugging Face version and the SHA-256 values.
- In Telugu TinyASR leaves out most of a long recording. So `engine.ts` gives it pieces of 4 to 8 seconds, and `download.ts` changes one number in the pack after checking it (`skips` in `core/speech.ts`). `REPORT-TELUGU.md` has the measurements. Look at both again when the pack changes.
- `speech/index.ts` starts a new worker for each job and ends it afterwards, so cancelling or a crash leaves nothing behind. `sound.ts` reads the file bit by bit with Mediabunny, `engine.ts` talks to TinyASR, and `helper.ts` is one of up to three extra threads. An iPhone or iPad gets none, because they crash there, and if one crashes elsewhere the job starts again without them.

## Licences

The app is MIT, see `LICENSE`. TinyASR and its language packs are Apache 2.0, and Mediabunny is MPL 2.0. Licences of the software and fonts it includes are in `public/THIRD-PARTY-NOTICES.txt`. Run `npm run notices` after changing dependencies.
