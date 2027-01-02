// Checks the built app in Safari, on a Mac or a simulated iPhone, or in WebKitGTK, its Linux relative.
// Playwright can't drive these, so this talks WebDriver. Language packs come from Hugging Face, as for any user.
//   node tests/safari/check.mjs safari|iphone|webkitgtk
// It serves dist itself. Each check is printed as Pass or Fail, and screenshots go to test-results/safari.
import { spawn } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'

const kind = process.argv[2] ?? 'safari', shots = `test-results/safari/${kind}`
mkdirSync(shots, { recursive: true })
const sleep = (ms) => new Promise((done) => setTimeout(done, ms))

// The site, without any headers, as GitHub Pages serves it. The app's own sw.js adds the rules.
const types = { html: 'text/html', js: 'text/javascript', css: 'text/css', wasm: 'application/wasm', svg: 'image/svg+xml', png: 'image/png', webmanifest: 'application/manifest+json', woff2: 'font/woff2' }
const server = createServer((request, response) => {
  const path = request.url.split('?')[0].replace(/\/$/, '/index.html')
  try { response.writeHead(200, { 'Content-Type': types[path.split('.').pop()] ?? 'application/octet-stream' }).end(readFileSync(`dist${path}`)) } catch { response.writeHead(404).end() }
})
await new Promise((ready) => server.listen(4180, 'localhost', ready))
const HOME = 'http://localhost:4180/'

// The browser
const PORT = 4603
const [command, args, capabilities] = {
  safari: ['safaridriver', ['-p', PORT], { browserName: 'safari' }],
  iphone: ['safaridriver', ['-p', PORT], { browserName: 'safari', platformName: 'iOS', 'safari:useSimulator': true, 'safari:deviceType': 'iPhone', ...(process.env.DEVICE_UDID && { 'safari:deviceUDID': process.env.DEVICE_UDID }) }],
  webkitgtk: ['WebKitWebDriver', [`--port=${PORT}`], { 'webkitgtk:browserOptions': { binary: process.env.MINIBROWSER, args: ['--automation'] } }],
}[kind]
const driver = spawn(command, args.map(String), { stdio: 'inherit' })
driver.on('exit', (code, signal) => console.log(`The driver ended: ${code ?? signal}`))
let session = ''
async function wd(method, path, body) {
  const answer = await fetch(`http://localhost:${PORT}${session && `/session/${session}`}${path}`, { method, ...(method === 'POST' && { body: JSON.stringify(body ?? {}), headers: { 'Content-Type': 'application/json' } }) })
  const { value } = await answer.json()
  if (!answer.ok) throw new Error(`${path}: ${value?.error} ${value?.message}`)
  return value
}
const js = (code, ...values) => wd('POST', '/execute/sync', { script: code, args: values })
const until = async (what, test, ms = 15_000) => {
  let last
  for (const end = Date.now() + ms; Date.now() < end; await sleep(200)) {
    try { last = await test(); if (last) return last } catch (e) { last = `${e.message} ${e.cause ?? ''}` }
  }
  throw new Error(`Timed out: ${what}. Last: ${JSON.stringify(last)}. On screen: ${await js('return document.body.innerText.slice(0, 600)').catch(() => '')}`)
}
const ELEMENT = 'element-6066-11e4-a52e-4f735466cecf'
const find = (css, text = '') => js(`return [...document.querySelectorAll(arguments[0])].find((e) => e.offsetParent !== null && new RegExp(arguments[1], 'i').test(e.getAttribute('aria-label') ?? e.textContent)) ?? null`, css, text)
const click = async (css, text) => {
  const element = await until(`find ${css} ${text ?? ''}`, () => find(css, text))
  await js(`arguments[0].scrollIntoView({ block: 'center' })`, element)
  // The driver's taps don't reach the page in the simulator, so there the page clicks for itself.
  if (kind === 'iphone') await js('arguments[0].focus(); arguments[0].click()', element)
  else await wd('POST', `/element/${element[ELEMENT]}/click`)
}
const ENTER = '\uE007'
const type = async (keys) => {
  if (kind === 'iphone') return js(`
    const box = document.activeElement
    document.execCommand('insertText', false, arguments[0])
    box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))`, keys.replace(ENTER, ''))
  const at = await wd('GET', '/element/active'); await wd('POST', `/element/${at[ELEMENT]}/value`, { text: keys })
}
const drop = (name, mime, bytes) => js(`
  const data = new DataTransfer()
  data.items.add(new File([Uint8Array.from(atob(arguments[2]), (c) => c.charCodeAt(0))], arguments[0], { type: arguments[1] }))
  document.getElementById('root').dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: data }))`, name, mime, Buffer.from(bytes).toString('base64'))
