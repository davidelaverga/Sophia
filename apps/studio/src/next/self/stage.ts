// The stage of the person's own space: every piece of it on springs, going to where views.ts has it. One frame draws all of it, her light
// too, and it is the same piece wherever it goes. React says what there is (SelfSpace.tsx); here is only where it is seen.
import type { Item, Laid, Place } from './views.ts'
import { calm } from '../../features/home/moves.ts'
import type { Near } from '../../features/personal/face/told.ts'
import { BALL, CANVAS, Orb, type Mood } from './orb.ts'
import type { Mode } from './store.ts'
import { Spring, Springs } from './spring.ts'
import type { Point, Thing } from './types.ts'

export interface Parts {
  root: HTMLDivElement
  orb: HTMLCanvasElement
  glow: HTMLDivElement
  tint: HTMLDivElement
  her: HTMLDivElement
  choices: HTMLDivElement
  margin: HTMLElement
  foot: HTMLDivElement
  hints: HTMLDivElement
  back: HTMLButtonElement
}
/** What a frame asks of what goes on. */
export interface Live {
  mode: Mode
  loud: () => number
  /** Where she works, on the page. */
  at: () => Point | null
  open: Thing | null
  /** By the letters she is at, or by the piece. */
  close: boolean
  near: Near
  /** How many times it was tried to reach her again, by itself or by a press. */
  tried: number
}
type Pos = Springs<'x' | 'y' | 's' | 'o'>

const MOVES: Readonly<Record<Mode, Partial<Mood>>> = {
  rest: {},
  listen: { listen: 1 },
  think: { think: 1 },
  speak: { speak: 1 },
  write: { work: 1 },
  check: { work: 1, think: 0.5 },
  wait: { listen: 0.5 },
  stuck: { pale: 0.7 },
  offline: { pale: 1 },
  stopped: { pale: 0.3 },
  yours: { listen: 0.5 },
}
/** As large as she is seen: out of reach she is far, and tried again she comes nearer for a moment. */
const FAR = 0.56
const NEARER = 0.7
const TRIES = 700
/** Something got to her: her light takes it in. */
const TAKES = 420
/** The key of what is on its way (conversation-view.ts), and how long it takes to go back. */
export const SENDING = 'sending'
const BACK = 460
const px = (n: number) => `${n.toFixed(2)}px`
const to = (x: number, y: number, s?: number) =>
  `translate(${px(x)},${px(y)})${s === undefined ? '' : ` scale(${s.toFixed(4)})`}`
/** One is in the field, and something is written in it. */
const isWriting = (foot: HTMLElement) => {
  const at = document.activeElement
  return at instanceof HTMLTextAreaElement && at.value !== '' && foot.contains(at)
}
const between = (x: number) => Math.max(0, Math.min(1, x))

export class Stage {
  /** Each piece's own, kept while it is there. */
  readonly pos = new Map<string, Pos>()
  /** What a hand has goes with the hand. */
  readonly carried = new Set<string>()
  private readonly parts: Parts
  private readonly light: Orb
  private live: Live
  private laid: Laid | null = null
  private items: readonly Item[] = []
  private readonly rolls = new Map<string, boolean>()
  private rolled = false
  private frame = 0
  private last = 0
  private leaves = -Infinity
  private comes = -Infinity
  private where = ''
  private sent: HTMLElement | null = null
  private tall = 0
  private tried = -Infinity
  private took = -Infinity
  private readonly pointer = { x: 0, y: 0, on: false }
  private readonly tones = { up: '', low: '' }
  private readonly orb = new Springs({ x: 0, y: 0, r: 20 }, 120, 19)
  private readonly her = new Springs({ x: 0, y: 0 })
  private readonly foot = new Springs({ x: 0, y: 0, w: 640 })
  private readonly margin = new Springs({ x: 0, y: 0, o: 0 })
  private readonly choices = new Springs({ x: 0, y: 0, o: 0 })
  private readonly scroll = new Spring(0, 130, 22)
  private readonly tint = new Spring(0, 26, 10)

  constructor(parts: Parts, live: Live) {
    this.parts = parts
    this.live = live
    this.light = new Orb(parts.orb)
    const follow = (e: PointerEvent) => {
      const { left, top } = parts.root.getBoundingClientRect()
      Object.assign(this.pointer, { x: e.clientX - left, y: e.clientY - top, on: e.pointerType !== 'touch' })
    }
    window.addEventListener('pointermove', follow, { passive: true })
    this.stop = () => {
      cancelAnimationFrame(this.frame)
      window.removeEventListener('pointermove', follow)
      this.light.stop()
    }
    this.frame = requestAnimationFrame((at) => this.step(at))
  }
  readonly stop: () => void

