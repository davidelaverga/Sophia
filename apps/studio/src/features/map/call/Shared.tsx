// All that is shared with everyone, on the wall of the room (OnTheWall.tsx): the one that is looked at on the board, and the others beside it; and
// what has just ended, on its way back to whoever shared it.
import { useCallback, useEffect, useState, type ComponentProps, type RefObject, useSyncExternalStore } from 'react'
import { shortName, type RoomParticipant } from '../../voice/room-view.ts'
import type { VideoFeed } from '../../voice/livekit-room.ts'
import type { Size } from '../set/ink.ts'
import { lookAt } from './looks.ts'
import { OnTheWall } from './OnTheWall.tsx'
import { besideAt, onBoardAt, pointsOn, type Pointed } from './shown.ts'
import { choose, type Shares, type Shown } from './use-shown.ts'
import './shared.css'

interface Hung {
  feed: VideoFeed
  person: RoomParticipant | undefined
}

/** Those that are shared, and those that were until they are back: kept in the order they came. */
function useHung(feeds: readonly VideoFeed[], people: readonly RoomParticipant[]) {
  const [hung, setHung] = useState<readonly Hung[]>([])
  const of = (feed: VideoFeed): Hung => ({ feed, person: people.find((p) => p.identity === feed.identity) })
  const kept = hung.map((one) =>
    feeds.includes(one.feed) ? { ...one, person: of(one.feed).person ?? one.person } : one,
  )
  const next = [...kept, ...feeds.filter((f) => !hung.some((one) => one.feed === f)).map(of)]
  const same =
    next.length === hung.length && next.every((one, i) => one.feed === hung[i]?.feed && one.person === hung[i].person)
  if (!same) setHung(next)
  const gone = useCallback((feed: VideoFeed) => setHung((all) => all.filter((one) => one.feed !== feed)), [])
  return { hung: next, gone }
}

const nothing = () => undefined
const NOBODY: readonly Pointed[] = []
/** Shared again it is another, though it is the same person's: the one before may still be on its way back. */
const ids = new WeakMap<VideoFeed, number>()
let nth = 0
const idOf = (feed: VideoFeed): number => {
  const is = ids.get(feed) ?? (nth += 1)
  ids.set(feed, is)
  return is
}

/** Esc goes back from it, as from everything that is opened on the board. */
function useLeaves(opened: boolean, back: () => void) {
  useEffect(() => {
    if (!opened) return undefined
    const leave = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return
      e.preventDefault()
      back()
    }
    window.addEventListener('keydown', leave)
    return () => window.removeEventListener('keydown', leave)
  })
}

interface Props {
  stage: RefObject<HTMLElement | null>
  shares: Shares
  shown: Shown
  size: Size
}
type Common = Pick<ComponentProps<typeof OnTheWall>, 'stage' | 'sees' | 'acts'> & { opened: boolean }

/** This one, on the board. */
const look = (feed: VideoFeed) => {
  choose(feed.identity)
  lookAt('near')
}

function Screens({ shares, shown, size, common }: Omit<Props, 'stage'> & { common: Common }) {
  const { looks, onShape } = shown
  const { screen, others } = shown.screens
  const all = [screen, ...others].filter((f): f is VideoFeed => f !== undefined)
  const { hung, gone } = useHung(all, shares.people)
  const points = useSyncExternalStore(shares.points.listen, shares.points.now)
  const beside = all.filter((f) => f !== screen || looks === 'aside')
  return hung.map(({ feed, person }) => {
    const [over, first] = [!all.includes(feed), feed === screen]
    const main = first && looks !== 'aside'
    const opened = common.opened && main
    const press = (at: { x: number; y: number }) => {
      if (!main) look(feed)
      else if (opened) shares.point?.({ on: feed.identity, ...at })
      else lookAt('open')
    }
    return (
      <OnTheWall
        key={idOf(feed)}
        {...common}
        {...{ feed, person, over, first, main, opened }}
        at={(shape) => (main || over ? onBoardAt(shape, size) : besideAt(shape, Math.max(0, beside.indexOf(feed))))}
        onGone={() => gone(feed)}
        weak={person?.weak === true}
        points={pointsOn(points, shares.people, feed.identity)}
        onPress={opened && !shares.point ? null : press}
        onShape={main ? onShape : nothing}
      />
    )
  })
}

/** A report shown to everyone, where no screen is shared. */
function Report({ shares, shown: { looks, onShape }, size, common }: Omit<Props, 'stage'> & { common: Common }) {
  const aside = looks === 'aside'
  return (
    <OnTheWall
      {...common}
      {...{ onShape }}
      feed={null}
      person={undefined}
      over={false}
      first
      main={!aside}
      at={(shape) => (aside ? besideAt(shape, 0) : onBoardAt(shape, size))}
      onGone={nothing}
      weak={false}
      points={NOBODY}
      onPress={() => lookAt(aside ? 'near' : 'open')}
    >
      {shares.report}
    </OnTheWall>
  )
}

const seeOf = (person: RoomParticipant | undefined) =>
  person ? `See ${person.local ? 'yours' : `${shortName(person.name)}’s`}` : 'See the other'

export function Shared({ stage, shares, shown, size }: Props) {
  const { screens, looks, has, sees, reads } = shown
  const { point, people } = shares
  const opened = has && looks === 'open'
  const back = () => {
    point?.(null)
    lookAt('near')
  }
  useLeaves(opened, back)
  if (size.w === 0) return null
  const also = screens.others.map(({ identity: id }) => ({ id, label: seeOf(people.find((p) => p.identity === id)) }))
  const common = { stage, sees, opened, acts: { also, onAlso: choose, onBack: back } }
  return (
    <>
      <Screens {...{ shares, shown, size, common }} />
      {reads && <Report {...{ shares, shown, size, common }} />}
    </>
  )
}
