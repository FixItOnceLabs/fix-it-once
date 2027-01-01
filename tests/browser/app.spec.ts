import { AxeBuilder } from '@axe-core/playwright'
import { devices, expect, test as base, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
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
  async words() {
    await this.button(/^Your words/).click()
    const list = await this.page.getByRole('dialog').locator('li > span').allTextContents()
    await this.page.keyboard.press('Escape')
    await expect(this.page.getByRole('dialog')).toHaveCount(0)
    return list
  }
  async saved(name: string | RegExp = 'Export SRT') {
    const download = this.page.waitForEvent('download')
    await this.button(name).click()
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
    await expect(page.getByRole('heading', { name: 'Fix It Once' })).toBeVisible()
    await use(new Editor(page))
    expect(problems).toEqual([])
  },
})

test('a corrected word is remembered after a reload', async ({ app, page }) => {
  await app.button('Try a sample').click()
  await app.edit(0, "Today we're driving to Woolloomooloo.")
  await expect(app.use(1)).toBeVisible()
  page.on('dialog', (d) => d.accept()) // unsaved edits
  for (let i = 0; i < 5; i++) {
    await page.reload()
    await app.button('Try a sample').click()
    await expect(app.use(0)).toHaveAccessibleName('Use it: change wooloomooloo to Woolloomooloo')
  }
  await expect(app.notice()).toContainText('3 lines have words you have fixed before.')
})

test('Use it changes one line, Skip leaves it, and the bar fixes the rest', async ({ app }) => {
  await app.open('teh one', 'teh two', 'teh three', 'teh four', 'teh five')
  await app.edit(0, 'the one')
  await expect(app.notice()).toContainText('4 more lines have the old spelling.')
  await app.use(1).click()
  await app.skip(2).click()
  expect(await app.texts()).toEqual(['the one', 'the two', 'teh three', 'teh four', 'teh five'])
  await app.button('Fix both lines').click()
  expect(await app.texts()).toEqual(['the one', 'the two', 'teh three', 'the four', 'the five'])
  await expect(app.notice()).toContainText('Fixed 2 lines.')
})

