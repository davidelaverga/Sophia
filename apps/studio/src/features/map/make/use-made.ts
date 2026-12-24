// Something Sophia makes, on the board of the room, and what is done with it there (docs/plans/made-on-the-board.md): whoever opens it comes
// before the board; while she makes it she is beside it, with her light on what she works on; and once it is ready each part of it
// can be pointed at, asked to be otherwise, or seen as it was.
import { useEffect, useRef, useState } from 'react'
import { useNow } from '../../../app/use-now.ts'
import type { Known } from '../set/knows.ts'
import type { Measure, Page, Size } from '../set/ink.ts'
import { herTo, seeBoard } from '../set/look.ts'
import type { Project } from '../set/use-knows.ts'
import { pointing } from '../../figure/points.ts'
import { roomNow } from '../world/world.ts'
import { lineOf, madeOf } from './lines.ts'
import { offerToRoom } from '../../conversation/words-offered.ts'
import { askFor, isUnderWay, type Making } from './making.ts'
import { lightOn, lineOfKey, LIST, madeOn, NEW_LINE, placeOf, RESTS, type Doing, type Shown } from './make-ink.ts'
import { openMaking, useOpenMaking } from './open.ts'
import { useMakings, type Makings } from './use-makings.ts'

export interface Made {
  /** All there is; and a line for each, for the board. */
  all: readonly Making[]
  lines: readonly Known[]
  open: Making | null
  doing: Doing
  sending: boolean
  /** The page of the board it is, and all that this says, in one word: written again when that is another. */
  page: ((size: Size, measure: Measure) => Page) | null
  tells: string
  /** Whether that was a press on something of it. */
  press: (key: string) => boolean
  /** Where on the sheet the hand is, 0…1 across, while the one before is looked at. */
  wipe: (at: number) => void
  /** What was written, of the part or the line it is written of; null takes the line away. */
  ask: (text: string | null) => void
  leave: () => void
}

/** Where she is, and what her light is on; the eye before the board. All of it is as it was once this goes. */
function useThere(open: Making | null, used: boolean, size: Size) {
  const works = open !== null && isUnderWay(open) && open.standing !== 'unknown'
  useEffect(() => seeBoard(open === null ? null : used ? 'open' : 'near'), [open === null, used]) // oxlint-disable-line react-hooks/exhaustive-deps
  // She goes to it as it is opened, and stays by it for as long as it has the board.
  const by = open === null ? 'table' : used ? 'open' : 'near'
  useEffect(() => herTo(by), [by])
  const hands = JSON.stringify(open?.hands ?? [])
  useEffect(() => {
    pointing(JSON.parse(hands) as Making['hands']) // oxlint-disable-line typescript/no-unsafe-type-assertion
  }, [hands])
  const lit = open && works && size.w > 0 ? JSON.stringify(lightOn(open, size)) : null
  useEffect(() => {
    roomNow()?.scene.works(lit === null ? null : (JSON.parse(lit) as ReturnType<typeof lightOn>)) // oxlint-disable-line typescript/no-unsafe-type-assertion
  }, [lit])
  // It is told by her light that it is ready: a ring of it goes out from where she is.
  const was = useRef(open?.standing)
  useEffect(() => {
    if (open?.standing === 'ready' && was.current === 'making') roomNow()?.scene.rings()
    was.current = open?.standing
  }, [open?.standing])
  useEffect(
    () => () => {
      seeBoard(null)
      herTo('table')
      roomNow()?.scene.works(null)
      pointing([])
    },
    [],
  )
}

/** «Stop» comes to be where the press that began it was: the second half of a double press isn't meant for it. */
const TWICE = 700
let pressed = 0

/** The room's chat opens with that in its field. */
function askInRoom(words: string | null): void {
  if (words === null) return
  offerToRoom(words)
  document.querySelector<HTMLElement>('.panel-toggles [data-panel="chat"][aria-pressed="false"]')?.click()
}

/** What a press on it does; false where it was none of its own. */
function presses(open: Making, { send }: Makings, { set, doing }: Hand) {
  const does: Partial<Record<string, () => unknown>> = {
    make: () => send({ does: 'start', id: open.id }),
    again: () => send({ does: 'start', id: open.id }),
    stop: () => performance.now() - pressed > TWICE && send({ does: 'stop', id: open.id }),
    open: () => set({ ...RESTS, is: 'uses' }),
    change: () => set({ ...RESTS, is: 'picks' }),
    compare: () => set({ ...RESTS, is: 'compares' }),
    keep: () => send({ does: 'keep', id: open.id }),
    tell: () => askInRoom(askFor(open)),
    rest: () => set(RESTS),
    [LIST]: () => (doing.is === 'rests' ? openMaking(null) : set(RESTS)),
  }
  return (key: string): boolean => {
    const [place, line] = [placeOf(key), lineOfKey(key)]
    if (place !== null) set({ ...RESTS, is: 'picks', place })
    else if (line !== null) set({ ...RESTS, is: 'writes', place: line })
    else does[key]?.()
    pressed = performance.now()
    return place !== null || line !== null || key in does
  }
}
interface Hand {
  doing: Doing
  set: (doing: Doing) => void
}

/** What was written goes to what it was written of. */
function says({ id }: Making, { is, place }: Doing, { send }: Makings, text: string | null): void {
  if (place === null) return
  if (is === 'writes') send({ does: 'write', id, line: place === NEW_LINE ? null : place, text })
  else if (text !== null) send({ does: 'ask', id, place, text })
}

/** What has the board, and what is being done with it: that was of the version that was there. */
function useOpen(all: readonly Making[]) {
  const id = useOpenMaking()
  const open = (id !== null && all.find((m) => m.id === id)) || null
  const [doing, set] = useState<Doing>(RESTS)
  const [version, setVersion] = useState(open?.version)
  if (version !== open?.version) {
    setVersion(open?.version)
    set(RESTS)
  }
  return { open, doing, set }
}

/** The page of the board that it is, and all that this says, in one word: written again when that is another. */
function pageOfIt(open: Making | null, trouble: string | null, shown: Shown): Pick<Made, 'page' | 'tells'> {
  if (!open) return { page: null, tells: '' }
  const said = trouble ? { ...open, trouble } : open
  return {
    page: (on, measure) => madeOn(said, shown, on, measure),
    tells: JSON.stringify([said, Math.floor(shown.now / 1000), shown.doing, shown.over]),
  }
}

export function useMade(project: Project, over: string | null, size: Size): Made {
  const makings = useMakings(project)
  const { open, doing, set } = useOpen(makings.all)
  const now = useNow(open && isUnderWay(open) ? 1000 : 30_000)
  useThere(open, doing.is === 'uses', size)
  const press = open ? presses(open, makings, { doing, set }) : () => false
  return {
    all: makings.all,
    lines: makings.all.map(lineOf),
    open,
    doing,
    sending: makings.sending,
    ...pageOfIt(open, makings.trouble, { now, doing, over }),
    press: (key) => {
      const other = madeOf(key)
      if (other === null) return press(key)
      openMaking(other)
      return true
    },
    wipe: (at) => doing.is === 'compares' && set({ ...doing, wipe: Math.min(0.98, Math.max(0.02, at)) }),
    ask: (text) => {
      if (open) says(open, doing, makings, text)
      set(RESTS)
    },
    leave: () => set(RESTS),
  }
}
