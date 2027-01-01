import { reducedMotion } from './utils'

/** Sends a copy of the word just learned up to the "Your words" count. */
export function flyToWords() {
  const word = document.querySelector<HTMLElement>('[data-learned]'), count = document.getElementById('words-count')
  if (!word || !count || reducedMotion()) return
  const from = word.getBoundingClientRect(), to = count.getBoundingClientRect()
  if (!from.width || from.bottom < 0 || from.top > innerHeight) return

  const copy = word.cloneNode(true) as HTMLElement
  copy.className = 'mark'
  copy.ariaHidden = 'true'
  delete copy.dataset.learned
  Object.assign(copy.style, {
    position: 'fixed', zIndex: '30', pointerEvents: 'none', whiteSpace: 'nowrap', opacity: '0',
    left: `${from.left}px`, top: `${from.top}px`, font: getComputedStyle(word).font,
  })
  document.body.append(copy)
  const x = to.left + to.width / 2 - from.left - from.width / 2, y = to.top + to.height / 2 - from.top - from.height / 2
  const flight = copy.animate(
    [{ opacity: 1, transform: 'none' }, { opacity: 1, offset: 0.8 }, { opacity: 0, transform: `translate(${x}px, ${y}px) scale(0.5)` }],
    { duration: 750, delay: 400, easing: 'cubic-bezier(0.5, 0, 0.15, 1)' },
  )
  flight.onfinish = () => {
    copy.remove()
    count.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.45)', offset: 0.4 }, { transform: 'scale(1)' }], { duration: 450, easing: 'ease-out' })
  }
  flight.oncancel = () => copy.remove()
}
