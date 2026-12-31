// What moves goes on springs, so whatever interrupts it goes on from where it is and as fast as it was going.
const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

/**
 * How long it is since the last time, in ms: never more than `most`, and never less than nothing. A page that is late gives a frame the time it was
 * meant for, which can be before the last one looked at the clock; and a spring that goes back in time is thrown far away.
 */
export const lapse = (at: number, last: number, most = 50): number => Math.min(most, Math.max(0, at - last))

/** Closer and slower than this, it is there. */
const THERE = 0.002
/** In so many steps each frame: a stiff one is steady at any rate of frames. */
const STEPS = 3

export class Spring {
  x: number
  t: number
  v = 0
  private readonly k: number
  private readonly c: number

  constructor(x: number, k = 170, c = 24) {
    this.x = x
    this.t = x
    this.k = k
    this.c = c
  }
  to(t: number): this {
    this.t = t
    return this
  }
  at(x: number): this {
    this.x = x
    this.t = x
    this.v = 0
    return this
  }
  step(dt: number): void {
    if (calm()) {
      this.at(this.t)
      return
    }
    if (dt <= 0) return
    const h = dt / STEPS
    for (let i = 0; i < STEPS; i += 1) {
      this.v += (this.k * (this.t - this.x) - this.c * this.v) * h
      this.x += this.v * h
    }
    if (Math.abs(this.t - this.x) < THERE && Math.abs(this.v) < THERE) this.at(this.t)
  }
}

/** Several that go together, by name. */
export class Springs<Name extends string> {
  private readonly all: Record<Name, Spring>

  constructor(from: Record<Name, number>, k?: number, c?: number) {
    const all: Partial<Record<Name, Spring>> = {}
    for (const name of namesOf(from)) all[name] = new Spring(from[name], k, c)
    if (!isWhole(all, namesOf(from))) throw new Error('A spring is missing')
    this.all = all
  }
  /** All of them are there, and still. */
  get still(): boolean {
    return namesOf(this.all).every((name) => this.all[name].x === this.all[name].t && this.all[name].v === 0)
  }
  one(name: Name): Spring {
    return this.all[name]
  }
  get(name: Name): number {
    return this.all[name].x
  }
  to(next: Partial<Record<Name, number>>): void {
    for (const name of namesOf(next)) this.all[name].to(next[name] ?? this.all[name].t)
  }
  at(next: Partial<Record<Name, number>>): void {
    for (const name of namesOf(next)) this.all[name].at(next[name] ?? this.all[name].x)
  }
  step(dt: number): void {
    for (const name of namesOf(this.all)) this.all[name].step(dt)
  }
}

/** Its own names: what is given has no others. */
function namesOf<Name extends string>(of: Partial<Record<Name, unknown>>): Name[] {
  const names: Name[] = []
  for (const name in of) names.push(name)
  return names
}
const isWhole = <Name extends string>(
  all: Partial<Record<Name, Spring>>,
  names: readonly Name[],
): all is Record<Name, Spring> => names.every((name) => all[name] !== undefined)