  tells(live: Live): void {
    if (live.tried > this.live.tried) this.tried = performance.now()
    this.live = live
    Object.assign(this.light.wants, { listen: 0, think: 0, speak: 0, work: 0, pale: 0 }, MOVES[live.mode])
  }
  evening(on: boolean): void {
    this.light.wants.night = on ? 1 : 0
  }
  /** Where her light is seen, for whatever has it next. */
  herAt(): { x: number; y: number; r: number } {
    const { left, top } = this.parts.root.getBoundingClientRect()
    return { x: this.orb.get('x') + left, y: this.orb.get('y') + top, r: this.orb.get('r') }
  }
  /** She comes from there, and what is said waits until what was there has made way. */
  herFrom({ x, y, r }: { x: number; y: number; r: number }): void {
    const { left, top } = this.parts.root.getBoundingClientRect()
    this.orb.at({ x: x - left, y: y - top, r })
    if (this.laid) this.orb.to(this.laid.orb)
    this.comes = performance.now()
    this.leaves = this.comes
  }

  /** What there is has another place. `begins`: it is only now seen, and is where it is; as all is with less motion. */
  lays(laid: Laid, items: readonly Item[], where: string, begins: boolean): void {
    const first = begins || calm()
    this.items = items
    this.laid = laid
    if (!first && where !== this.where) this.leaves = performance.now()
    this.where = where
    this.makesRoom()
    this.turnsTo(laid)
    const goes = first ? 'at' : 'to'
    this.orb[goes](laid.orb)
    this.her[goes](laid.her)
    this.foot[goes](laid.foot)
    this.margin[goes](laid.margin ? { x: laid.margin.x, y: laid.margin.y, o: 1 } : { o: 0 })
    this.sentOn(items, first)
    this.choices[goes]({ x: laid.choices.x, y: laid.choices.y, o: Number(this.parts.choices.childElementCount > 0) })
    for (const item of items) this.puts(item, laid.at.get(item), first)
    const gone = new Set(items.map((item) => item.key))
    for (const key of this.pos.keys()) if (!gone.has(key)) this.pos.delete(key)
    if (first) this.scroll.at(laid.roll?.to ?? 0)
  }
  /** There is more to be said by her name, or less: it is read once what is under it has made room. */
  private makesRoom(): void {
    const tall = this.parts.her.offsetHeight
    if (Math.abs(tall - this.tall) > 20) this.leaves = Math.max(this.leaves, performance.now() - 200)
    this.tall = tall
  }
  /**
   * What is on its way is the one that got there, under another name: it stays where it is. One that didn't get there goes back to
   * the field, where its words are.
   */
  private sentOn(items: readonly Item[], first: boolean): void {
    const [pos, is] = [this.pos.get(SENDING), items.find((item) => item.key === SENDING)]
    if (is) this.sent = is.el
    if (is || !pos) return
    const heir = items.find((item) => item.now && item.who === 'you' && !this.pos.has(item.key))
    if (heir) {
      this.pos.set(heir.key, pos)
      this.took = performance.now()
    } else if (this.sent && !first) this.goesBack(this.sent, pos)
    this.sent = null
  }
  private goesBack(el: HTMLElement, pos: Pos): void {
    const copy = el.cloneNode(true)
    if (!(copy instanceof HTMLElement)) return
    copy.ariaHidden = 'true'
    copy.removeAttribute('data-key')
    this.parts.root.append(copy)
    const [x, y] = [pos.get('x'), pos.get('y')]
    const steps = [
      { transform: to(x, y), opacity: 1 },
      { opacity: 0.9, offset: 0.7 },
      { transform: to(x, this.foot.one('y').t), opacity: 0 },
    ]
    copy.animate(steps, { duration: BACK, easing: 'cubic-bezier(0.5, 0, 0.75, 0.4)', fill: 'both' }).onfinish = () =>
      copy.remove()
  }
  /** To a page that rolls, and from one, each goes on from where it is seen, and not from where it is on the page. */
  private turnsTo({ roll, choices, margin }: Laid): void {
    if (roll && !this.rolled) this.scroll.at(roll.to)
    this.rolled = roll !== null
    if (roll) this.scroll.to(roll.to)
    this.seenAt('choices', choices.scrolls, this.choices.one('y'))
    this.seenAt('margin', margin?.scrolls ?? false, this.margin.one('y'))
  }
  private seenAt(key: string, scrolls: boolean, y: Spring): void {
    if ((this.rolls.get(key) ?? false) !== scrolls) y.x += (scrolls ? 1 : -1) * this.scroll.x
    this.rolls.set(key, scrolls)
  }
  private puts(item: Item, place: Place | undefined, first: boolean): void {
    const was = this.pos.get(item.key)
    const pos = was ?? new Springs({ x: 0, y: 0, s: 1, o: 0 }, 150, item.thing ? 21 : 22)
    this.pos.set(item.key, pos)
    if (this.carried.has(item.key)) return
    if (!place) {
      // What was said goes up as another is said.
      if (pos.one('o').t > 0 && !item.thing) pos.to({ y: pos.one('y').t - 54 })
      pos.to({ o: 0 })
      return
    }
    const { x, y, o, s = 1, scrolls = false } = place
    if (!was || first) pos.at(this.bornAt(item, { x, y, o, s }, first))
    this.seenAt(item.key, scrolls, pos.one('y'))
    this.grew(item, pos)
    pos.to({ x, y, s, o })
  }
  /** What she makes comes out of her light; what is said, from a little under its place. */
  private bornAt(item: Item, at: { x: number; y: number; o: number; s: number }, first: boolean) {
    if (first) return at
    if (item.thing && !item.apart) return { x: this.orb.get('x'), y: this.orb.get('y'), s: 0.03, o: 0.4 }
    // What one writes leaves the field it was written in.
    if (item.key === SENDING) return { ...at, y: this.foot.get('y') - 8, o: 0.3 }
    return { ...at, y: at.y + 30, o: 0 }
  }
  /** Its letters are of another size: it goes there from the size it was. */
  private grew({ el, thing }: Item, pos: Pos): void {
    if (thing) return
    const is = parseFloat(getComputedStyle(el).fontSize)
    const was = Number(el.dataset['letters'] ?? is)
    el.dataset['letters'] = String(is)
    if (Math.abs(was - is) > 0.1) pos.at({ s: (pos.get('s') * was) / is })
  }

