// How the page goes from one colour to another, as artifacts are opened, changed and put away (stage.ts). It is slow on purpose: it is what is round
// what one looks at, and never what one looks at. It waits until one of them stays; it takes no blow, for what blinks is seen by its
// mean; it goes from colour to colour without going through white; and it only goes away once nothing is there. Pure: it is told the time.
import { apart, type Hue, type Hues, type Seen } from './hues.ts'

/** So long one is open before the page goes to it: of those one only goes by it takes nothing. Seconds. */
const STAYS = 0.42
/** And so long it waits for one that can’t be seen yet: a picture that is still on its way. */
const UNSEEN = 2.5
/** An artifact is seen by what it was for about so long: what blinks in it doesn't blink in the page. */
const MEAN = 0.7
/** How soon the page goes there, and how soon it lets go. */
const GOES = 3.1
const LEAVES = 2.4
const KEYS = ['upA', 'upB', 'lowA', 'lowB'] as const
type Four = Record<(typeof KEYS)[number], number>
const four = ({ up, low }: Pick<Hues, 'up' | 'low'>): Four => ({ upA: up.a, upB: up.b, lowA: low.a, lowB: low.b })
const huesOf = ({ upA, upB, lowA, lowB }: Four): { up: Hue; low: Hue } => ({
  up: { a: upA, b: upB },
  low: { a: lowA, b: lowB },
})

/** Goes there with no blow at the start and none at the end, from wherever it is and however fast. */
class Slow {
  x = 0
  private v = 0
  step(to: number, k: number, dt: number): void {
    // Exact for any `dt`, so a slow frame doesn't throw it.
    const [d, e] = [this.x - to, Math.exp(-k * dt)]
    const c = this.v + k * d
    this.x = to + (d + c * dt) * e
    this.v = (this.v - k * c * dt) * e
  }
  at(x: number): void {
    this.x = x
    this.v = 0
  }
}

export class Dye {
  /** Whose colours are seen, and since when they are; the page is at those of the last one that stayed. */
  private of: string | null = null
  private since = -Infinity
  private seenAt = -Infinity
  /** The mean of what was seen of it, and how much. */
  private mean: (Four & { much: number }) | null = null
  /** Where the page goes. */
  private to: Four | null = null
  private much = 0
  private readonly now = { upA: new Slow(), upB: new Slow(), lowA: new Slow(), lowB: new Slow() }
  private readonly strength = new Slow()

  /** It was looked at. `of`: which artifact, or null where none is open; what couldn't be seen says nothing. */
  sees(of: string | null, seen: Seen, now: number): void {
    if (of !== this.of) {
      this.of = of
      this.since = now
      this.mean = null
    }
    if (of !== null && seen === 'unseen') {
      // It keeps its own; but the colours of the one before aren’t its.
      if (!this.mean && now - this.since > UNSEEN) this.much = 0
      return
    }
    this.means(seen === 'unseen' ? null : seen, now)
    if (now - this.since < STAYS) return
    this.much = this.mean?.much ?? 0
    // With no colour it is let go as it was: it only gets fainter.
    if (this.mean && this.mean.much > 0.05) this.to = this.mean
  }
  /** What was seen just now counts, and what was before it too. */
  private means(hues: Hues | null, now: number): void {
    const k = this.mean ? 1 - Math.exp(-Math.max(0, now - this.seenAt) / MEAN) : 1
    this.seenAt = now
    if (!hues) {
      if (this.mean) this.mean = { ...this.mean, much: this.mean.much * (1 - k) }
      return
    }
    const was = this.mean
    const is = four(hues)
    const near = (a: number, b: number) => a + (b - a) * k
    this.mean = was
      ? {
          upA: near(was.upA, is.upA),
          upB: near(was.upB, is.upB),
          lowA: near(was.lowA, is.lowA),
          lowB: near(was.lowB, is.lowB),
          much: near(was.much, hues.much),
        }
      : { ...is, much: hues.much }
  }

  step(dt: number): void {
    const { to } = this
    // From nothing it has its colour at once, and only comes: there is none it would come from.
    const isNone = this.strength.x < 0.004
    for (const key of to ? KEYS : []) {
      const goes = to?.[key] ?? 0
      if (isNone) this.now[key].at(goes)
      else this.now[key].step(goes, GOES, dt)
    }
    this.strength.step(this.much, this.much > this.strength.x ? GOES : LEAVES, dt)
  }
  /** What the page has now; how much of it, 0…1. */
  get is(): Hues {
    const { upA, upB, lowA, lowB } = this.now
    return {
      ...huesOf({ upA: upA.x, upB: upB.x, lowA: lowA.x, lowB: lowB.x }),
      much: Math.max(0, Math.min(1, this.strength.x)),
    }
  }
  /** It had two colours: a little of the second is enough for it to be there still. */
  get hasTwo(): boolean {
    const { mean } = this
    if (!mean) return false
    const { up, low } = huesOf(mean)
    return apart(up, low) > 0.03
  }
}
