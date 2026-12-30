// What is shared with everyone in the call, as the room has it (shown.ts): which is looked at and from where, what the board says beside it, and
// what a press on any of that does. It takes the board as it comes; what the board had waits under it, and has it again once that ends.
import { useEffect, useLayoutEffect, useMemo, useState, type ReactNode } from 'react'
import type { Snapshot } from '@sophia/contracts'
import type { VideoFeed } from '../../voice/livekit-room.ts'
import type { PointsNow } from '../../voice/people-kept.ts'
import type { Point } from '../../voice/point-signal.ts'
import { shortName, type RoomParticipant } from '../../voice/room-view.ts'
import { choose, useScreens, type Screens } from '../../voice/screens.ts'
import type { Measure, Page, Size } from '../set/ink.ts'
import { herTo, seeBoard } from '../set/look.ts'
import { useSetPlace } from '../set/now.ts'
import { lookAt, looksNow, useLooks } from './looks.ts'
import { KEYS, onBoardAt, shownOn, type Looks, type Under } from './shown.ts'

/** The call, as far as what is shared in it asks. */
export interface Shares {
  people: readonly RoomParticipant[]
  feeds: readonly VideoFeed[]
  points: PointsNow
  /** This person points there; null where nobody would be told of it (a guest's token says nothing to the room). */
  point: ((at: Point | null) => void) | null
  /** This person stops sharing theirs. */
  onStop: () => void
  looking: Snapshot['room']['sophia']['looking'] | undefined
  /** A report shown to everyone (voice/StagePresent.tsx), where no screen is shared: it has the board as one has. */
  report: ReactNode
}

export interface Shown {
  screens: Screens<VideoFeed>
  looks: Looks
  /** It is a report, and no screen. */
  reads: boolean
  /** It has the board now. */
  has: boolean
  person: RoomParticipant | undefined
  sees: boolean
  /** The page of the board beside it, and all that this says, in one word. */
  page: (under: Under | null, over: string | null) => ((size: Size, measure: Measure) => Page) | null
  tells: string
  press: (key: string) => boolean
  onShape: (shape: number) => void
}

/** What is being written isn't taken from under a hand: it is put beside the board, and that says so. */
const writes = () => document.activeElement?.matches('.made-ask input, .made-ask textarea') === true

const weakOf = (person: RoomParticipant | undefined): string | null =>
  !person?.weak
    ? null
    : person.local
      ? 'Your connection is weak. They may see an older picture'
      : `${shortName(person.name)}’s connection is weak. This may be an older picture`

/** As it comes it has the board, unless one is writing on that; and another person's is another. A report is there to be read. */
let seen: string | undefined
function useComes(key: string | undefined, reads: boolean) {
  useLayoutEffect(() => {
    if (key === seen) return
    const first = seen === undefined
    seen = key
    if (key === undefined) lookAt('near')
    else if (first) lookAt(writes() ? 'aside' : reads ? 'open' : 'near')
  }, [key, reads])
  // Back in the room it is where one left it, but for one that was opened: one comes back to the room.
  useLayoutEffect(
    () => () => {
      if (looksNow() === 'open') lookAt('near')
    },
    [],
  )
}

/** The eye before it, and Sophia beside it: opened or not, one sees whether she does. */
function useThere(has: boolean, looks: Looks, shape: number, size: Size) {
  const { x, y, w, h } = useMemo(() => onBoardAt(shape, size), [shape, size])
  const board = !has || looks === 'aside' ? null : looks
  useEffect(() => {
    herTo(board ?? 'table', 'shown')
    seeBoard(board, 'shown', { x, y, w, h })
  }, [board, x, y, w, h])
  useEffect(
    () => () => {
      seeBoard(null, 'shown')
      herTo('table', 'shown')
    },
    [],
  )
}

/** The dock's own press for that, where the browser has a small window and it isn't open yet (voice/CallPip.tsx). */
const keepsCall = () => document.querySelector<HTMLElement>('.dock-pip[aria-pressed="false"]')

/** What there is to say of it, and what a press beside it does. */
function saidOf(person: RoomParticipant | undefined, sees: boolean, looks: Looks, report: boolean) {
  const nobody = report ? 'A report is shown to everyone' : 'A screen is shared'
  const head = person?.local ? 'You’re presenting' : person ? `${shortName(person.name)} is presenting` : nobody
  return {
    head,
    mine: person?.local === true,
    keeps: keepsCall() !== null,
    sees,
    weak: weakOf(person),
    opened: looks === 'open',
  }
}
/** Sophia is shown that screen, by whoever shares it, and no other. */
export const seesIt = (looking: Shares['looking'], screen: VideoFeed | undefined): boolean =>
  looking?.source === 'screen' && looking.participantIdentity === screen?.identity

const pressing =
  (onStop: () => void) =>
  (key: string): boolean => {
    if (key === KEYS.open) lookAt('open')
    else if (key === KEYS.under) lookAt('aside')
    else if (key === KEYS.stop) onStop()
    else if (key === KEYS.keep) keepsCall()?.click()
    else return false
    return true
  }

export function useShown({ feeds, people, looking, onStop, report }: Shares, size: Size): Shown {
  const screens = useScreens(feeds)
  const { screen } = screens
  const table = useSetPlace() !== null
  const looks = useLooks()
  const [shape, onShape] = useState(16 / 9)
  const reads = !screen && !!report
  const shared = screen?.key ?? (reads ? 'report' : undefined)
  useComes(shared, reads)
  useThere(shared !== undefined && table, looks, shape, size)
  const person = people.find((p) => p.identity === screen?.identity)
  const sees = seesIt(looking, screen)
  const has = shared !== undefined && table && looks !== 'aside'
  const said = saidOf(person, sees, looks, reads)
  const press = pressing(onStop)
  return {
    screens,
    looks,
    reads,
    has,
    person,
    sees,
    page: (under, over) => (has ? (on, measure) => shownOn({ ...said, under, over }, on, measure) : null),
    tells: has ? JSON.stringify(['shown', said]) : '',
    press: (key) => has && press(key),
    onShape,
  }
}

export { choose }
