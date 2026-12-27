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
import { offerToRoom } from '../../conversation/words-offered.ts'
import {
  against,
  allTicked,
  changedLeaf,
  commentOf,
  leafOf,
  leafOfLine,
  lineOfKey,
  LIST,
  NEW_LINE,
  placeOf,
  RESTS,
  tickedNext,
  tickOf,
  versionOf,
  type Doing,
  type Shown,
} from './doing.ts'
import { lineOf, madeOf } from './lines.ts'
import { askFor, isUnderWay, type Making } from './making.ts'
import { lightOn, madeOn, sheetFor } from './make-ink.ts'
import { wipes } from './on-sheet.ts'
import { openMaking, useOpenMaking } from './open.ts'
import { useMakings, type Makings } from './use-makings.ts'

export interface Made {
  /** All there is; and a line for each, for the board. */
  all: readonly Making[]
  lines: readonly Known[]
  /** The same for each but the one that has the board. */
  others: readonly Known[]
  open: Making | null
  /** The same while something else has the board (map/call): it waits under that. */
  under: Making | null
  doing: Doing
  sending: boolean
  /** The page of the board it is, and all that this says, in one word: written again when that is another. */
  page: ((size: Size, measure: Measure) => Page) | null
  tells: string
  /** Whether that was a press on something of it. */
  press: (key: string) => boolean
  /** Where across the board the hand is, while the one before is looked at. */
  wipe: (x: number) => void
  /** To another leaf of it. */
  turn: (leaf: number) => void
  /** What was written, of the part or the line it is written of; null takes the line away. */
  ask: (text: string | null, kind?: 'change' | 'comment') => void
  leave: () => void
}

