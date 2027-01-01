# Fix It Once

**Fix it once, not every video.**

Auto-generated subtitles get the same names wrong in every video. Fix It Once is a subtitle editor that learns your words. Correct a name or place once, and it is suggested the next time.

No account, no upload, no subscription. Just open your subtitles and fix them.

> **Early prototype.** Expect bugs.

## Who it's for

- **Creators and small business owners:** your brand, products and suburb names right in every video and reel.
- **Teachers and trainers:** get course terms, student names and subject words right across a whole series.
- **Podcasters and interviewers:** fix a guest's name once, then correct every matching line together.
- **Community and local groups:** keep place names, family names and words from other languages spelled properly.
- **Small teams:** export your name book and share it, so everyone's subtitles use the same spelling.
- **Anyone with private recordings:** your files stay on your device while you work.

Start with a video or audio file, or with SRT or VTT subtitles you already have.

## What works today

- Make subtitles from a video or audio file, on your own device, in the [hosted version](#make-subtitles-from-a-video)
- Have it listen for the names in your name book, so more of them come out right the first time
- Open, edit and export SRT and VTT subtitle files, with timings kept exactly as they were
- Keep a name book in your browser: correct spellings, the wrong ones captions use, and notes
- Add your names before you start, by pasting a list
- Get suggestions for saved mistakes, near-miss spellings and wrong capitals
- Review every match in one list, and fix only the ones you tick
- Give a course or show its own names, on top of your main name book
- Shift all subtitles earlier or later, or from one line on, and check it against the video first
- Pick what you are subtitling, and learn the app with a sample that matches
- Use it on a small screen, and install it from a hosted copy so it opens without a connection
- Back up and share your name book as a CSV or JSON file
- Play a video or audio file alongside your subtitles
- Your files are processed on your device and are not uploaded

## Make subtitles from a video

| Spoken language | Download, once |
|---|---|
| English | 33 MB |
| Hindi | 32 MB |
| Telugu (beta: expect more fixes) | 39 MB |
| Malay | 31 MB |
| Chinese (Simplified) | 37 MB |

- The language pack comes from Hugging Face when you ask for it, and is kept for use offline. Your video is never uploaded.
- Choose the one language that is spoken most. In Hindi, Telugu and Chinese, English words in between can go missing, so the app points out those lines.
- It makes mistakes, so check the subtitles before you use them.
- This needs the app [on a web address](DEVELOPING.md#put-it-online-for-free). The `fix-it-once.html` download only edits subtitles.

Speech recognition is by [TinyASR](https://github.com/dkaraush/tinyasr), Apache 2.0.

## Planned

- Translation to Malay, Simplified Chinese, Hindi and Telugu (beta)

## Try it

1. Download `fix-it-once.html`.
2. Open it in a recent desktop browser.
3. Pick what you are subtitling, then click **Try a sample**, or open your own SRT or VTT file.

To install it on a phone, put it online first. [These steps](DEVELOPING.md#try-it-on-a-phone) take a few minutes.

## Feedback

Try it on two videos and open an issue telling us what you had to fix.

## License

MIT. See [LICENSE](LICENSE).

Fix It Once is a project by **Eleven and Infinite**, Australia.
