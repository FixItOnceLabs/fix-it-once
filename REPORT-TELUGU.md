# Report: better Telugu subtitles

Version 0.4.2, tested on 2 January 2027 on Linux.

**The problem:** in real videos TinyASR left out most of the Telugu speech, often from where a speaker used some English. Our first test used clearly read sentences, so it didn't show this.

## Before and after

Word errors, lower is better. A word counts as right in Telugu or in English letters. Spelling variants and joined words count as errors, so the real quality is somewhat better than the numbers.

| Recordings | Before | After |
|---|---|---|
| 4 YouTube videos, in the app itself | 80.7%, 479 of 2,006 words written | 34.2%, 1,696 written |
| 14 YouTube videos that were not used for tuning | 85.6%, 1,404 of 7,950 words written | 43.5%, 6,019 written |
| 5 online meetings with people talking over each other | 97.6% | 68.8% |
| 40 clearly read sentences in one recording, in the app itself | 26.9% | 20.6% |

The four videos in the first row are one used for tuning and three from the second row. The two middle rows were measured with TinyASR outside the browser.

## What changed

- **Short pieces:** Telugu recordings are cut into pieces of 4 to 8 seconds, each time where it is quietest, and TinyASR starts afresh on each.
- **Less skipping:** one number in the language pack, which says how ready the model is to write nothing, is lowered by 1.5 after the download is checked. The download is the same, so nobody has to fetch it again.
- **Tidier text:** quotation marks that TinyASR adds without an opening one are removed, and so are full stops where the sound was cut in the middle of speech.

Both were chosen on 320 short clips and 6 whole videos. Silence, noise and a plain tone still give no words. The YouTube videos took up to 43% longer than before.

## Also tried

- **AI4Bharat's IndicConformer for Telugu**, 138 MB instead of 39 MB: more errors than TinyASR on the same clips (30% against 21% on YouTube clips, before these changes), so it is not worth the download.
- **A wider search, louder sound and a more sensitive speech detector:** no clear gain.
- **Hindi:** on 10 videos it had 27.3% errors and wrote 7,951 of 9,027 words, so it doesn't have this problem and was left as it is.

## Tests

- 132 unit tests pass, four of them new.
- The 53 browser tests of the site pass in Chromium 159 and Edge 159. In Firefox 162, 48 pass and 5 can't run there.
- The 41 browser tests of the one-file version pass in Chromium. It only edits subtitles, so this change doesn't affect it.
- The browser tests make subtitles in English. Telugu was checked by hand in Chromium, with the recordings in the first and last row.
- Real Safari and Safari on a simulated iPhone pass their checks on a GitHub Mac with macOS 26, in English. The same checks on macOS 15 had not finished when this was written.
- The live site passes its 10 checks in Chrome, in English.
- Telugu with the real download from Hugging Face makes Telugu subtitles in Chromium.

## Not tested

- Real phones, and Telugu in Safari or on a phone-size screen.
- Name hints in Telugu.
- Songs and loud background music in Telugu.

Telugu stays marked as beta: more than one word in three still needs a look in a typical video.

Recordings: [Indic DiarBench](https://huggingface.co/datasets/sarvamai/indic-diarbench) by Sarvam AI (CC BY 4.0) and [FLEURS](https://huggingface.co/datasets/google/fleurs) (CC BY 4.0). They are not in this repository.
