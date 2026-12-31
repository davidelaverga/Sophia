// Follows a service of results (port.ts): it joins again by itself where it broke off, and what one did goes in its order, once each. While something one did with a thing
// waits, a record of that thing waits too, or it would undo it; and one that is older than what was kept isn't laid at all. Nothing here knows of the page.
import type { GoalEvent, GoalSeen } from '../goals.ts'
import type { Touched } from '../things/record.ts'
import { Refused, type Hears, type Kept, type Results } from './port.ts'

/** What is done with what comes. */
export interface Follows {
  /** All there is now, by their ids: whatever else lay there is gone. The records are those that can be laid as they are. */
  all: (records: readonly unknown[], there: ReadonlySet<string>) => void
  record: (is: unknown) => void
  gone: (id: string) => void
  goals: (goals: readonly GoalSeen[], events: readonly GoalEvent[]) => void
  /** Those things have something one did that isn't kept yet, and it wasn't for want of trying. */
  waiting: (things: ReadonlySet<string>) => void
  /** What was done with it can't be kept, and why. */
  refused: (thing: string, why: string) => void
  /** Whether the service was heard lately. */
  there: (isThere: boolean) => void
}
/** So long it waits before it tries again: soon at first, and never longer than half a minute. */
const [SOON, LATE] = [1000, 30_000]
/** Shorter than this, that it broke off is nothing one has to know. */
const AWAY = 8000
/** And so long without an answer is long, for what one did. */
const SLOW = 3000
export const idOf = (is: unknown): string | null =>
  typeof is === 'object' && is !== null && 'id' in is && typeof is.id === 'string' ? is.id : null

export class Follower {
  private readonly results: Results
  private readonly on: Follows
  private readonly over = new AbortController()
  private readonly queue: { is: Touched; key: string }[] = []
  /** What came of a thing that has something waiting. */
  private readonly held = new Map<string, Kept>()
  /** As each was last, for where what was done with it is refused. */
  private readonly last = new Map<string, Kept>()
  /** The number each has since what one did with it was kept. */
  private readonly since = new Map<string, number>()
  private isSending = false
  /** What is told didn't go at once: that is said until it has. */
  private isHeldUp = false
  private pause = SOON
  /** The same for what is told, which can fail by itself. */
  private pauseToTell = SOON
  private wakes: () => void = () => undefined
  private away: ReturnType<typeof setTimeout> | undefined

  constructor(results: Results, on: Follows) {
    this.results = results
    this.on = on
  }
  begins(): () => void {
    this.isAway()
    void this.goesOn()
    return () => {
      this.over.abort()
      clearTimeout(this.later)
      clearTimeout(this.away)
      this.wakes()
    }
  }
  /** Perhaps it answers again: it is tried now, and not only when its time has come. */
  tries(): void {
    this.pause = SOON
    this.pauseToTell = SOON
    this.wakes()
    void this.sends()
  }
  private async goesOn(): Promise<void> {
    while (!this.isOver()) {
      await this.results.follows(this.hears, this.over.signal).catch(() => undefined)
      if (this.isOver()) return
      this.isAway()
      await this.rests()
    }
  }
  private isOver(): boolean {
    return this.over.signal.aborted
  }
  /** It isn't heard; that is said only where it isn't back soon. */
  private isAway(): void {
    this.away ??= setTimeout(() => this.on.there(false), AWAY)
  }
  private isBack(): void {
    clearTimeout(this.away)
    this.away = undefined
    this.pause = SOON
    this.on.there(true)
  }
  private rests(): Promise<void> {
    return new Promise((done) => {
      const late = setTimeout(done, this.pause)
      this.pause = Math.min(this.pause * 2, LATE)
      this.wakes = () => {
        clearTimeout(late)
        done()
      }
    })
  }

