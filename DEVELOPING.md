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
npm run build
npm run test:browser
```

To run the browser tests on `fix-it-once.html` instead of the site, set `ONE_FILE` to `1`.

To test a browser you have installed, set `BROWSER` to `chrome`, `msedge` or `firefox`. In PowerShell:

```
$env:BROWSER = "msedge"; npm run test:browser
```

## Put it online for free

Later stages need two cross-origin isolation headers. `public/_headers` sets them, along with a rule that stops the page from sending anything to other sites. Cloudflare Pages and Netlify both read that file on their free plans. GitHub Pages can't set headers, so don't use it.

1. Run `npm run build`.
2. Upload the `dist` folder:
   - **Cloudflare Pages:** in the dashboard, create a Pages project by uploading files. Or run `npx wrangler pages deploy dist`.
   - **Netlify:** drop the folder on https://app.netlify.com/drop.
3. Open the site, press F12 and type `crossOriginIsolated` in the console. It should say `true`.

### Try it on a phone

The phone needs an `https` address, so a file copied to it can't be installed.

1. Put `dist` online as above, and open the address on the phone.
2. **Android, in Chrome:** tap **Install** on the start screen, or use the menu, then **Add to Home screen**.
   **iPhone or iPad, in Safari:** tap Share, then **Add to Home Screen**.
3. Open it from the Home Screen once while online. After that it opens without a connection.
4. Turn on flight mode, open it again, and open an SRT file from the phone's file picker.

`npm run build` also writes `sw.js`, which keeps the offline copy. A new version is fetched in the background and used once every window of the old one is closed.

## How the code is arranged

| Folder | What is in it |
|---|---|
| `src/core` | SRT and VTT files, timing shifts, the name book, series, samples, matching, near misses, learning and editing. Plain TypeScript with no React or browser code. |
| `src/platform` | What the app needs from the system: saving the name book, opening and saving files, small remembered choices, installing. `types.ts` has the interfaces and `browser.ts` the web version. |
| `src/hooks`, `src/components`, `src/App.tsx` | The React screens. |

### Moving to a desktop app with Tauri

The core and the screens can stay as they are. You would:

1. Add a Tauri project that loads `dist`.
2. Write `src/platform/tauri.ts` with the same interfaces, using Tauri's file dialogs and a file or its store for the name book. Choose it in `src/platform/index.ts`.
3. Set the rules from `public/_headers` in Tauri's own configuration, because that file is only read by web hosts.

Interfaces for model downloads and workers will be added with the stages that need them.

## Licences

The app is MIT, see `LICENSE`. Licences of the software and fonts it includes are in `public/THIRD-PARTY-NOTICES.txt`. Run `npm run notices` after changing dependencies.