const lines = () => js(`return [...document.querySelectorAll('[data-text]')].map((e) => e.getAttribute('data-text').replace(/\\n/g, ' '))`)
const shot = async (name) => writeFileSync(`${shots}/${name}.png`, Buffer.from(await wd('GET', '/screenshot'), 'base64'))
let visited = false
const open = async () => {
  await wd('POST', '/url', { url: HOME })
  // A first visit loads twice: the second time with the rules from sw.js.
  // safaridriver on a Mac makes the page think it was clicked, and then it doesn't load again by itself. So this does it.
  if (!visited) {
    await sleep(kind === 'iphone' ? 10_000 : 4000)
    if (await js('return !crossOriginIsolated && !!navigator.serviceWorker.controller && navigator.userActivation.hasBeenActive')) {
      console.log('      The second load was done by this check, not by the page.')
      await wd('POST', '/refresh')
    }
    visited = true
  }
  await until('the faster mode', async () => {
    const now = await js('return { isolated: crossOriginIsolated, controlled: !!navigator.serviceWorker.controller, clicked: navigator.userActivation?.hasBeenActive, again: sessionStorage.getItem("fix-it-once-loaded"), how: performance.getEntriesByType("navigation")[0]?.type }')
    if (now.isolated && now.controlled) return true
    throw new Error(JSON.stringify(now))
  }, 30_000)
  await js(`window.seen = []; addEventListener('error', (e) => seen.push(e.message)); addEventListener('unhandledrejection', (e) => seen.push(String(e.reason))); addEventListener('securitypolicyviolation', (e) => seen.push('blocked ' + e.blockedURI))`)
  await until('the first screen', () => find('button', '^(Skip|Choose a file)$'))
}

let failed = 0
const check = async (name, run) => {
  const began = Date.now()
  try {
    const note = await run()
    console.log(`Pass  ${name}${note ? `: ${note}` : ''} (${((Date.now() - began) / 1000).toFixed(1)} s)`)
  } catch (e) { failed++; console.log(`Fail  ${name}: ${e.message}`) }
  await shot(name.replace(/\W+/g, '-').toLowerCase()).catch((e) => console.log(`      no screenshot: ${e.message}`))
}
const errors = async () => { const seen = await js('return window.seen ?? []'); if (seen.length) throw new Error(`The page reported: ${seen.join(' | ')}`) }
const isMade = () => until('subtitles made', async () => { const found = await lines(); return found.length >= 4 && found }, 180_000)
const clip = (name) => readFileSync(`tests/media/${name}`)
const SRT = (...texts) => texts.map((t, i) => `${i + 1}\n00:00:0${i * 2 + 1},250 --> 00:00:0${i * 2 + 2},900\n${t}\n`).join('\n')
/** Makes subtitles from what was dropped. Without extra tries, so a slow fallback shows in the time. */
const make = async () => {
  await click('button', '(^Make|and make) subtitles$')
  const found = await isMade()
  await errors()
  if (!/welcome back to the channel/i.test(found[0]) || !/cakes, bread,? and coffee/i.test(found.at(-1))) throw new Error(`Heard: ${JSON.stringify(found)}`)
  return found
}
const fresh = async () => { await js('window.onbeforeunload = null'); await open() }

