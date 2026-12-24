// What goes on in the call as whoever is anywhere in the project has it (now.ts): with what was a moment ago, for as long as that is
// told. What was told once isn't told again in the next section: that is kept outside React, for as long as the page lives.
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import type { Snapshot } from '@sophia/contracts'
import type { VideoFeed } from '../../voice/livekit-room.ts'
import { callsFor, facesNow, lineOf, type Calls, type Line, type Moment } from './now.ts'
import type { RoomParticipant } from '../../voice/room-view.ts'
import { useScreens, type Screens } from '../../voice/screens.ts'
import { arrivalOrder } from '../../voice/tile-view.ts'
import type { ProjectRoom } from '../../voice/useProjectRoom.ts'

/** Between one who speaks and the next there is a moment; and for how long it is told who came. */
const HUSH = 1600
const MOMENT = 4200

/** Who is heard, until a moment after they end; and when each was last. */
function useHeard(people: readonly RoomParticipant[]) {
  const now = people
    .filter((p) => p.speaking)
    .map((p) => p.identity)
    .join(' ')
  const [held, setHeld] = useState(now)
  const [spoke, setSpoke] = useState(() => ({ now: '', turn: 0, at: new Map<string, number>() }))
  if (spoke.now !== now) {
    const [turn, at] = [spoke.turn + 1, new Map(spoke.at)]
    for (const id of now.split(' ').filter(Boolean)) at.set(id, turn)
    setSpoke({ now, turn, at })
  }
  useEffect(() => {
    if (now !== '') {
      setHeld(now)
      return undefined
    }
    const timer = setTimeout(() => setHeld(''), HUSH)
    return () => clearTimeout(timer)
  }, [now])
  return { heard: (now || held).split(' ').filter(Boolean), spokeAt: spoke.at }
}

const idsOf = (all: readonly RoomParticipant[]) => all.map((p) => p.identity).join(' ')

/** Who came or went just now: whoever was here when this began isn't told to come. */
function useMoment(people: readonly RoomParticipant[]): Moment | null {
  const [before, setBefore] = useState(people)
  const [moment, setMoment] = useState<Moment | null>(null)
  if (idsOf(before) !== idsOf(people)) {
    const came = people.find((p) => !p.local && !before.some((b) => b.identity === p.identity))
    const left = before.find((p) => !p.local && !people.some((b) => b.identity === p.identity))
    // One joins, or leaves, the whole room at once: nobody came.
    const same = before.some((p) => p.local) && people.some((p) => p.local)
    const who = came ?? left
    setBefore(people)
    if (same && who) setMoment({ is: came ? 'came' : 'left', id: who.identity, name: who.name })
  }
  useEffect(() => {
    if (!moment) return undefined
    const timer = setTimeout(() => setMoment(null), MOMENT)
    return () => clearTimeout(timer)
  }, [moment])
  return moment
}

const told = new Set<string>()
const heardOf = new Set<() => void>()
/** It has been seen, here or where it goes on. */
export function toldOf(key: string): void {
  if (told.has(key)) return
  told.add(key)
  for (const one of heardOf) one()
}
const listen = (one: () => void) => {
  heardOf.add(one)
  return () => {
    heardOf.delete(one)
  }
}

/** What has come up while this person is somewhere else: someone asks for them, or begins to share. */
export type News = { is: 'calls'; key: string; calls: Calls } | { is: 'shares'; key: string; screen: VideoFeed }

export interface CallNow {
  people: readonly RoomParticipant[]
  /** Whose faces are there, and how many more there are. */
  faces: readonly RoomParticipant[]
  more: number
  heard: readonly string[]
  line: Line
  screens: Screens<VideoFeed>
  news: News | null
}

const FACES = 4

function useNews({ screen }: Screens<VideoFeed>, calls: Calls | null, here: boolean): News | null {
  const known = useSyncExternalStore(listen, () => told.size)
  const news = useMemo<News | null>(() => {
    if (calls && !told.has(`calls ${calls.id}`)) return { is: 'calls', key: `calls ${calls.id}`, calls }
    const key = screen && `shares ${screen.key} ${String(keyOf(screen))}`
    return screen && key && !screen.local && !told.has(key) ? { is: 'shares', key, screen } : null
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- `known` is how many were told
  }, [calls, screen, known])
  // Whoever is in the room sees it there.
  useEffect(() => {
    if (here && news) toldOf(news.key)
  }, [here, news])
  return here ? null : news
}
const nths = new WeakMap<object, number>()
let nth = 0
/** The same for a feed for as long as it lives. */
function keyOf(feed: object): number {
  const is = nths.get(feed) ?? (nth += 1)
  nths.set(feed, is)
  return is
}

/** `here`: they are in the room itself, where all of it is seen. */
export function useCallNow(room: ProjectRoom, snapshot: Snapshot | undefined, here: boolean): CallNow {
  const { participants: people, feeds, captions, liveSince } = room
  const { heard, spokeAt } = useHeard(people)
  const moment = useMoment(people)
  const screens = useScreens(feeds)
  const she = !room.textMode && room.sophia?.output === 'playing'
  const me = people.find((p) => p.local)
  const calls = callsFor(me, liveSince, snapshot?.discussion ?? [], captions)
  const news = useNews(screens, calls, here)
  const [kept, setKept] = useState<readonly string[]>([])
  const others = arrivalOrder(people.filter((p) => !p.local))
  const ids = facesNow(kept, others.length > 0 ? others : me ? [me.identity] : [], spokeAt, FACES)
  if (ids.join(' ') !== kept.join(' ')) setKept(ids)
  const faces = ids.flatMap((id) => people.find((p) => p.identity === id) ?? [])
  const more = Math.max(0, others.length - faces.length)
  return { people, faces, more, heard, line: lineOf(people, heard, she, moment), screens, news }
}
