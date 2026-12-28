// The stage of the person's own space: every piece of it on springs, going to where views.ts has it. One frame draws all of it, her light
// too, and it is the same piece wherever it goes. React says what there is (SelfSpace.tsx); here is only where it is seen.
import type { Item, Laid, Place } from './views.ts'
import { calm } from '../../features/home/moves.ts'
import { BALL, CANVAS } from './orb.ts'
import { Presence, type Lives, type Stands } from './presence.ts'
import { Spring, Springs } from './spring.ts'
import { tonesOf } from './tones.ts'
import { Turns } from './turns.ts'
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
export interface Live extends Lives {
  /** Where she works, on the page. */
  at: () => Point | null
  open: Thing | null
  /** By the letters she is at, or by the piece. */
  close: boolean
  /** What comes out of what is seen already, and from where. */
  heirs: Readonly<Record<string, string>>
}
type Pos = Springs<'x' | 'y' | 's' | 'o'>

/** By her name, what is read or pressed by itself. */
const SAID = '.self-line > *, .self-short, .self-why, .self-allow, .self-acts > button'
/** Further than that it isn't seen to go: it is here no more, and there. */
const ELSEWHERE = 90
/** For so long what was pressed may become what one said. */
const PRESSED = 400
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
const isFresh = ({ when }: { when: number }) => performance.now() - when < PRESSED
const between = (x: number) => Math.max(0, Math.min(1, x))

/** What is round what is said. */
const ROUND = '.self-foot, .self-tabs, .self-turn, .self-rail'
export class Stage {
  /** Each piece's own, kept while it is there. */
  readonly pos = new Map<string, Pos>()
  /** What a hand has goes with the hand. */
  readonly carried = new Set<string>()
  private readonly parts: Parts
  private readonly presence: Presence
  private live: Live
  private laid: Laid | null = null
  private items: readonly Item[] = []
  private readonly rolls = new Map<string, boolean>()
  private rolled = false
  private frame = 0
  private last = 0
  private comes = -Infinity
  private sent: HTMLElement | null = null
  private readonly says: Turns
  private readonly offers: Turns
  /** Where the middle of what is by her name is. */
  private middle = 0
  /** What was pressed, and when: it is what one said, and goes to where that is. */
  private pressed: { at: DOMRect; label: string; when: number } | null = null
  private color = ''
  /** What is lit by her: the page of the space, whose values are made of her colour (theme/self.css). */
  private readonly lit: HTMLElement
  private readonly pointer = { x: 0, y: 0, on: false }
  /** What the page has of what is open, now, and what it goes to: six numbers, three at its top and three at its foot. */
  private hue: readonly number[] = []
  private readonly orb = new Springs({ x: 0, y: 0, r: 20 }, 54, 13.8)
  private readonly her = new Springs({ x: 0, y: 0 })
  private readonly foot = new Springs({ x: 0, y: 0, w: 640 })
  private readonly margin = new Springs({ x: 0, y: 0, o: 0 })
  private readonly choices = new Springs({ x: 0, y: 0, o: 0 })
  private readonly scroll = new Spring(0, 130, 22)
  private readonly tint = new Spring(0, 7, 5)

  constructor(parts: Parts, live: Live) {
    this.parts = parts
    this.live = live
    this.presence = new Presence(parts.orb, live)
    this.lit = parts.root.closest<HTMLElement>('[data-face]') ?? parts.root
    this.says = new Turns(parts.her, SAID)
    this.offers = new Turns(parts.choices, 'button')
    const follow = (e: PointerEvent) => {
      const { left, top } = parts.root.getBoundingClientRect()
      Object.assign(this.pointer, { x: e.clientX - left, y: e.clientY - top, on: e.pointerType !== 'touch' })
    }
    window.addEventListener('pointermove', follow, { passive: true })
    this.stop = () => {
      cancelAnimationFrame(this.frame)
      window.removeEventListener('pointermove', follow)
      this.presence.light.stop()
      this.lit.style.removeProperty('--feels')
    }
    this.frame = requestAnimationFrame((at) => this.step(at))
  }
  readonly stop: () => void

  tells(live: Live): void {
    this.live = live
    this.presence.tells(live)
  }
  evening(on: boolean): void {
    this.presence.light.wants.night = on ? 1 : 0
  }
  /** She is drawn as she is now, for whoever takes her from there. */
  still(): void {
    this.presence.light.draw(0)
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
    this.says.waits()
    // Where one writes, and what is behind it, are there once what was before has made way.
    for (const one of this.parts.root.querySelectorAll(ROUND))
      one.animate([{ opacity: 0 }, { opacity: 0, offset: 0.4 }, { opacity: 1 }], { duration: 640, easing: 'ease-out' })
  }

