import { AxeBuilder } from '@axe-core/playwright'
import { devices, expect, test as base, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { pathToFileURL } from 'node:url'

/** ONE_FILE=1 tests fix-it-once.html opened straight from disk, instead of the hosted site. */
const oneFile = process.env.ONE_FILE ? pathToFileURL('fix-it-once.html').href : undefined
const HOME = oneFile ?? '/'
const isFirefox = process.env.BROWSER === 'firefox'
const stamp = (s: number) => `00:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
const srt = (...texts: string[]) =>
  texts.map((t, i) => `${i + 1}\n${stamp(i * 2 + 1)},250 --> ${stamp(i * 2 + 2)},900\n${t}`).join('\n\n') + '\n'
const file = (body: string | Buffer, name = 'talk.srt') => ({ name, mimeType: '', buffer: Buffer.from(body as string) })

class Editor {
  constructor(readonly page: Page) {}
  row = (i: number) => this.page.locator('li.cue').nth(i)
  text = (i: number) => this.row(i).locator('[data-text]')
  box = () => this.page.locator('textarea')
  use = (i: number) => this.row(i).getByRole('button', { name: /^Use/ })
  skip = (i: number) => this.row(i).getByRole('button', { name: /^Skip/ })
  button = (name: string | RegExp) => this.page.getByRole('button', { name })
  notice = () => this.page.locator('[data-notice]')
  /** The real text of every line, without the marks for suggestions. */
  texts = () => this.page.locator('[data-text]').evaluateAll((all) =>
    all.map((e) => e.getAttribute('data-text')!))

  async pick(what: ReturnType<typeof file>, name: string | RegExp = /^(Open file|Open|Choose a file|Choose another file)$/) {
    const chooser = this.page.waitForEvent('filechooser')
    await this.button(name).click()
    await (await chooser).setFiles(what)
  }
  async open(...texts: string[]) {
    await this.pick(file(srt(...texts)))
    await expect(this.page.locator('li.cue')).toHaveCount(texts.length)
  }
  async edit(i: number, text: string) {
    await this.text(i).click()
    await this.page.keyboard.press('ControlOrMeta+A')
    await this.page.keyboard.insertText(text)
    await this.page.keyboard.press('Enter')
    await expect(this.box()).toHaveCount(0)
  }
  book = () => this.button(/^Name ?book/)
  dialog = () => this.page.getByRole('dialog')
  /** What is in the name book: each name, then the wrong spellings it fixes. */
  async names() {
    await this.book().click()
    const list = await this.dialog().locator('[data-name]').evaluateAll((all) =>
      all.map((e) => [e.getAttribute('data-name'), e.textContent!.match(/Fixes (.*)/)?.[1]].filter(Boolean).join(' < ')))
    await this.page.keyboard.press('Escape')
    await expect(this.page.getByRole('dialog')).toHaveCount(0)
    return list
  }
  /** Ends with a real key press, because in Firefox React doesn't notice text that Playwright puts in by itself. */
  async type(label: string | RegExp, text: string) {
    await this.page.getByLabel(label, { exact: true }).click()
    await this.page.keyboard.press('ControlOrMeta+A')
    await this.page.keyboard.insertText(text)
    await this.page.keyboard.press('Space')
  }
  async addNames(pasted: string) {
    await this.type(/^People, places/, pasted)
    await this.button('Add names').click()
  }
  /** Opens the review list and approves what is ticked in it. */
  async fixAll(offer: string | RegExp = /^Fix (all|1 match)/) {
    await this.button(offer).click()
    await this.dialog().getByRole('button', { name: /^Fix/ }).click()
  }
  /** Exports in the given format, or presses the named button. */
  async saved(what: string = 'SRT') {
    const download = this.page.waitForEvent('download')
    if (/^(SRT|VTT)$/.test(what)) {
      await this.button('Export').click()
      await this.page.getByRole('menuitem', { name: new RegExp(`^${what}`) }).click()
    } else await this.button(what).click()
    const result = await download
    return { name: result.suggestedFilename(), text: readFileSync(await result.path(), 'utf8') }
  }
}

// Addresses that never use the network. Edge's own downloads panel (edge://) is reported as if it were the page's.
const LOCAL = /^(blob|data|edge):/

// Every test also fails on a page error, a blocked resource, or a request to anywhere but the app's own address.
const test = base.extend<{ app: Editor }>({
  app: async ({ page }, use) => {
    const problems: string[] = []
    page.on('pageerror', (e) => problems.push(e.message))
    page.on('console', (m) => { if (m.type() === 'error') problems.push(m.text()) })
    page.context().on('request', (r) => {
      if (LOCAL.test(r.url()) || r.url() === oneFile) return
      if (new URL(r.url()).host !== 'localhost:4173' || r.method() !== 'GET') problems.push(`request: ${r.method()} ${r.url()}`)
    })
    page.on('websocket', (w) => problems.push(`websocket: ${w.url()}`))
    await page.goto(HOME)
    const app = new Editor(page)
    await app.button('Skip').click()
    await use(app)
    expect(problems).toEqual([])
  },
})

test('a corrected word is remembered after a reload', async ({ app, page }) => {
  const lines = ["Today we're driving to wooloomooloo.", 'The wooloomooloo wharf is lovely.', 'wooloomooloo has the best ones.']
  await app.open(...lines)
  await app.edit(0, "Today we're driving to Woolloomooloo.")
  await expect(app.use(1)).toBeVisible()
  page.on('dialog', (d) => d.accept()) // unsaved edits
  for (let i = 0; i < 5; i++) {
    await page.reload()
    await app.open(...lines)
    await expect(app.use(0)).toHaveAccessibleName('Use it: change wooloomooloo to Woolloomooloo')
  }
  await expect(app.notice()).toContainText('3 matches for your name book.')
})

test('Use it changes one line, Skip leaves it, and the bar fixes the rest', async ({ app }) => {
  await app.open('teh one', 'teh two', 'teh three', 'teh four', 'teh five')
  await app.edit(0, 'the one')
  await expect(app.notice()).toContainText('4 more matches for “the”.')
  await app.use(1).click()
  await app.skip(2).click()
  expect(await app.texts()).toEqual(['the one', 'the two', 'teh three', 'teh four', 'teh five'])
  await app.fixAll('Fix all 2 matches')
  expect(await app.texts()).toEqual(['the one', 'the two', 'teh three', 'the four', 'the five'])
  await expect(app.notice()).toContainText('Fixed 2 matches in 2 lines.')
})

test('undo steps back through fixes, skips, learned words and opened files', async ({ app, page }) => {
  await app.open('teh one', 'teh two')
  await app.edit(0, 'the one')
  await app.use(1).click()
  await app.button('Undo').click()
  expect(await app.texts()).toEqual(['the one', 'teh two'])
  await page.keyboard.press('ControlOrMeta+Z')
  await expect.poll(app.texts).toEqual(['teh one', 'teh two'])
  expect(await app.names()).toEqual([])
  await app.pick(file(srt('other')))
  await expect(app.notice()).toContainText('Opened')
  await app.button('Undo').click()
  await expect.poll(app.texts).toEqual(['teh one', 'teh two'])
})

test('Use it works when clicked while still typing in that line or another', async ({ app, page }) => {
  await app.open('teh one', 'teh two', 'three')
  await app.edit(0, 'the one')
  await app.text(1).click()
  await page.keyboard.press('End')
  await page.keyboard.insertText(' more')
  await app.use(1).click()
  expect(await app.texts()).toEqual(['the one', 'the two more', 'three'])
  // Clicking another line saves this one and opens that one.
  await app.text(0).click()
  await page.keyboard.press('End')
  await page.keyboard.insertText('!')
  await app.text(2).click()
  await expect(app.box()).toHaveValue('three')
  await page.keyboard.press('Escape')
  expect(await app.texts()).toEqual(['the one!', 'the two more', 'three'])
})

test('Escape cancels, Shift Enter adds a line, and a click puts the cursor there', async ({ app, page }) => {
  await app.open('hello big world')
  await app.text(0).click()
  await page.keyboard.insertText('junk')
  await page.keyboard.press('Escape')
  expect(await app.texts()).toEqual(['hello big world'])
  await expect(app.text(0)).toBeFocused()
  await app.text(0).click({ position: { x: 16, y: 24 } })
  expect(await app.box().evaluate((e: HTMLTextAreaElement) => e.selectionStart)).toBeLessThan(3)
  await page.keyboard.press('End')
  await page.keyboard.press('Shift+Enter')
  await page.keyboard.insertText('again')
  await page.keyboard.press('Enter')
  expect(await app.texts()).toEqual(['hello big world\nagain'])
})

test('a deleted name stays deleted', async ({ app, page }) => {
  await app.open('teh big dgo', 'teh big dgo')
  await app.edit(0, 'the big dog')
  await app.book().click()
  await app.button('Delete the').click()
  await expect(app.button('Delete dog')).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(app.use(1)).toHaveCount(1)
  page.on('dialog', (d) => d.accept())
  await page.reload()
  expect(await app.names()).toEqual(['dog < dgo'])
})

test('corrections saved by the first version move into the name book', async ({ page }) => {
  await page.goto(HOME)
  await expect(page.getByRole('heading', { name: 'Fix It Once' })).toBeVisible()
  // Puts the browser back to how the first version left it.
  await page.evaluate(async () => {
    const wait = (r: IDBRequest | IDBTransaction) => new Promise((ok, no) => { (r as any)['onsuccess' in r ? 'onsuccess' : 'oncomplete'] = ok; r.onerror = no })
    const old = indexedDB.open('fix-once', 1)
    await wait(old)
    const change = old.result.transaction('words', 'readwrite')
    for (const [from, to] of [['wooloomooloo', 'Woolloomooloo'], ['wulamulu', 'Woolloomooloo'], ['parramatta', 'Parramatta'], ['東亰', '東京']]) change.objectStore('words').put(to, from)
    await wait(change)
    old.result.close()
    const now = indexedDB.open('fix-it-once', 1)
    await wait(now)
    const clear = now.result.transaction(['names', 'about'], 'readwrite')
    clear.objectStore('names').clear()
    clear.objectStore('about').clear()
    await wait(clear)
    now.result.close()
  })
  const app = new Editor(page), all = ['Parramatta < parramatta', 'Woolloomooloo < wooloomooloo, wulamulu', '東京 < 東亰']
  await page.reload()
  expect(await app.names()).toEqual(all)
  await expect(page.getByText('Back up your name book.')).toBeVisible()
  // They move once only, and the old copy is still there.
  await app.book().click()
  await app.button('Delete 東京').click()
  await page.keyboard.press('Escape')
  await page.reload()
  expect(await app.names()).toEqual(all.slice(0, 2))
  expect(await page.evaluate(() => new Promise((ok) => {
    const old = indexedDB.open('fix-once', 1)
    old.onsuccess = () => { const all = old.result.transaction('words').objectStore('words').count(); all.onsuccess = () => ok(all.result) }
  }))).toBe(4)
})

test('names added first are found in the subtitles, and each fix is reviewed', async ({ app, page }) => {
  await app.addNames('Woolloomooloo\n- Parramatta\nPriyanka, Glowberry')
  await expect(page.getByText('Added 4 names.')).toBeVisible()
  await app.open('down to wulamulu', "Paramata's shops", 'priyanka is here', 'the glow of berries', 'PARRAMATTA STATION')
  await expect(app.notice()).toContainText('3 matches for your name book.')
  await app.button('Fix all 3 matches').click()
  // Guesses are not ticked until someone has looked at them.
  await expect(app.button('Nothing ticked')).toBeDisabled()
  await page.getByRole('checkbox', { name: /change Paramata to Parramatta/ }).check()
  await app.button('Fix 1 match').click()
  expect(await app.texts()).toEqual(['down to wulamulu', "Parramatta's shops", 'priyanka is here', 'the glow of berries', 'PARRAMATTA STATION'])
  await app.button('Undo').click()
  expect((await app.texts())[1]).toBe("Paramata's shops")
  await app.button('Fix all 3 matches').click()
  await app.button('Tick all: Please check').click()
  await page.getByRole('checkbox', { name: /priyanka/ }).uncheck()
  await app.button('Fix 2 matches').click()
  expect((await app.texts()).slice(0, 3)).toEqual(['down to Woolloomooloo', "Parramatta's shops", 'priyanka is here'])
  // An approved guess is a known spelling from now on, so next time it is ticked.
  await app.pick(file(srt('wulamulu again')))
  await app.button('Fix 1 match').click()
  await expect(app.dialog().getByRole('checkbox')).toBeChecked()
})

test('closing the review changes nothing', async ({ app, page }) => {
  await app.open('teh one', 'teh two')
  await app.edit(0, 'the one')
  await app.button('Fix 1 match').click()
  await page.keyboard.press('Escape')
  expect(await app.texts()).toEqual(['the one', 'teh two'])
  await expect(app.button('Fix 1 match')).toBeVisible()
})

test('a name can be edited in full, and it is still there after a reload', async ({ app, page }) => {
  await app.addNames('Priyanka\nyaar')
  await app.book().click()
  await app.button('Edit Priyanka').click()
  await app.type('Correct spelling', 'Priyanka S')
  await app.type('Wrong spellings', 'Prianka S\npreeyanka')
  await app.type('Note', 'Our host')
  await page.getByText('Spelling in other languages').click()
  await app.type('Hindi', 'प्रियंका')
  await app.button('Save').click()
  await expect(app.button('Edit Priyanka S')).toBeFocused()
  await app.button('Edit yaar').click()
  await app.type('Correct spelling', 'Priyanka S')
  await expect(page.getByRole('alert').filter({ hasText: 'already in your name book' })).toBeVisible()
  await expect(app.button('Save')).toBeDisabled()
  await app.type('Correct spelling', 'yaar')
  await page.getByLabel(/^Keep as is/).check()
  await app.button('Save').click()
  await expect(app.dialog()).toContainText('Keep as is')
  await page.keyboard.press('Escape')
  await page.reload()
  await app.book().click()
  await app.button('Edit Priyanka S').click()
  await expect(page.getByLabel('Wrong spellings')).toHaveValue('prianka s\npreeyanka')
  await expect(page.getByLabel('Note', { exact: true })).toHaveValue('Our host')
  await page.getByText('Spelling in other languages').click()
  await expect(page.getByLabel('Hindi')).toHaveValue('प्रियंका')
})

test('words in long words, accents and other scripts', async ({ app }) => {
  const cases = [
    ['Zoe here', 'Zoë here', 'Zoe, Zoey and Zoeology', 'Zoë, Zoey and Zoeology'],
    ['दिल्लि में', 'दिल्ली में', 'यह दिल्लि है', 'यह दिल्ली है'],
    ['హైదరబాద్ లో', 'హైదరాబాద్ లో', 'ఇది హైదరబాద్', 'ఇది హైదరాబాద్'],
    ['我在北亰工作', '我在北京工作', '他喜欢北亰', '他喜欢北京'],
    ['saya di Lumpor', 'saya di Lumpur', 'Lumpor besar', 'Lumpur besar'],
  ] as const
  await app.open(...cases.flatMap(([a, , c]) => [a, c]))
  for (const [i, [, fixed, , want]] of cases.entries()) {
    await app.edit(i * 2, fixed)
    await app.use(i * 2 + 1).click()
    expect((await app.texts())[i * 2 + 1]).toBe(want)
  }
})

test('exported subtitles open again unchanged', async ({ app }) => {
  const source = srt('First line\nsecond line', '<i>Zoë</i> said "hi"', '東京', '42', 'a --> b')
  await app.pick(file(source, 'my talk.srt'))
  const out = await app.saved()
  expect(out).toEqual({ name: 'my talk-fixed.srt', text: source })
})

test('VTT opens and exports exactly, and converts both ways', async ({ app, page }) => {
  const source = 'WEBVTT\n\nNOTE by hand\n\nintro\n00:01.250 --> 00:02.907 line:0\nTom &amp; teh <b>dog</b>\n\n00:03.001 --> 00:04.000\ntwo\n'
  await app.pick(file(source, 'my talk.vtt'))
  expect(await app.saved('VTT')).toEqual({ name: 'my talk-fixed.vtt', text: source })
  await expect(page.locator('[data-caption]')).toHaveText('Tom & teh dog')
  await app.edit(0, 'Tom &amp; the <b>dog</b>')
  expect((await app.saved('VTT')).text).toBe(source.replace('teh', 'the'))
  const converted = await app.saved('SRT')
  expect(converted).toEqual({ name: 'my talk-fixed.srt', text: '1\n00:00:01,250 --> 00:00:02,907\nTom & the <b>dog</b>\n\n2\n00:00:03,001 --> 00:00:04,000\ntwo\n' })
  await app.pick(file(converted.text, 'b.srt'))
  expect((await app.saved('VTT')).text).toBe('WEBVTT\n\n00:00:01.250 --> 00:00:02.907\nTom &amp; the <b>dog</b>\n\n00:00:03.001 --> 00:00:04.000\ntwo\n')
})

test('the name book exports and imports as JSON and CSV, and the reminder follows', async ({ app, page }) => {
  await app.addNames('Priyanka\nGlowberry\nKumora')
  await expect(page.getByText('Back up your name book.')).toBeVisible()
  await app.open('teh big')
  await app.edit(0, 'the big')
  await app.saved()
  await expect(app.notice()).toContainText("Your name book has changes that aren't backed up.")
  await app.book().click()
  const before = await app.dialog().locator('[data-name]').allTextContents()
  const csv = await app.saved('Export CSV'), json = await app.saved('Export JSON')
  await expect(app.button('Back up now')).toHaveCount(0)
  expect(csv.text).toContain('the,teh')
  for (const list of [json, csv]) {
    for (const name of ['Priyanka', 'Glowberry', 'Kumora', 'the']) await app.button(`Delete ${name}`).click()
    await expect(page.getByText('Nothing saved yet.')).toBeVisible()
    await app.pick(file(list.text, list.name), 'Import')
    await expect(app.dialog()).toContainText('Added 4 names.')
    expect(await app.dialog().locator('[data-name]').allTextContents()).toEqual(before)
  }
  await app.pick(file('{}', 'other.json'), 'Import')
  await expect(app.dialog()).toContainText('No names found in other.json')
})

test('empty and wrong files show a clear error and keep the open file', async ({ app, page }) => {
  await app.pick(file('just some notes', 'notes.srt'))
  await expect(page.getByRole('alert').filter({ hasText: 'No subtitles found in notes.srt' })).toBeVisible()
  await app.open('keep me')
  await app.pick(file('', 'empty.srt'))
  await expect(app.notice()).toContainText('No subtitles found in empty.srt')
  expect(await app.texts()).toEqual(['keep me'])
})

test('blocked storage shows a warning and editing still works', async ({ browser }) => {
  const page = await browser.newPage()
  await page.addInitScript(() => {
    for (const k of ['localStorage', 'indexedDB'])
      Object.defineProperty(window, k, { get() { throw new DOMException('blocked', 'SecurityError') } })
  })
  await page.goto(HOME)
  const app = new Editor(page)
  await expect(page.getByText("This browser isn't saving your name book")).toBeVisible()
  await app.button('Skip').click()
  await app.open('teh one', 'teh two')
  await app.edit(0, 'the one')
  await app.use(1).click()
  expect(await app.texts()).toEqual(['the one', 'the two'])
  await page.close()
})

test('an old browser gets a clear message', async ({ browser }) => {
  const page = await browser.newPage()
  await page.addInitScript(() => { CSS.supports = () => false })
  await page.goto(HOME)
  await expect(page.getByText('This browser is too old to run Fix It Once.')).toBeVisible()
  await expect(page.locator('#root')).toBeEmpty()
  await page.close()
})

test('everything works with the keyboard alone', async ({ app, page }) => {
  await app.open('teh one', 'teh two', 'teh three', 'end')
  const tabTo = async (name: RegExp) => {
    for (let i = 0; i < 30; i++) {
      await page.keyboard.press('Tab')
      const at = await page.evaluate(() => document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.textContent ?? '')
      if (name.test(at)) return
    }
    throw new Error(`Tab never reached ${name}`)
  }
  await tabTo(/^Edit line.*teh one/)
  expect(await app.text(0).evaluate((e) => getComputedStyle(e).outlineStyle)).not.toBe('none')
  await page.keyboard.press('Enter')
  await page.keyboard.press('ControlOrMeta+A')
  await page.keyboard.type('the one')
  await page.keyboard.press('Enter')
  await expect(app.text(0)).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await expect(app.text(1)).toBeFocused()
  await page.keyboard.press('Alt+Enter')
  await expect.poll(app.texts).toEqual(['the one', 'the two', 'teh three', 'end'])
  await page.keyboard.press('Alt+ArrowDown')
  await expect(app.text(2)).toBeFocused()
  await tabTo(/^Skip/)
  await page.keyboard.press('Enter')
  await expect(app.text(2)).toBeFocused() // focus is not lost with the button
  const download = page.waitForEvent('download')
  await page.keyboard.press('ControlOrMeta+S')
  await download
  await page.keyboard.press('?')
  await expect(page.getByRole('dialog', { name: 'Keyboard shortcuts' })).toBeVisible()
})

const wav = () => {
  const n = 8000 * 8, b = Buffer.alloc(44 + n, 128)
  b.write('RIFF', 0); b.writeUInt32LE(36 + n, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20)
  b.writeUInt16LE(1, 22); b.writeUInt32LE(8000, 24); b.writeUInt32LE(8000, 28); b.writeUInt16LE(1, 32); b.writeUInt16LE(8, 34)
  b.write('data', 36); b.writeUInt32LE(n, 40)
  return b
}
for (const name of ['clip.webm', 'clip.mp4', 'sound.wav'])
  test(`${name}: plays, follows the lines and jumps to a line`, async ({ app, page }) => {
    const mp4 = await page.evaluate(() => document.createElement('video').canPlayType('video/mp4; codecs="avc1.42E01E"'))
    test.skip(name === 'clip.mp4' && !mp4, 'This browser build has no MP4 support')
    await app.open('one', 'two', 'three')
    await app.pick(file(name === 'sound.wav' ? wav() : readFileSync(`tests/browser/${name}`), name), 'Add video or audio')
    const video = page.locator('video')
    await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.readyState)).toBeGreaterThan(1)
    await app.text(1).click()
    await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.currentTime)).toBe(3.25)
    await expect(page.locator('[data-caption]')).toHaveText('two')
    await page.keyboard.press('Escape')
    await app.button('Play').click()
    await expect(app.row(2)).toHaveAttribute('aria-current', 'true', { timeout: 8000 })
    await app.button('Pause').click()
    expect(await video.evaluate((v: HTMLVideoElement) => v.paused)).toBe(true)
  })

test('a video that will not play gives a clear message', async ({ page }) => {
  await page.goto(HOME)
  const app = new Editor(page)
  await app.button('Skip').click()
  await app.pick(file('not a video', 'broken.mp4'))
  await expect(app.notice()).toContainText("can't play broken.mp4")
  await expect(page.getByText('Now add its subtitles')).toBeVisible()
})

test('dropping a video and its subtitles together opens both', async ({ app: _, page }) => {
  const data = await page.evaluateHandle(([body, clip]) => {
    const d = new DataTransfer()
    d.items.add(new File([Uint8Array.from(atob(clip!), (c) => c.charCodeAt(0))], 'v.webm', { type: 'video/webm' }))
    d.items.add(new File([body!], 'v.srt'))
    return d
  }, [srt('one', 'two'), readFileSync('tests/browser/clip.webm').toString('base64')])
  await page.dispatchEvent('#root', 'dragover', { dataTransfer: data })
  await expect(page.getByText('Drop to open')).toBeVisible()
  await page.dispatchEvent('#root', 'drop', { dataTransfer: data })
  await expect(page.locator('li.cue')).toHaveCount(2)
  await expect(page.locator('video')).toBeVisible()
})

test('leaving with unsaved edits asks first', async ({ app, page }) => {
  let asked = 0
  page.on('dialog', (d) => { asked++; void d.accept() })
  await app.open('one')
  await page.reload()
  expect(asked).toBe(0)
  await app.open('one')
  await app.edit(0, 'one more')
  await page.reload()
  expect(asked).toBe(1)
})

test('no file, text or word leaves the device', async ({ app, page, context }) => {
  // The page is loaded. From here on every request is recorded, then the network is cut and the whole flow runs again.
  // The copy of the app for offline use is made first.
  if (!oneFile) await page.evaluate(() => navigator.serviceWorker.ready.then(() => {}))
  const requests: string[] = []
  context.on('request', (r) => { if (!LOCAL.test(r.url())) requests.push(r.url()) })
  const flow = async () => {
    await app.pick(file(srt('teh secret', 'teh plan')))
    await app.edit(0, 'the secret')
    await app.use(1).click()
    await app.pick(file(readFileSync('tests/browser/clip.webm'), 'clip.webm'), 'Open file')
    await app.saved()
    await app.book().click()
    await app.saved('Export CSV')
    await app.button('Delete the').click()
    await page.keyboard.press('Escape')
  }
  await flow()
  // Fonts for a script or weight seen for the first time may load from the app itself. Nothing else may.
  expect(requests.filter((url) => !/^http:\/\/localhost:4173\/assets\/[\w-]+\.woff2$/.test(url))).toEqual([])
  await context.setOffline(true)
  await flow()
  expect(await app.texts()).toEqual(['the secret', 'the plan'])
  await context.setOffline(false)
})

test('the page itself refuses to send anything to another site', async ({ page }) => {
  await page.goto(HOME)
  const refused = await page.evaluate(() => new Promise((resolve) => {
    document.addEventListener('securitypolicyviolation', (e) => resolve([e.effectiveDirective, e.blockedURI]))
    fetch('https://example.com/', { method: 'POST', body: 'x' }).then(() => resolve('sent'), () => setTimeout(() => resolve('failed for another reason'), 2000))
  }))
  expect(refused).toEqual(['connect-src', expect.stringMatching(/^https:\/\/example\.com/)])
  const isolated = await page.evaluate(() => crossOriginIsolated)
  if (!oneFile) expect(isolated).toBe(true)
})

test('2,000 lines and 200 names stay quick', async ({ app, page }) => {
  const list = JSON.stringify({ app: 'fix-once', words: Array.from({ length: 200 }, (_, i) => ({ from: `wrong${i}`, to: `Right${i}` })) })
  await app.book().click()
  await app.pick(file(list, 'w.json'), 'Import')
  await expect(app.dialog()).toContainText('Added 200 names.')
  await page.keyboard.press('Escape')
  const big = file(srt(...Array.from({ length: 2000 }, (_, i) => `This is line ${i} with wrong${i % 400} in it.`)))
  const times: Record<string, number> = {}
  // Timed inside the page, from the user's action to the next drawn frame, so the test tool's own time is left out.
  const time = async (what: string, act: () => Promise<unknown>) => {
    await page.evaluate(() => {
      let start = 0
      for (const type of ['change', 'keydown', 'click'])
        addEventListener(type, (e) => { if (e.isTrusted || type === 'change') start = performance.now() }, { capture: true, once: true })
      ;(window as any).took = new Promise((resolve) => {
        const watch = new MutationObserver(() => {
          watch.disconnect()
          requestAnimationFrame(() => setTimeout(() => resolve(Math.round(performance.now() - start))))
        })
        watch.observe(document.querySelector('main [role=status]')!, { childList: true, characterData: true, subtree: true })
      })
    })
    await act()
    times[what] = await page.evaluate(() => (window as any).took)
  }
  await app.open('placeholder')
  await time('open', async () => { await app.pick(big); await expect(app.notice()).toContainText('1,000 matches') })
  await app.text(300).click()
  await page.keyboard.press('ControlOrMeta+A')
  await page.keyboard.insertText('This is line 300 with right300 in it.')
  await time('save an edit', async () => { await page.keyboard.press('Enter'); await expect(app.notice()).toContainText('Saved to your name book.') })
  await time('use it', async () => { await app.use(0).click(); await expect(app.notice()).toContainText('Fixed.') })
  await app.button(/^Fix all/).click()
  await time('fix all', async () => { await app.dialog().getByRole('button', { name: /^Fix/ }).click(); await expect(app.notice()).toContainText('Fixed ') })
  await time('undo', async () => { await app.button('Undo').click(); await expect(app.notice()).toContainText('Undone.') })
  console.log('Timings (ms):', JSON.stringify(times))
  for (const [what, ms] of Object.entries(times)) expect(ms, what).toBeLessThan(1000)
})

for (const colorScheme of ['light', 'dark'] as const)
  test(`accessibility check, ${colorScheme}`, async ({ browser }) => {
    const page = await (await browser.newContext({ colorScheme, reducedMotion: 'reduce', bypassCSP: true })).newPage()
    await page.goto(HOME)
    await expect(page.getByRole('heading', { name: 'Fix It Once' })).toBeVisible()
    const app = new Editor(page)
    const check = async (where: string) => {
      await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished)))
      const { violations } = await new AxeBuilder({ page }).analyze()
      expect(violations.map((v) => `${where}: ${v.id} ${v.nodes.map((n) => n.target).join(' ')}`)).toEqual([])
    }
    await check('question')
    await page.getByRole('button', { name: 'Videos', exact: true }).click()
    await check('start')
    await app.button('Try a sample').click()
    await check('sample')
    await app.edit(0, "Today we're driving to Woolloomooloo.")
    await expect(app.use(1)).toBeVisible()
    await check('suggestions')
    await app.text(3).click()
    await check('editing')
    await page.keyboard.press('Escape')
    await app.button('Fix all 2 matches').click()
    await check('review')
    await page.keyboard.press('Escape')
    await app.button('Export').click()
    await check('export menu')
    await page.keyboard.press('Escape')
    await app.button('Shift timings').click()
    await app.button('0.1 seconds later').click()
    await check('shift timings')
    await app.button('Cancel').click()
    await page.getByLabel('Series').selectOption('New series…')
    await check('new series')
    await page.keyboard.press('Escape')
    await app.book().click()
    await check('name book')
    await app.button('Edit Barangaroo').click()
    await page.getByText('Spelling in other languages').click()
    await check('edit a name')
    await page.close()
  })

test('the colour choice is remembered', async ({ app, page }) => {
  await app.button('Use dark colours').click()
  await page.reload()
  await expect(app.button('Use light colours')).toBeVisible()
})

for (const name of ['Pixel 7', 'iPhone 14'])
  test(`touch and layout on a simulated ${name}`, async ({ browser }) => {
    test.skip(isFirefox, 'Phone simulation needs Chrome or Edge')
    const { defaultBrowserType: _, ...phone } = devices[name]!
    const page = await (await browser.newContext(phone)).newPage()
    await page.goto(HOME)
    const app = new Editor(page)
    await page.getByRole('button', { name: 'Videos', exact: true }).tap()
    await app.button('Try a sample').tap()
    await app.text(0).tap()
    await page.keyboard.press('ControlOrMeta+A')
    await page.keyboard.insertText("Today we're driving to Woolloomooloo.")
    await page.locator('h1').tap() // leaving the line saves it
    await app.use(1).tap()
    await app.button('Fix 1 match').tap()
    await app.dialog().getByRole('button', { name: 'Fix 1 match' }).tap()
    expect((await app.texts())[4]).toBe('Woolloomooloo has the best ones.')
    expect((await app.texts())[1]).toBe('The Woolloomooloo wharf is lovely.')
    expect(await page.evaluate(() => [visualViewport!.scale, document.documentElement.scrollWidth <= innerWidth])).toEqual([1, true])
    for (const open of ['Export', /^Name/]) {
      await app.button(open).tap()
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
      await page.keyboard.press('Escape')
    }
    await page.context().close()
  })

test('long words wrap on a 320 px screen', async ({ app, page }) => {
  await page.setViewportSize({ width: 320, height: 640 })
  await app.open('x'.repeat(90) + ' teh', 'teh')
  const over = await page.evaluate(() => [...document.querySelectorAll('body *')].filter((e) => e.getBoundingClientRect().right > innerWidth + 1).length)
  expect(over).toBe(0)
})

test('the sample shows a name fixed in one file and suggested in the next, and leaves nothing behind', async ({ page }) => {
  await page.goto(HOME)
  const app = new Editor(page)
  await app.button('Business or brand videos').click()
  await expect(page.getByLabel(/^People, places/)).toHaveAttribute('placeholder', /Glowberry/)
  await app.button('Try a sample').click()
  await expect(page.getByText('Select a line with “glow berry”')).toBeVisible()
  await expect(page.locator('[data-use]')).toHaveCount(0)
  await app.edit(0, 'Hi, and welcome to Glowberry.')
  await app.button('Open the next file').click()
  await expect(app.use(0)).toHaveAccessibleName(/change glow berry to Glowberry/)
  await expect(app.use(2)).toHaveAccessibleName(/change Paramata to Parramatta/)
  await app.pick(file(srt('glow berry')), 'Open my own file')
  await expect(app.text(0)).toHaveAttribute('data-text', 'glow berry')
  await expect(page.locator('[data-use]')).toHaveCount(0)
  expect(await app.names()).toEqual([])
  // The answer is kept, so the question comes once.
  await page.reload()
  await expect(app.button('Sample: Business or brand videos. Change')).toBeVisible()
})

test('shifts every line, checks it against the video first, and undoes it', async ({ app, page }) => {
  await app.open('one', 'two', 'three')
  await app.pick(file(readFileSync('tests/browser/clip.webm'), 'clip.webm'), 'Add video or audio')
  const video = page.locator('video')
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.readyState)).toBeGreaterThan(1)
  const before = (await app.saved()).text
  await app.button('Shift timings').click()
  await app.button('1 second later').click()
  await app.button('0.1 seconds earlier').click()
  await expect(page.getByText('Showing them 0.9 seconds later.')).toBeVisible()
  // The lines and the video show it, the file doesn't have it yet.
  await expect(app.row(0)).toContainText('00:02.1')
  await app.text(1).click()
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.currentTime)).toBeCloseTo(4.15, 1)
  await expect(page.locator('[data-caption]')).toHaveText('two')
  await page.keyboard.press('Escape')
  await app.button('Cancel').click()
  await expect(app.row(0)).toContainText('00:01.2')
  expect((await app.saved()).text).toBe(before)
  await app.button('Shift timings').click()
  await app.type('Seconds to shift by', '-1,25')
  await app.button('Apply').click()
  await expect(app.notice()).toContainText('Moved 3 lines 1.25 seconds earlier.')
  expect((await app.saved()).text).toContain('00:00:00,000 --> 00:00:01,650\none')
  await app.button('Undo').click()
  expect((await app.saved()).text).toBe(before)
})

test('shifts from the selected line on, and not past the line before it', async ({ app, page }) => {
  await app.open('one', 'two', 'three')
  await app.text(1).click()
  await page.keyboard.press('Escape')
  await app.button('Shift timings').click()
  await page.getByLabel('From 00:03.2 on').check()
  await app.type('Seconds to shift by', '-5')
  await expect(page.getByText('at most 2 seconds earlier')).toBeVisible()
  await expect(app.button('Apply')).toBeDisabled()
  await app.type('Seconds to shift by', 'abc')
  await expect(app.button('Apply')).toBeDisabled()
  await app.type('Seconds to shift by', '0.5')
  await page.keyboard.press('Enter')
  await expect(app.notice()).toContainText('Moved 2 lines 0.5 seconds later.')
  const { text } = await app.saved()
  expect(text.match(/^.*-->.*$/gm)).toEqual(['00:00:01,250 --> 00:00:02,900', '00:00:03,750 --> 00:00:05,400', '00:00:05,750 --> 00:00:07,400'])
})

test('a series has its own names on top of the main ones', async ({ app, page }) => {
  const series = page.getByLabel('Series'), choose = (name: string) => series.selectOption(name)
  await app.addNames('Parramatta')
  await choose('New series…')
  await app.type('Name of the series', 'Cooking show')
  await app.button('Create').click()
  await expect(series).toHaveValue('Cooking show')
  await app.open('teh pot', 'teh pan in Paramata')
  await app.edit(0, 'the pot')
  await expect(app.notice()).toContainText('Saved to the names for “Cooking show”.')
  await app.button(/^Use the/).click()
  expect(await app.names()).toEqual(['Parramatta', 'the < teh'])
  page.on('dialog', (d) => d.accept())
  await page.reload()
  // The series is still open, and its names are only used while it is.
  await expect(series).toHaveValue('Cooking show')
  await app.open('teh end')
  await expect(app.use(0)).toBeVisible()
  await choose('None')
  await expect(app.use(0)).toHaveCount(0)
  expect(await app.names()).toEqual(['Parramatta'])
  // A name can move to the main book.
  await choose('Cooking show')
  await app.book().click()
  await app.button('Edit the').click()
  await page.getByLabel(/^Only for/).uncheck()
  await app.button('Save').click()
  const json = await app.saved('Export JSON')
  await app.button('Delete the series “Cooking show”').click()
  await page.keyboard.press('Escape')
  await expect(series).toHaveValue('')
  await expect(app.use(0)).toBeVisible()
  await page.reload()
  await expect(series.locator('option')).toHaveText(['None', 'New series…'])
  await app.book().click()
  await app.pick(file(json.text, json.name), 'Import')
  await expect(app.dialog()).toContainText('Added 1 series.')
})

if (!oneFile) {
  test('can be installed, and opens without a server once it has loaded', async ({ browser }) => {
    const types: Record<string, string> = { html: 'text/html', js: 'text/javascript', css: 'text/css', svg: 'image/svg+xml', png: 'image/png', webmanifest: 'application/manifest+json', woff2: 'font/woff2' }
    // A real server that is really switched off, because simulating "offline" doesn't reach every browser's service worker.
    const server = createServer((request, response) => {
      const path = request.url === '/' ? '/index.html' : request.url!
      try {
        const body = readFileSync(`dist${path}`)
        response.setHeader('Content-Type', types[path.split('.').pop()!] ?? 'text/plain')
        response.end(body)
      } catch { response.writeHead(404).end() }
    })
    await new Promise<void>((ready) => server.listen(0, 'localhost', ready))
    const address = `http://localhost:${(server.address() as AddressInfo).port}/`
    const context = await browser.newContext({ viewport: { width: 360, height: 740 } }), page = await context.newPage()
    await page.goto(address)
    const manifest = await page.evaluate(async () => (await fetch(document.querySelector<HTMLLinkElement>('link[rel=manifest]')!.href)).json())
    expect([manifest.name, manifest.display, manifest.icons.length]).toEqual(['Fix It Once', 'standalone', 3])
    for (const { src, sizes } of manifest.icons)
      expect(await page.evaluate(async (s) => { const i = new Image(); i.src = s; await i.decode(); return `${i.naturalWidth}x${i.naturalHeight}` }, src)).toBe(sizes)
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => {}))
    server.closeAllConnections()
    await new Promise((closed) => server.close(closed))
    await page.close()

    const later = await context.newPage(), app = new Editor(later)
    await later.goto(`${address}?from=home`)
    await app.button('Skip').click()
    await app.open('teh one', 'teh two')
    await app.edit(0, 'the one')
    await app.use(1).click()
    expect(await app.texts()).toEqual(['the one', 'the two'])
    expect(await later.evaluate(() => document.fonts.ready.then(() => document.fonts.check('16px "Geist Variable"', 'abc')))).toBe(true)
    await context.close()
  })

  test('offers to install where the browser can', async ({ app, page }) => {
    await expect(app.button('Install')).toHaveCount(0)
    await page.evaluate(() => {
      const offer = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), { prompt: async () => { document.title = 'asked' } })
      dispatchEvent(offer)
    })
    await app.button('Install').click()
    await expect(page).toHaveTitle('asked')
    await expect(app.button('Install')).toHaveCount(0)
  })
}

