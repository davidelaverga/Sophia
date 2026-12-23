// The board of the Studio's room (docs/plans/studio-room.md): how the room is, and while people talk what was asked and what
// is being done (board.ts), written on the board itself (ink.ts). What someone asks is over their head for as long as it
// takes to read, and then it goes to the board: from them, or from her light if it was for her. Seen only: the page says how
// the room is to a screen reader, and the chat and Tasks have the rest.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { useQuery } from '@tanstack/react-query'
import type { DiscussionEntry, Snapshot } from '@sophia/contracts'
import { readBoard } from '../../../api/work.ts'
import { tokenSubject } from '../../../app/auth-callback.ts'
import type { Identity } from '../../../app/dev-identity.ts'
import { readFor } from '../../figure/said.ts'
import { shortName, type RoomParticipant } from '../../voice/room-view.ts'
import { boardKey, projectBoard } from '../../work/planning/project-board.ts'
import { islandsOf, type Island } from '../map-model.ts'
import { roomNow, useWorld } from '../world/world.ts'
import { askedSince, doingIn, movingIn, onBoard, type Asked, type Doing } from './board.ts'
import { drawn, measureBy, pageOf, type Inks, type Page, type Said, type Size, type Written } from './ink.ts'
import { useSetPlace } from './now.ts'
import { BOARD, boardOn } from './place.ts'
import './meeting-board.css'

type Stage = RefObject<HTMLElement | null>

interface Meeting {
  projectId: string
  identity: Identity
  snapshot: Snapshot
  people: readonly RoomParticipant[]
  /** When this person came into the call. */
  since: number
}

const NONE: readonly Island[] = []

/** The project's work, from where Tasks and the map read it. */
function useIslands({ projectId, identity: { name, token }, snapshot }: Meeting): readonly Island[] {
  const { data, dataUpdatedAt } = useQuery({
    queryKey: boardKey(projectId, name),
    queryFn: ({ signal }) => readBoard(token, projectId, projectBoard(projectId), signal),
  })
  return useMemo(
    () => (data ? islandsOf(snapshot, data.goals, tokenSubject(token), dataUpdatedAt) : NONE),
    [data, dataUpdatedAt, snapshot, token],
  )
}

/** What was seen under way in each call, so it is still said to be done after a look at another section. */
const underWay = new Map<string, Set<string>>()

function useDoing(meeting: Meeting): Doing[] {
  const islands = useIslands(meeting)
  const call = `${meeting.projectId} ${String(meeting.since)}`
  return useMemo(() => {
    const seen = underWay.get(call) ?? new Set<string>()
    if (!underWay.has(call)) underWay.clear()
    underWay.set(call, seen)
    for (const key of movingIn(islands)) seen.add(key)
    return doingIn(islands, seen)
  }, [islands, call])
}

const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** It leaves a little before the note over them is gone (figure/said.ts); hers has reached her light by then. */
const LEAVES = { note: 90, hers: 420 }

/** Where what was asked is before it is on the board: the note over them, or her light. */
function fromWhere(stage: HTMLElement | null, { id, toSophia }: Asked): DOMRect | null {
  const at = toSophia ? ':scope > .light' : `.over-note[data-note="${CSS.escape(id)}"] > .over-note-is`
  return stage?.querySelector(at)?.getBoundingClientRect() ?? null
}

interface Flight {
  one: Asked
  from: DOMRect
}

