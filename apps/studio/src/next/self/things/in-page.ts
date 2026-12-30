// A page she built, as it runs in a frame of its own (docs/plans/real-results.md): it says how it can be used and how it stands, and does what is asked of it, one
// step after another, as a hand would. It is the board's own protocol (prototypes/board/kit.mjs). Only what comes from its own frame is heard, and nothing else of it is.
import type { Point } from '../types.ts'

/** Something it can be used by, and what it is set to. */
export interface PageControl {
  name: string
  kind: 'value' | 'choice' | 'do'
  min?: number | null
  max?: number | null
  unit?: string
  options?: readonly string[]
  does?: string
  now?: unknown
}
export interface PageModel {
  controls: readonly PageControl[]
  state: unknown
  round?: { stage: string; question: string; answers: readonly string[] } | null
}
export interface PageStep {
  name: string
  value?: string
}
export type PageUsed = readonly {
  ok: boolean
  name?: string
  why?: string | null
  state?: unknown
  controls?: readonly PageControl[]
}[]
/** The box it runs in. */
export interface Runs {
  box: HTMLElement
  post: (message: object) => void
  is: (from: MessageEventSource | null) => boolean
}
/** What it tells: how it can be used and how it stands, what came of what was asked of it, and where on it she presses. */
interface Said {
  studio?: number
  used?: number
  done?: PageUsed
  model?: PageModel
  /** A button of it was pressed by hand: said by those pages that do. */
  pressed?: string
  light?: Point | null
}
/** From one thing she presses to the next she stays on it, and goes back to her place only once there is no other. */
const STAYS = 2800
/** So long after it has changed a page says so. */
const RESTS = 600
/** So long one thing that is asked of it may take. */
const EACH = 24_000
/** So long it may take until it is there. */
const COMES = 10_000
const LOOKS = 100

/** By whose hand it stands as it does: a person’s; hers, while she is at it; or it is what came of what she did there. */
export type ByWhom = 'hand' | 'hers' | 'came'
/** What is told of it: how it stands and stood, and what was pressed. */
export interface Tells {
  stands: (is: PageModel, was: PageModel | null, by: ByWhom) => void
  pressed?: (control: string, by: ByWhom) => void
}

/** All that run now: one ear for every page. One that is taken off the page may come back; what nobody has any more isn’t kept. */
const running = new Set<WeakRef<InPage>>()
let hearsAll = (): void => {
  hearsAll = () => undefined
  window.addEventListener('message', (e: MessageEvent<Said | null>) => {
    if (e.data?.studio !== 1) return
    for (const ref of running) {
      const one = ref.deref()
      if (!one) running.delete(ref)
      else if (one.runs?.is(e.source)) one.hears(e.data)
    }
  })
}

export class InPage {
  runs: Runs | null = null
  /** As it said last; null until it has. */
  model: PageModel | null = null
  /** Where she presses something on it, in parts of its width and height. */
  light: Point | null = null
  /** She is at it, or was a moment ago: a page says how it stands only once it has come to rest. */
  private get by(): ByWhom {
    return this.used.size > 0 || performance.now() < this.hersUntil ? 'hers' : 'hand'
  }
  private hersUntil = 0
  private readonly tells: Tells
  private readonly used = new Map<number, (all: PageUsed) => void>()
  private uses = 0
  private leaves: ReturnType<typeof setTimeout> | undefined

  constructor(tells: Tells) {
    this.tells = tells
  }
  /** Another page comes into its frame: nothing is known of it until it has said so. */
  begins(runs: Runs): void {
    hearsAll()
    if (!this.runs) running.add(new WeakRef(this))
    this.runs = runs
    this.model = null
    this.loads = 0
  }
  private loads = 0
  /** Its page has come; where it was there before it begins anew, as when one comes back to it, and that is nobody’s doing. */
  comes(): void {
    this.loads += 1
    if (this.loads > 1) this.model = null
  }
  hears({ used, done = [], model, pressed, light }: Said): void {
    if (light !== undefined) this.pressesAt(light)
    if (pressed !== undefined) this.tells.pressed?.(pressed, this.by)
    if (used !== undefined) this.isDone(used, done)
    else if (model) this.stands(model, this.by)
  }
  private isDone(used: number, done: PageUsed): void {
    const last = done.at(-1)
    if (last?.controls) this.stands({ ...this.model, controls: last.controls, state: last.state }, 'came')
    this.hersUntil = performance.now() + RESTS
    const over = this.used.get(used)
    this.used.delete(used)
    over?.(done)
  }
  private stands(is: PageModel, by: ByWhom): void {
    const was = this.model
    this.model = is
    this.tells.stands(is, was, by)
  }
  private pressesAt(is: Point | null): void {
    clearTimeout(this.leaves)
    if (is) this.light = is
    else this.leaves = setTimeout(() => (this.light = null), STAYS)
  }
  private asks(what: 'use' | 'round', is: object, most: number): Promise<PageUsed> {
    this.uses += 1
    const id = this.uses
    return new Promise((done, fail) => {
      const late = setTimeout(() => {
        this.used.delete(id)
        fail(new Error('it does not answer'))
      }, most)
      this.used.set(id, (all) => {
        clearTimeout(late)
        done(all)
      })
      this.runs?.post({ [what]: { id, ...is } })
    })
  }
  /** Until its page is there and has said how it can be used. */
  private async ready(): Promise<void> {
    for (let ms = 0; ms < COMES && !this.model; ms += LOOKS) await new Promise((r) => setTimeout(r, LOOKS))
    if (!this.model) throw new Error('it did not come to the front')
  }
  async operates(steps: readonly PageStep[]): Promise<PageUsed> {
    await this.ready()
    return this.asks('use', { steps }, EACH * steps.length)
  }
  async round(what: object): Promise<PageUsed[number]> {
    await this.ready()
    const all = await this.asks('round', what, EACH)
    return all.at(-1) ?? { ok: false, why: 'its page does not answer' }
  }
}