try {
  await until('the driver', async () => (await fetch(`http://localhost:${PORT}/status`)).ok, 240_000)
  const made = await until('a browser', () => wd('POST', '/session', { capabilities: { alwaysMatch: capabilities } }), 240_000)
  session = made.sessionId
  console.log(`${made.capabilities.browserName} ${made.capabilities.browserVersion} on ${made.capabilities.platformName} ${made.capabilities['safari:platformVersion'] ?? ''}`)
  if (kind !== 'iphone') await wd('POST', '/window/rect', { width: 1280, height: 860 }).catch(() => {})

  await check('opens', async () => {
    await open()
    await click('button', '^Skip$')
    await until('the start screen', () => find('button', '^Choose a file$'))
    await errors()
    return JSON.stringify(await js(`return { agent: navigator.userAgent.replace(/.*KHTML, like Gecko\\) /, ''), isolated: crossOriginIsolated, cores: navigator.hardwareConcurrency, audioDecoder: 'AudioDecoder' in window, width: innerWidth, fits: document.documentElement.scrollWidth <= innerWidth }`))
  })
  await check('fixes a name and suggests it again', async () => {
    await drop('talk.srt', '', SRT('We went to wooloomooloo.', 'The wooloomooloo wharf.', 'Goodbye.'))
    await until('3 lines', async () => (await lines()).length === 3)
    await click('[data-text]')
    await until('the text box', () => find('textarea'))
    await js(`const e = document.activeElement; e.setSelectionRange(0, e.value.length)`)
    await type('We went to Woolloomooloo.' + ENTER)
    await until('the suggestion', () => find('[data-use]'))
    await click('[data-use]')
    await until('the fix', async () => (await lines())[1] === 'The Woolloomooloo wharf.')
    await errors()
  })
  await check('keeps the name book', async () => {
    await fresh()
    await drop('next.srt', '', SRT('Back in wooloomooloo.'))
    await until('the suggestion', () => find('[data-use]', 'Woolloomooloo'))
  })
  await check('what this browser does with a WhatsApp-style Opus file', async () => JSON.stringify(await wd('POST', '/execute/async', { script: `
    const done = arguments[arguments.length - 1], bytes = Uint8Array.from(atob(arguments[0]), (c) => c.charCodeAt(0));
    (async () => {
      const out = { canPlayType: new Audio().canPlayType('audio/ogg; codecs=opus') }
      try { out.audioDecoder = (await AudioDecoder.isConfigSupported({ codec: 'opus', sampleRate: 48000, numberOfChannels: 1 })).supported } catch (e) { out.audioDecoder = String(e) }
      try { out.decodeAudioData = (await new OfflineAudioContext(1, 1, 48000).decodeAudioData(bytes.slice().buffer)).duration } catch (e) { out.decodeAudioData = String(e) }
      const sound = new Audio(URL.createObjectURL(new Blob([bytes], { type: 'audio/ogg' })))
      out.plays = await new Promise((end) => { sound.onloadedmetadata = () => end(sound.duration); sound.onerror = () => end('error ' + sound.error.code); setTimeout(() => end('no answer'), 5000) })
      done(out)
    })()`, args: [clip('voice-note.opus').toString('base64')] })))
  await check('plays a video', async () => {
    await fresh()
    await drop('shop.mp4', 'video/mp4', clip('shop.mp4'))
    await until('the video', () => js('return document.querySelector("video")?.readyState > 0 && document.querySelector("video").duration > 12'))
    await until('Make subtitles', () => find('button', '(^Make|and make) subtitles$'))
  })
  await check('suggests the language', async () => {
    await click('button', 'Get a suggestion')
    return (await until('an answer', () => js(`return document.body.innerText.match(/Sounds like English|Could not tell/)?.[0]`), 60_000)).replace(/^Could.*/, () => { throw new Error('Could not tell') })
  })
  await check('makes subtitles from MP4, with the real download', make)
  for (const [name, mime] of [['voice-note.opus', 'audio/ogg; codecs=opus'], ['voice-note.opus', ''], ['shop.webm', 'video/webm'], ['shop.mp4', 'video/mp4']])
    await check(`makes subtitles from ${name} ${mime} with the saved language`, async () => {
      await fresh()
      await drop(name, mime, clip(name))
      await until('the language to be saved', () => js(`return /saved on this device/.test(document.body.innerText)`))
      await make()
    })
  await check('opens and makes subtitles without a connection', async () => {
    await js(`return 'serviceWorker' in navigator`).then((is) => { if (!is) throw new Error('This browser has no service worker') })
    await until('the offline copy', () => js(`return !!navigator.serviceWorker.controller`), 30_000)
    server.closeAllConnections()
    await new Promise((closed) => server.close(closed))
    await fresh()
    await drop('shop.mp4', 'video/mp4', clip('shop.mp4'))
    await make()
  })
} catch (e) {
  failed++
  console.log(`Fail  ${e.message}`)
} finally {
  if (session) await wd('DELETE', '').catch(() => {})
  driver.kill()
  server.close()
}
process.exit(failed ? 1 : 0)
