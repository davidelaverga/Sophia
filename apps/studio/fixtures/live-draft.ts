// The sheet of what is still to come: she has begun, and what they asked for has its place on the table from then on. What she searches, reads and finds stands
// on it as she does it, and what it becomes grows out of it. Where nothing comes of it, it goes, and what was open before is open again.
import { adds, opens, removes, thingOf } from '../src/next/self/acts.ts'
import { space } from '../src/next/self/made.ts'
import { follows, now, set } from '../src/next/self/store.ts'
import { make, Sheet } from '../src/next/self/things/thing.ts'
import type { Space } from '../src/next/self/types.ts'
import { DRAFTS, isDrafted, stepOf, type Drafted } from './live-draft-says.ts'
import './live-draft.css'
import { isGoing } from './self-act.ts'

const WIDE = 720
let stops: () => void = () => undefined
/** So many lines are read at once: what was read before is over. */
const LINES = 6
class Draft extends Sheet<string> {
  /** It is of no use to keep: it is what is made, before it is. */
  readonly own = true
  private readonly list = make('ul', {})
  private last = ''
  constructor(on: Space, id: string, is: Drafted) {
    super(on, { id, name: DRAFTS[is], file: 'Draft.txt' }, 'live-draft', WIDE)
    const gap = make('div', { class: 'live-draft-gap' })
    const stop = make('button', { type: 'button' }, 'Stop')
    stop.addEventListener('click', () => stops())
    this.el.append(
      make('div', { class: 'live-draft-in' }, make('h2', {}, this.name), this.list, gap),
      make('div', { class: 'live-made-foot' }, stop),
    )
  }
  /** She is at the next: what stood by her name until now is done, and is put down. */
  goesOn(says: string): void {
    if (says === this.last) return
    const step = stepOf(this.last)
    this.last = says
    if (!step) return
    this.list.append(make('li', { 'data-is': step.is }, step.says))
    // What she found stays; of what she read, only the last.
    const gone = [...this.list.querySelectorAll('[data-is="goes"]')].slice(0, -2)
    if (this.list.childElementCount > LINES) for (const one of gone) one.remove()
    this.space.sized()
  }
  protected snapshot(): string {
    return this.last
  }
  protected puts(): void {
    // It has no versions: nothing of it is kept.
  }
}

/** She is at something, whichever part of the space knows of it. */
export const isWorking = (): boolean =>
  isGoing() || now().works.length > 0 || ['think', 'check', 'write'].includes(now().her?.is ?? '')

let many = 0
let is: { draft: Draft; before: string | null } | null = null
/** It takes less than that: then there is nothing to wait for. */
const SOON = 420
const EACH = 120
/** Between one part of it and the next nothing goes on for a moment. */
const RESTS = 700
function ends(): void {
  if (!is) return
  const { draft, before } = is
  is = null
  const isOpen = now().open === draft.id
  removes(draft.id)
  if (isOpen && before !== null && thingOf(before)) opens(before)
}
/** Something else is open by now: that is what it became, and it grows out of it. */
function becomes(): void {
  const { open } = now()
  if (!is || open === is.draft.id) return
  const { draft } = is
  is = null
  if (open !== null) set({ heirs: { ...now().heirs, [open]: draft.id } })
  draft.el.dataset['gone'] = ''
  setTimeout(() => removes(draft.id), 500)
}
/** She has begun with it (live-self.ts): where there is no sheet for it soon, this one is. */
export function drafts(what: string): void {
  if (!isDrafted(what)) return
  const [open, had] = [now().open, now().things.length]
  setTimeout(() => {
    // It has a sheet of its own already, or is done.
    if (is || !isWorking() || now().open !== open || now().things.length !== had) return
    const draft = new Draft(space, `draft-${String((many += 1))}`, what)
    adds(draft)
    opens(draft.id)
    // From here on whatever else opens is what it became.
    is = { draft, before: open }
    let worked = performance.now()
    const looks = window.setInterval(() => {
      if (is?.draft !== draft) return window.clearInterval(looks)
      draft.goesOn(now().her?.says ?? '')
      if (isWorking()) worked = performance.now()
      else if (performance.now() - worked > RESTS) ends()
    }, EACH)
  }, SOON)
}
/** From here on what opens while she is at one comes out of it. `by` lets go of all she is at. */
export function startDrafts(by: () => void): void {
  stops = by
  follows(becomes)
}
