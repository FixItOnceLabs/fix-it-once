# Stage 1 report: subtitle editor

Tested on 1 January 2027 on Linux. Every browser test was run twice: on the built site served with the same security headers as the real host, and on `fix-it-once.html` opened straight from disk.

| What was run | Site | One file |
|---|---|---|
| Unit tests of the core logic, no browser (46) | Pass | Same code |
| Browser tests in Chromium 159, the base of Chrome (28) | Pass | Pass |
| Browser tests in Microsoft Edge 159 (28) | Pass | Pass |
| Browser tests in Firefox 162 (28) | 26 pass, 2 not tested | 26 pass, 2 not tested |

The 2 not tested are phone simulations, which aren't available in Firefox.

## By feature

| Feature | Result | What was checked |
|---|---|---|
| Open, edit and export SRT | Pass | Export is identical when nothing was edited. Windows line endings, UTF-16 and Windows-1252 files, blank lines inside subtitles, empty and wrong files. |
| Correction memory | Pass | Saved words are there after each of 5 reloads. Use it, Skip, Fix all, Forget and Undo. |
| Matching in long words | Pass | `cat` is not found in `catalog`, nor `Zoe` in `Zoey`. |
| Accents and other scripts | Pass | Hindi, Telugu, Malay, Chinese, Japanese, Thai, Arabic, Cyrillic, and accents stored either way. |
| Word list export and import | Pass | An imported word never replaces one you already have. |
| Video and audio | Pass | WebM, MP4 and WAV play, follow the lines and jump to a line. |
| Nothing leaves the device | Pass | No requests to any other address in any recorded test. The whole flow also works with the network cut, and the page is blocked from sending to other sites. |
| Keyboard only | Pass | Opening and editing lines, suggestions, export and the shortcut list. |
| Accessibility check (axe) | Pass | No problems found in light or dark mode, on four screens. |
| Phone layout and touch | Pass | Simulated Pixel 7 and iPhone 14 in Chromium and Edge. Nothing overflows at 320 px wide. |
| Blocked storage, old browser, unplayable video | Pass | Each shows a clear message. |

## Speed with 2,000 lines and 200 saved words

Milliseconds, from one run of the site on a cloud machine. The one-file version took about the same. The limit set in the test is 1,000.

| Action | Chromium | Edge | Firefox |
|---|---|---|---|
| Open | 382 | 434 | 598 |
| Save an edit | 29 | 44 | 177 |
| Use it | 48 | 63 | 65 |
| Fix all | 48 | 46 | 176 |
| Undo | 31 | 30 | 57 |

## Not tested

- Safari. It only runs on Apple devices, and its engine was not tried in this stage.
- Real phones, Windows and Mac computers.
- Screen readers such as NVDA, JAWS and VoiceOver.
- Putting the site online. The steps are in `DEVELOPING.md`, and the headers were tested locally.
- The oldest browsers the app should accept. Only the versions above were run.

## Different from the design

- The strip under the video shows where the lines are and how dense they are, not a sound wave. The sound wave needs the audio reading planned for stage 2.
- The start screen asks for a subtitle file first, because making subtitles from a video is stage 2.

## Different from the one-page version

- **Fix all** is new, as approved in the design. So are undo, a warning before you leave with unsaved edits, and word list export and import.
- A correction made in two steps (`teh` to `th` to `the`) now also teaches `teh` to `the`.
- Words saved in the one-page version are not carried over, because browsers keep each address's storage separate.
