import { SAMPLE, type Books, type Lists } from './series'
import { clean, fold, fromPairs, LANGUAGES, makeName, type Language, type Name, type NameBook } from './names'

const CODES = Object.keys(LANGUAGES) as Language[]

// 'fix-once' is the app's first name. Files people have already saved use it.
export const formatJson = (books: Pick<Books, 'names' | 'series'>) =>
  JSON.stringify({
    app: 'fix-once', version: 3, names: [...books.names.values()],
    series: savedSeries(books).map(([name, book]) => ({ name, names: [...book.values()] })),
  }, null, 2) + '\n'

const savedSeries = ({ series }: Pick<Books, 'series'>) => [...series].filter(([name]) => name !== SAMPLE)

const text = (value: unknown) => (typeof value === 'string' ? clean(value) : '')

/** Reads an exported name book, or a word list from an earlier version. Undefined if it is neither. */
export function parseJson(source: string): Lists | undefined {
  let data: { app?: unknown; names?: unknown; words?: unknown; series?: unknown } | null
  try { data = JSON.parse(source.replace(/^\ufeff/, '')) } catch { return undefined }
  if (data?.app !== 'fix-once') return undefined
  if (Array.isArray(data.names))
    return {
      names: readNames(data.names),
      series: new Map((Array.isArray(data.series) ? data.series as ({ name?: unknown; names?: unknown } | null)[] : [])
        .flatMap((s) => (text(s?.name) && Array.isArray(s?.names) ? [[text(s?.name), readNames(s.names)] as const] : []))),
    }
  if (!Array.isArray(data.words)) return undefined
  const pairs = (data.words as ({ from?: unknown; to?: unknown } | null)[])
    .map((w) => [fold(text(w?.from)), text(w?.to)] as const).filter(([from, to]) => from && to && from !== to)
  return { names: [...fromPairs(pairs).values()], series: new Map() }
}

const readNames = (list: unknown[]) => tidyList((list as (Record<string, unknown> | null)[]).map((n) => makeName(text(n?.name), {
  wrong: Array.isArray(n?.wrong) ? n.wrong.map(text) : [],
  note: text(n?.note),
  keep: n?.keep === true,
  other: Object.fromEntries(CODES.map((code) => [code, text((n?.other as Record<string, unknown> | undefined)?.[code])]).filter(([, v]) => v)),
  ...(n?.learned === true && { learned: true }),
})))

/** Leaves out empty names and joins repeated ones. */
function tidyList(list: readonly Name[]): Name[] {
  const out = new Map<string, Name>()
  for (const item of list) {
    if (!item.name) continue
    const first = out.get(item.name)
    const wrong = [...new Set([...(first?.wrong ?? []), ...item.wrong.map(fold)])].filter((w) => w && w !== item.name)
    out.set(item.name, first
      ? { ...first, wrong, note: first.note || item.note, keep: first.keep || item.keep, other: { ...item.other, ...first.other } }
      : { ...item, wrong })
  }
  return [...out.values()]
}

const COLUMNS = ['Name', 'Wrong spellings', 'Note', 'Keep as is', ...Object.values(LANGUAGES), 'Series']

// A cell that starts like a formula gets a ' so a spreadsheet shows it as text.
const cell = (value: string) => {
  const plain = /^'*[=+\-@]/.test(value) ? `'${value}` : value
  return /[",;\n]/.test(plain) ? `"${plain.replaceAll('"', '""')}"` : plain
}

/** For a spreadsheet. The mark at the start tells Excel that it is UTF-8. */
export const formatCsv = (books: Pick<Books, 'names' | 'series'>) =>
  '\ufeff' + [COLUMNS, ...([['', books.names], ...savedSeries(books)] as [string, NameBook][]).flatMap(([series, book]) => [...book.values()].map((n) =>
    [n.name, n.wrong.join(' | '), n.note, n.keep ? 'yes' : '', ...CODES.map((code) => n.other[code] ?? ''), series]))]
    .map((row) => row.map(cell).join(',')).join('\r\n') + '\r\n'

function readCells(source: string, mark: string): string[][] {
  const rows: string[][] = [[]]
  let value = '', quoted = false
  const endCell = () => { rows.at(-1)!.push(value); value = '' }
  for (let i = 0; i < source.length; i++) {
    const c = source[i]!
    if (quoted) {
      if (c !== '"') value += c
      else if (source[i + 1] === '"') { value += c; i++ }
      else quoted = false
    } else if (c === '"' && !value) quoted = true
    else if (c === mark) endCell()
    else if (c === '\n') { endCell(); rows.push([]) }
    else value += c
  }
  endCell()
  return rows.map((row) => row.map((v) => clean(v).replace(/^'(?='*[=+\-@])/, ''))).filter((row) => row.some(Boolean))
}

/** Reads a spreadsheet saved as CSV. Without headings, the columns are the name and its wrong spellings. */
export function parseCsv(source: string): Lists {
  const plain = source.replace(/^\ufeff/, '').replace(/\r\n?/g, '\n')
  const firstLine = plain.split('\n', 1)[0]!
  const mark = [',', ';', '\t'].reduce((a, b) => (firstLine.split(b).length > firstLine.split(a).length ? b : a))
  const rows = readCells(plain, mark), first = rows[0]?.map((v) => v.toLowerCase()) ?? []
  const hasHeadings = first.includes('name')
  const at = (heading: string, otherwise = -1) => (hasHeadings ? first.indexOf(heading.toLowerCase()) : otherwise)
  const places = COLUMNS.map((heading, i) => at(heading, i < 2 ? i : -1))
  const lists = new Map<string, Name[]>()
  for (const row of rows.slice(hasHeadings ? 1 : 0)) {
    const [name = '', wrong = '', note = '', keep = '', ...other] = places.map((i) => row[i] ?? '')
    const series = other[CODES.length] ?? ''
    lists.set(series, [...(lists.get(series) ?? []), makeName(name, {
      wrong: wrong.split(/[|;]/), note, keep: /^(yes|y|true|1|x)$/i.test(keep),
      other: Object.fromEntries(CODES.map((code, i) => [code, other[i]]).filter(([, v]) => v)),
    })])
  }
  const names = tidyList(lists.get('') ?? [])
  lists.delete('')
  return places.at(-1) === -1 ? { names } : { names, series: new Map([...lists].map(([name, list]) => [name, tidyList(list)])) }
}

/** Reads pasted names: one per line, or separated by commas. Bullets and numbers in front are left out. */
export const parsePasted = (pasted: string): Name[] =>
  tidyList(pasted.split(/[\n\r,;\t]+/).map((line) => makeName(clean(line.replace(/^\s*(?:[-*•–]|\d+[.)])\s+/, '')))))
