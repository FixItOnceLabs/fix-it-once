import { createHash } from 'node:crypto'
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import type { Plugin } from 'vite'
import { defineConfig } from 'vitest/config'

// `npm run preview` sends the same headers as the real host, so tests cover them.
const headers = Object.fromEntries(
  readFileSync(new URL('public/_headers', import.meta.url), 'utf8')
    .split('\n').filter((line) => /^\s+\S/.test(line))
    .map((line) => [line.slice(0, line.indexOf(':')).trim(), line.slice(line.indexOf(':') + 1).trim()]),
)

/**
 * Writes sw.js with a list of every built file but the speech-to-text engine, which is kept once it is used,
 * and a version that changes when any of them does.
 */
function offline(): Plugin {
  let out = ''
  return {
    name: 'offline',
    apply: 'build',
    configResolved(config) { out = config.build.outDir },
    closeBundle() {
      const files = readdirSync(out, { recursive: true, withFileTypes: true }).filter((f) => f.isFile())
        .map((f) => join(f.parentPath, f.name).slice(join(out, '/').length).replaceAll('\\', '/'))
        .filter((f) => f !== 'sw.js' && f !== '_headers' && !f.startsWith('tinyasr/')).sort()
      const hash = createHash('sha256')
      for (const file of files) hash.update(file).update(readFileSync(join(out, file)))
      const list = files.map((f) => (f === 'index.html' ? './' : f))
      writeFileSync(join(out, 'sw.js'), readFileSync(new URL('scripts/sw.js', import.meta.url), 'utf8')
        .replace('VERSION\'', `${hash.digest('hex').slice(0, 12)}'`).replace('FILES = []', `FILES = ${JSON.stringify(list)}`))
    },
  }
}

export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss(), offline()],
  resolve: { alias: { '@': fileURLToPath(new URL('src', import.meta.url)) } },
  preview: { headers },
  server: { headers: { 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'require-corp' } },
  worker: { format: 'es' },
  test: { include: ['tests/unit/**/*.test.ts'], environment: 'node' },
})
