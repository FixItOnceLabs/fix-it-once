import { AxeBuilder } from '@axe-core/playwright'
import { expect, test as base, type BrowserContext, type Page, type Route } from '@playwright/test'
import { existsSync, readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { Editor, file, HOME, isFirefox, oneFile, srt } from './editor'

// shop.webm was made for these tests with a computer voice. It says:
// "Welcome back to the channel. Today we visit Glowberry, a small shop in Parramatta. Siobhan opened it two years
// ago, and it has grown every month since then. The shop sells cakes, bread and coffee."
const clip = (name: string) => file(readFileSync(`tests/media/${name}`), name)
const PACK = 'tests/packs/en-ru-uk.tzf.gz', PACK_URL = 'https://huggingface.co/**'
const pack = existsSync(PACK) ? readFileSync(PACK) : undefined
const CORS = { 'access-control-allow-origin': '*' }

class Maker extends Editor {
  asked: string[] = []
  make = () => this.button(/(^Make|and make) subtitles$/)
  language = () => this.page.getByLabel('Spoken language')
  hints = () => this.page.getByLabel('Listen for my names')
  /** Stands in for Hugging Face, and notes every request that leaves the app's own address. */
  async answer(context: BrowserContext, how: (route: Route) => unknown = (route) => route.fulfill({ body: pack!, headers: CORS })) {
    context.on('request', (r) => { if (/^http/.test(r.url()) && !r.url().startsWith('http://localhost:')) this.asked.push(`${r.method()} ${r.url()}${r.postData() ?? ''}`) })
    await context.route(PACK_URL, how)
  }
  async start() {
    await this.page.goto(HOME)
    await this.button('Skip').click()
  }
  async made() { await expect(this.notice()).toContainText(/^Made \d+ lines\. Check them before you export\./, { timeout: 60_000 }) }
}

const test = base.extend<{ app: Maker }>({
  app: async ({ page }, use) => {
    const problems: string[] = []
    page.on('pageerror', (e) => problems.push(e.message))
    await use(new Maker(page))
    expect(problems).toEqual([])
  },
})

const noOverflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)

