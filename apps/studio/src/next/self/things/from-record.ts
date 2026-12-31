// What a service keeps of what Sophia made is laid on the table with the finished sheets (docs/plans/real-results.md), and what is done with it, by hand or by her,
// is told in one way. The service has the last word: the same id is the same thing, and is then as its record says.
import type { Space, Thing, Version, Who } from '../types.ts'
import type { Mends } from './check.ts'
import { Deck } from './deck.ts'
import type { ByWhom, PageControl, PageModel, Tells } from './in-page.ts'
import { Learning } from './learning.ts'
import { Options } from './options.ts'
import { readsReport } from './read-report.ts'
import { Ready, type ReadyIs } from './ready.ts'
import {
  recordOf,
  type DeckRecord,
  type Did,
  type ExplainsRecord,
  type LearningRecord,
  type OptionsRecord,
  type PackageIs,
  type ReadyRecord,
  type RefIs,
  type ReportRecord,
  type ThingRecord,
  type Touched,
  type VersionIs,
  type WaysRecord,
  type WorksRecord,
} from './record.ts'
import { Report } from './report.ts'
import type { About } from './thing.ts'
import { Ways } from './ways.ts'
import { WorksPage, type WorksPageIs } from './works-page.ts'

export interface Hands {
  /** The one origin whose pages are run; no page of another is. */
  pagesFrom: string
  touched: (is: Touched) => void
  /** What wasn’t tried is tried once more, or what isn’t right put right; left out where nobody does that. */
  mends?: (thing: string, version: number, what: Mends) => void
}
type Sheets = Options | WorksPage | Report | Ready | Deck | Learning | Ways
/** What lies there, and how it goes on by another record of it; false where that is of another kind. */
interface Lying {
  sheet: Sheets
  /** Exactly which one each of its versions is. */
  refs: readonly (RefIs | null)[]
  follows: (record: ThingRecord) => boolean
}
type New = Omit<Lying, 'refs'>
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
type Paged = WorksRecord | ExplainsRecord
function pageOf({ is, check }: Paged['versions'][number]): WorksPageIs {
  const { page, shot } = is
  return { page, shot, check, ...('parts' in is && { subject: { parts: is.parts, part: is.part, from: is.from } }) }
}
const packageOf = ({ title, goal, pictures, lists, folder }: PackageIs): ReadyIs => ({
  title,
  goal,
  sheetsAre: null,
  sheets: pictures.map(({ id, name, says, url }) => ({ id, name, size: says ?? '', picture: url })),
  lists,
  folder,
  brief: '',
})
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
  private readonly laid = new Map<string, Lying>()
  private readonly seq = new Map<string, number>()

  constructor(space: Space, hands: Hands) {
    this.space = space
    this.hands = hands
  }
  /** Laid on the table, or as it is now where it lies there already. Throws, and says what is wrong, where it is no such record. */
  lays(is: unknown): { sheet: Thing; isNew: boolean } {
    const record = recordOf(is)
    this.onlyOurs(record)
    const was = this.laid.get(record.id)
    const { sheet, follows } = was ?? this.makes(record)
    const refs = record.versions.map((one) => one.ref)
    if (!follows(record)) throw new Error(`“${record.id}” is another kind of thing already`)
    sheet.name = record.name
    sheet.el.setAttribute('aria-label', record.name)
    // A page that works says it by itself, with what else is under it.
    if (!(sheet instanceof WorksPage)) this.checks(sheet, record)
    sheet.stays(record.rests)
    this.laid.set(record.id, { sheet, follows, refs })
    return { sheet, isNew: !was }
  }
  private checks(sheet: Exclude<Sheets, WorksPage>, { id, versions }: ThingRecord): void {
    const { mends } = this.hands
    sheet.isChecked(
      versions.map((one) => one.check),
      mends ? (what) => mends(id, sheet.at, what) : null,
    )
  }
  of(id: string): Sheets | undefined {
    return this.laid.get(id)?.sheet
  }
  /** It was thrown away: the same id would be another thing. */
  forgets(id: string): void {
    this.laid.delete(id)
    this.seq.delete(id)
  }
  private onlyOurs(record: ThingRecord): void {
    if (record.kind !== 'works' && record.kind !== 'explains') return
    const { pagesFrom } = this.hands
    const urls = record.versions.map((one) => one.is.page.url)
    const at = urls.findIndex((url) => new URL(url).origin !== pagesFrom)
    if (at >= 0) throw new Error(`versions[${String(at)}].is.page.url: a page of ${pagesFrom}, and of no other origin`)
  }

  /* ── Each kind ── */
  private makes(record: ThingRecord): New {
    const lying = this.lying(record)
    lying.sheet.wentBack = (to) => this.tells(record.id, 'you', { is: 'back', to }, null)
    return lying
  }
  private lying(record: ThingRecord): New {
    if (record.kind === 'options') return this.options(record)
    if (record.kind === 'report') return this.report(record)
    if (record.kind === 'ready') return this.ready(record)
    if (record.kind === 'deck') return this.deck(record)
    if (record.kind === 'ways') return this.ways(record)
    return record.kind === 'learning' ? this.learning(record) : this.page(record)
  }
  private about({ id, name, versions }: ThingRecord, kind: 'txt' | 'html'): About {
    return { id, name, file: `${fileOf(name)}.${kind}`, made: new Date(versions[0]?.at ?? Date.now()) }
  }
  private options(record: OptionsRecord): New {
    const { id } = record
    const sheet: Options = new Options(this.space, {
      ...this.about(record, 'txt'),
      is: last(record.versions).is,
      takes: (option) => {
        // An earlier version is only looked at.
        if (sheet.at !== sheet.versions.length - 1) return
        sheet.takes(option)
        this.tells(id, 'you', { is: 'choose', option }, { taken: option })
      },
      how: ({ taken, options }) => {
        if (options.length === 1) return taken === null ? 'Press it to take it.' : null
        return taken === null ? 'Press the one you want.' : 'Press another one to change it.'
      },
    })
    sheet.comes()
    return {
      sheet,
      follows: (is) => {
        if (is.kind === 'options') sheet.hasVersions(as(is.versions, (one) => one.is))
        return is.kind === 'options'
      },
    }
  }
  private report(record: ReportRecord): New {
    const sheet = new Report(this.space, { ...this.about(record, 'txt'), is: readsReport(last(record.versions).is) })
    sheet.ready(null)
    return {
      sheet,
      follows: (is) => {
        if (is.kind === 'report') sheet.hasVersions(as(is.versions, (one) => readsReport(one.is)))
        return is.kind === 'report'
      },
    }
  }
  private ready(record: ReadyRecord): New {
    const sheet = new Ready(this.space, { ...this.about(record, 'txt'), is: packageOf(last(record.versions).is) })
    sheet.allThere()
    return {
      sheet,
      follows: (is) => {
        if (is.kind === 'ready') sheet.hasVersions(as(is.versions, (one) => packageOf(one.is)))
        return is.kind === 'ready'
      },
    }
  }
  private deck(record: DeckRecord): New {
    const { id } = record
    const sheet = new Deck(this.space, {
      ...this.about(record, 'txt'),
      is: last(record.versions).is,
      onSlide: (part) => this.tells(id, 'you', { is: 'part', part }, null),
    })
    return {
      sheet,
      follows: (is) => {
        if (is.kind === 'deck') sheet.hasVersions(as(is.versions, (one) => one.is))
        return is.kind === 'deck'
      },
    }
  }
  private ways(record: WaysRecord): New {
    const { id } = record
    const sheet: Ways = new Ways(this.space, {
      ...this.about(record, 'txt'),
      is: last(record.versions).is,
      takes: (option) => {
        // An earlier version is only looked at.
        if (sheet.at !== sheet.versions.length - 1) return
        sheet.takes(option)
        this.tells(id, 'you', { is: 'choose', option }, { taken: option })
      },
    })
    return {
      sheet,
      follows: (is) => {
        if (is.kind === 'ways') sheet.hasVersions(as(is.versions, (one) => one.is))
        return is.kind === 'ways'
      },
    }
  }
  private learning(record: LearningRecord): New {
    const { id } = record
    const sheet: Learning = new Learning(this.space, {
      ...this.about(record, 'txt'),
      is: last(record.versions).is,
      onStep: (part, value, was) => this.tells(id, 'you', { is: 'set', control: part, value, was }, sheet.state),
      onVisual: (part) => this.tells(id, 'you', { is: 'part', part }, sheet.state),
    })
    return {
      sheet,
      follows: (is) => {
        if (is.kind === 'learning') sheet.hasVersions(as(is.versions, (one) => one.is))
        return is.kind === 'learning'
      },
    }
  }
  /** What works, and what explains: a page of its own, in its frame. */
  private page(record: Paged): New {
    const { id, kind } = record
    const tells: Tells = {
      stands: (is, was, by) => {
        // The first time it only says how it is.
        for (const did of was ? setOf(is, was) : []) this.tells(id, who(by), did, is.state)
      },
      pressed: (control, by) => this.tells(id, who(by), { is: 'press', control }, sheet.page.model?.state ?? null),
    }
    const { mends } = this.hands
    const sheet: WorksPage = new WorksPage(this.space, {
      ...this.about(record, 'html'),
      is: pageOf(last<Paged['versions'][number]['is']>(record.versions)),
      tells,
      onPart: (part) => this.tells(id, 'you', { is: 'part', part }, null),
      ...(mends && { mends: (what: Mends) => mends(id, sheet.at, what) }),
    })
    return {
      sheet,
      follows: (is) => {
        if ((is.kind !== 'works' && is.kind !== 'explains') || is.kind !== kind) return false
        sheet.hasVersions(as<Paged['versions'][number]['is'], WorksPageIs>(is.versions, pageOf))
        return true
      },
    }
  }
  private tells(thing: string, by: Who, did: Did, state: unknown): void {
    const seq = (this.seq.get(thing) ?? 0) + 1
    this.seq.set(thing, seq)
    const lying = this.laid.get(thing)
    const version = Math.max(0, lying?.sheet.at ?? 0)
    const ref = lying?.refs[version] ?? null
    this.hands.touched({ thing, version, ref, seq, by, at: new Date().toISOString(), did, state })
  }
}
