// What a piece of the stage says, as that changes (stage.ts): a word that is still there goes to its new place, one that isn't goes out where
// it was, and a new one comes once there is room for it. So nothing that is read jumps, and nothing is there from one frame to the next.
import { calm } from '../../features/home/moves.ts'

interface At {
  x: number
  y: number
}
interface Word extends At {
  key: string
  /** Which line of it, from the top: the later, the later it comes. */
  row: number
}
interface How {
  /** It is somewhere else now, and nothing of it goes there. */
  apart: boolean
  /** It is there at once: it is only now seen. */
  still: boolean
  /** That one goes by itself: what was pressed is what one said. */
  flies: string
}
const OUT = 200
const GOES = 460
const COMES = 380
/** What is under it makes room meanwhile. */
const WAITS = 110
const NEXT = 70
/** Nearer than this, two are in one line. */
const LINE = 14
const EASE = 'cubic-bezier(0.22, 0.8, 0.24, 1)'
const px = (n: number) => `${n.toFixed(1)}px`
const keyOf = (el: HTMLElement) => `${el.className} ${el.textContent}`
const keysOf = (words: readonly Word[]) => words.map(({ key }) => key)

export class Turns {
  private readonly box: HTMLElement
  private readonly of: string
  private was: readonly Word[] = []
  private out: HTMLElement | null = null
  private copy: HTMLElement | null = null

  /** `of`: what in it is a word, or a button, of its own. */
  constructor(box: HTMLElement, of: string) {
    this.box = box
    this.of = of
  }
  private all(): HTMLElement[] {
    return [...this.box.querySelectorAll<HTMLElement>(this.of)]
  }
  /** After each change of it: `from`, where it was seen just before; `to`, where it is from now on. */
  turns(from: At, to: At, how: How): void {
    const all = this.all()
    const [was, now, old] = [this.was, wordsOf(all), this.copy]
    this.was = now
    if (!how.apart && keysOf(now).join('|') === keysOf(was).join('|')) return
    const copy = this.box.cloneNode(true)
    this.copy = copy instanceof HTMLElement ? copy : null
    if (how.still || calm()) return
    const stays = how.apart ? [] : was
    if (old && was.length > 0) this.goes(old, from, new Set([...(how.apart ? [] : keysOf(now)), how.flies]))
    const by = { stays, by: from.x - to.x, waits: how.apart ? WAITS * 4 : WAITS }
    for (const [i, el] of all.entries()) seen(el, now[i], by)
  }
  /** All of it waits: nothing of what was said is seen on its way out either. */
  waits(): void {
    this.box.style.opacity = '0'
    this.out?.remove()
  }
  /** As it was, where it was: what is said no more goes out. */
  private goes(old: HTMLElement, { x, y }: At, stays: ReadonlySet<string>): void {
    old.inert = true
    old.ariaHidden = 'true'
    old.style.opacity = ''
    old.style.visibility = ''
    for (const el of old.querySelectorAll<HTMLElement>(this.of))
      if (stays.has(keyOf(el)) || stays.has(el.textContent)) el.style.visibility = 'hidden'
    this.box.after(old)
    this.out = old
    const steps = [
      { transform: `translate(${px(x)}, ${px(y)})`, opacity: 1 },
      { transform: `translate(${px(x)}, ${px(y - 5)})`, opacity: 0 },
    ]
    old.animate(steps, { duration: OUT, easing: 'ease-out', fill: 'both' }).onfinish = () => old.remove()
  }
}

function wordsOf(all: readonly HTMLElement[]): Word[] {
  const rows = [...new Set(all.map((el) => Math.round(el.offsetTop / LINE)))].toSorted((a, b) => a - b)
  return all.map((el) => {
    const [x, y] = [el.offsetLeft, el.offsetTop]
    return { key: keyOf(el), x, y, row: rows.indexOf(Math.round(y / LINE)) }
  })
}
interface Seen {
  stays: readonly Word[]
  /** How far all of it was set aside. */
  by: number
  waits: number
}
function seen(el: HTMLElement, word: Word | undefined, { stays, by, waits }: Seen): void {
  if (!word) return
  const before = stays.find(({ key }) => key === word.key)
  if (before) moves(el, by + before.x - word.x, before.y - word.y)
  else comes(el, waits + word.row * NEXT)
}
function moves(el: HTMLElement, x: number, y: number): void {
  if (Math.hypot(x, y) < 0.5) return
  el.animate([{ translate: `${px(x)} ${px(y)}` }, { translate: '0 0' }], { duration: GOES, easing: EASE })
}
const comes = (el: HTMLElement, delay: number) =>
  el.animate(
    [
      { opacity: 0, translate: '0 7px' },
      { opacity: 1, translate: '0 0' },
    ],
    { duration: COMES, delay, easing: EASE, fill: 'backwards' },
  )
