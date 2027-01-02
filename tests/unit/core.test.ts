import { describe, expect, it, test } from 'vitest'
import { formatCsv, formatJson, parseCsv, parseJson, parsePasted } from '@/core/bookfile'
import { cueAt, editCue, emptyProject, findMatches, skipName, useMatches, useName, type Project } from '@/core/editor'
import { Cutter, mix, RATE, Resampler } from '@/core/audio'
import { findHits, replaceAll } from '@/core/matching'
import { findCorrections, findSuggestions } from '@/core/memory'
import { fromPairs, makeName, mergeNames, remember, removeName, saveName, type NameBook } from '@/core/names'
import { decodeText, formatSrt, parseSrt } from '@/core/srt'
import { isTopic, sampleSrt, starterNames, TOPICS, type TopicId } from '@/core/samples'
import { addLists, namesInUse, openSeries, ownNames, putBack, removeSeries, SAMPLE, type Books } from '@/core/series'
import { addPiece, HINTS, hintsFor, isSpoken, mixesEnglish, SPOKEN, toLines, toSrt, type Word } from '@/core/speech'
import { formatSubtitles, parseSubtitles } from '@/core/subtitles'
import { earliestShift, shiftCues } from '@/core/timing'

const stamp = (s: number) => `00:00:${String(s).padStart(2, '0')}`
const srt = (...texts: string[]) =>
  texts.map((t, i) => `${i + 1}\n${stamp(i * 2 + 1)},250 --> ${stamp(i * 2 + 2)},900\n${t}`).join('\n\n') + '\n'
/** Old spelling to new, the way the first version saved them. */
const book = (words: Record<string, string>) => fromPairs(Object.entries(words))
const pairs = (names: NameBook) => Object.fromEntries([...names.values()].flatMap((n) => n.wrong.map((w) => [w, n.name])))
const named = (...names: string[]): NameBook => new Map(names.map((n) => [n, makeName(n)]))
const only = (names: NameBook) => ({ names, series: new Map<string, NameBook>() })
const project = (words: Record<string, string>, ...texts: string[]): Project =>
  ({ ...emptyProject, cues: parseSrt(srt(...texts)), names: book(words) })
const texts = (p: Project) => p.cues.map((c) => c.text)
const taught = (before: string, after: string) => pairs(remember(new Map(), findCorrections(before, after)))
const suggested = (words: Record<string, string>, text: string) =>
  findSuggestions(book(words), { text, skipped: [] }).map((s) => s.from)

describe('SRT files', () => {
  it('opens and exports without changing anything', () => {
    const source = srt('First line\nsecond line', '<i>Zoë</i> said "hi"', '東京', '42', 'a --> b')
    expect(formatSrt(parseSrt(source))).toBe(source)
  })
  it('reads times, with or without hours', () => {
    const cues = parseSrt('1\n01:02:03,500 --> 01:02:04,250 X1:40\nhi\n\n2\n02:03.5 --> 02:04.5\nyo')
    expect(cues.map((c) => [c.start, c.end])).toEqual([[3723.5, 3724.25], [123.5, 124.5]])
    expect(cues[0]!.time).toBe('01:02:03,500 --> 01:02:04,250 X1:40')
  })
  it('keeps text after a blank line inside a subtitle', () =>
    expect(parseSrt(srt('top\n\nbottom', 'two')).map((c) => c.text)).toEqual(['top\nbottom', 'two']))
  it('reads Windows line endings and a byte order mark', () =>
    expect(formatSrt(parseSrt('\ufeff' + srt('a\nb', 'c').replace(/\n/g, '\r\n')))).toBe(srt('a\nb', 'c')))
  it('finds nothing in empty and other files', () => {
    for (const source of ['', 'just some notes', '\x00\x01\x02']) expect(parseSrt(source)).toEqual([])
  })
  it('reads UTF-8, UTF-16 and Windows-1252', () => {
    expect(decodeText(new TextEncoder().encode('Zoë 東京'))).toBe('Zoë 東京')
    expect(decodeText(new Uint8Array(Buffer.from('\ufeffZoë', 'utf16le')))).toBe('Zoë')
    expect(decodeText(new Uint8Array(Buffer.from('Zoë', 'latin1')))).toBe('Zoë')
  })
  it('finds the subtitle on screen', () => {
    const { cues } = project({}, 'one', 'two')
    expect(cueAt(cues, 1.5).showing?.text).toBe('one')
    expect(cueAt(cues, 3)).toEqual({ showing: undefined, latest: cues[0] })
    expect(cueAt(cues, 0).latest).toBeUndefined()
  })
})

