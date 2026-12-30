// The stage of the person's own space: every piece of it on springs, going to where views.ts has it. One frame draws all of it, her light
// too, and it is the same piece wherever it goes. React says what there is (SelfSpace.tsx); here is only where it is seen.
import { lapse } from '../../app/spring.ts'
import type { Item, Laid, Place } from './views.ts'
import { calm } from '../../features/home/moves.ts'
import { Dissolves } from './dissolves.ts'
import { Dye } from './dye.ts'
import { css, shown } from './hues.ts'
import { BALL, CANVAS } from '../../features/light/her/orb.ts'
import { Presence, type Lives, type Stands } from '../../features/light/her/presence.ts'
import { Eye } from './sees.ts'
import { Spring, Springs } from './spring.ts'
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
  /** The artifacts that are open, by which is looked at first: the page takes the colours of one. */
  gives: readonly Thing[]
  /** By the letters she is at, or by the piece. */
  close: boolean
  /** What comes out of what is seen already, and from where. */
  heirs: Readonly<Record<string, string>>
}
/** `g`: how much of its own height is seen of it, as it goes from the height it had to the one it has. */
type Pos = Springs<'x' | 'y' | 's' | 'o' | 'g'>

/** By her name, what is read or pressed by itself. */
const SAID = '.self-line > *, .self-short, .self-why, .self-allow, .self-acts > button'
/** Further than that it isn't seen to go: it is here no more, and there. */
const ELSEWHERE = 90
/** For so long what was pressed may become what one said. */
const PRESSED = 400
/** Narrower than that what is on it isn't read. */
const READ = 240
/** The key of what is on its way (conversation-view.ts), and how long it takes to go back. */
export const SENDING = 'sending'
const BACK = 460
/** By when what was let go on the page is in its place. */
const LANDS = 700
const px = (n: number) => `${n.toFixed(2)}px`
const to = (x: number, y: number, s?: number, tall = s) =>
  `translate(${px(x)},${px(y)})${s === undefined ? '' : ` scale(${s.toFixed(4)}${tall === s ? '' : `,${(tall ?? s).toFixed(4)}`})`}`
/** One is in the field, and something is written in it. */
const isWriting = (foot: HTMLElement) => {
  const at = document.activeElement
  return at instanceof HTMLTextAreaElement && at.value !== '' && foot.contains(at)
}
const isFresh = ({ when }: { when: number }) => performance.now() - when < PRESSED
const between = (x: number) => Math.max(0, Math.min(1, x))