  /** What there is has another place. `begins`: it is only now seen, and is where it is; as all is with less motion. */
  lays(laid: Laid, items: readonly Item[], begins: boolean): void {
    const first = begins || calm()
    this.items = items
    this.laid = laid
    this.turnsTo(laid)
    const goes = first ? 'at' : 'to'
    this.orb[goes](laid.orb)
    this.herSays(laid, first)
    this.foot[goes](laid.foot)
    this.margin[goes](laid.margin ? { x: laid.margin.x, y: laid.margin.y, o: 1 } : { o: 0 })
    this.sentOn(items, first)
    this.asks(laid, first)
    for (const item of items) this.puts(item, laid.at.get(item), first)
    const gone = new Set(items.map((item) => item.key))
    for (const key of this.pos.keys()) if (!gone.has(key)) this.pos.delete(key)
    if (first) this.scroll.at(laid.roll?.to ?? 0)
  }
  /** What is by her name changes where it is; and with her elsewhere, it is said there. */
  private herSays({ her: goes }: Laid, first: boolean): void {
    const from = { x: this.her.get('x'), y: this.her.get('y') }
    const middle = goes.x + this.parts.her.offsetWidth / 2
    const apart = Math.hypot(middle - this.middle, goes.y - from.y) > ELSEWHERE
    this.middle = middle
    // Its own words go sideways, each to its place: all of it only makes room.
    this.her.one('x').at(goes.x)
    this.her.one('y')[first || apart ? 'at' : 'to'](goes.y)
    this.says.turns(from, goes, { apart, still: first, flies: '' })
  }
  private asks({ choices: { x, y } }: Laid, first: boolean): void {
    const rolled = this.rolls.get('choices') ? this.scroll.x : 0
    const from = { x: this.choices.get('x'), y: this.choices.get('y') - rolled }
    const flies = this.pressed && isFresh(this.pressed) ? this.pressed.label : ''
    this.choices.at({ x, o: 1 })
    this.choices.one('y')[first || Math.abs(y - from.y) > ELSEWHERE ? 'at' : 'to'](y)
    this.offers.turns(from, { x, y }, { apart: false, still: first, flies })
  }
  /** One of the ways was pressed: it is what one says, and goes there from the button. */
  presses(button: HTMLElement): void {
    this.pressed = { at: button.getBoundingClientRect(), label: button.textContent, when: performance.now() }
  }
  private fromPressed(item: Item, at: { x: number; y: number; o: number; s: number }) {
    const { pressed } = this
    if (item.who !== 'you' || !pressed || !isFresh(pressed) || !item.el.textContent.includes(pressed.label)) return null
    this.pressed = null
    const { left, top } = this.parts.root.getBoundingClientRect()
    const [x, y] = [pressed.at.left + pressed.at.width / 2, pressed.at.top + pressed.at.height / 2]
    return { ...at, x: x - left - item.el.offsetWidth / 2, y: y - top - item.el.offsetHeight / 2, o: 1 }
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
      this.presence.takes()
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
    const pos = was ?? new Springs({ x: 0, y: 0, s: 1, o: 0 }, 112, item.thing ? 19 : 20)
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
    this.inherits(item.key, pos)
    this.seenAt(item.key, scrolls, pos.one('y'))
    this.grew(item, pos)
    this.sized(item, pos)
    pos.to({ x, y, s, o })
  }
  /** What is on it is laid out for another width: it goes there from as wide as it was seen. */
  private sized({ el, thing }: Item, pos: Pos): void {
    if (!thing) return
    const is = el.offsetWidth
    const was = Number(el.dataset['wide'] ?? is)
    el.dataset['wide'] = String(is)
    if (is > 0 && Math.abs(was - is) > 1) pos.at({ s: (pos.get('s') * was) / is })
  }
  /** It comes out of another that is seen: it is there, as that is, and goes on from there. */
  private inherits(key: string, pos: Pos): void {
    const from = this.pos.get(this.live.heirs[key] ?? '')
    // Only as it comes: once it has a place, it has it.
    if (from && pos.one('o').t < 0.5) pos.at({ x: from.get('x'), y: from.get('y'), s: from.get('s'), o: 1 })
  }
  /** What she makes comes out of her light; what is said, from a little under its place. */
  private bornAt(item: Item, at: { x: number; y: number; o: number; s: number }, first: boolean) {
    if (first) return at
    const from = item.thing?.cameFrom
    if (from) {
      const { left, top } = this.parts.root.getBoundingClientRect()
      return { x: from.x - left - 90, y: from.y - top - 66, s: 0.4, o: 1 }
    }
    if (item.thing && !item.apart) return { x: this.orb.get('x'), y: this.orb.get('y'), s: 0.03, o: 0.4 }
    // What one writes leaves the field it was written in.
    if (item.key === SENDING) return { ...at, y: this.foot.get('y') - 8, o: 0.3 }
    return this.fromPressed(item, at) ?? { ...at, y: at.y + 30, o: 0 }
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
    const loud = this.presence.goes(at)
    this.herGoes(laid, at)
    for (const one of [this.orb, this.her, this.foot, this.margin, this.choices, this.scroll]) one.step(dt)
    this.looks()
    this.presence.light.draw(dt, calm())
    this.drawsHer(loud, at, this.presence.standsAt(this.where(), dt, at))
    this.drawsRound(laid)
    this.tints(dt)
    const comes = between((at - this.comes - 300) / 260)
    for (const item of this.items) this.drawsOne(item, laid, dt, item.thing ? 1 : comes)
  }
  private where(): Stands {
    return { x: this.orb.get('x'), y: this.orb.get('y'), r: this.orb.get('r') }
  }
  private herGoes({ orb }: Laid, now: number): void {
    const at = this.live.at()
    const { left, top } = this.parts.root.getBoundingClientRect()
    this.orb.to(
      at
        ? { x: at.x - left, y: at.y - top, r: this.live.close ? 11 : 15 }
        : { ...orb, r: this.presence.largerAt(orb.r) * this.presence.seenAs(now) },
    )
  }
  private looks(): void {
    const [x, y] = [this.pointer.x - this.orb.get('x'), this.pointer.y - this.orb.get('y')]
    const far = Math.hypot(x, y) || 1
    const near = this.pointer.on ? Math.min(1, far / 260) : 0
    // One is writing: it is there she looks.
    this.presence.light.looks = isWriting(this.parts.foot)
      ? { x: 0, y: 0.9 }
      : { x: (x / far) * near, y: (y / far) * near }
  }
  private drawsHer(loud: number, at: number, { x, y, r }: { x: number; y: number; r: number }): void {
    const { orb, glow, her } = this.parts
    orb.style.transform = to(x - CANVAS / 2, y - CANVAS / 2, r / BALL)
    glow.style.transform = to(x - 300, y - 300, 0.16 + r / 118 + loud * 0.16)
    const color = this.presence.light.color()
    if (color !== this.color) this.lit.style.setProperty('--feels', color)
    this.color = color
    her.style.transform = to(this.her.get('x'), this.her.get('y'))
    // From Home she comes first, and what she says once she is there.
    her.style.opacity = String(between((at - this.comes - 380) / 240))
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
    const hour = tonesOf(this.live.open)
    if (hour) {
      const next = [...numbersOf(hour.up), ...numbersOf(hour.low)]
      // From nothing it only comes; from another colour it goes there, as slowly.
      const how = this.tint.x < 0.02 || calm() ? 1 : 1 - Math.exp(-dt * DYES)
      this.hue = next.map((x, k) => (this.hue[k] ?? x) + (x - (this.hue[k] ?? x)) * how)
    }
    this.tint.to(hour ? (hour.much ?? 1) : 0).step(dt)
    const { tint } = this.parts
    const [up, low] = [this.hue.slice(0, 3), this.hue.slice(3)].map((c) => `rgb(${c.map(Math.round).join(' ')})`)
    if (this.tint.x > 0.004) tint.style.background = `linear-gradient(${up ?? ''}, ${low ?? ''})`
    tint.style.opacity = String(this.tint.x * 0.3)
  }
}

/** How soon the page has another colour, a second. */
const DYES = 2.6
/** A colour as three numbers, from how it is written: `#b9dcc8`, or `rgb(…)`. */
const numbersOf = (color: string): number[] =>
  color.startsWith('#')
    ? [1, 3, 5].map((at) => Number.parseInt(color.slice(at, at + 2), 16))
    : (color.match(/[\d.]+/gu) ?? []).slice(0, 3).map(Number)
