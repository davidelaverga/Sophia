// The frame a page she built runs in (docs/plans/real-results.md). It is locked in: it reaches neither this page nor what the browser keeps of it. One that was laid out
// for a size of its own is made smaller by as much as it has to be. Where all of its width would be too small to use, as on a phone, it is as high as there is room for,
// its middle is seen, and it is moved sideways. One that goes along with any width is as wide as it is seen.
import type { Runs } from './in-page.ts'
import { seenAs, type Size } from './seen-as.ts'
import { make } from './thing.ts'

const NOTHING_OF_THIS_COMPUTER =
  "camera 'none'; microphone 'none'; display-capture 'none'; geolocation 'none'; payment 'none'; clipboard-read 'none'; clipboard-write 'none'"

/** The page itself, wherever it was moved to: where she is on it is told by that. */
export const pageIn = (box: HTMLElement | undefined): HTMLElement | null => box?.querySelector('iframe') ?? null
/** Where it is wider than it is seen, its middle is. */
export const toMiddle = (box: HTMLElement): void => {
  box.scrollLeft = (box.scrollWidth - box.clientWidth) / 2
}
/** Told how large it is seen as often as its box is another; it begins at its middle, and stays where one moved it. */
export function fits(box: HTMLElement, size: Size, seen: (k: number) => void): void {
  let was = 0
  new ResizeObserver(([is]) => {
    const { width = 0, height = 0 } = is?.contentRect ?? {}
    // Put away or off the page it has no size, and stays as it was.
    if (width === 0) return
    const k = seenAs(size, { width, height })
    seen(k)
    if (k !== was) toMiddle(box)
    was = k
  }).observe(box)
}
interface Framed {
  title: string
  size: Size | null
  here: () => void
}
export function framed(url: string, { title, size, here }: Framed): Runs {
  const frame = make('iframe', {
    src: url,
    title,
    sandbox: 'allow-scripts',
    referrerpolicy: 'no-referrer',
    allow: NOTHING_OF_THIS_COMPUTER,
  })
  frame.addEventListener('load', here)
  const within = make('div', {}, frame)
  const box = make('div', { class: 'self-page' }, within)
  if (size)
    fits(box, size, (k) => {
      Object.assign(frame.style, {
        width: `${String(size.width)}px`,
        height: `${String(size.height)}px`,
        transform: `scale(${String(k)})`,
      })
      Object.assign(within.style, { width: `${String(size.width * k)}px`, height: `${String(size.height * k)}px` })
    })
  return {
    box,
    // It has no origin of its own that could be named, and nothing private is ever said to it.
    post: (message) => frame.contentWindow?.postMessage(message, '*'),
    is: (from) => from !== null && from === frame.contentWindow,
  }
}
