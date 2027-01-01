// Builds fix-it-once.html: the whole app, fonts included, in one file that opens without a server.
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { build } from 'vite'

const out = mkdtempSync(join(tmpdir(), 'fix-it-once-'))
await build({ mode: 'one-file', logLevel: 'warn', build: { outDir: out, emptyOutDir: true, assetsInlineLimit: 100_000_000 } })
const read = (...path) => readFileSync(join(out, ...path), 'utf8')
// Speech-to-text is left out: this page may not connect to anything, so it couldn't fetch a language.
const asset = (end) => {
  const found = readdirSync(join(out, 'assets')).filter((f) => f.startsWith('index-') && f.endsWith(end))
  if (found.length !== 1) throw new Error(`Expected one ${end} file, found ${found.length}`)
  return read('assets', found[0])
}
const script = (code) => code.replaceAll('</script', '<\\/script')

// A file has no headers, so its rules go in the page. It may not connect to anything at all.
const rules = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; font-src data:; img-src data: blob:; media-src blob:; connect-src 'none'; base-uri 'none'; form-action 'none'"

let page = read('index.html')
const swap = (find, put) => {
  if (!find.test(page)) throw new Error(`Not found in index.html: ${find}`)
  page = page.replace(find, () => put)
}
swap(/<meta charset="utf-8" \/>/, `<meta charset="utf-8" />\n    <meta http-equiv="Content-Security-Policy" content="${rules}" />`)
swap(/\s*<script type="module"[^>]*><\/script>/, '')
swap(/<link rel="stylesheet"[^>]*>/, `<style>${asset('.css')}</style>`)
swap(/href="\.\/icon\.svg"/, `href="data:image/svg+xml,${encodeURIComponent(read('icon.svg'))}"`)
swap(/\s*<link rel="apple-touch-icon"[^>]*>/, '')
swap(/\s*<link rel="manifest"[^>]*>/, '')
swap(/<script src="\.\/check\.js"><\/script>/, `<script>${script(read('check.js'))}</script>
    <script type="module">${script(asset('.js'))}</script>
    <script type="text/plain" id="licences">\n${script(readFileSync('LICENSE', 'utf8'))}\n${script(read('THIRD-PARTY-NOTICES.txt'))}</script>`)

writeFileSync('fix-it-once.html', page)
rmSync(out, { recursive: true })
console.log(`fix-it-once.html written, ${Math.round(Buffer.byteLength(page) / 1024)} KB`)