  /* ── What comes ── */
  private readonly hears: Hears = {
    all: (records) => {
      this.isBack()
      const there = new Set(records.flatMap(({ record }) => idOf(record) ?? []))
      // What was done with one that isn't there any more has nowhere to go.
      for (const id of new Set(this.queue.map(({ is }) => is.thing))) if (!there.has(id)) this.drops(id)
      this.last.clear()
      this.held.clear()
      const lays = records.filter((is) => this.canLay(is))
      this.on.all(
        lays.map(({ record }) => record),
        there,
      )
      this.says()
      void this.sends()
    },
    record: (is) => {
      if (this.canLay(is)) this.on.record(is.record)
    },
    gone: (id) => {
      this.last.delete(id)
      this.held.delete(id)
      this.since.delete(id)
      this.drops(id)
      this.on.gone(id)
      this.says()
    },
    goals: (goals, events) => this.on.goals(goals, events),
  }

  /** Whether it can be laid as it is: not where it is older than what one did, nor while something one did waits. */
  private canLay(is: Kept): boolean {
    const id = idOf(is.record) ?? ''
    if (is.sequence < (this.since.get(id) ?? -Infinity)) return false
    this.last.set(id, is)
    if (!this.isWaited(id)) return true
    this.held.set(id, is)
    return false
  }

  /* ── What is told ── */
  tells(is: Touched): void {
    this.queue.push({ is, key: crypto.randomUUID() })
    if (this.isHeldUp) this.says()
    void this.sends()
  }
  private isWaited(id: string): boolean {
    return this.queue.some(({ is }) => is.thing === id)
  }
  private drops(thing: string): void {
    const others = this.queue.filter(({ is }) => is.thing !== thing)
    this.queue.splice(0, this.queue.length, ...others)
  }
  /** One after another: what was done later stands on what was done before. */
  private async sends(): Promise<void> {
    if (this.isSending) return
    this.isSending = true
    let goesOn = true
    while (goesOn && !this.isOver()) {
      const [first] = this.queue
      goesOn = first !== undefined && (await this.sendsOne(first))
    }
    this.isSending = false
  }
  /** Whether the next one can go: false where it has to be tried again. */
  private async sendsOne(one: { is: Touched; key: string }): Promise<boolean> {
    const { thing } = one.is
    const slow = setTimeout(() => this.heldUp(), SLOW)
    try {
      const sequence = await this.results.tells(one.is, one.key)
      this.isKept(one, sequence)
    } catch (e) {
      if (this.isOver()) return false
      if (!(e instanceof Refused)) {
        this.heldUp()
        this.triesLater()
        return false
      }
      this.isRefused(thing, e.message)
    } finally {
      clearTimeout(slow)
    }
    this.isHeldUp = false
    this.pauseToTell = SOON
    this.says()
    this.laysHeld(thing)
    return true
  }
  private heldUp(): void {
    this.isHeldUp = true
    if (!this.isOver()) this.says()
  }
  private isKept(one: { is: Touched; key: string }, sequence: number): void {
    const { thing } = one.is
    // It was thrown away meanwhile, and what was done with it went too.
    if (this.queue[0] !== one) return
    this.queue.shift()
    this.since.set(thing, sequence)
    if ((this.held.get(thing)?.sequence ?? sequence) < sequence) this.held.delete(thing)
  }
  /** It is as it was last, and what was done with it after that goes too, for it stood on this. */
  private isRefused(thing: string, why: string): void {
    this.drops(thing)
    const last = this.last.get(thing)
    if (!last) return
    this.held.set(thing, last)
    this.on.refused(thing, why)
  }
  private laysHeld(thing: string): void {
    const is = this.held.get(thing)
    if (this.isWaited(thing) || !is) return
    this.held.delete(thing)
    this.on.record(is.record)
  }
  private later: ReturnType<typeof setTimeout> | undefined
  private triesLater(): void {
    clearTimeout(this.later)
    this.later = setTimeout(() => {
      if (!this.isOver()) void this.sends()
    }, this.pauseToTell)
    this.pauseToTell = Math.min(this.pauseToTell * 2, LATE)
  }
  private says(): void {
    this.on.waiting(new Set(this.isHeldUp ? this.queue.map(({ is }) => is.thing) : []))
  }
}
