# Report: VTT, name book and fix all matches

Version 0.2.0, tested on 1 January 2027 on Linux. Every browser test was run twice: on the built site, and on `fix-it-once.html` opened straight from disk.

| What was run | Site | One file |
|---|---|---|
| Unit tests of the core logic, no browser (86) | Pass | Same code |
| Browser tests in Chromium 159, the base of Chrome (33) | Pass | Pass |
| Browser tests in Microsoft Edge 159 (33) | Pass | Pass |
| Browser tests in Firefox 162 (33) | 31 pass, 2 not tested | 31 pass, 2 not tested |

The 2 not tested are phone simulations, which aren't available in Firefox.

## What changed

| Feature | Result | What was checked |
|---|---|---|
| VTT | Pass | Files with styles, notes, settings and word timings export without a character changed. Converting to and from SRT copies the times digit by digit. |
| Name book | Pass | Names, wrong spellings, notes, "keep as is" and spellings for four languages are there after a reload. Pasting a list, CSV and JSON both ways, and the backup reminder. |
| Moving saved corrections | Pass | Every correction from version 0.1 arrives, once only, and the old copy stays in place. |
| Fix all matches | Pass | Nothing changes until it is ticked and approved. Saved spellings start ticked. Near misses and capitals start unticked. One Undo reverses it all. |
| Everything from version 0.1 | Pass | The earlier tests still run, updated for the new buttons. |
| Phones, offline, accessibility | Pass | Simulated Pixel 7 and iPhone 14, the network cut off, and no problems found by axe on eight screens in light and dark. |

## Real videos

- 59 random videos were downloaded from the Multimedia Commons collection (Creative Commons videos from Flickr), plus two clips of Blender films. 58 of the 59 had sound. They were used only for testing and are not in this repository.
- TinyASR turned the speech into text, 2,132 words in all.
- The first version of near-miss matching flagged everyday words, such as "about" for Abbott and "camera" for Kumora. It now knows about 9,000 everyday words and leaves them alone.
- It also missed names with a wrong first sound. It now finds "Cafuna" for Tafuna and "Emerposa Grove" for Mariposa Grove.
- After those fixes, with 43 names in the book, it made 9 suggestions: 8 right, and 1 wrong ("Mimsy" for Mimi's). None of the 32 names that weren't in the videos was suggested.
- Seven videos were then played in the app in Chromium with their subtitles. All played, the exports were unchanged, and fixing a name changed only its own line.

These numbers helped set the rules, so new videos may do a little worse.

## Speed with 2,000 lines and 200 names

Milliseconds, from one run of the site on a cloud machine. The limit set in the test is 1,000.

| Action | Chromium | Edge | Firefox |
|---|---|---|---|
| Open | 403 | 568 | 680 |
| Save an edit | 40 | 45 | 258 |
| Use it | 48 | 85 | 115 |
| Fix all | 71 | 113 | 104 |
| Undo | 32 | 65 | 60 |

## Known limits

- A name split over two subtitles isn't found. This happened in one of the real videos.
- Near misses work for names in Latin letters with at least five letters. Saved wrong spellings work in any script.
- A name that is also an everyday word, such as Will or May, isn't suggested when only its capital is wrong.

## Not tested

- Safari, real phones, Windows and Mac computers, and screen readers.
- Putting it online on a real host.
- Real subtitles downloaded from YouTube or another caption service.