/** Where she is, and what her light is on; the eye before the board. All of it is as it was once this goes. */
function useThere(open: Making | null, doing: Doing, size: Size) {
  const used = doing.is === 'uses'
  const works = open !== null && isUnderWay(open) && open.standing !== 'unknown'
  useEffect(() => seeBoard(open === null ? null : used ? 'open' : 'near'), [open === null, used]) // oxlint-disable-line react-hooks/exhaustive-deps
  // She goes to it as it is opened, and stays by it for as long as it has the board.
  const by = open === null ? 'table' : used ? 'open' : 'near'
  useEffect(() => herTo(by), [by])
  const hands = JSON.stringify(open?.hands ?? [])
  useEffect(() => {
    pointing(JSON.parse(hands) as Making['hands']) // oxlint-disable-line typescript/no-unsafe-type-assertion
  }, [hands])
  const lit = open && works && size.w > 0 ? JSON.stringify(lightOn(open, doing, size)) : null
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

/** Approved is the version one is looking at, for what one saw in it; and nothing before all of that was seen. */
function approve(open: Making, doing: Doing, send: Makings['send']): boolean {
  if (open.version === null || !allTicked(open, doing)) return false
  send({ does: 'approve', id: open.id, version: open.version, criteria: open.lines.map((l) => l.text) })
  return true
}

/** What a press on it does; false where it was none of its own. */
function presses(open: Making, { send }: Makings, { set, doing }: Hand) {
  /** Whatever is done with it next, one is still at the same leaf of it. */
  const next = (is: Partial<Doing>) => set({ ...RESTS, leaf: doing.leaf, ...is })
  const compares = (version: number | null) =>
    next({ is: 'compares', version, leaf: changedLeaf(open, { version }) ?? doing.leaf })
  const does: Partial<Record<string, () => unknown>> = {
    make: () => send({ does: 'start', id: open.id }),
    again: () => send({ does: 'start', id: open.id }),
    stop: () => performance.now() - pressed > TWICE && send({ does: 'stop', id: open.id }),
    open: () => next({ is: 'uses', leaf: open.kind === 'prototype' ? 0 : doing.leaf }),
    change: () => next({ is: 'picks' }),
    compare: () => compares(null),
    against: () => compares(doing.version),
    approve: () => next({ is: 'checks', leaf: (open.lines[0] && leafOfLine(open, open.lines[0].id)) ?? doing.leaf }),
    approves: () => approve(open, doing, send) && next({}),
    tell: () => askInRoom(askFor(open)),
    rest: () => next({}),
    [LIST]: () => (doing.is === 'rests' ? openMaking(null) : next({})),
  }
  return (key: string): boolean => {
    const [place, line, leaf, version] = [placeOf(key), lineOfKey(key), leafOf(key), versionOf(key)]
    const [tick, said] = [tickOf(key), open.notes.find((n) => n.id === commentOf(key))]
    if (place !== null) next({ is: 'picks', place })
    else if (line !== null) next({ is: 'writes', place: line })
    else if (leaf !== null) set({ ...doing, leaf, place: null })
    else if (version !== null) next(version === open.version ? {} : { is: 'past', version })
    else if (tick !== null) set(tickedNext(open, doing, tick))
    else if (said) next({ is: 'picks', place: said.place, comment: said.id })
    else does[key]?.()
    pressed = performance.now()
    return key in does || said !== undefined || [place, line, leaf, version, tick].some((one) => one !== null)
  }
}
interface Hand {
  doing: Doing
  set: (doing: Doing) => void
}

interface Said {
  text: string | null
  kind: 'change' | 'comment'
}
/** What was written goes to what it was written of. */
function says({ id }: Making, { is, place }: Doing, { send }: Makings, said: Said): void {
  const { text, kind } = said
  if (place === null) return
  if (is === 'writes') send({ does: 'write', id, line: place === NEW_LINE ? null : place, text })
  else if (text !== null) send({ does: 'ask', id, place, text, kind })
}

const NONE: { id: string | null; version: number | null } = { id: null, version: null }
/** What has the board, and what is being done with it: that was of the version that was there. */
function useOpen(all: readonly Making[]) {
  const id = useOpenMaking()
  const open = (id !== null && all.find((m) => m.id === id)) || null
  const [doing, set] = useState<Doing>(RESTS)
  const is = open ? { id: open.id, version: open.version } : NONE
  const [was, setWas] = useState(is)
  if (was.id !== is.id || was.version !== is.version) {
    setWas(is)
    // What is new is there to be seen, on whichever leaf that is; another thing begins at its first.
    set({ ...RESTS, leaf: open && was.id === is.id ? (changedLeaf(open, RESTS) ?? doing.leaf) : 0 })
  }
  return { open, doing, set }
}

/** The page of the board that it is, and all that this says, in one word: written again when that is another. */
function pageOfIt(open: Making | null, trouble: string | null, shown: Shown): Pick<Made, 'page' | 'tells'> {
  if (!open) return { page: null, tells: '' }
  const said = trouble ? { ...open, trouble } : open
  return {
    page: (on, measure) => madeOn(said, shown, on, measure),
    tells: JSON.stringify([said, Math.floor(shown.now / 1000), shown.doing, shown.over, shown.others]),
  }
}

/** How far across what is otherwise the hand is, 0…1. */
function acrossIt(open: Making, doing: Doing, size: Size, x: number): number | null {
  const at = wipes(
    sheetFor(open, { doing, over: null }, size, () => 0),
    against(open, doing),
  )
  return at && (x - at.x) / at.w
}

export function useMade(project: Project, over: string | null, size: Size, waits: boolean): Made {
  const makings = useMakings(project)
  const { open: under, doing, set } = useOpen(makings.all)
  const open = waits ? null : under
  const now = useNow(open && isUnderWay(open) ? 1000 : 30_000)
  useThere(open, doing, size)
  const others = makings.all.filter((m) => m.id !== open?.id).map(lineOf)
  const press = open ? presses(open, makings, { doing, set }) : () => false
  return {
    all: makings.all,
    lines: makings.all.map(lineOf),
    others,
    open,
    under,
    doing,
    sending: makings.sending,
    ...pageOfIt(open, makings.trouble, { now, doing, over, others }),
    press: (key) => {
      const other = madeOf(key)
      if (other === null) return press(key)
      openMaking(other)
      return true
    },
    wipe: (x) => {
      const at = open && doing.is === 'compares' ? acrossIt(open, doing, size, x) : null
      if (at !== null) set({ ...doing, wipe: Math.min(0.98, Math.max(0.02, at)) })
    },
    turn: (leaf) => set({ ...doing, leaf }),
    ask: (text, kind = 'change') => {
      if (open) says(open, doing, makings, { text, kind })
      set({ ...RESTS, leaf: doing.leaf })
    },
    leave: () => set({ ...RESTS, leaf: doing.leaf }),
  }
}
