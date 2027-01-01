// Checks a published copy of the app in Chrome: speech-to-text with the real download, installing, and no connection.
//   node tests/live/check.mjs https://example.com/fix-it-once/
// With no address, it serves dist itself in a folder and without any headers, as GitHub Pages does.
// CHROME gives the browser's location. Otherwise the installed Chrome is used.
import { readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { chromium } from 'playwright-core'

let HOME = process.argv[2], server
if (!HOME) {
  const types = { html: 'text/html', js: 'text/javascript', css: 'text/css', wasm: 'application/wasm', svg: 'image/svg+xml', png: 'image/png', webmanifest: 'application/manifest+json', woff2: 'font/woff2' }
  server = createServer((request, response) => {
    const path = request.url.split('?')[0].replace(/^\/fix-it-once\//, '/').replace(/\/$/, '/index.html')
    try { const body = readFileSync(`dist${path}`); response.writeHead(200, { 'Content-Type': types[path.split('.').pop()] ?? 'application/octet-stream' }).end(body) } catch { response.writeHead(404).end() }
  })
  await new Promise((ready) => server.listen(4190, 'localhost', ready))
  HOME = 'http://localhost:4190/fix-it-once/'
}

const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chrome' })
let failed = 0
for (const [screen, options] of [['computer', { viewport: { width: 1280, height: 800 } }], ['phone-size', { viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true }]]) {
  const context = await browser.newContext({ ...options, acceptDownloads: true }), page = await context.newPage()
  const problems = []
  page.on('pageerror', (e) => problems.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error') problems.push(m.text()) })
  const check = async (name, run) => {
    const began = Date.now()
    try {
      const note = await run()
      if (problems.length) throw new Error(problems.splice(0).join(' | '))
      console.log(`Pass  ${screen}: ${name}${note ? `: ${note}` : ''} (${((Date.now() - began) / 1000).toFixed(1)} s)`)
    } catch (e) { failed++; console.log(`Fail  ${screen}: ${name}: ${e.message}`) }
  }
  const button = (name) => page.getByRole('button', { name })
  const make = async () => {
    const chooser = page.waitForEvent('filechooser')
    chooser.catch(() => {})
    await button(/^(Choose a file|Open file|Open)$/).first().click()
    await (await chooser).setFiles('tests/media/shop.mp4')
    await button(/(^Make|and make) subtitles$/).click()
    await page.locator('[data-text]').nth(3).waitFor({ timeout: 180_000 })
    const lines = await page.locator('[data-text]').evaluateAll((all) => all.map((e) => e.getAttribute('data-text').replace(/\n/g, ' ')))
    if (!/welcome back to the channel/i.test(lines[0]) || !/cakes, bread,? and coffee/i.test(lines.at(-1))) throw new Error(`Heard: ${JSON.stringify(lines)}`)
  }
  await check('opens, then runs on several cores', async () => {
    // The first visit loads a second time by itself, unless someone has clicked. To the page, a question from
    // Playwright looks like a click, so nothing is asked until then.
    let loads = 0
    const twice = new Promise((done) => page.on('load', () => { if (++loads === 2) done() }))
    await page.goto(HOME)
    await Promise.race([twice, page.waitForTimeout(30_000)])
    const cores = await page.evaluate(() => crossOriginIsolated && !!navigator.serviceWorker.controller)
    if (!cores) throw new Error(`Still on one core after ${loads} loads`)
    await button('Skip').click()
    if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)) throw new Error('The page is wider than the screen')
  })
  await check('can be installed', async () => {
    const cdp = await context.newCDPSession(page)
    // Chrome never offers this in the private windows that tests run in, so that one reason doesn't count.
    const { installabilityErrors } = await cdp.send('Page.getInstallabilityErrors')
    const reasons = installabilityErrors.map((e) => e.errorId).filter((id) => id !== 'in-incognito')
    const { errors, url } = await cdp.send('Page.getAppManifest')
    if (reasons.length || errors.length || !url.startsWith(HOME)) throw new Error(JSON.stringify({ reasons, errors, url }))
  })
  await check('makes subtitles, with the real download', make)
  await check('refuses to send anything to another site, from the page or its worker', async () => {
    const sent = await page.evaluate(() => fetch('https://example.com/', { mode: 'no-cors' }).then(() => true, () => false))
    const rules = await page.evaluate(async () => (await fetch('./')).headers.get('Content-Security-Policy'))
    problems.length = 0
    if (sent || !rules?.includes('connect-src')) throw new Error(JSON.stringify({ sent, rules }))
  })
  await check('opens and makes subtitles without a connection', async () => {
    await context.setOffline(true)
    page.on('dialog', (d) => d.accept())
    await page.goto(HOME)
    await make()
  })
  await context.close()
}
await browser.close()
server?.close()
process.exit(failed ? 1 : 0)
