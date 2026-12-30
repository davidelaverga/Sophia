// The frame a page she built runs in (docs/plans/real-results.md). It is locked in: it reaches neither this page nor what the browser keeps of it. One that was laid out
// for a size of its own is made smaller by as much as it has to be. Where all of its width would be too small to use, as on a phone, it is as high as there is room for,
// its middle is seen, and it is moved sideways. One that goes along with any width is as wide as it is seen.
import type { Runs } from './in-page.ts'
import { seenAs, type Size } from './seen-as.ts'
import { make } from './thing.ts'

const NOTHING_OF_THIS_COMPUTER =
  "camera 'none'; microphone 'none'; display-capture 'none'; geolocation 'none'; payment 'none'; clipboard-read 'none'; clipboard-write 'none'"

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
  const lays = ({ width, height }: Size): void => {
    // Put away or off the page it has no size, and stays as it was.
    if (width === 0 || !size) return
    const k = seenAs(size, { width, height })
    const wasIn = box.scrollWidth > box.clientWidth ? box.scrollLeft : null
    Object.assign(frame.style, {
      width: `${String(size.width)}px`,
      height: `${String(size.height)}px`,
      transform: `scale(${String(k)})`,
    })
    Object.assign(within.style, { width: `${String(size.width * k)}px`, height: `${String(size.height * k)}px` })
    box.scrollLeft = wasIn ?? (size.width * k - width) / 2
  }
  new ResizeObserver(([is]) => is && lays(is.contentRect)).observe(box)
  return {
    box,
    // It has no origin of its own that could be named, and nothing private is ever said to it.
    post: (message) => frame.contentWindow?.postMessage(message, '*'),
    is: (from) => from !== null && from === frame.contentWindow,
  }
}
