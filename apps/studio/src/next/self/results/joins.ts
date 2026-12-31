// A service of results on the person's own table (port.ts): what it has lies there with the finished sheets, what one does with them goes to it, and what can't go yet is said
// by her name. Nothing calls this in the app until there is a service (docs/plans/results-from-a-service.md).
import { adds, cant, note, opens, removes, thingOf } from '../acts.ts'
import { goalsAre } from '../follow-goals.ts'
import { space } from '../made.ts'
import { follows, now, set } from '../store.ts'
import { Records } from '../things/from-record.ts'
import type { Thing } from '../types.ts'
import { Follower, idOf } from './follower.ts'
import { Refused, type Results } from './port.ts'

const nameOf = (is: unknown): string =>
  typeof is === 'object' && is !== null && 'name' in is && typeof is.name === 'string' ? is.name : 'Something she made'

/** What is said by her name from here. */
const KEY = 'results '

class Joined {
  private readonly records: Records
  private readonly follower: Follower
  /** Those that came from the service: only they go with it. */
  private readonly mine = new Set<string>()
  /** They have something one did that isn't kept yet. */
  private waiting: ReadonlySet<string> = new Set()
  private isAway = false
  /** All there was as one joined isn't news. */
  private isNews = false

  constructor(results: Results, pagesFrom: string) {
    const mends = results.mends?.bind(results)
    this.records = new Records(space, {
      pagesFrom,
      touched: (is) => this.follower.tells(is),
      ...(mends && {
        mends: (thing, version, what) =>
          void mends(thing, version, what).catch((e: unknown) => {
            const why = e instanceof Refused ? e.message : ''
            cant('That couldn’t be asked for', why || 'Try it once more in a moment.')
          }),
      }),
    })
    this.follower = new Follower(results, {
      all: (records, there) => this.hasAll(records, there),
      record: (is) => this.lays(is),
      gone: (id) => this.goes(id),
      goals: goalsAre,
      waiting: (things) => this.waits(things),
      there: (isThere) => this.isThere(isThere),
      refused: (thing, why) =>
        cant(`Your change to “${thingOf(thing)?.name ?? thing}” wasn’t saved`, why || 'It is as it was before.'),
    })
  }
  begins(): () => void {
    const ends = [this.follower.begins(), follows(() => this.wasSeen())]
    const tries = () => this.follower.tries()
    // What isn't kept yet would be lost: the browser asks, in its own words, before the page goes.
    const leaves = (e: BeforeUnloadEvent) => {
      if (this.waiting.size > 0) e.preventDefault()
    }
    window.addEventListener('online', tries)
    window.addEventListener('beforeunload', leaves)
    return () => {
      window.removeEventListener('online', tries)
      window.removeEventListener('beforeunload', leaves)
      for (const end of ends) end()
      this.isAway = false
      this.waits(new Set())
    }
  }
  private hasAll(records: readonly unknown[], there: ReadonlySet<string>): void {
    for (const id of this.mine) if (!there.has(id)) this.goes(id)
    for (const is of records) this.lays(is)
    this.isNews = true
  }
  private lays(is: unknown): void {
    try {
      const { sheet, isNew } = this.records.lays(is)
      this.mine.add(sheet.id)
      if (isNew) this.comes(sheet)
    } catch (e) {
      // The others are there all the same.
      console.error(`${idOf(is) ?? 'A record'} is left out`, e)
      note(`“${nameOf(is)}” can’t be shown here`, 'no')
    }
  }
  /** It comes to the front where nothing is, and otherwise waits by its name. */
  private comes(sheet: Thing): void {
    adds(sheet)
    if (!this.isNews) return
    note(`“${sheet.name}” is ready`)
    if (now().open === null) return opens(sheet.id)
    this.records.of(sheet.id)?.isNews({ says: 'Ready', isReady: true })
  }
  private wasSeen(): void {
    const { open, also } = now()
    for (const id of [open, also]) if (id !== null && this.mine.has(id)) this.records.of(id)?.isNews(null)
  }
  private goes(id: string): void {
    if (!this.mine.delete(id)) return
    this.records.forgets(id)
    removes(id)
  }
  private waits(things: ReadonlySet<string>): void {
    this.waiting = things
    this.says()
  }
  private isThere(isThere: boolean): void {
    this.isAway = !isThere
    this.says()
  }
  /** By her name, for as long as it is so, each from when it began. What waits says as well that nobody answers; that one is offline, the page itself. */
  private says(): void {
    const { works } = now()
    const others = works.filter(({ key }) => !key.startsWith(KEY))
    const step = navigator.onLine ? 'not saved yet, trying again' : 'will be saved once you’re online'
    const all = [...this.waiting].map((id) => ({ of: id, says: thingOf(id)?.name ?? id, step }))
    if (all.length === 0 && this.isAway && navigator.onLine)
      all.push({ of: '', says: 'What we’ve made', step: 'can’t be reached, trying again' })
    if (all.length === 0 && others.length === works.length) return
    const mine = all.map((one) => {
      const key = `${KEY}${one.of}`
      const since = works.find((work) => work.key === key)?.since ?? performance.now()
      return { key, says: one.says, step: one.step, since, isThought: false }
    })
    set({ works: [...others, ...mine] })
  }
}
/** The table is that service's from here on, until what is given back is called. */
export const joinsResults = (results: Results, pagesFrom: string): (() => void) =>
  new Joined(results, pagesFrom).begins()
