// As she speaks of a project aloud, or whoever tells the talk has her write, she goes to what she names of it, as she says it: by its own words, and
// nothing has to tell where. What isn't in this section she goes to where it is, and not from one to another at every word.
import type { View } from '../../app/route.ts'
import { frontNow, goesToPiece, goesToSection, placeOf, type InFront } from '../../features/map/hers.ts'
import { piecesOf } from '../../features/map/map-model.ts'
import { isSurely, named } from '../self/says-name.ts'
import type { Live } from '../self/store.ts'
import { isTelling } from './tells.ts'

interface Thing {
  key: string
  says: string
  view: View
}
/** All there is of it with a name: its goals, what there is to do for them, and what was written. */
const thingsIn = ({ islands }: InFront): readonly Thing[] =>
  islands.flatMap((island) => [
    ...(island.goal ? [{ key: island.id, says: island.title, view: 'goals' as const }] : []),
    ...piecesOf(island).map((piece) => ({
      key: piece.key,
      says: piece.title,
      view: piece.kind === 'report' ? ('knowledge' as const) : ('work' as const),
    })),
  ])
/** A goal has the same words as what is done for it: with both named, it is the thing. */
const things = (front: InFront): readonly Thing[] => thingsIn(front).toSorted((a, b) => rank(b) - rank(a))
const rank = ({ view }: Thing) => (view === 'goals' ? 1 : 0)

/** What they asked about: she is there as she begins to speak, before she names anything. */
let about: string | null = null
export function asksAbout(key: string | null): void {
  about = key
}

/** So long she stays in a section before she goes to another for a name. */
const STAYS = 4500
let went = -Infinity
/** Where one was as one asked, or where she went for it: gone from there by one's own hand, she takes nobody away from where they are until they ask again. */
let asked: { line: string; view: View } | null = null
/** What was said by the person last, and in which section that found them. */
export function wasAsked(line: string | undefined): void {
  const view = frontNow()?.view
  if (line !== undefined && view && asked?.line !== line) asked = { line, view }
}
const isWhereAsked = (view: View): boolean => asked === null || asked.view === view
/** She goes to that section, for what they asked. */
export function goesFor(view: View): void {
  if (asked) asked = { ...asked, view }
  went = performance.now()
  goesToSection(view)
}
/** Once she has said it she is there a moment more, for whoever follows her to have seen it. */
const LINGERS = 1300
let lets: ReturnType<typeof setTimeout> | undefined
export function hasSaidIt(): void {
  lets ??= setTimeout(() => {
    lets = undefined
    if (!isTelling()) goesToPiece(null)
  }, LINGERS)
}

function namedIn(front: InFront, spoken: string): Thing | undefined {
  const all = things(front)
  const nth = named(
    spoken,
    all.map(({ says }) => says),
  )
  return nth === null ? undefined : all[nth]
}
const mayGo = (view: View): boolean => performance.now() - went >= STAYS && isWhereAsked(view)
/** Of what she has said so far, she is at what she named last. */
export function followsNames({ words, shown }: Live): void {
  clearTimeout(lets)
  lets = undefined
  const front = frontNow()
  if (!front || shown === 0) return
  const spoken = words.slice(0, shown).join(' ')
  const is = namedIn(front, spoken)
  if (!is) {
    if (about !== null && things(front).some(({ key, view }) => key === about && view === front.view))
      goesToPiece(about)
    return
  }
  const isInSight = placeOf(is.key) !== null || front.view === is.view
  if (!isInSight && !isSurely(spoken, is.says)) return
  about = null
  goesToPiece(is.key)
  if (!isInSight && mayGo(front.view)) goesFor(is.view)
}