describe('finding saved words', () => {
  it('does not match inside a longer word', () => {
    expect(suggested({ cat: 'Kat' }, 'catalog concat cat_1 cat2 écat caté')).toEqual([])
    expect(replaceAll('catalog, cat.', 'cat', 'Kat')).toBe('catalog, Kat.')
    expect(suggested({ art: 'Art' }, 'Donaudampfschifffahrtsgesellschaftsartikel')).toEqual([])
    expect(suggested({ 'दिल': 'दिल्ली' }, 'दिल्ली में')).toEqual([])
  })
  it('matches any capitals, apostrophe style and accent encoding', () => {
    expect(replaceAll('TEH end', 'teh', 'the')).toBe('the end')
    expect(replaceAll('O’Brian left', "o'brian", "O'Brien")).toBe("O'Brien left")
    expect(replaceAll('Rene\u0301 left', 'rené', 'Renée')).toBe('Renée left')
  })
  it('leaves text that is already right', () => {
    expect(suggested({ york: 'New York' }, 'New York is big')).toEqual([])
    expect(replaceAll('New York and york', 'york', 'New York')).toBe('New York and New York')
  })
  it('leaves formatting tags alone', () => expect(replaceAll('<i>i think</i>', 'i', 'I')).toBe('<i>I think</i>'))
  it('keeps a line break inside a phrase', () =>
    expect(replaceAll('in new\nyrok now', 'new yrok', 'New York')).toBe('in New\nYork now'))
  it('reports where each match is', () =>
    expect(findHits('teh a teh', 'teh', 'the')).toEqual([{ at: 0, found: 'teh' }, { at: 6, found: 'teh' }]))
  it('treats special characters and built-in names as ordinary text', () => {
    expect(replaceAll('use c++ now', 'c++', 'C++')).toBe('use C++ now')
    expect(replaceAll('a $& b teh', 'teh', '$&')).toBe('a $& b $&')
    expect(taught('the constructer runs', 'the constructor runs')).toEqual({ constructer: 'constructor' })
  })
})

describe('learning from corrections', () => {
  test.each([
    ['apostrophe', 'we met obrien today', "we met O'Brien today", 'obrien left', "O'Brien left"],
    ['hyphen', 'with Jean Luc now', 'with Jean-Luc now', 'Jean Luc left', 'Jean-Luc left'],
    ['accent', 'ask Zoe now', 'ask Zoë now', 'Zoe left', 'Zoë left'],
    ['long word', 'the antidisestablishmentarianisn vote', 'the antidisestablishmentarianism vote', 'Antidisestablishmentarianisn!', 'antidisestablishmentarianism!'],
    ['Cyrillic', 'это Масква сейчас', 'это Москва сейчас', 'Масква рядом', 'Москва рядом'],
    ['Arabic', 'هذا محمذ هنا', 'هذا محمد هنا', 'محمذ هناك', 'محمد هناك'],
    ['Hindi', 'यह दिल्लि है', 'यह दिल्ली है', 'दिल्लि में', 'दिल्ली में'],
    ['Telugu', 'ఇది హైదరబాద్ నగరం', 'ఇది హైదరాబాద్ నగరం', 'హైదరబాద్ లో', 'హైదరాబాద్ లో'],
    ['Malay', 'saya di Kuala Lumpor hari ini', 'saya di Kuala Lumpur hari ini', 'Lumpor besar', 'Lumpur besar'],
    ['Chinese, no spaces', '我在北亰工作', '我在北京工作', '他喜欢北亰', '他喜欢北京'],
    ['Japanese, no spaces', '東亰に行く', '東京に行く', '私は東亰が好き', '私は東京が好き'],
    ['Thai, no spaces', 'ฉันรักกรุงเทบมาก', 'ฉันรักกรุงเทพมาก', 'ไปกรุงเทบกัน', 'ไปกรุงเทพกัน'],
  ])('%s', (_name, before, after, later, want) => {
    const found = findCorrections(before, after)
    expect(found).toHaveLength(1)
    expect(replaceAll(later, found[0]!.from.toLowerCase(), found[0]!.to)).toBe(want)
  })
  test.each([
    ['hello there', 'hello, there!'], ['wait...what now', 'wait... what now'], ['one two', '“one” — two'],
    ['yes,no', 'yes, no'], ['hi bob', '<i>hi bob</i>'],
  ])('punctuation only: %s', (a, b) => expect(taught(a, b)).toEqual({}))
  it('saves separate corrections separately', () => {
    expect(taught('teh big dgo ran', 'the big dog ran')).toEqual({ teh: 'the', dgo: 'dog' })
    expect(taught('東亰と大坂に行く', '東京と大阪に行く')).toEqual({ 東亰: '東京', 大坂: '大阪' })
  })
  it('leaves tags out of saved words', () => expect(taught('<i>teh</i> dog', '<i>the</i> dog')).toEqual({ teh: 'the' }))
  it('ignores changes of more than three words', () => expect(taught('a b c d', 'e f g h')).toEqual({}))
  it('removes the opposite pair when a correction is changed back', () => {
    let p = project({}, 'see Jon')
    p = editCue(p, 0, 'see John').project
    p = editCue(p, 0, 'see Jon').project
    expect(pairs(p.names)).toEqual({ john: 'Jon' })
  })
  it('follows a correction made in two steps', () => {
    let p = project({}, 'teh end')
    p = editCue(p, 0, 'th end').project
    p = editCue(p, 0, 'the end').project
    expect(pairs(p.names)).toEqual({ teh: 'the', th: 'the' })
  })
})