test('on an iPhone: a stronger backup reminder, any file can be picked, and files are saved with the share sheet', async ({ browser }) => {
  test.skip(isFirefox, 'Phone simulation needs Chrome or Edge')
  const { defaultBrowserType: _, ...phone } = devices['iPhone 14']!
  const page = await (await browser.newContext(phone)).newPage(), app = new Editor(page)
  await page.addInitScript(() => {
    const shared: unknown[] = []
    Object.assign(window, { shared, stop: false })
    navigator.canShare = () => true
    navigator.share = async (what) => {
      if ((window as any).stop) throw new DOMException('closed', 'AbortError')
      shared.push([what!.files![0]!.name, await what!.files![0]!.text()])
    }
  })
  await page.goto(HOME)
  await app.button('Skip').tap()
  await app.addNames('Priyanka')
  await expect(page.getByText('Safari deletes it')).toBeVisible()
  // Closing the share sheet is not a backup.
  await page.evaluate(() => { (window as any).stop = true })
  await app.button('Back up now').tap()
  await expect(page.getByText('Safari deletes it')).toBeVisible()
  await page.evaluate(() => { (window as any).stop = false })
  await app.button('Back up now').tap()
  await expect(page.getByText('Safari deletes it')).toHaveCount(0)
  const chooser = page.waitForEvent('filechooser')
  await app.button('Choose a file').tap()
  expect(await (await chooser).element().getAttribute('accept')).toBeNull()
  await (await chooser).setFiles(file(srt('one'), 'clip.srt'))
  await app.button('Export').tap()
  await page.getByRole('menuitem', { name: /^SRT/ }).tap()
  await expect.poll(() => page.evaluate(() => (window as any).shared.map((s: string[]) => s[0]))).toEqual(['name-book.json', 'clip-fixed.srt'])
  expect(await page.evaluate(() => (window as any).shared[1][1])).toBe(srt('one'))
  await page.context().close()
})

