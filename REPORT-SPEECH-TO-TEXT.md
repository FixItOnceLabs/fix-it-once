# Report: subtitles from video and audio

Version 0.4.0, tested on 1 January 2027 on Linux.

| What was run | Site | One file |
|---|---|---|
| Unit tests of the core logic, no browser (128) | Pass | Same code |
| Browser tests in Chromium 159, the base of Chrome (52 and 41) | Pass | Pass |
| Browser tests in Microsoft Edge 159 (52 and 41) | Pass | Pass |
| Browser tests in Firefox 162 (52 and 41) | 47 pass, 5 not tested | 38 pass, 3 not tested |

- The one-file version only edits subtitles, so the speech tests don't apply to it.
- Not tested in Firefox: four phone simulations, and speech-to-text without a connection.
- In the last full Firefox run, one older test failed because reloading the page had cancelled a font that was still loading. The test now ignores that. It passed 10 times in a row.

## Update: version 0.4.1, in Safari and online

| What was run | Result |
|---|---|
| https://fixitoncelabs.github.io/fix-it-once/ in Chrome, at computer and phone size: speech-to-text with the real download, installing, no connection (10 checks) | Pass |
| Safari 27.2 on macOS 15.8 and 26.7, on GitHub's Macs (9 checks) | Pass |
| Safari 26.2 on a simulated iPhone, iOS 26.2 (9 checks) | Pass |
| WebKitGTK 2.52 on Linux (9 checks) | Pass |
| Unit tests (128) | Pass |
| Browser tests of the site (53) | Chromium and Edge pass. Firefox: 48 pass, 5 not tested |
| Browser tests of the one file in Chromium (41) | Pass. One test first failed because it reloaded too soon after a change. It now waits. |

- **Fixed:** on an iPhone the extra threads crashed with "Out of bounds memory access", and subtitles only came after a 20 second wait. iPhones and iPads now use one core. If a thread crashes anywhere else, the job starts again without them at once.
- **Changed:** the app adds its security rules itself, because GitHub Pages can't send them. A first visit therefore loads twice. If someone clicks before that, speech-to-text uses one core until the next visit.
- **Changed:** "Get a suggestion" now says what is wrong with a file it can't use.
- On the Macs the test driver counts as a click, so there the check did the second load itself. In the simulated iPhone the page clicked its own buttons, because the driver's taps didn't reach it.
- On the simulated iPhone one 13 second clip took 75 seconds once, and 5 to 13 seconds the other times. Its speed says little about a real iPhone.
- The published copy was not tested in Safari. Safari ran the same files from the test computer.
- Still not tested: a real iPhone or Android phone, including its speed and memory, Windows, and screen readers.

## What changed in 0.4.0

| Step | Result | What was checked |
|---|---|---|
| 1. TinyASR | Pass | It runs in the background and the page stays usable. Nothing is fetched until you press the button. A wrong or broken download is refused. It works with the app's server off and Hugging Face unreachable, once a language is saved. |
| 2. Languages | Pass | English, Hindi, Telugu (beta), Malay and Chinese, each with its size. The suggestion was right for a recording in each of the five languages. |
| 3. Subtitles | Pass | At most two lines of about 42 letters, usually up to 6 seconds, split at sentences and pauses. Progress, time left and Cancel. |
| 4. Names as hints | Pass | Up to 32 names, the open series first. Everyday words are left out. Off, Normal (1.3) and Strong (2). |
| 5. Names afterwards | Pass | Names that are still wrong are suggested straight away. |
| 6. Mixed speech | Pass | A note before you start, and a button that goes through the lines with English in them. It can't find a line whose English words are all missing. |
| 7. Phones | Pass, simulated | It fits a 360 pixel screen. Running out of memory, or a page that closed in the middle, gives a clear message. Those two were not caused for real. |

## TinyASR

- Commit `388ffb2eb7d3ba39d9c6b39272f2d6a47b1dc454`, 1 January 2027, Apache 2.0. There are no version tags. Its ready-made web files date from 23 December 2026 and are used unchanged.
- Language packs: version `0b8ad96c026b90e3d47e20fa2b3d7b0c87a68239` of TelegramMessenger/TinyASR on Hugging Face, 29 December 2026, Apache 2.0. All five were downloaded from there by the app and matched their SHA-256.
- Silero VAD, which finds the speech, is MIT. Mediabunny, which reads the files, is MPL 2.0.

## Accuracy

Recorded sentences from the open FLEURS set, read aloud by people, put through the app in Chromium. Numbers written as digits count as errors.

| Language | Words wrong | Words tested |
|---|---|---|
| English | 9.5% | 618 |
| Hindi | 7.6% | 314 |
| Telugu (beta) | 20.8% | 197 |
| Malay | 7.8% | 205 |
| Chinese | 5.5% of characters | 489 characters |

Noisy videos do worse. Two Creative Commons videos and a public speech gave usable subtitles. A film trailer with loud music gave none, and the app said so.

## Names

| 80 computer-voice clips of 20 names | Right |
|---|---|
| Off | 26 |
| Normal | 53 |
| Strong | 59 |

On 23 real videos with 20 names in the list, Normal and Strong gave the same names. They added three that were not heard without hints: Axel, Rhubarb and American Samoa. Those fit their videos, but nobody listened to confirm them.

## Speed and memory

A recording of 29 and a half minutes, in Chromium on a cloud computer with 4 processor cores. The memory is the whole page.

| | Time | Most memory |
|---|---|---|
| Desktop window | 94 seconds | 406 MB |
| Phone-sized window, same computer | 86 seconds | 416 MB |

A real phone will be slower. Without the two headers in `public/_headers` the app uses one processor core and is slower.

## TinyASR's open security issue 176

| Claim in the issue | What the app does |
|---|---|
| Hints are trimmed late, and their strength has no limit | At most 32 names of 60 letters, and a strength of at most 2 |
| Downloads are not checked | Every file must match its SHA-256, also when it is read back |
| The ready-made files can't be traced to the source | Still true. They are fixed by SHA-256, so they can't change unnoticed |
| A crash ends the whole program | Only the background worker ends, and the next try starts a new one |
| A crafted model can misuse memory | Only the five fixed packs can be loaded |
| Long audio piles up, broken values upset it | Sound goes in 5 seconds at a time, and broken values become silence |

## Found and fixed while testing

- Firefox sometimes froze while starting the extra threads, in about 1 of 10 tries on a busy computer. They are now started another way, and 66 tries in a row worked. If a start still freezes for 20 seconds, the app goes on without them.
- "Mr." ended a subtitle too early.
- A line with two suggestions squeezed its text into a narrow column.

## Not tested

- Real phones, Windows computers and screen readers. Safari, Macs and a real host were tested later, see the update above.
- English mixed into Hindi on real recordings, beyond single words.
- Hints in Hindi, Telugu, Malay and Chinese.

## Left out

- One computer-voice sentence of two seconds was skipped by TinyASR itself. In 30 real English recordings no sentence went missing.
- The bars under the video still show where the lines are, not the sound.
- There is no button to delete a saved language. Clearing the site's data in the browser does it, but that deletes the name book too, so back it up first.
