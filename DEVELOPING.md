# Developing Fix It Once

## Good to know

- Only your words are kept between visits. Export your subtitles before you close the page.
- Words belong to one browser on one device. Use the word list export to move them.
- A blank line inside a subtitle is removed, because SRT uses blank lines to separate subtitles.
- Two misspelled words side by side are saved as one phrase.
- In text without spaces, such as Chinese or Thai, a saved word can also match inside a longer word.
- It needs a recent browser: about Chrome or Edge 111, Firefox 128 or Safari 16.4, or later. Older ones show a message.

## Run it

You need Node.js 22.12 or later.

```
npm install
npm run dev
```

`npm run build` writes the finished site to `dist`.

`npm run one-file` writes `fix-it-once.html`, the whole app in one file that opens without a server. Run it again after any change, because people download that file. In Firefox, moving the file to another folder starts a new word list.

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

## How the code is arranged

| Folder | What is in it |
|---|---|
| `src/core` | SRT files, matching, learning and editing. Plain TypeScript with no React or browser code. |
| `src/platform` | What the app needs from the system: saving words, opening and saving files, the colour choice. `types.ts` has the interfaces and `browser.ts` the web version. |
| `src/hooks`, `src/components`, `src/App.tsx` | The React screens. |

### Moving to a desktop app with Tauri

The core and the screens can stay as they are. You would:

1. Add a Tauri project that loads `dist`.
2. Write `src/platform/tauri.ts` with the same interfaces, using Tauri's file dialogs and a file or its store for words. Choose it in `src/platform/index.ts`.
3. Set the rules from `public/_headers` in Tauri's own configuration, because that file is only read by web hosts.

Interfaces for model downloads and workers will be added with the stages that need them.

## Licences

The app is MIT, see `LICENSE`. Licences of the software and fonts it includes are in `public/THIRD-PARTY-NOTICES.txt`. Run `npm run notices` after changing dependencies.