/** What is on the board of what was asked: what was there when one came, and each other once it was read and has come there. */
function useLanded(asked: readonly Asked[], people: readonly RoomParticipant[], stage: Stage) {
  const [there, setThere] = useState<ReadonlySet<string>>(() => new Set(asked.map((a) => a.id)))
  const [flights, setFlights] = useState<readonly Flight[]>([])
  const waits = useRef(new Map<string, ReturnType<typeof setTimeout>>())
  const land = useCallback((id: string) => {
    setThere((was) => new Set([...was, id]))
    setFlights((was) => was.filter((f) => f.one.id !== id))
  }, [])
  useEffect(() => {
    for (const one of asked) {
      if (there.has(one.id) || waits.current.has(one.id)) continue
      const noted = !calm() && people.some((p) => p.identity === one.by)
      const goes = () => {
        const from = noted ? fromWhere(stage.current, one) : null
        if (from) setFlights((was) => [...was, { one, from }])
        else land(one.id)
      }
      const reads = noted ? readFor(one.text) - (one.toSophia ? LEAVES.hers : LEAVES.note) : 0
      waits.current.set(one.id, setTimeout(goes, reads))
    }
  }, [asked, people, there, stage, land])
  useEffect(() => {
    const all = waits.current
    return () => {
      for (const timer of all.values()) clearTimeout(timer)
      all.clear()
    }
  }, [])
  return { here: asked.filter((a) => there.has(a.id)), flights, land }
}

const FLIES = 680
/** Fast at first, and it settles. */
const settling = (t: number) => 1 - (1 - t) ** 3.4

/** A question on its way to its line of the board; there, it is the board's. */
function Flying({ flight, page, size, onLand }: { flight: Flight; page: Page; size: Size; onLand: () => void }) {
  const el = useRef<HTMLSpanElement>(null)
  const { one, from } = flight
  // Its line is the one it set out for: it isn't sent anew for a word that changes on the board.
  const [lines] = useState(() => page.words.filter((w) => w.of === one.id))
  const [line] = lines
  const landed = useRef(onLand)
  useEffect(() => {
    landed.current = onLand
  })
  useLayoutEffect(() => {
    const across = line ? line.x / size.w - 0.5 : 0
    const up = line ? 0.5 - (line.y - 13) / size.h : 0
    const on = { x: across * BOARD.w, y: BOARD.y, z: BOARD.z + up * BOARD.h }
    const begins = one.toSophia
      ? { x: from.x + from.width / 2, y: from.y + from.height / 2, k: 0.12 }
      : { x: from.x + 11, y: from.y + 7, k: 0.9 }
    const began = performance.now()
    let next = 0
    // The board is looked at from elsewhere meanwhile: it goes to where its line is by then.
    const step = () => {
      const t = Math.min(1, (performance.now() - began) / FLIES)
      const to = roomNow()?.scene.where(on)
      const is = el.current
      if (t === 1 || !to || !is) {
        landed.current()
        return
      }
      const by = settling(t)
      const between = (a: number, b: number) => String(a + (b - a) * by)
      const k = between(begins.k, (to.metre * BOARD.w) / size.w)
      is.style.transform = `translate(${between(begins.x, to.x)}px, ${between(begins.y, to.y)}px) scale(${k})`
      is.style.opacity = String(one.toSophia ? Math.min(1, t * 3) : 1)
      next = requestAnimationFrame(step)
    }
    step()
    return () => cancelAnimationFrame(next)
  }, [line, size, one, from])
  return (
    <span ref={el} className="board-flying">
      {lines.map(({ text, y }) => (
        <span key={y}>{text}</span>
      ))}
    </span>
  )
}

/** The page's own inks, as they are now. */
function inksOf(stage: HTMLElement): Inks {
  const is = getComputedStyle(stage)
  const of = (name: string, or: string) => is.getPropertyValue(name).trim() || or
  return {
    ink: of('--text', '#1d1b24'),
    soft: of('--text-2', '#56525f'),
    mark: of('--accent', '#5b46c8'),
    family: is.fontFamily,
  }
}

/** So much finer than the page: it is read from nearer too, and never quite straight on. */
const FINE = { by: 2.4, most: 2600 }

