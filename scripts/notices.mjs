// Writes THIRD-PARTY-NOTICES.txt from the licence of every package that ends up in the built app.
import { execSync } from 'node:child_process'
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const shipped = execSync('npm ls --omit=dev --all --parseable', { encoding: 'utf8' }).trim().split('\n').slice(1)
// Tailwind CSS is a build tool, but its base styles are part of the built CSS.
shipped.push(join(process.cwd(), 'node_modules/tailwindcss'))

const missing = []
const parts = [...new Set(shipped)].map((dir) => {
  const { name, version, license } = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'))
  const file = readdirSync(dir).find((f) => /^licen[cs]e/i.test(f))
  if (!file) missing.push(`${name} ${version} (${license})`)
  return { name, head: `${name} ${version}\nLicence: ${license}`, text: file ? readFileSync(join(dir, file), 'utf8').trim() : 'The package includes no licence file.' }
}).sort((a, b) => a.name.localeCompare(b.name))

parts.unshift({
  head: 'shadcn/ui (the button and dialog in src/components/ui are based on it)\nLicence: MIT',
  text: readFileSync(new URL('shadcn-licence.txt', import.meta.url), 'utf8').trim(),
})
parts.unshift({
  head: 'SCOWL word lists, sizes 10 and 20 (the everyday words in src/core/common.ts)',
  text: readFileSync(new URL('scowl-licence.txt', import.meta.url), 'utf8').trim(),
})
const line = '-'.repeat(72)
writeFileSync('public/THIRD-PARTY-NOTICES.txt',
  `Fix It Once includes the software and fonts below.\n\n${parts.map((p) => `${line}\n${p.head}\n\n${p.text}\n`).join('\n')}`)
console.log(`${parts.length} notices written.${missing.length ? ` No licence file in: ${missing.join(', ')}` : ''}`)
