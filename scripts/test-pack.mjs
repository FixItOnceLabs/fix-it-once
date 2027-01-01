// Fetches the English language pack for the browser tests. It is too big to keep in the repository.
// This copy is byte for byte the one on Hugging Face, and the app checks that with the same SHA-256.
import { createHash } from 'node:crypto'
import { mkdirSync, writeFileSync } from 'node:fs'

const answer = await fetch('https://raw.githubusercontent.com/dkaraush/tinyasr/388ffb2eb7d3ba39d9c6b39272f2d6a47b1dc454/models/en-ru-uk.tzf.gz')
if (!answer.ok) throw new Error(`The download failed: ${answer.status}`)
const bytes = Buffer.from(await answer.arrayBuffer())
if (createHash('sha256').update(bytes).digest('hex') !== '5215d4e6c90b9c119f1267862d83833ba5b6ea9c28c5df4ebefe4265e26f2f53') throw new Error('This is not the expected file')
mkdirSync('tests/packs', { recursive: true })
writeFileSync('tests/packs/en-ru-uk.tzf.gz', bytes)
console.log(`Saved ${bytes.length} bytes to tests/packs`)
