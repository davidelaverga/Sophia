// What a service keeps, on the table (`fx=map,self=records`, docs/plans/real-results.md): each file of fixtures/records is a record as next/self/things/record.ts has
// it, and is laid out by the page's own code. What lies in fixtures/records/real stays on this computer: put one there and it is on the table. `PAGES` in a file is
// where its pages and pictures are served from. `window.records` lays another one, and has all that was told of what was done with them.
import { adds, note, opens } from '../src/next/self/acts.ts'
import { goalsAre } from '../src/next/self/follow-goals.ts'
import { space } from '../src/next/self/made.ts'
import { Records } from '../src/next/self/things/from-record.ts'
import type { Touched } from '../src/next/self/things/record.ts'
import { WorksPage } from '../src/next/self/things/works-page.ts'

const FILES = import.meta.glob<string>('./records/**/*.json', { query: '?raw', import: 'default', eager: true })
const pagesFrom = import.meta.env.VITE_SOPHIA_PREVIEW_ORIGIN ?? window.location.origin

const read = (text: string): unknown => JSON.parse(text.replaceAll('PAGES', `${pagesFrom}/v1/records`))

class OnTable {
  /** All that was done with them, as a service would be told. */
  readonly touched: Touched[] = []
  readonly mended: unknown[] = []
  private readonly records = new Records(space, {
    pagesFrom,
    touched: (is) => this.touched.push(is),
    mends: (thing, version, what) => this.mended.push({ thing, version, what }),
  })
  readonly lays = (record: unknown): void => {
    const { sheet, isNew } = this.records.lays(record)
    if (!isNew) return
    adds(sheet)
    opens(sheet.id)
  }
  readonly opens = opens
  /** What she is at, by what a service would keep of it (next/self/goals.ts). */
  readonly goals = goalsAre
  /** One of the samples as its file has it, for another version to be made of it. */
  readonly sample = (name: string): unknown => read(FILES[`./records/${name}.json`] ?? 'null')
  /** How that page says it stands, and where she presses something on it. */
  readonly model = (id: string) => this.pageOf(id)?.page.model ?? null
  readonly herAt = (id: string) => this.pageOf(id)?.herAt ?? null
  private pageOf(id: string): WorksPage | null {
    const sheet = this.records.of(id)
    return sheet instanceof WorksPage ? sheet : null
  }
  readonly uses = async (id: string, steps: readonly { name: string; value?: string }[]): Promise<unknown> => {
    return this.pageOf(id)?.operates(steps) ?? null
  }
}
export function startRecords(): void {
  const is = new OnTable()
  Object.assign(window, { records: is })
  for (const [file, text] of Object.entries(FILES)) {
    try {
      is.lays(read(text))
    } catch (e) {
      note(`${file.replace('./records/', '')} isn’t on the table`, 'no')
      console.error(file, e)
    }
  }
}