test('undo steps back through fixes, skips, learned words and opened files', async ({ app, page }) => {
  await app.open('teh one', 'teh two')
  await app.edit(0, 'the one')
  await app.use(1).click()
  await app.button('Undo').click()
  expect(await app.texts()).toEqual(['the one', 'teh two'])
  await page.keyboard.press('ControlOrMeta+Z')
  await expect.poll(app.texts).toEqual(['teh one', 'teh two'])
  expect(await app.words()).toEqual([])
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

test('Forget removes a word, and it stays forgotten', async ({ app, page }) => {
  await app.open('teh big dgo', 'teh big dgo')
  await app.edit(0, 'the big dog')
  await app.button(/^Your words/).click()
  await app.button('Forget teh').click()
  await expect(app.button('Forget dgo')).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(app.row(1).getByRole('button', { name: /^Use/ })).toHaveCount(1)
  page.on('dialog', (d) => d.accept())
  await page.reload()
  expect(await app.words()).toEqual(['dgo becomes dog'])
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

test('the word list exports and imports', async ({ app, page }) => {
  await app.open('teh big dgo')
  await app.edit(0, 'the big dog')
  await app.button(/^Your words/).click()
  const list = await app.saved('Export list')
  await app.button('Forget teh').click()
  await app.button('Forget dgo').click()
  await expect(page.getByText('Nothing saved yet.')).toBeVisible()
  await app.pick(file(list.text, list.name), 'Import list')
  await expect(page.getByRole('dialog')).toContainText('Added 2 words.')
  await app.pick(file('{}', 'other.json'), 'Import list')
  await expect(page.getByRole('dialog')).toContainText("isn't a Fix It Once word list")
  await page.keyboard.press('Escape')
  expect(await app.words()).toEqual(['teh becomes the', 'dgo becomes dog'])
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
  await expect(page.getByText('This browser is blocking storage')).toBeVisible()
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
  const requests: string[] = []
  context.on('request', (r) => { if (!LOCAL.test(r.url())) requests.push(r.url()) })
  const flow = async () => {
    await app.pick(file(srt('teh secret', 'teh plan')))
    await app.edit(0, 'the secret')
    await app.use(1).click()
    await app.pick(file(readFileSync('tests/browser/clip.webm'), 'clip.webm'), 'Open file')
    await app.saved()
    await app.button(/^Your words/).click()
    await app.saved('Export list')
    await app.button('Forget teh').click()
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

test('2,000 lines and 200 words stay quick', async ({ app, page }) => {
  const list = JSON.stringify({ app: 'fix-once', words: Array.from({ length: 200 }, (_, i) => ({ from: `wrong${i}`, to: `Right${i}` })) })
  await app.button(/^Your words/).click()
  await app.pick(file(list, 'w.json'), 'Import list')
  await expect(page.getByRole('dialog')).toContainText('Added 200 words.')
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
  await time('open', async () => { await app.pick(big); await expect(app.notice()).toContainText('1,000 lines have') })
  await app.text(300).click()
  await page.keyboard.press('ControlOrMeta+A')
  await page.keyboard.insertText('This is line 300 with right300 in it.')
  await time('save an edit', async () => { await page.keyboard.press('Enter'); await expect(app.notice()).toContainText('Saved to your words.') })
  await time('use it', async () => { await app.use(0).click(); await expect(app.notice()).toContainText('Fixed.') })
  await time('fix all', async () => { await app.button(/^Fix all/).click(); await expect(app.notice()).toContainText('Fixed ') })
  await time('undo', async () => { await app.button('Undo').click(); await expect(app.notice()).toContainText('Undone.') })
  console.log('Timings (ms):', JSON.stringify(times))
  for (const [what, ms] of Object.entries(times)) expect(ms, what).toBeLessThan(1000)
})

for (const colorScheme of ['light', 'dark'] as const)
  test(`accessibility check, ${colorScheme}`, async ({ browser }) => {
    const page = await (await browser.newContext({ colorScheme, reducedMotion: 'reduce', bypassCSP: true })).newPage()
    await page.goto(HOME)
    const app = new Editor(page)
    const check = async (where: string) => {
      await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished)))
      const { violations } = await new AxeBuilder({ page }).analyze()
      expect(violations.map((v) => `${where}: ${v.id} ${v.nodes.map((n) => n.target).join(' ')}`)).toEqual([])
    }
    await check('start')
    await app.button('Try a sample').click()
    await app.edit(0, "Today we're driving to Woolloomooloo.")
    await expect(app.use(1)).toBeVisible()
    await check('suggestions')
    await app.text(3).click()
    await check('editing')
    await page.keyboard.press('Escape')
    await app.button(/^Your words/).click()
    await check('words')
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
    await app.button('Try a sample').tap()
    await app.text(0).tap()
    await page.keyboard.press('ControlOrMeta+A')
    await page.keyboard.insertText("Today we're driving to Woolloomooloo.")
    await page.locator('h1').tap() // leaving the line saves it
    await app.use(1).tap()
    expect((await app.texts())[1]).toBe('The Woolloomooloo wharf is lovely.')
    expect(await page.evaluate(() => [visualViewport!.scale, document.documentElement.scrollWidth <= innerWidth])).toEqual([1, true])
    await page.context().close()
  })

test('long words wrap on a 320 px screen', async ({ app, page }) => {
  await page.setViewportSize({ width: 320, height: 640 })
  await app.open('x'.repeat(90) + ' teh', 'teh')
  const over = await page.evaluate(() => [...document.querySelectorAll('body *')].filter((e) => e.getBoundingClientRect().right > innerWidth + 1).length)
  expect(over).toBe(0)
})
