import { describe, expect, it, test } from 'vitest'
import { cueAt, editCue, emptyProject, forgetWord, skipWord, useWord, useWordEverywhere, type Project } from '@/core/editor'
import { findHits, replaceAll } from '@/core/matching'
import { findCorrections, findSuggestions, remember } from '@/core/memory'
import { decodeText, formatSrt, parseSrt } from '@/core/srt'
import { formatWordList, mergeWords, parseWordList } from '@/core/wordlist'

const stamp = (s: number) => `00:00:${String(s).padStart(2, '0')}`
const srt = (...texts: string[]) =>
  texts.map((t, i) => `${i + 1}\n${stamp(i * 2 + 1)},250 --> ${stamp(i * 2 + 2)},900\n${t}`).join('\n\n') + '\n'
const project = (words: Record<string, string>, ...texts: string[]): Project =>
  ({ ...emptyProject, cues: parseSrt(srt(...texts)), words: new Map(Object.entries(words)) })
const texts = (p: Project) => p.cues.map((c) => c.text)
const taught = (before: string, after: string) => Object.fromEntries(remember(new Map(), findCorrections(before, after)))
const suggested = (words: Record<string, string>, text: string) =>
  findSuggestions(new Map(Object.entries(words)), { text, skipped: [] }).map((s) => s.from)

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
    const pairs = findCorrections(before, after)
    expect(pairs).toHaveLength(1)
    expect(replaceAll(later, pairs[0]!.from.toLowerCase(), pairs[0]!.to)).toBe(want)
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
    expect(Object.fromEntries(p.words)).toEqual({ john: 'Jon' })
  })
  it('follows a correction made in two steps', () => {
    let p = project({}, 'teh end')
    p = editCue(p, 0, 'th end').project
    p = editCue(p, 0, 'the end').project
    expect(Object.fromEntries(p.words)).toEqual({ teh: 'the', th: 'the' })
  })
})

describe('editing', () => {
  it('uses a word in one line only', () => {
    const p = useWord(project({ teh: 'the' }, 'teh one', 'teh two'), 1, { from: 'teh', to: 'the' })
    expect(texts(p)).toEqual(['teh one', 'the two'])
  })
  it('uses a word everywhere except where it was skipped', () => {
    const p = skipWord(project({ teh: 'the', dgo: 'dog' }, 'teh dgo', 'teh two', 'teh three'), 1, 'teh')
    expect(texts(useWordEverywhere(p, ['teh']))).toEqual(['the dgo', 'teh two', 'the three'])
    expect(texts(useWordEverywhere(p))).toEqual(['the dog', 'teh two', 'the three'])
  })
  it('forgets a word and its suggestions', () => {
    const p = forgetWord(project({ teh: 'the', dgo: 'dog' }, 'teh dgo'), 'teh')
    expect(findSuggestions(p.words, p.cues[0]!).map((s) => s.from)).toEqual(['dgo'])
  })
  it('never changes the old project, so undo is safe', () => {
    const before = project({}, 'teh end')
    editCue(before, 0, 'the end')
    expect([texts(before), before.words.size]).toEqual([['teh end'], 0])
  })
  it('removes a blank line typed in a subtitle', () =>
    expect(texts(editCue(project({}, 'one'), 0, 'top\n\nbottom').project)).toEqual(['top\nbottom']))
})

describe('word lists', () => {
  it('exports and imports the same words', () => {
    const words = new Map([['wooloomooloo', 'Woolloomooloo'], ['東亰', '東京'], ['42', 'forty-two']])
    expect(parseWordList(formatWordList(words))).toEqual(words)
  })
  it('refuses files that are not word lists', () => {
    for (const source of ['', 'hi', 'null', '[]', '{"words":[]}', '{"app":"fix-once"}']) expect(parseWordList(source)).toBeUndefined()
  })
  it('leaves out broken entries', () =>
    expect(parseWordList(JSON.stringify({ app: 'fix-once', words: [null, 3, { from: 'a' }, { from: ' ', to: 'x' }, { from: 'x', to: 'x' }, { from: ' Teh ', to: 'the' }] })))
      .toEqual(new Map([['teh', 'the']])))
  it('keeps your own word when both lists have it', () => {
    const merged = mergeWords(new Map([['jon', 'John']]), new Map([['jon', 'Jonn'], ['teh', 'the']]))
    expect(merged).toEqual({ words: new Map([['jon', 'John'], ['teh', 'the']]), added: 1, kept: 1 })
  })
})

it('checks 2,000 lines against 200 saved words in under a second', () => {
  const words = new Map(Array.from({ length: 200 }, (_, i) => [`wrong${i}`, `Right${i}`]))
  const cues = Array.from({ length: 2000 }, (_, i) => ({ text: `This is line ${i} with wrong${i % 400} in it.`, skipped: [] }))
  const start = performance.now()
  expect(cues.filter((c) => findSuggestions(words, c).length)).toHaveLength(1000)
  const ms = performance.now() - start
  console.log(`2,000 lines x 200 words: ${Math.round(ms)} ms`)
  expect(ms).toBeLessThan(1000)
})
