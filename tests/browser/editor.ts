import { expect, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

/** ONE_FILE=1 tests fix-it-once.html opened straight from disk, instead of the hosted site. */
export const oneFile = process.env.ONE_FILE ? pathToFileURL('fix-it-once.html').href : undefined
export const HOME = oneFile ?? '/'
export const isFirefox = process.env.BROWSER === 'firefox'
export const stamp = (s: number) => `00:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
export const srt = (...texts: string[]) =>
  texts.map((t, i) => `${i + 1}\n${stamp(i * 2 + 1)},250 --> ${stamp(i * 2 + 2)},900\n${t}`).join('\n\n') + '\n'
export const file = (body: string | Buffer, name = 'talk.srt') => ({ name, mimeType: '', buffer: Buffer.from(body as string) })

export class Editor {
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
