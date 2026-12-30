// What a service keeps of what Sophia made is laid on the table with the finished sheets (docs/plans/real-results.md), and what is done with it, by hand or by her,
// is told in one way. The service has the last word: the same id is the same thing, and is then as its record says.
import type { Space, Version, Who } from '../types.ts'
import type { Mends } from './check.ts'
import type { ByWhom, PageControl, PageModel, Tells } from './in-page.ts'
import { Options } from './options.ts'
import { recordOf, type Did, type OptionsRecord, type ThingRecord, type Touched, type WorksRecord } from './record.ts'
import type { VersionIs } from './record.ts'
import { WorksPage, type WorksPageIs } from './works-page.ts'

export interface Hands {
  /** The one origin whose pages are run; no page of another is. */
  pagesFrom: string
  touched: (is: Touched) => void
  /** What wasn’t tried is tried once more, or what isn’t right put right; left out where nobody does that. */
  mends?: (thing: string, version: number, what: Mends) => void
}
type Laid = Options | WorksPage
/** As a file may be called on any computer. */
const fileOf = (name: string): string =>
  name
    .replaceAll(/[\\/:*?"<>|]+/gu, ' ')
    .replaceAll(/\s+/gu, ' ')
    .trim() || 'From Sophia'
const as = <Was, Is>(all: readonly VersionIs<Was>[], of: (one: VersionIs<Was>) => Is): Version<Is>[] =>
  all.map((one) => ({ by: one.by, what: one.what, is: of(one), when: new Date(one.at) }))
const last = <Is>(all: readonly VersionIs<Is>[]): VersionIs<Is> => {
  const one = all.at(-1)
  if (!one) throw new Error('A record has at least one version')
  return one
}
const pageOf = ({ is, check }: WorksRecord['versions'][number]): WorksPageIs => ({ ...is, check })
const who = (by: ByWhom): Who => (by === 'hand' ? 'you' : 'sophia')
const isSet = (is: unknown): is is string | number => typeof is === 'string' || typeof is === 'number'
/** What it is set to otherwise than before. */
function setOf({ controls }: PageModel, was: PageModel): Did[] {
  const before = new Map(was.controls.map((one: PageControl) => [one.name, one.now]))
  return controls.flatMap(({ name, kind, now }): Did[] => {
    const then = before.get(name)
    if (kind === 'do' || !isSet(now) || now === then) return []
    return [{ is: 'set', control: name, value: now, was: isSet(then) ? then : null }]
  })
}

export class Records {
  private readonly space: Space
  private readonly hands: Hands
  private readonly laid = new Map<string, Laid>()
  private readonly seq = new Map<string, number>()

  constructor(space: Space, hands: Hands) {
    this.space = space
    this.hands = hands
  }
  /** Laid on the table, or as it is now where it lies there already. Throws, and says what is wrong, where it is no such record. */
  lays(is: unknown): { sheet: Laid; isNew: boolean } {
    const record = recordOf(is)
    this.onlyOurs(record)
    const was = this.laid.get(record.id)
    const sheet = was ?? this.makes(record)
    if (record.kind === 'options' && sheet instanceof Options) sheet.hasVersions(as(record.versions, (one) => one.is))
    else if (record.kind === 'works' && sheet instanceof WorksPage) sheet.hasVersions(as(record.versions, pageOf))
    else throw new Error(`“${record.id}” is another kind of thing already`)
    sheet.name = record.name
    sheet.el.setAttribute('aria-label', record.name)
    sheet.stays(record.rests)
    this.laid.set(record.id, sheet)
    return { sheet, isNew: !was }
  }
  of(id: string): Laid | undefined {
    return this.laid.get(id)
  }
  private onlyOurs({ kind, versions }: ThingRecord): void {
    if (kind !== 'works') return
    const { pagesFrom } = this.hands
    const at = versions.findIndex((one) => new URL(one.is.page.url).origin !== pagesFrom)
    if (at >= 0) throw new Error(`versions[${String(at)}].is.page.url: a page of ${pagesFrom}, and of no other origin`)
  }

  /* ── Each kind ── */
  private makes(record: ThingRecord): Laid {
    const sheet = record.kind === 'options' ? this.options(record) : this.works(record)
    sheet.wentBack = (to) => this.tells(record.id, 'you', { is: 'back', to }, null)
    return sheet
  }
  private options({ id, name, versions }: OptionsRecord): Options {
    const sheet: Options = new Options(this.space, {
      id,
      name,
      file: `${fileOf(name)}.txt`,
      made: new Date(versions[0]?.at ?? Date.now()),
      is: last(versions).is,
      takes: (option) => {
        // An earlier version is only looked at.
        if (sheet.at !== sheet.versions.length - 1) return
        sheet.takes(option)
        this.tells(id, 'you', { is: 'choose', option }, { taken: option })
      },
      how: ({ taken }) => (taken === null ? 'Press the one you want.' : 'Press another one to change it.'),
    })
    sheet.comes()
    return sheet
  }
  private works({ id, name, versions }: WorksRecord): WorksPage {
    const tells: Tells = {
      stands: (is, was, by) => {
        // The first time it only says how it is.
        for (const did of was ? setOf(is, was) : []) this.tells(id, who(by), did, is.state)
      },
      pressed: (control, by) => this.tells(id, who(by), { is: 'press', control }, sheet.page.model?.state ?? null),
    }
    const { mends } = this.hands
    const sheet: WorksPage = new WorksPage(this.space, {
      id,
      name,
      file: `${fileOf(name)}.html`,
      made: new Date(versions[0]?.at ?? Date.now()),
      is: pageOf(last(versions)),
      tells,
      ...(mends && { mends: (what: Mends) => mends(id, sheet.at, what) }),
    })
    return sheet
  }
  private tells(thing: string, by: Who, did: Did, state: unknown): void {
    const seq = (this.seq.get(thing) ?? 0) + 1
    this.seq.set(thing, seq)
    const version = Math.max(0, this.laid.get(thing)?.at ?? 0)
    this.hands.touched({ thing, version, seq, by, at: new Date().toISOString(), did, state })
  }
}