for (const [name, width, height] of [['upright', 360, 740], ['on its side', 740, 360]] as const)
  test(`a small phone ${name}: everything fits and is big enough to tap`, async ({ app, page }) => {
    await page.setViewportSize({ width, height })
    const check = async (where: string) => expect(await page.evaluate(() => {
      const wrong = document.documentElement.scrollWidth > innerWidth ? ['page is too wide'] : []
      for (const e of document.querySelectorAll<HTMLElement>('button, select, textarea, input:not([type=range])')) {
        const { width, height, right } = (e.closest('label') ?? e).getBoundingClientRect()
        if (width && (Math.round(height) < 44 || right > innerWidth + 1)) wrong.push(`${e.ariaLabel ?? e.textContent}: ${Math.round(width)}x${Math.round(height)}, right ${Math.round(right)}`)
      }
      return wrong
    }), where).toEqual([])
    await check('start')
    await app.open('teh first line', 'teh second', 'third')
    await app.edit(0, 'the first line')
    await expect(app.use(1)).toBeVisible()
    await check('suggestions')
    // The video and the lines are on screen together.
    const player = await page.getByRole('region', { name: 'Player' }).boundingBox(), line = await app.row(0).boundingBox()
    expect(player!.y).toBe(0)
    expect(line!.y + line!.height).toBeLessThanOrEqual(height)
    await app.button('Shift timings').click()
    await check('shift timings')
    await app.button('Apply').scrollIntoViewIfNeeded()
    await app.button('1 second later').click()
    await app.button('Apply').click()
    await app.button('Fix 1 match').click()
    await check('review')
    await page.keyboard.press('Escape')
    await app.book().click()
    await check('name book')
  })