/** What is round what is said. */
const ROUND = '.self-foot, .self-tabs, .self-turn, .self-rail'
/** So long it is the same before the whole page is told, in milliseconds. */
const RESTS = 180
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
  private readonly does: Turns
  /** Where the middle of what is by her name is. */
  private middle = 0
  /** What was pressed, and when: it is what one said, and goes to where that is. */
  private pressed: { at: DOMRect; label: string; when: number } | null = null
  private color = ''
  /** When it was another last, and what the page was told of it. */
  private colored = 0
  private told = ''
  /** What is lit by her: the page of the space, whose values are made of her colour (theme/self.css). */
  private readonly lit: HTMLElement
  private readonly pointer = { x: 0, y: 0, on: false }
  private readonly orb = new Springs({ x: 0, y: 0, r: 20 }, 54, 13.8)
  private readonly her = new Springs({ x: 0, y: 0 })
  private readonly foot = new Springs({ x: 0, y: 0, w: 640 })
  private readonly margin = new Springs({ x: 0, y: 0, o: 0 })
  private readonly choices = new Springs({ x: 0, y: 0, o: 0 })
  private readonly scroll = new Spring(0, 130, 22)
  private readonly eye = new Eye()
  private readonly dye = new Dye()
  private readonly was: Dissolves

  constructor(parts: Parts, live: Live) {
    this.parts = parts
    this.live = live
    this.presence = new Presence(parts.orb, live)
    this.lit = parts.root.closest<HTMLElement>('[data-face]') ?? parts.root
    this.says = new Turns(parts.her, SAID)
    this.offers = new Turns(parts.choices, 'button')
    this.does = new Turns(parts.margin, ':scope > *')
    this.was = new Dissolves(parts.root)
    const follow = (e: PointerEvent) => {
      const { left, top } = parts.root.getBoundingClientRect()
      Object.assign(this.pointer, { x: e.clientX - left, y: e.clientY - top, on: e.pointerType !== 'touch' })
    }
    const touch = (e: PointerEvent) => {
      follow(e)
      if (e.button === 0 && e.target instanceof Element && this.parts.root.contains(e.target)) this.touches(e.target)
    }
    window.addEventListener('pointermove', follow, { passive: true })
    window.addEventListener('pointerdown', touch, { passive: true })
    this.stop = () => {
      cancelAnimationFrame(this.frame)
      window.removeEventListener('pointermove', follow)
      window.removeEventListener('pointerdown', touch)
      this.presence.light.stop()
      this.was.stops()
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
    this.offersBeside(laid, first)
    this.sentOn(items, first)
    this.asks(laid, first)
    for (const item of items) this.puts(item, laid.at.get(item), first)
    // It is there from the moment it is on the page: what has just come isn’t anywhere else until the next frame.
    const comes = between((performance.now() - this.comes - 300) / 260)
    for (const item of items) this.placesOne(item, laid, 0, item.thing ? 1 : comes)
    const gone = new Set(items.map((item) => item.key))
    for (const key of this.pos.keys()) {
      if (gone.has(key)) continue
      this.pos.delete(key)
      this.was.ends(key)
    }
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
  /** What can be done with another thing is there as that goes: its words stay where they are the same, and go or come where they aren’t. */
  private offersBeside({ margin: beside }: Laid, first: boolean): void {
    const at = { x: this.margin.get('x'), y: this.margin.get('y') - (this.rolls.get('margin') ? this.scroll.x : 0) }
    this.does.turns(at, at, { apart: false, still: first || this.margin.get('o') < 0.1, flies: '' })
    const goes = first || this.margin.get('o') < 0.1 ? 'at' : 'to'
    if (beside) this.margin[goes]({ x: beside.x, y: beside.y })
    this.margin[first ? 'at' : 'to']({ o: beside ? 1 : 0 })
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
    const pos = was ?? new Springs({ x: 0, y: 0, s: 1, o: 0, g: 1 }, 112, item.thing ? 19 : 20)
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
    pos.to({ x, y, s, o, g: 1 })
  }
  /** What is on it is laid out for another width, or there is more of it or less: it goes there from as large as it was seen. */
  private sized({ key, el, thing }: Item, pos: Pos): void {
    if (!thing) return
    const [wide, tall] = [el.offsetWidth, el.offsetHeight]
    const was = { wide: Number(el.dataset['wide'] ?? wide), tall: Number(el.dataset['tall'] ?? tall) }
    Object.assign(el.dataset, { wide: String(wide), tall: String(tall) })
    if (wide === 0 || tall === 0) return
    const seen = was.tall * pos.get('s') * pos.get('g')
    // Only what is seen, and as large as it is read.
    if (pos.get('o') > 0.3 && was.wide * pos.get('s') > READ) this.was.begins(key, el, was)
    if (Math.abs(was.wide - wide) > 1) pos.at({ s: (pos.get('s') * was.wide) / wide })
    // What has no paper is only smaller or larger: nothing of it is drawn out.
    const g = thing.keepsShape ? 1 : seen / (tall * pos.get('s'))
    if (Math.abs(g - pos.get('g')) > 0.002) pos.at({ g })
  }
  /** It comes out of another that is seen: it is there, as that is, and goes on from there. */
  private inherits(key: string, pos: Pos): void {
    const from = this.pos.get(this.live.heirs[key] ?? '')
    // Only as it comes: once it has a place, it has it.
    if (!from || pos.one('o').t >= 0.5) return
    const [is, was] = [key, this.live.heirs[key]].map((one) => this.items.find((item) => item.key === one))
    if (!is || !was) return
    // As wide as that is seen, and not as large: each is laid out for a width of its own.
    const s = (from.get('s') * was.el.offsetWidth) / Math.max(1, is.el.offsetWidth)
    const tall = was.el.offsetHeight * from.get('s') * from.get('g')
    const g = is.thing?.keepsShape ? 1 : tall / Math.max(1, is.el.offsetHeight * s)
    // One of the ways it could look comes over it, for it is another picture; and what goes on as another thing is that one.
    pos.at({ x: from.get('x'), y: from.get('y'), s, o: is.sample ? 0 : 1, g })
    // It is as it was seen there: what it is by itself is told from now on.
    Object.assign(is.el.dataset, { wide: String(is.el.offsetWidth), tall: String(is.el.offsetHeight) })
  }
  /** What she makes comes out of her light; what is said, from a little under its place. */
  private bornAt(item: Item, at: { x: number; y: number; o: number; s: number }, first: boolean) {
    // A place is there, and comes out of the field by itself (things/browser.ts).
    if (first || item.thing?.isPlace) return at
    const from = item.thing?.cameFrom
    if (from) {
      const { left, top } = this.parts.root.getBoundingClientRect()
      // It was let go over all of it, and goes to its place over it too.
      item.el.toggleAttribute('data-let-go', true)
      setTimeout(() => item.el.removeAttribute('data-let-go'), LANDS)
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
    const dt = lapse(at, this.last) / 1000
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
    for (const item of this.items) {
      this.placesOne(item, laid, dt, item.thing ? 1 : comes)
      item.thing?.draw?.(dt)
    }
    // Once it is drawn: what is painted by the frame is there only until the next.
    const gives = this.live.gives.map(({ el }) => el)
    const looked = this.eye.looks(gives, at, this.dye.hasTwo)
    if (looked) this.dye.sees(this.live.gives.find(({ el }) => el === looked.of)?.id ?? null, looked.seen, at / 1000)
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
  /** Whoever puts a finger on her is answered, and nothing else is pressed by it. */
  private touches(on: Element): void {
    const far = Math.hypot(this.pointer.x - this.orb.get('x'), this.pointer.y - this.orb.get('y'))
    if (far < this.orb.get('r') && !on.closest('button, a, input, textarea, .self-thing')) this.presence.touched()
  }
  private drawsHer(loud: number, at: number, { x, y, r }: { x: number; y: number; r: number }): void {
    const { orb, glow, her } = this.parts
    orb.style.transform = to(x - CANVAS / 2, y - CANVAS / 2, r / BALL)
    glow.style.transform = to(x - 300, y - 300, 0.16 + r / 118 + loud * 0.16)
    this.lights(at)
    her.style.transform = to(this.her.get('x'), this.her.get('y'))
    // From Home she comes first, and what she says once she is there.
    her.style.opacity = String(between((at - this.comes - 380) / 240))
  }
  /**
   * Her colour, as it goes from one to another: on her glow and on the sheets it is another in every frame. All the rest of the page has it once it has come to rest,
   * for whatever is said to the whole page is reckoned all through it.
   */
  private lights(at: number): void {
    const color = this.presence.light.color()
    if (color !== this.color) {
      this.color = color
      this.colored = at
      for (const el of [this.parts.glow, ...this.items.flatMap(({ thing, el: one }) => (thing ? [one] : []))])
        el.style.setProperty('--by', color)
      return
    }
    if (this.told === color || at - this.colored < RESTS) return
    this.told = color
    this.lit.style.setProperty('--feels', color)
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
    const isOut = beside?.scrolls === true && isPast(y, beside.row, roll?.floor)
    const seen = beside ? o : goneBy(o)
    const isGone = isOut || seen < 0.02
    Object.assign(margin.style, {
      transform: to(x, y),
      opacity: isGone ? '0' : String(seen),
      visibility: isGone ? 'hidden' : '',
      // Under what comes to its place.
      zIndex: beside ? '' : '1',
    })
  }
  private placesOne(item: Item, laid: Laid, dt: number, comes: number): void {
    const pos = this.pos.get(item.key)
    if (!pos) return
    pos.step(dt)
    const floats = item.way && !calm() ? Math.sin(performance.now() / 520) * 4 : 0
    const y = pos.get('y') + floats - (this.rolls.get(item.key) ? this.scroll.x : 0)
    const [x, s, o] = [pos.get('x'), pos.get('s'), pos.get('o') * comes]
    const seen = laid.at.has(item) || this.carried.has(item.key) ? o : goneBy(o)
    const tall = item.thing ? grows(item.el, pos.get('g')) : 1
    item.el.style.transform = to(x, y, s, s * tall)
    const now = item.thing ? this.was.draws(item.key, item.el, { x: px(x), y: px(y), s, o: seen }, dt) : 1
    item.el.style.opacity = String(seen * now)
    item.el.style.visibility = seen < 0.02 ? 'hidden' : ''
    if (!item.thing) return
    const tab = this.tabs.get(item.key)
    // Put away, it is a card with its name; and it comes to be that on its way, and not before it leaves.
    item.el.style.setProperty('--sheet-r', px(CORNER / s))
    if (tab) {
      tab.style.transform = to(x, y)
      tab.style.opacity = String(seen * awayOf(pos.one('s')))
    }
    // Her light is seen on whatever is by her.
    item.el.style.setProperty('--lit-x', px((this.orb.get('x') - x) / s))
    item.el.style.setProperty('--lit-y', px((this.orb.get('y') - y) / (s * tall)))
  }
  /** The name of each that is put away, over it. */
  readonly tabs = new Map<string, HTMLElement>()

  /** The page takes the colours of the artifact that is open: it sees them there by itself (sees.ts), and goes to them slowly (dye.ts). */
  private tints(dt: number): void {
    this.dye.step(dt)
    const { tint } = this.parts
    const { up, low, much } = this.dye.is
    const isNight = this.presence.light.wants.night > 0
    if (much > 0.004) tint.style.background = `linear-gradient(${css(shown(up, isNight))}, ${css(shown(low, isNight))})`
    tint.style.opacity = String(much * 0.3)
  }
}

/** As it goes it is gone well before it is out. */
const goneBy = (o: number) => Math.max(0, o * 2.2 - 1.2)
/** Higher or lower than what rolls is seen. */
const isPast = (y: number, isRow: boolean, floor = Infinity) => y > floor - 30 || (isRow && y < 4)
/** As round as a card is there, at its corners, however large it is by then. */
const CORNER = 15
/** How near it is to as small as it goes: 0 as it leaves, 1 as it gets there. */
const awayOf = ({ x, t }: Spring) => between(1 - (x - t) / Math.max(0.12, (1 - t) * 0.55))
/** Its paper is as high as that, and what is on it is as it is: it isn’t pressed flat nor drawn out with it. */
function grows(el: HTMLElement, g: number): number {
  const isThere = Math.abs(g - 1) < 0.003
  if (isThere && !el.hasAttribute('data-grows')) return 1
  el.toggleAttribute('data-grows', !isThere)
  for (const child of el.children) {
    if (!(child instanceof HTMLElement)) continue
    child.style.scale = isThere ? '' : `1 ${(1 / g).toFixed(4)}`
    child.style.transformOrigin = isThere ? '' : `0 ${px(-child.offsetTop)}`
  }
  return isThere ? 1 : g
}