/** The page of the board, and it written there for as long as this is shown. */
function useInk(stage: Stage, written: Written, on: boolean): { page: Page | null; size: Size } {
  const world = useWorld()
  const place = useSetPlace()
  const wide = on && place?.which === 'wide' ? place : null
  const { w, h } = wide ? boardOn(wide) : { w: 0, h: 0 }
  const size = useMemo(() => ({ w: Math.round(w), h: Math.round(h) }), [w, h])
  const [fonts, setFonts] = useState(false)
  useEffect(() => {
    let live = true
    void document.fonts.ready.then(() => live && setFonts(true))
    return () => {
      live = false
    }
  }, [])
  const [page, setPage] = useState<Page | null>(null)
  const said = JSON.stringify(written)
  const latest = useRef(written)
  useLayoutEffect(() => {
    latest.current = written
  })
  const shows = size.w > 0 && fonts && world !== null && world !== 'none'
  useLayoutEffect(() => {
    const el = stage.current
    const measuring = document.createElement('canvas').getContext('2d')
    if (!el || !shows || !measuring) return
    const inks = inksOf(el)
    const next = pageOf(latest.current, size, measureBy(measuring, inks))
    const fine = Math.min(FINE.by * Math.max(1, devicePixelRatio), FINE.most / size.w)
    roomNow()?.scene.writes(drawn(next, size, fine, inks), el.getBoundingClientRect().top)
    setPage(next)
  }, [stage, said, size, shows])
  useLayoutEffect(() => {
    const el = stage.current
    el?.toggleAttribute('data-inked', shows)
    return () => {
      el?.removeAttribute('data-inked')
      roomNow()?.scene.writes(null)
    }
  }, [stage, shows])
  return { page, size }
}

/** What of the board's height is over her light and the heads before it, less what is over the lines (ink.ts). */
const FREE = { of: 0.86, over: 84 }

const nameIn =
  (people: readonly RoomParticipant[]) =>
  ({ actorId, authorName }: DiscussionEntry): string =>
    shortName(people.find((p) => p.identity === actorId)?.name ?? authorName ?? 'Someone')

function Talking({ stage, said, meeting }: { stage: Stage; said: Said; meeting: Meeting }) {
  const { snapshot, people, since } = meeting
  const place = useSetPlace()
  const doings = useDoing(meeting)
  const all = useMemo(
    () => askedSince(snapshot.discussion, since, nameIn(people)),
    [snapshot.discussion, since, people],
  )
  const { here, flights, land } = useLanded(all, people, stage)
  const room = place?.which === 'wide' ? boardOn(place).h * FREE.of - FREE.over : 0
  // What is on its way has its line kept for it.
  const coming = flights.map((f) => f.one)
  const lines = onBoard([...here, ...coming], doings, room)
  const moving = doings.filter((d) => d.standing === 'moving').length
  const { page, size } = useInk(stage, { said, ...lines, moving, coming: coming.map((c) => c.id) }, true)
  // Its line is kept for it once the board was written with that; with no room for it there it is only counted as come.
  const kept = new Set(page?.words.map((w) => w.of))
  const lost = flights.find((f) => page === null || !lines.asked.includes(f.one))?.one.id
  useEffect(() => {
    if (lost !== undefined) land(lost)
  }, [lost, land])
  return (
    page &&
    flights
      .filter((f) => kept.has(f.one.id))
      .map((flight) => <Flying key={flight.one.id} {...{ flight, page, size }} onLand={() => land(flight.one.id)} />)
  )
}

function Quiet({ stage, said, on }: { stage: Stage; said: Said; on: boolean }) {
  useInk(stage, { said, asked: [], doing: [], moving: 0, coming: [] }, on)
  return null
}

interface Props {
  stage: Stage
  said: Said
  /** There is something to press beside what is said: that is the page's own. */
  pressed: boolean
  /** The call this person is in; null before it, and for a guest. */
  meeting: Meeting | null
}

export function MeetingBoard({ stage, said, pressed, meeting }: Props) {
  return meeting ? <Talking {...{ stage, said, meeting }} /> : <Quiet {...{ stage, said }} on={!pressed} />
}