describe('editing', () => {
  const first = (p: Project, id: number) => findSuggestions(p.names, p.cues[id]!)[0]!
  it('uses a name in one line only', () => {
    const before = project({ teh: 'the' }, 'teh one', 'teh two')
    expect(texts(useName(before, 1, first(before, 1)))).toEqual(['teh one', 'the two'])
  })
  it('changes only the matches that were approved', () => {
    const p = skipName(project({ teh: 'the', dgo: 'dog' }, 'teh dgo', 'teh two', 'teh three'), 1, 'teh')
    expect(texts(useMatches(p, findMatches(p, ['the'])))).toEqual(['the dgo', 'teh two', 'the three'])
    expect(texts(useMatches(p, findMatches(p)))).toEqual(['the dog', 'teh two', 'the three'])
    expect(texts(useMatches(p, findMatches(p).slice(2)))).toEqual(['teh dgo', 'teh two', 'the three'])
    expect(useMatches(p, []).cues).toEqual(p.cues)
  })
  it('never changes the old project, so undo is safe', () => {
    const before = project({}, 'teh end')
    editCue(before, 0, 'the end')
    expect([texts(before), before.names.size]).toEqual([['teh end'], 0])
  })
  it('removes a blank line typed in a subtitle', () =>
    expect(texts(editCue(project({}, 'one'), 0, 'top\n\nbottom').project)).toEqual(['top\nbottom']))
})

describe('the name book', () => {
  it('moves over every saved correction', () => {
    const old = { wooloomooloo: 'Woolloomooloo', wulamulu: 'Woolloomooloo', teh: 'the', parramatta: 'Parramatta', 東亰: '東京' }
    const moved = book(old)
    expect(moved.size).toBe(4)
    expect(pairs(moved)).toEqual(old)
  })
  it('keeps a wrong spelling under one name only', () => {
    let names = saveName(book({ jon: 'John' }), makeName('Jonathan', { wrong: ['Jon', 'jonathon'] }))
    expect(pairs(names)).toEqual({ jon: 'Jonathan', jonathon: 'Jonathan' })
    names = saveName(names, makeName('Jonathan M', { wrong: ['jon'] }), 'Jonathan')
    expect([...names.keys()]).toEqual(['Jonathan M'])
  })
  it('never treats a name you typed in as a wrong spelling', () => {
    const p = editCue({ ...project({}, 'see John'), names: named('John') }, 0, 'see Jon')
    expect([...p.project.names.keys()]).toEqual(['John'])
    expect(p.learned).toEqual([])
  })
  it('learns the name itself from a possessive', () => {
    expect(taught("wulamulu's wharf", "Woolloomooloo's wharf")).toEqual({ wulamulu: 'Woolloomooloo' })
    expect(taught('shivorns book', "Siobhan's book")).toEqual({ shivorn: 'Siobhan' })
    expect(taught('its fine', "it's fine")).toEqual({ its: "it's" })
  })
  it('leaves words marked "keep as is" alone', () => {
    const names = new Map([...named('Yaara Kumar', 'Jugaad'), ['jugad', makeName('jugad', { keep: true })]])
    expect(findSuggestions(names, { text: 'total jugad, jugaad', skipped: [] }).map((s) => s.from)).toEqual(['jugaad'])
  })
  it('adds an imported list without replacing your own', () => {
    const mine = saveName(book({ jon: 'John' }), makeName('Priyanka', { note: 'mine' }))
    const { book: names, ...counts } = mergeNames(mine, [
      makeName('Jonn', { wrong: ['jon', 'jhon'] }), makeName('Priyanka', { note: 'theirs', wrong: ['prianka'], other: { hi: 'प्रियंका' } }), makeName('John')])
    expect(pairs(names)).toEqual({ jon: 'John', jhon: 'Jonn', prianka: 'Priyanka' })
    expect(names.get('Priyanka')).toMatchObject({ note: 'mine', other: { hi: 'प्रियंका' } })
    expect(counts).toEqual({ added: 1, updated: 2, same: 0, kept: 1 })
  })
  it('deletes a name and its suggestions', () =>
    expect(findSuggestions(removeName(book({ teh: 'the', dgo: 'dog' }), 'the'), { text: 'teh dgo', skipped: [] }).map((s) => s.from)).toEqual(['dgo']))
})

