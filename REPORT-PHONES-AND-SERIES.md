# Report: timing shift, first question, series and phones

Version 0.3.0, tested on 1 January 2027 on Linux. Browser tests were run on the built site, and on `fix-it-once.html` opened straight from disk.

| What was run | Site | One file |
|---|---|---|
| Unit tests of the core logic, no browser (108) | Pass | Same code |
| Browser tests in Chromium 159, the base of Chrome (42 and 40) | Pass | Pass |
| Browser tests in Microsoft Edge 159 (42 and 40) | Pass | Pass |
| Browser tests in Firefox 162 (42 and 40) | 39 pass, 3 not tested | 37 pass, 3 not tested |

- The one file has 2 tests fewer, because it can't be installed.
- The 3 not tested in Firefox are phone simulations, which aren't available there.
- In the full runs, the small phone test failed once in Edge and once in Chromium. It had measured buttons of 44 pixels as a fraction less. The test now rounds, and passed 8 times in each browser on each version.

## What changed

| Feature | Result | What was checked |
|---|---|---|
| Shift timings | Pass | All lines, or from the selected line on. The lines and the video show it before it is applied. Undo gives back the exact file. It can't go below zero or before the line in front. |
| "What are you subtitling?" | Pass | Seven choices, each with two sample files and starter names. In all seven, the name fixed in file 1 is suggested in file 2. Nothing from the sample is kept. |
| Series | Pass | Its names are used only while it is open. They survive a reload, can move to the main book, and are in the JSON and CSV files. |
| Install and offline | Pass | The manifest and icons load. The app opened and worked after its server was switched off. |
| Small screens | Pass | 360 by 740 upright and sideways: nothing is cut off, every button is at least 44 pixels high, and the video and lines show together. |
| iPhone storage and files | Pass, simulated | A reminder from the first name, any file can be picked, and files are saved with the share sheet. |
| Everything from version 0.2 | Pass | The earlier tests still run, updated for the new first question. |

## Found and fixed while testing

- "The Velmora Balm" was suggested as a mistake for "Velmora Balm". A name that is already right is now left alone, together with the words around it.
- On phones, the message bar covered the lines and their buttons. It now has its own place below them.

## Real videos

Seven Creative Commons videos were opened again in Chromium with their subtitles. Each was shifted by 1.1 seconds. All 254 times moved by exactly that, and Undo gave back the same file.

## Speed with 2,000 lines and 200 names

Milliseconds, from one run of the site on a cloud machine.

| Action | Chromium | Edge | Firefox |
|---|---|---|---|
| Open | 434 | 622 | 633 |
| Save an edit | 28 | 73 | 250 |
| Use it | 61 | 109 | 56 |
| Fix all | 95 | 141 | 82 |
| Undo | 47 | 138 | 55 |

## Not tested

- Real phones, and installing on one. Safari, Windows and Mac computers, and screen readers.
- Safari's own deletion of saved data, and a phone that is out of space.
- Putting it online on a real host.

## Left out

- A series can't be renamed yet. Create a new one and move its names with the CSV file.
- There is no message when a new version is ready. It is used the next time the app is opened after all its windows are closed.