  private step(at: number): void {
    const dt = Math.min(0.05, (at - this.last) / 1000)
    this.last = at
    if (this.laid) this.draws(this.laid, dt, at)
    this.frame = requestAnimationFrame((next) => this.step(next))
  }
  private draws(laid: Laid, dt: number, at: number): void {
    const loud = this.live.loud()
    this.lights(loud, at)
    this.herGoes(laid, at)
    for (const one of [this.orb, this.her, this.foot, this.margin, this.choices, this.scroll]) one.step(dt)
    this.looks()
    this.light.draw(dt)
    this.drawsHer(laid, loud, at)
    this.drawsRound(laid)
    this.tints(dt)
    const comes = between((at - this.comes - 300) / 260)
    for (const item of this.items) this.drawsOne(item, laid, dt, item.thing ? 1 : comes)
  }
  /** Her light with whoever speaks, with what gets to her, and with how well she is reached. */
  private lights(loud: number, now: number): void {
    const { wants } = this.light
    const [took, tries] = [(now - this.took) / TAKES, now - this.tried < TRIES]
    const takes = took < 1 ? Math.sin(took * Math.PI) : 0
    wants.amp = Math.max(loud, takes)
    if (takes > 0) wants.listen = 1
    else if (this.live.mode === 'think') wants.listen = 0
    if (this.live.near === 'far') wants.pale = tries ? 0.35 : 1
    // It comes and goes, and never evenly: that is how it is heard too.
    if (this.live.near === 'weak') wants.pale = calm() || Math.sin(now / 170) + Math.sin(now / 73) > 0.2 ? 0.9 : 0.1
  }
  /** How large she is seen, of what there is room for. */
  private seenAs(now: number): number {
    const { near } = this.live
    if (near === 'far') return now - this.tried < TRIES ? NEARER : FAR
    if (near === 'comes') return calm() ? NEARER : NEARER + 0.06 * Math.sin(now / 420)
    return 1
  }
  private herGoes({ orb }: Laid, now: number): void {
    const at = this.live.at()
    const { left, top } = this.parts.root.getBoundingClientRect()
    this.orb.to(
      at ? { x: at.x - left, y: at.y - top, r: this.live.close ? 11 : 15 } : { ...orb, r: orb.r * this.seenAs(now) },
    )
  }
  private looks(): void {
    const [x, y] = [this.pointer.x - this.orb.get('x'), this.pointer.y - this.orb.get('y')]
    const far = Math.hypot(x, y) || 1
    const near = this.pointer.on ? Math.min(1, far / 260) : 0
    // One is writing: it is there she looks.
    this.light.looks = isWriting(this.parts.foot) ? { x: 0, y: 0.9 } : { x: (x / far) * near, y: (y / far) * near }
  }
  private drawsHer(laid: Laid, loud: number, at: number): void {
    const { orb, glow, her } = this.parts
    const [x, y, r] = [this.orb.get('x'), this.orb.get('y'), this.orb.get('r')]
    orb.style.transform = to(x - CANVAS / 2, y - CANVAS / 2, r / BALL)
    glow.style.transform = to(x - 300, y - 300, 0.16 + r / 118 + loud * 0.16)
    her.style.transform = to(this.her.get('x'), this.her.get('y'))
    // What she does steps aside on a long way, and is read again once it is there.
    const far = Math.hypot(this.her.one('x').t - this.her.get('x'), this.her.one('y').t - this.her.get('y'))
    her.style.opacity = String(between(Math.min(1.5 - far / 90, (at - this.leaves - 380) / 200)))
    her.dataset['align'] = laid.align
  }
  private drawsRound(laid: Laid): void {
    const { choices, foot, back, hints } = this.parts
    choices.style.transform = to(
      this.choices.get('x'),
      this.choices.get('y') - (laid.choices.scrolls ? this.scroll.x : 0),
    )
    choices.style.opacity = String(this.choices.get('o'))
    const [x, y, w] = [this.foot.get('x'), this.foot.get('y'), this.foot.get('w')]
    foot.style.transform = to(x, y)
    foot.style.width = px(w)
    hints.style.transform = to(x, y - (laid.papers > 0 ? laid.papers + 44 : 46))
    hints.style.width = px(w)
    back.style.transform = `${to(x + w - 10, laid.roll ? this.her.get('y') - 1 : y - laid.over)} translateX(-100%)`
    this.drawsBeside(laid)
  }
  /** What can be done with what is open goes with it, and no higher than it is read. */
  private drawsBeside({ margin: beside, roll }: Laid): void {
    const { margin } = this.parts
    const [x, at, o] = [this.margin.get('x'), this.margin.get('y'), this.margin.get('o')]
    const y = beside?.scrolls ? at - Math.min(this.scroll.x, at - beside.least) : at
    const out = beside?.scrolls === true && (y > (roll?.floor ?? Infinity) - 30 || (beside.row && y < 4))
    margin.style.transform = to(x, y)
    margin.style.opacity = String(out ? 0 : o)
    margin.style.visibility = out || o < 0.02 ? 'hidden' : ''
  }
  private drawsOne(item: Item, laid: Laid, dt: number, comes: number): void {
    const pos = this.pos.get(item.key)
    if (!pos) return
    pos.step(dt)
    const floats = item.way && !calm() ? Math.sin(performance.now() / 520) * 4 : 0
    const y = pos.get('y') + floats - (this.rolls.get(item.key) ? this.scroll.x : 0)
    const [x, s, o] = [pos.get('x'), pos.get('s'), pos.get('o') * comes]
    // As it goes it is gone well before it is out.
    const seen = laid.at.has(item) || this.carried.has(item.key) ? o : Math.max(0, o * 2.2 - 1.2)
    item.el.style.transform = to(x, y, s)
    item.el.style.opacity = String(seen)
    item.el.style.visibility = seen < 0.02 ? 'hidden' : ''
    if (!item.thing) return
    const tab = this.tabs.get(item.key)
    if (tab) {
      tab.style.transform = to(x, y)
      tab.style.opacity = String(seen)
    }
    // Her light is seen on whatever is by her.
    item.el.style.setProperty('--ox', px((this.orb.get('x') - x) / s))
    item.el.style.setProperty('--oy', px((this.orb.get('y') - y) / s))
    item.thing.draw?.(dt)
  }
  /** The name of each that is put away, over it. */
  readonly tabs = new Map<string, HTMLElement>()

  /** The page takes the hour of the picture that is looked at. */
  private tints(dt: number): void {
    const tones = tonesOf(this.live.open)
    if (tones) Object.assign(this.tones, tones)
    this.tint.to(tones ? 1 : 0).step(dt)
    const { tint } = this.parts
    if (this.tint.x > 0.004) tint.style.background = `linear-gradient(${this.tones.up}, ${this.tones.low})`
    tint.style.opacity = String(this.tint.x * 0.3)
  }
}

/** Of what is open, where it has an hour of its own. */
interface Hour {
  tint: () => { up: string; low: string } | null
}
const hasHour = (thing: Thing): thing is Thing & Hour => 'tint' in thing && typeof thing.tint === 'function'
const tonesOf = (thing: Thing | null) => (thing && hasHour(thing) ? thing.tint() : null)
