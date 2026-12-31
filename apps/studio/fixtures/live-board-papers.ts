// What the board wrote, on the finished sheets (live-board-card.ts, docs/plans/real-results.md): a report by its answer, what another one can go on from by its pictures and
// what has to be done, and all there is of what is explained in one line under it. The board's own drawing of them is not used.
import { Parts } from '../src/next/self/things/parts.ts'
import { readsReport, type ReportIs } from '../src/next/self/things/read-report.ts'
import { readyIn, readySays, type ReadyIs } from '../src/next/self/things/ready.ts'
import { reportIn, reportSays } from '../src/next/self/things/report.ts'
import { make } from '../src/next/self/things/thing.ts'
import { filesOf, FOLDER, listsOf } from './live-board-pack.ts'
import type { PackIs, Piece } from './live-board-types.ts'

const reportOf = ({ title, words, text = '', read = [] }: Piece): ReportIs => {
  const sources = read.flatMap(({ title: name, url }) => (url ? [{ id: null, name, url, at: null }] : []))
  return readsReport({ asked: title || words, text, sources, file: null })
}

/* ── What another one can go on from ── */
const jpeg = (picture: string): string => `data:image/jpeg;base64,${picture}`
const NONE: PackIs = { title: '', name: '' }
/** How each state of the version it was made from looked, as it was tried. */
function statesOf({ pack, belongs }: Piece, all: readonly Piece[]): ReadyIs['sheets'] {
  const version = all.find(({ id }) => id === belongs)?.versions[(pack?.version ?? 0) - 1]
  return (version?.states ?? []).map(({ id, name, shot }) => ({ id, name, size: '', picture: jpeg(shot) }))
}
function packageOf(p: Piece, all: readonly Piece[]): ReadyIs {
  const is = p.pack ?? NONE
  return {
    title: is.title || p.title,
    goal: is.goal ?? null,
    sheetsAre: null,
    sheets: statesOf(p, all),
    lists: listsOf(is),
    folder: {
      name: FOLDER,
      files: filesOf(is.files ?? []),
      url: is.name === '' ? null : `/board/packages/${is.name}.zip`,
    },
    brief: '',
  }
}

const on = (kind: 'self-report' | 'self-ready', within: HTMLElement): HTMLElement =>
  make('div', { class: `paper ${kind}`, 'data-made': true }, within)
/** As it is read, and as it is copied. */
export function paperOf(p: Piece, all: readonly Piece[]): { el: HTMLElement; says: string } {
  if (p.kind === 'report') {
    const is = reportOf(p)
    return { el: on('self-report', reportIn(is)), says: reportSays(is) }
  }
  const is = packageOf(p, all)
  return { el: on('self-ready', readyIn(is)), says: readySays(is) }
}

/* ── What is explained ── */
/** What the page itself offers under all it explains: a part, and whether it was explained. */
const offered = (host: HTMLElement): { name: string; isDone: boolean; press: HTMLElement }[] =>
  [...host.querySelectorAll<HTMLElement>('.offer li')].flatMap((one) => {
    const [press, name] = [one.querySelector('button'), one.querySelector('b')?.textContent ?? '']
    return press && name !== '' ? [{ name, isDone: one.dataset['is'] === 'done', press }] : []
  })
export const partsSaid = (host: HTMLElement): string =>
  JSON.stringify(offered(host).map(({ name, isDone }) => [name, isDone]))
/** The same, in one line: a press on one is a press there. */
export function partsOf(host: HTMLElement): HTMLElement | null {
  const all = offered(host)
  if (all.length === 0) return null
  const parts = new Parts(
    all.map(({ name }) => ({ id: name, name })),
    (id) =>
      offered(host)
        .find(({ name }) => name === id)
        ?.press.click(),
  )
  parts.marks(null, new Set(all.flatMap(({ name, isDone }) => (isDone ? [name] : []))))
  return parts.el
}