describe('name book files', () => {
  const full: NameBook = new Map([
    makeName('Woolloomooloo', { wrong: ['wulamulu', 'wulu mulu'], note: 'Suburb, "the Loo"', other: { ms: 'W', zh: '乌卢姆鲁', hi: 'वूलूमूलू', te: 'వూలూమూలూ' } }),
    makeName('yaar', { keep: true, note: '=1+1' }), makeName("O'Brien; Sons, Pty"), makeName('@glow'), makeName('-5', { note: "'=x" }),
  ].map((n) => [n.name, n]))
  const list = [...full.values()]
  it('JSON and CSV read back the same', () => {
    expect(parseJson(formatJson(only(full)))).toEqual({ names: list, series: new Map() })
    expect(parseCsv(formatCsv(only(full)))).toEqual({ names: list, series: new Map() })
  })
  it('a spreadsheet never sees a formula', () => expect(formatCsv(only(full))).not.toMatch(/(^|,)"?[=+@-]/m))
  it('reads CSV from other programs', () => {
    expect(parseCsv('Note;Name\r\nmy friend;Priyanka\r\n;"Kuala\nLumpur"\r\n;;\r\n').names.map((n) => [n.name, n.note])).toEqual([['Priyanka', 'my friend'], ['Kuala Lumpur', '']])
    expect(parseCsv('Siobhan,shivorn|shivon\nCoogee').names.map((n) => [n.name, n.wrong])).toEqual([['Siobhan', ['shivorn', 'shivon']], ['Coogee', []]])
  })
  it('reads word lists from the first version', () => {
    const words = [null, 3, { from: 'a' }, { from: ' ', to: 'x' }, { from: 'x', to: 'x' }, { from: ' Teh ', to: 'the' }]
    expect(parseJson(JSON.stringify({ app: 'fix-once', version: 1, words }))).toEqual({ names: [makeName('the', { wrong: ['teh'], learned: true })], series: new Map() })
  })
  it('refuses other files and skips broken entries', () => {
    for (const source of ['', 'hi', 'null', '[]', '{"names":[]}', '{"app":"fix-once"}']) expect(parseJson(source)).toBeUndefined()
    expect(parseJson(JSON.stringify({ app: 'fix-once', names: [null, 4, {}, { name: 5 }, { name: 'Ok', wrong: 'no', other: 7 }], series: [null, { name: 'x' }, { name: 'A', names: [5, { name: 'B' }] }] })))
      .toEqual({ names: [makeName('Ok')], series: new Map([['A', [makeName('B')]]]) })
  })
  it('reads a pasted list', () =>
    expect(parsePasted('1. Priyanka\n- Kuala  Lumpur\r\n\nGlowberry, Kumora\nPriyanka\n3M').map((n) => n.name)).toEqual(['Priyanka', 'Kuala Lumpur', 'Glowberry', 'Kumora', '3M']))
})

describe('names that are nearly right', () => {
  const names = named('Woolloomooloo', 'Parramatta', 'Cabramatta', 'Kuala Lumpur', 'Glowberry', 'Tharindu', 'Priyanka', 'Will', 'iPhone', 'IT', 'Abbott', 'Kumora', 'Coogee', 'Tafuna', 'Mariposa Grove')
  const fixed = (text: string) => findSuggestions(names, { text, skipped: [] }).reduce((t, s) => replaceAll(t, s.from, s.to), text)
  // Most of the wrong spellings here were written by a real speech recogniser.
  test.each([
    ['down to Wulamulu for lunch', 'down to Woolloomooloo for lunch'],
    ['down to Wulu Mulu for lunch', 'down to Woolloomooloo for lunch'],
    ['opens in Paramata next week', 'opens in Parramatta next week'],
    ['the cabramata and paramatta shops', 'the Cabramatta and Parramatta shops'],
    ['in koala lumper now', 'in Kuala Lumpur now'],
    ['the glow berry cream', 'the Glowberry cream'],
    ['After that thorindo, fix', 'After that Tharindu, fix'],
    ["Paramata's shops, paramata’s", "Parramatta's shops, Parramatta’s"],
    ['priyankas phone and PRIYANKA', 'Priyankas phone and Priyanka'],
    ['one of the best schools, Cafuna', 'one of the best schools, Tafuna'],
    ['the middle of Emerposa Grove', 'the middle of Mariposa Grove'],
    ['my iphone', 'my iPhone'],
    ['<i>wulu\nmulu</i>', '<i>Woolloomooloo</i>'],
  ])('%s', (text, want) => expect(fixed(text)).toBe(want))
  test.each([
    'I will do it in IT', 'Parramatta is near Cabramatta', "Parramatta's shops and Priyankas", 'PARRAMATTA STATION', 'the lumpy koala', 'what about a bit more of both', 'the camera is cool',
    '<v paramata>hello</v>', 'the glow of the berries',
  ])('leaves alone: %s', (text) => expect(fixed(text)).toBe(text))
  it('saves an approved near miss as a wrong spelling', () => {
    const p = { ...project({}, 'in paramata', 'paramatas'), names }
    const after = useMatches(p, findMatches(p))
    expect(texts(after)).toEqual(['in Parramatta', 'Parramattas'])
    expect(pairs(after.names)).toEqual({ paramata: 'Parramatta' })
  })
  it('a skipped near miss stays skipped in that line', () => {
    const p = skipName({ ...project({}, 'in paramata', 'paramata'), names }, 0, 'paramata')
    expect(findMatches(p).map((m) => m.cue.id)).toEqual([1])
  })
})

describe('VTT files', () => {
  const vtt = `WEBVTT - My talk
Kind: captions

STYLE
::cue { color: yellow }

NOTE
made by hand

intro
00:01.250 --> 00:02.900 align:start position:0%
<v Priyanka>Tom &amp; wulamulu
second line

00:00:03.007 --> 01:00:04.999
 
<00:00:03.500><c> rolling</c>

NOTE last words
`
  it('opens and exports without changing a character', () => {
    for (const source of [vtt, vtt.trimEnd(), 'WEBVTT\n\n00:01.000 --> 00:02.000\n\n\n\n00:03.000 --> 00:04.000\nx', 'WEBVTT\n\n00:01.000 --> 00:02.000\na\n00:03.000 --> 00:04.000\nb\n']) {
      const file = parseSubtitles(source)
      expect(file.format).toBe('vtt')
      expect(formatSubtitles(file)).toBe(source)
    }
    expect(formatSubtitles(parseSubtitles('\ufeff' + vtt.replace(/\n/g, '\r\n')))).toBe(vtt)
  })
  it('reads the times and text', () =>
    expect(parseSubtitles(vtt).cues.map((c) => [c.start, c.end, c.text])).toEqual([
      [1.25, 2.9, '<v Priyanka>Tom &amp; wulamulu\nsecond line'], [3.007, 3604.999, ' \n<00:00:03.500><c> rolling</c>']]))
  it('changes only the edited line', () => {
    const p: Project = { ...emptyProject, ...parseSubtitles(vtt) }
    expect(editCue(p, 1, p.cues[1]!.text).project).toBe(p)
    expect(formatSubtitles(editCue(p, 0, '<v Priyanka>Tom &amp; Woolloomooloo\nsecond line').project)).toBe(vtt.replace('wulamulu', 'Woolloomooloo'))
  })
  it('an arrow typed in the text cannot break the file', () => {
    const p = editCue({ ...emptyProject, ...parseSubtitles(vtt) }, 0, '00:09.000 --> 00:10.000').project
    expect(parseSubtitles(formatSubtitles(p)).cues).toHaveLength(2)
  })
  it('converts to SRT, copying the times', () =>
    expect(formatSubtitles(parseSubtitles(vtt), 'srt')).toBe(
      '1\n00:00:01,250 --> 00:00:02,900\nTom & wulamulu\nsecond line\n\n2\n00:00:03,007 --> 01:00:04,999\n rolling\n'))
  it('converts SRT to VTT, copying the times', () =>
    expect(formatSubtitles(parseSubtitles('1\n00:00:01,001 --> 00:00:02,999 X1:40\n{\\an8}<i>R&D</i> <font color="red">a < b</font>\n'), 'vtt')).toBe(
      'WEBVTT\n\n00:00:01.001 --> 00:00:02.999\n<i>R&amp;D</i> a &lt; b\n'))
  it('a file with no subtitles has none', () => expect(parseSubtitles('WEBVTT\n\nNOTE hi').cues).toEqual([]))
})

it('checks 2,000 lines against 200 saved words in under a second', () => {
  const words = fromPairs(Array.from({ length: 200 }, (_, i) => [`wrong${i}`, `Right${i}`]))
  const cues = Array.from({ length: 2000 }, (_, i) => ({ text: `This is line ${i} with wrong${i % 400} in it.`, skipped: [] }))
  const start = performance.now()
  expect(cues.filter((c) => findSuggestions(words, c).length)).toHaveLength(1000)
  const ms = performance.now() - start
  console.log(`2,000 lines x 200 words: ${Math.round(ms)} ms`)
  expect(ms).toBeLessThan(1000)
})

it('looks for near misses of 200 names in 2,000 varied lines in under a second', () => {
  const part = ['bar', 'ken', 'lu', 'mo', 'ti', 'sha', 'vel', 'nor', 'pri', 'gan', 'do', 'wes', 'ra', 'fi', 'col']
  const word = (n: number) => part[n % 15]! + part[(n * 7 + 3) % 13]! + part[Math.floor(n / 15) % 15]!
  const names = named(...Array.from({ length: 200 }, (_, i) => { const w = word(i * 3) + part[i % 11]; return w[0]!.toUpperCase() + w.slice(1) }))
  const cues = Array.from({ length: 2000 }, (_, i) => ({ text: `so we ${word(i)} went over there with ${word(i * 7)} because everyone likes ${word(i * 31)}`, skipped: [] }))
  const start = performance.now()
  for (const cue of cues) findSuggestions(names, cue)
  const ms = performance.now() - start
  console.log(`near misses: ${Math.round(ms)} ms`)
  expect(ms).toBeLessThan(1000)
})

describe('shifting timings', () => {
  const source = '1\n00:00:01,250 --> 00:00:02,900 X1:40\none\n\n2\n00:59:59,999 --> 1:00:00,5\ntwo\n'
  const shifted = (text: string, ms: number, from?: number) => {
    const subtitles = parseSubtitles(text)
    return formatSubtitles({ ...subtitles, cues: shiftCues(subtitles.cues, ms, from) })
  }
  it('moves times exactly, and keeps how they are written', () => {
    expect(shifted(source, 1001)).toBe('1\n00:00:02,251 --> 00:00:03,901 X1:40\none\n\n2\n01:00:01,000 --> 1:00:01,501\ntwo\n')
    expect(shifted(source, 0)).toBe(source)
  })
  it('there and back is the same file', () => {
    const file = srt('a', 'b', 'c')
    for (const ms of [1, 333, 3_600_000]) expect(shifted(shifted(file, ms), -ms)).toBe(file)
  })
  it('from one line on, leaving the ones before it', () => {
    const [a, b, c] = shiftCues(parseSrt(srt('a', 'b', 'c')), -500, 1)
    expect([a!.start, b!.start, b!.end, c!.start]).toEqual([1.25, 2.75, 4.4, 4.75])
  })
  it('VTT: short times, settings, word times and everything around them', () => {
    expect(shifted('WEBVTT\n\nNOTE 00:01.000\n\n59:59.500 --> 59:59.900 line:0\na <00:59:59.700>b\n', 600))
      .toBe('WEBVTT\n\nNOTE 00:01.000\n\n01:00:00.100 --> 01:00:00.500 line:0\na <01:00:00.300>b\n')
  })
  it('stops before zero and before the line in front', () => {
    const cues = parseSrt(srt('a', 'b', 'c'))
    expect([earliestShift(cues), earliestShift(cues, 1), earliestShift([])]).toEqual([-1250, -2000, 0])
    expect(shiftCues(cues, earliestShift(cues))[0]!.time).toBe('00:00:00,000 --> 00:00:01,650')
  })
})

describe('series', () => {
  const books = (main: NameBook, own: NameBook): Books => ({ names: main, series: new Map([['Show', own]]), current: 'Show' })
  const edit = (b: Books, before: string, after: string) => putBack(b, remember(namesInUse(b), findCorrections(before, after)))
  it('adds its names to the main ones, only while it is open', () => {
    const b = books(named('Parramatta'), named('Priyanka'))
    expect([...namesInUse(b).keys()]).toEqual(['Parramatta', 'Priyanka'])
    expect([...namesInUse(openSeries(b, '')).keys()]).toEqual(['Parramatta'])
  })
  it('keeps what it learns, and adds to a main name in the main book', () => {
    let b = books(named('Parramatta'), new Map())
    b = edit(b, 'hi shivorn', 'hi Siobhan')
    expect([pairs(ownNames(b)), pairs(b.names)]).toEqual([{ shivorn: 'Siobhan' }, {}])
    b = edit(b, 'in paramata', 'in Parramatta')
    expect([pairs(ownNames(b)), pairs(b.names)]).toEqual([{ shivorn: 'Siobhan' }, { paramata: 'Parramatta' }])
  })
  it('wins over the main book, which keeps its own spelling for other series', () => {
    let b = books(book({ kumara: 'Kumara Ltd' }), book({ kumara: 'Kumora' }))
    expect(pairs(namesInUse(b))).toEqual({ kumara: 'Kumora' })
    b = edit(b, 'the cumara', 'the Kumara Ltd')
    expect(pairs(b.names)).toEqual({ cumara: 'Kumara Ltd', kumara: 'Kumara Ltd' })
    expect(pairs(namesInUse(openSeries(b, '')))).toEqual({ cumara: 'Kumara Ltd', kumara: 'Kumara Ltd' })
  })
  it('moves a name between the books, also when it is renamed', () => {
    const b = books(new Map(), named('Priyanka'))
    const moved = putBack(b, saveName(namesInUse(b), makeName('Priyanka S'), 'Priyanka'), { names: ['Priyanka S'], inSeries: false })
    expect([[...moved.names.keys()], [...ownNames(moved).keys()]]).toEqual([['Priyanka S'], []])
    const back = putBack(moved, saveName(namesInUse(moved), makeName('Priyanka S', { note: 'x' }), 'Priyanka S'), { names: ['Priyanka S'], inSeries: true })
    expect([[...back.names.keys()], [...ownNames(back).keys()]]).toEqual([[], ['Priyanka S']])
  })
  it('deleting a name removes it from both books, and deleting a series leaves the main one', () => {
    const b = books(named('A', 'B'), named('A', 'C'))
    const less = putBack(b, removeName(namesInUse(b), 'A'))
    expect([[...less.names.keys()], [...ownNames(less).keys()]]).toEqual([['B'], ['C']])
    expect(removeSeries(b, 'Show')).toEqual({ names: b.names, series: new Map(), current: '' })
  })
  it('exports and imports as JSON and CSV, without the sample', () => {
    const b = { ...books(named('A'), book({ bb: 'B' })), current: '' }
    const all = { ...b, series: new Map(b.series).set(SAMPLE, named('Z')) }
    const empty: Books = { names: new Map(), series: new Map(), current: '' }
    expect(addLists(empty, parseJson(formatJson(all))!).books).toEqual(b)
    const csv = addLists(empty, parseCsv(formatCsv(all))).books
    expect([[...csv.names.keys()], pairs(csv.series.get('Show')!), csv.series.size]).toEqual([['A'], { bb: 'B' }, 1])
  })
  it('a plain list goes to the open series, and a name that is already in the main book is left there', () => {
    const { books: b, added, same } = addLists(books(named('A'), new Map()), { names: [makeName('A'), makeName('C')] })
    expect([[...ownNames(b).keys()], added, same]).toEqual([['C'], 1, 1])
  })
  it('the sample never touches the main book', () => {
    const b: Books = { names: named('Siobhan'), series: new Map([[SAMPLE, named('Kealy')]]), current: SAMPLE }
    const after = edit(b, 'shivorn', 'Siobhan')
    expect(after.names).toBe(b.names)
    expect(pairs(ownNames(after))).toEqual({ shivorn: 'Siobhan' })
  })
})

describe('samples', () => {
  it.each(Object.keys(TOPICS) as TopicId[])('%s: a name fixed in file 1 is suggested in file 2', (id) => {
    const { right, wrong } = TOPICS[id], [one, two] = [parseSrt(sampleSrt(id, 0)), parseSrt(sampleSrt(id, 1))]
    let p: Project = { ...emptyProject, cues: one, series: new Map([[SAMPLE, starterNames(id)]]), current: SAMPLE }
    expect(findMatches(p)).toEqual([])
    const line = one.find((cue) => cue.text.includes(wrong))!
    p = editCue(p, line.id, line.text.replace(wrong, right)).project
    const found = findMatches({ ...p, cues: two }).map(({ suggestion: s }) => `${s.kind} ${s.name}`)
    expect(found).toContain(`saved ${right}`)
    expect(found.filter((f) => f.startsWith('near'))).toHaveLength(1)
  })
  it('knows a topic from anything else', () => expect(['videos', 'toString', null].map(isTopic)).toEqual([true, false, false]))
})

it('a name of two words that is already right is not a near miss with the word before it', () => {
  const suggest = (text: string) => findSuggestions(named('Velmora Balm'), { text, skipped: [] }).map((s) => s.from)
  expect(suggest('Our first product is the Velmora Balm.')).toEqual([])
  expect(suggest('Try the Velmorra Balm.')).toHaveLength(1)
})

describe('sound', () => {
  const tone = (hz: number, rate: number, seconds = 0.5) => Float32Array.from({ length: rate * seconds }, (_, i) => Math.sin((2 * Math.PI * hz * i) / rate))
  const loudness = (x: Float32Array) => Math.sqrt(x.reduce((sum, v) => sum + v * v, 0) / x.length)
  const convert = (sound: Float32Array, from: number, pieces: number) => {
    const resampler = new Resampler(from), out: number[] = []
    for (let i = 0; i < sound.length; i += pieces) out.push(...resampler.push(sound.slice(i, i + pieces)))
    return Float32Array.from([...out, ...resampler.push(new Float32Array(0), true)])
  }

  it.each([48_000, 44_100, 22_050, 8_000])('changes %i samples a second to 16,000 without moving or changing the sound', (from) => {
    const out = convert(tone(440, from), from, 1000), wanted = tone(440, RATE)
    expect(Math.abs(out.length - RATE / 2)).toBeLessThanOrEqual(1)
    for (let i = 200; i < RATE / 2 - 200; i++) expect(Math.abs(out[i]! - wanted[i]!)).toBeLessThan(0.01)
  })
  it('gives the same result whatever the size of the pieces', () => {
    const sound = tone(1000, 44_100), whole = convert(sound, 44_100, sound.length), bits = convert(sound, 44_100, 37)
    expect(bits.length).toBe(whole.length)
    expect(Math.max(...bits.map((v, i) => Math.abs(v - whole[i]!)))).toBeLessThan(1e-4)
  })
  it('removes what is too high to keep, and leaves the right rate alone', () => {
    expect(loudness(convert(tone(12_000, 48_000), 48_000, 1000).slice(200, -200))).toBeLessThan(0.01)
    const sound = tone(440, RATE)
    expect(new Resampler(RATE).push(sound)).toBe(sound)
  })
  it('cuts long sound into short pieces in the pauses, whatever the size of the bits it arrives in, and loses nothing', () => {
    const sound = tone(300, RATE, 20)
    for (const pause of [5, 11.5]) sound.fill(0, pause * RATE, (pause + 0.4) * RATE)
    for (const bits of [1000, 70_000, sound.length]) {
      const cutter = new Cutter(), pieces: Float32Array[] = []
      for (let i = 0; i < sound.length; i += bits) pieces.push(...cutter.push(sound.slice(i, i + bits)))
      pieces.push(...cutter.push())
      const ends = pieces.map((p) => p.length / RATE)
      expect(ends[0]).toBeCloseTo(5.2, 0)
      expect(ends[0]! + ends[1]!).toBeCloseTo(11.7, 0)
      expect(Math.max(...ends)).toBeLessThanOrEqual(8)
      expect(pieces.flatMap((p) => [...p])).toEqual([...sound])
    }
    expect(new Cutter().push()).toEqual([])
  })
  it('mixes channels', () => expect([...mix(Float32Array.of(1, 0, 0, 1), 2)]).toEqual([0.5, 0.5]))
  it('turns broken samples into silence', () => expect([...mix(Float32Array.of(NaN, Infinity, 0.25, -3), 1)]).toEqual([0, 0, 0.25, -1]))
})

describe('words from short pieces', () => {
  const add = (...pieces: [string, number, number][][]) => {
    const words: Word[] = []
    for (const piece of pieces) addPiece(words, piece.map(([text, start, end]) => ({ text, start, end })))
    return words.map((w) => w.text)
  }
  it('drops a full stop where the sound was cut in the middle of speech, and keeps one before a pause', () => {
    expect(add([['మీరు', 0, 1], ['నాకు.', 1, 2]], [['చెప్పారు.', 2.1, 3]], [['సరే.', 4, 5]])).toEqual(['మీరు', 'నాకు', 'చెప్పారు.', 'సరే.'])
    expect(add([['నాకు...', 1, 2]], [['చెప్పారు', 2.1, 3]])).toEqual(['నాకు', 'చెప్పారు'])
  })
  it('drops a quotation mark that was never opened, and keeps a pair', () => {
    expect(add([['ఉన్నాయి.\'', 0, 1], ["'", 1, 2]])).toEqual(['ఉన్నాయి.'])
    expect(add([["'సరే'", 0, 1], ['"నేను', 1, 2], ['వస్తా"', 2, 3]])).toEqual(["'సరే'", '"నేను', 'వస్తా"'])
  })
  it('adds nothing for a piece without words', () => expect(add([['సరే.', 0, 1]], [], [['మీరు', 5, 6]])).toEqual(['సరే.', 'మీరు']))
})

describe('words to subtitles', () => {
  /** Each word takes 0.3 seconds. A number is a pause in seconds. */
  const say = (...parts: (string | number)[]): Word[] => {
    let at = 0
    return parts.flatMap((part) => {
      if (typeof part === 'number') { at += part; return [] }
      return part.split(' ').map((text) => ({ text, start: at, end: (at += 0.3) }))
    })
  }
  const texts = (words: Word[]) => toLines(words, 'en').map((l) => l.text)

  it('starts a new one at the end of a sentence and after a silence', () => {
    expect(texts(say('We went to the market this morning.', 0.3, 'It was closed for the whole day', 2, 'so we left again after an hour')))
      .toEqual(['We went to the market this morning.', 'It was closed for the whole day', 'so we left again after an hour'])
  })
  it('does not stop at Mr. or Dr., and joins very short sentences', () => {
    expect(texts(say('Mr. Abbott met Dr. Lakshmi here.'))).toEqual(['Mr. Abbott met Dr. Lakshmi here.'])
    expect(texts(say('Yes.', 0.2, 'Of course.', 0.2, 'Thank you.'))).toEqual(['Yes. Of course. Thank you.'])
  })
  it('keeps every word once and in order, in at most two lines of 42, for at most 6 seconds', () => {
    const talk = say(...Array.from({ length: 40 }, (_, i) => `word${i} and then, something longer ${i % 7 ? 'goes' : 'ends.'}`))
    const lines = toLines(talk, 'en')
    expect(lines.map((l) => l.text).join(' ').replace(/\n/g, ' ')).toBe(talk.map((w) => w.text).join(' '))
    for (const [i, { text, start, end }] of lines.entries()) {
      expect(text.split('\n').length).toBeLessThanOrEqual(2)
      for (const part of text.split('\n')) expect(part.length).toBeLessThanOrEqual(44)
      expect(end).toBeGreaterThan(start)
      expect(end - start).toBeLessThanOrEqual(6.6)
      if (lines[i + 1]) expect(end).toBeLessThanOrEqual(lines[i + 1]!.start + 1e-9)
    }
  })
  it('stays long enough to read, unless the next one starts', () => {
    const [only] = toLines([{ text: 'Extraordinarily complicated', start: 1, end: 1.2 }], 'en')
    expect(only!.end - only!.start).toBeCloseTo(27 / 17, 2)
    const [first] = toLines([{ text: 'Stop.', start: 1, end: 1.1 }, { text: 'Everybody listen to what comes next', start: 1.9, end: 3 }], 'en')
    expect(first!.end).toBeLessThan(1.9)
  })
  it('writes Chinese without spaces and breaks it sooner', () => {
    const words = [...'因为木材非常昂贵，所以他们从很远的地方运来大量的石头和泥土。'].map((text, i) => ({ text, start: i * 0.15, end: i * 0.15 + 0.15, join: i > 0 }))
    const lines = toLines(words, 'zh-Hans')
    expect(lines.map((l) => l.text).join('').replace(/\n/g, '')).toBe(words.map((w) => w.text).join(''))
    for (const part of lines.flatMap((l) => l.text.split('\n'))) { expect(part.length).toBeLessThanOrEqual(18); expect(part).not.toMatch(/^[，。]/) }
  })
  it('makes an SRT file this app opens, also past an hour', () => {
    const { cues } = parseSubtitles(toSrt([{ start: 0.5, end: 1.9996, text: 'One\ntwo' }, { start: 3725.25, end: 3727, text: 'Three' }]))
    expect(cues.map((c) => [c.start, c.end, c.text])).toEqual([[0.5, 2, 'One\ntwo'], [3725.25, 3727, 'Three']])
  })
  it('makes nothing from nothing', () => expect(toLines([], 'en')).toEqual([]))
})

describe('names to listen for', () => {
  const books = (main: NameBook, own?: NameBook): Books => ({ names: main, series: new Map(own ? [['Show', own]] : []), current: own ? 'Show' : '' })

  it('leaves out single everyday words, but keeps them inside a name', () => {
    expect(hintsFor(books(named('Parramatta', 'about', 'Market', 'Black Market', '2024', 'Woolloomooloo')), 'en')).toEqual(['Parramatta', 'Black Market', 'Woolloomooloo'])
  })
  it('puts the series first, then the names that go wrong most, and stops at 32', () => {
    const many = named(...Array.from({ length: 50 }, (_, i) => `Zorbland ${i}`))
    const main = new Map([...many, ['Lakshmi', makeName('Lakshmi', { wrong: ['lakshmy', 'laxmi'] })]])
    const hints = hintsFor(books(main, named('Velloria')), 'en')
    expect(hints).toHaveLength(32)
    expect(hints.slice(0, 2)).toEqual(['Velloria', 'Lakshmi'])
  })
  it('uses the spelling for the spoken language if there is one', () => {
    const main: NameBook = new Map([['Lakshmi', makeName('Lakshmi', { other: { hi: 'लक्ष्मी' } })], ['Priyanka', makeName('Priyanka')]])
    expect(hintsFor(books(main), 'hi')).toEqual(['लक्ष्मी', 'Priyanka'])
    expect(hintsFor(books(main), 'te')).toEqual(['Lakshmi', 'Priyanka'])
  })
  it('never listens harder than was found safe on real recordings', () => expect(Math.max(...Object.values(HINTS))).toBeLessThanOrEqual(2))
  it('knows its languages, and lines that mix in English', () => {
    expect(isSpoken('hi') && !isSpoken('toString') && !isSpoken(null)).toBe(true)
    expect(Object.values(SPOKEN).every((s) => /^[0-9a-f]{64}$/.test(s.sha256))).toBe(true)
    expect([mixesEnglish('आम तौर पर satellite फ़ोन'), mixesEnglish('108 थाली परोसी गई.')]).toEqual([true, false])
  })
})