test.describe('speech to text', () => {
  test.skip(!!oneFile, 'The one-file version only edits subtitles')
  test.beforeAll(() => { if (!oneFile && !pack) throw new Error('Run `npm run test:pack` first') })
  test.setTimeout(isFirefox ? 120_000 : 90_000)

  test('makes subtitles from a video, and only asks for the language pack, and only when told to', async ({ app, page, context }) => {
    await app.answer(context)
    await app.start()
    await app.pick(clip('shop.webm'))
    await expect(page.getByText('English needs one download of 33 MB from Hugging Face.')).toBeVisible()
    await app.language().selectOption('te')
    await expect(app.button('Download 39 MB and make subtitles')).toBeVisible()
    await expect(app.language()).toHaveValue('te')
    await expect(page.getByRole('option', { name: 'Telugu (beta: expect more fixes)' })).toBeAttached()
    await app.language().selectOption('en')
    expect(app.asked).toEqual([])

    await app.make().click()
    await app.made()
    expect((await app.texts()).map((t) => t.replace(/\n/g, ' '))).toEqual([
      'Welcome back to the channel!', expect.stringMatching(/^Today we visit .* a small shop in /), expect.stringMatching(/opened it two years ago, and it has grown every month since then\.$/), 'The shop sells cakes, bread and coffee.'])
    expect(app.asked).toEqual([expect.stringMatching(/^GET https:\/\/huggingface\.co\/TelegramMessenger\/TinyASR\/resolve\/[0-9a-f]{40}\/models\/en-ru-uk\.tzf\.gz$/)])
    const { name, text } = await app.saved()
    expect(name).toBe('shop-fixed.srt')
    expect(text).toMatch(/^1\n00:00:00,\d{3} --> 00:00:0[12],\d{3}\nWelcome back to the channel!\n/)
  })

  test('the name book makes names come out right, and suggests the ones that are still wrong', async ({ app, page, context }) => {
    await app.answer(context)
    await app.start()
    await app.addNames('Glowberry\nParramatta\nabout')
    await app.pick(clip('shop.webm'))
    await expect(page.getByText('Listens for 2 names from your name book.')).toBeVisible()
    await app.hints().selectOption('off')
    await app.make().click()
    await app.made()
    expect((await app.texts())[1]).toMatch(/Globerry,\s+a small shop in Paramata\./)
    await expect(app.notice()).toContainText('2 matches for your name book.')

    await app.button('Make subtitles').click()
    await expect(page.getByText('This replaces the 4 lines open now.')).toBeVisible()
    await expect(app.hints()).toHaveValue('off')
    await app.hints().selectOption('normal')
    await app.make().click()
    await expect(app.text(1)).toHaveAttribute('data-text', /Glowberry,\s+a small shop in Parramatta\./, { timeout: 60_000 })
    await expect(app.use(1)).toHaveCount(0)
    await app.button('Undo').click()
    expect((await app.texts())[1]).toContain('Globerry')
    // The pack was kept the first time.
    expect(app.asked).toHaveLength(1)
  })

  test('suggests the language and leaves the choice to the user', async ({ app, page, context }) => {
    await app.answer(context)
    await app.start()
    await app.pick(clip('shop.webm'))
    await app.language().selectOption('ms')
    await app.button('Not sure? Get a suggestion').click()
    await expect(page.getByText('Sounds like English.')).toBeVisible({ timeout: 30_000 })
    await expect(app.language()).toHaveValue('ms')
    await app.button('Use English').click()
    await expect(app.language()).toHaveValue('en')
    expect(app.asked).toEqual([])
  })

  test('can be cancelled while downloading and while listening, and started again', async ({ app, page, context }) => {
    let stall = true
    await app.answer(context, (route) => (stall ? undefined : route.fulfill({ body: pack!, headers: CORS })))
    await app.start()
    await app.pick(clip('shop.webm'))
    await app.make().click()
    await app.button('Cancel').click()
    await expect(app.make()).toBeEnabled()
    stall = false
    // A longer file, so there is time to press Cancel.
    const sound = Buffer.alloc(16_000 * 2 * 600)
    for (let i = 0; i < sound.length / 2; i++) sound.writeInt16LE(Math.round(6000 * Math.sin(i / 9) * Math.sin(i / 2500)), i * 2)
    const head = Buffer.from('RIFF\0\0\0\0WAVEfmt \x10\0\0\0\x01\0\x01\0\x80\x3e\0\0\0\x7d\0\0\x02\0\x10\0data\0\0\0\0', 'latin1')
    head.writeUInt32LE(36 + sound.length, 4)
    head.writeUInt32LE(sound.length, 40)
    await app.pick(file(Buffer.concat([head, sound]), 'long.wav'))
    await app.make().click()
    await expect(page.getByText(/^\d\d:\d\d of 10:00/)).toBeVisible({ timeout: 30_000 })
    // The page stays usable meanwhile.
    expect(await page.evaluate(async () => { const t = performance.now(); await new Promise(requestAnimationFrame); return performance.now() - t })).toBeLessThan(500)
    await app.button('Cancel').click()
    await expect(page.getByRole('progressbar')).toHaveCount(0)
    await expect.poll(() => page.workers().filter((w) => /worker|helper/.test(w.url())).length).toBe(0)
    await app.pick(clip('shop.webm'))
    await app.make().click()
    await app.made()
  })

  test('works without a connection once a language is saved', async ({ browser }) => {
    test.skip(isFirefox, 'Playwright cannot answer for Hugging Face behind a service worker in Firefox')
    const headers = Object.fromEntries(readFileSync('dist/_headers', 'utf8').split('\n').filter((l) => /^\s+\S/.test(l)).map((l) => [l.slice(0, l.indexOf(':')).trim(), l.slice(l.indexOf(':') + 1).trim()]))
    const types: Record<string, string> = { html: 'text/html', js: 'text/javascript', css: 'text/css', wasm: 'application/wasm', svg: 'image/svg+xml' }
    const server = createServer((request, response) => {
      const path = request.url === '/' ? '/index.html' : request.url!
      try { response.writeHead(200, { ...headers, 'Content-Type': types[path.split('.').pop()!] ?? 'application/octet-stream' }).end(readFileSync(`dist${path}`)) } catch { response.writeHead(404).end() }
    })
    await new Promise<void>((ready) => server.listen(0, 'localhost', ready))
    const address = `http://localhost:${(server.address() as AddressInfo).port}/`, context = await browser.newContext()
    const first = new Maker(await context.newPage())
    await first.answer(context)
    await first.page.goto(address)
    await first.page.evaluate(() => navigator.serviceWorker.ready.then(() => {}))
    await first.button('Skip').click()
    await first.pick(clip('shop.webm'))
    await first.make().click()
    await first.made()
    // The app's own server is switched off and Hugging Face no longer answers.
    server.closeAllConnections()
    await new Promise((closed) => server.close(closed))
    await context.unroute(PACK_URL)
    await context.route(PACK_URL, (route) => route.abort())
    const later = new Maker(await context.newPage())
    await later.page.goto(address)
    await later.pick(clip('shop.webm'))
    await expect(later.page.getByText('English is saved on this device and works offline.')).toBeVisible()
    await later.make().click()
    await later.made()
    await expect(later.page.locator('li.cue')).toHaveCount(4)
    expect(first.asked).toHaveLength(1)
    await context.close()
  })

  test('a failed or wrong download, and a file without sound, get a clear message', async ({ app, page, context }) => {
    let how: (route: Route) => unknown = (route) => route.abort()
    await app.answer(context, (route) => how(route))
    await app.start()
    await app.pick(clip('shop.webm'))
    await app.make().click()
    await expect(page.getByRole('alert').filter({ hasText: 'The English language pack could not be downloaded.' })).toBeVisible()
    const wrong = Buffer.from(pack!)
    wrong[1_000_000]! ^= 1
    how = (route) => route.fulfill({ body: wrong, headers: CORS })
    await app.make().click()
    await expect(page.getByRole('alert').filter({ hasText: 'not the file it should be' })).toBeVisible({ timeout: 20_000 })
    await expect(page.getByText('English needs one download')).toBeVisible()
    await app.pick(clip('silent.webm'))
    await app.button('Not sure? Get a suggestion').click()
    await expect(page.getByRole('alert').filter({ hasText: 'This file has no sound.' })).toBeVisible()
    await app.make().click()
    await expect(page.getByRole('alert').filter({ hasText: 'This file has no sound.' })).toBeVisible()
  })

  test('if an extra thread crashes, it goes on without them', async ({ browser }) => {
    const context = await browser.newContext({ serviceWorkers: 'block' }), app = new Maker(await context.newPage())
    await app.answer(context)
    let crashes = 0
    await context.route('**/assets/helper-*.js', (route) => { crashes++; return route.fulfill({ contentType: 'text/javascript', headers: { 'cross-origin-embedder-policy': 'require-corp' }, body: 'onmessage = () => { throw new Error("crash") }' }) })
    await app.start()
    await app.pick(clip('shop.webm'))
    await app.make().click()
    await app.made()
    expect(crashes).toBeGreaterThan(0)
    await expect(app.page.locator('li.cue')).toHaveCount(4)
    await context.close()
  })

  test('if the page died in the middle, it says so next time', async ({ app, page }) => {
    await page.addInitScript(() => { if (location.protocol.startsWith('http')) localStorage.setItem('fix-it-once-listening', '1') })
    await app.start()
    await app.pick(clip('shop.webm'))
    await expect(page.getByRole('alert').filter({ hasText: 'Last time, this page closed before the subtitles were done.' })).toBeVisible()
  })

  test('on a small phone it fits, warns about long videos and works', async ({ browser }) => {
    test.skip(isFirefox, 'Firefox does not simulate phones')
    const context = await browser.newContext({ viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true, userAgent: 'Mozilla/5.0 (Linux; Android 16; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Mobile Safari/537.36' })
    const app = new Maker(await context.newPage()), { page } = app
    await app.answer(context)
    await app.start()
    await app.pick(clip('shop.webm'))
    await expect(page.getByText('On a phone, keep this page open. For a long video, a computer works better.')).toBeVisible()
    for (const control of [app.language(), app.hints(), app.make(), app.button('Not sure? Get a suggestion')])
      expect(Math.round((await control.boundingBox())!.height)).toBeGreaterThanOrEqual(44)
    expect(await noOverflow(page)).toBe(true)
    await app.make().click()
    await app.made()
    await expect(page.locator('li.cue')).toHaveCount(4)
    expect(await noOverflow(page)).toBe(true)
    await context.close()
  })

  for (const colorScheme of ['light', 'dark'] as const)
    test(`accessibility check, ${colorScheme}`, async ({ app, page, context }) => {
      await page.emulateMedia({ colorScheme })
      await app.answer(context, () => undefined)
      await app.start()
      await app.pick(clip('shop.webm'))
      await app.language().selectOption('hi')
      const check = async () => expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])
      await check()
      await app.make().click()
      await expect(page.getByRole('progressbar')).toBeVisible()
      await check()
    })
})

test('the one-file version stays an editor', async ({ app, page }) => {
  test.skip(!oneFile, 'Only for the one-file version')
  await app.start()
  await app.pick(clip('shop.webm'))
  await expect(page.getByRole('heading', { name: 'Now add its subtitles' })).toBeVisible()
  await expect(app.make()).toHaveCount(0)
  await app.pick(file(srt('teh one')), 'Open subtitles')
  await expect(app.button('Make subtitles')).toHaveCount(0)
})
