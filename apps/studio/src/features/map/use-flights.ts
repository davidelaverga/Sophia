// Where the camera goes by itself (docs/plans/project-map.md): to where the person is, to what the field's words find, and
// with Sophia to what she is reading. A move by hand is left where it is, unless it comes into a goal or out of one, which
// sets itself out anew; and beside a piece it keeps the camera.
import { useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { aimAt, inShot, PHONE, viewOf } from './aim.ts'
import { landInSight, type Camera, type Pose, type View } from './camera.ts'
import type { Way } from './cross.ts'
import type { Found } from './find.ts'
import { useShowsHers } from './hers-sight.ts'
import { boxAround, type Box, type Chart, type Spot } from './map-layout.ts'
import type { Rows } from './order-rows.ts'
import { useCamera, type Flying, type Look } from './use-camera.ts'
import type { At } from './use-chart.ts'
import { useRoll } from './use-roll.ts'
import { ALL, placeKey, type Where } from './use-where.ts'
import type { Work } from './use-work.ts'

export interface Size {
  w: number
  h: number
}

/** The stage's size, followed as it changes. */
export function useSize(stage: RefObject<HTMLElement | null>) {
  const [size, setSize] = useState<Size | null>(null)
  useEffect(() => {
    const el = stage.current
    if (!el) return undefined
    const read = () => setSize({ w: el.clientWidth, h: el.clientHeight })
    read()
    const watch = new ResizeObserver(read)
    watch.observe(el)
    return () => watch.disconnect()
  }, [stage])
  return size
}

const boxesOf = (found: readonly Found[], chart: Chart, spots: ReadonlyMap<string, Spot>): Box[] =>
  found.flatMap((f) => {
    const spot = spots.get(f.key)
    // With the name that says it: its own, or its goal's.
    if (f.piece && spot?.named !== undefined) return [boxAround([spot])]
    return chart.lands.filter((l) => l.island.id === f.island.id || (spot && l.spots.includes(spot))).map((l) => l.box)
  })

/** How long the words rest before the map moves to show what they found: it lights at once, and moves once they settle. */
const WORDS_REST = 320
/** How much farther a page is seen from before going on puts it back. */
const LETS_GO = 0.8
const OPENING = 950

export interface Flight {
  /** Which section it is: another has its own look. */
  order: string
  stage: RefObject<HTMLElement | null>
  chart: Chart
  spots: ReadonlyMap<string, Spot>
  where: Where
  at: At
  work: Work
  found: readonly Found[] | null
  /** Whether something is typed in the field. */
  seeking: boolean
  size: Size | null
  view: View
  go: (to: Where, how?: 'press' | 'hand') => void
  /** The model can't be drawn here, so the map is its flat plan. */
  flat: boolean
  /** Told of every look, to draw it; and the one the room was last seen by. */
  seen: (c: Camera, view: View) => void
  before: () => Look | null
  /** Where one comes to who goes on going farther than all of it. */
  beyond: Way | null
  /** What a list goes under the window by. */
  roll: RefObject<HTMLElement | null>
}

/** The whole map moved by hand, and the way back to seeing all of it. */
export interface Strayed {
  strayed: boolean
  whole: () => void
}

/** What the foot of the window keeps clear, for the people at the table: more where they sit there as figures. */
const FOOT = 96
const FIGURES = 124
const HEAD = 178
/** The app's own bar. */
const BAR = 66
/** Over a page and under it: on a phone the section's name gives it its place. */
const ROUND = {
  desk: { head: 116, foot: FOOT },
  figures: { head: 116, foot: FIGURES },
  phone: { head: 138, foot: 132 },
}
/** A phone's bar is one line, and two with whoever waits at the door, in the call, or as one talks with Sophia: it has room for them from the first, so that
 * nothing of the section moves for any of it. A list goes on as far as the two. */
const ROWS = 104
const roundOf = (w: number, figures: boolean) => (w < PHONE ? ROUND.phone : figures ? ROUND.figures : ROUND.desk)
/** A page among the rows of a list. */
const LISTED = { wide: 560, less: 20 }
/** Between a section's name and the first of its list: a phone has her light over it. */
const underName = (w: number) => (w < PHONE ? 38 : 20)
/** Before it has been measured. */
const FIRST: Size = { w: 1200, h: 800 }

/** What is over the stage, and from where it is looked at. */
interface Over {
  panel: boolean
  /** A piece is open as its own page. */
  page: boolean
  rows: number | null
  flat: boolean
  figures: boolean
  pose: Pose | undefined
  /** From how many times as far (map-layout.ts). */
  lens: number | undefined
  /** It is on the table, which is in the middle: the section's name is beside it, and not over it. */
  round: boolean
  /** It is a list, with this much of the stage. */
  list: Rows | undefined
  /** What stands in it goes down to its foot, where one talks with Sophia: that is left free of it from the first, so that nothing moves for a talk. */
  deep: boolean
}

/** So much of the window a talk takes over the bar (next/room), and no more of a low one than that. */
const TALK = { over: 60, tall: 118, most: 0.15 }
const talkRoom = (h: number) => TALK.over + Math.min(TALK.tall, h * TALK.most)

/** A list from under the section's name to what is at the window's foot, and nothing of it seen past either. */
function listView({ w, h }: Size, { left, wide }: Rows, figures: boolean): Pick<View, 'clear' | 'sight'> {
  const { head, foot: over } = roundOf(w, figures)
  const [top, foot] = [head + underName(w), w < PHONE ? ROWS : over]
  return { clear: { left, right: w - left - wide, top, bottom: foot }, sight: { from: top - 10, to: h - foot } }
}

/** What a page may take of the stage: all that nothing at its head or its foot is over. */
export const freeOf = (size: Size | null, figures: boolean, listed: boolean): Size & { wide?: number } => {
  const { w, h } = size ?? FIRST
  const { head, foot } = roundOf(w, figures)
  // Among the rows of a list it is as wide as they leave it, and goes out with them at both ends.
  return listed ? { w, h: h - head - foot - underName(w) - LISTED.less, wide: LISTED.wide } : { w, h: h - head - foot }
}

/** What of the stage is free to look through, beside the column. */
/** As tall as a lens takes a stage to be (camera.ts), and longer by so much. */
const longer = ({ w, h }: Size, lens: number | undefined): Pick<View, 'tall'> =>
  lens === undefined ? {} : { tall: Math.max(h, w * 0.6) * lens }

function clearOf(
  { w, h, clear }: View,
  { round, deep, foot }: Pick<Over, 'round' | 'deep'> & { foot: number },
): Pick<View['clear'], 'top' | 'bottom'> {
  if (w < PHONE) return { top: Math.max(clear.top, HEAD), bottom: Math.max(clear.bottom, FOOT) }
  return { top: round ? BAR : clear.top, bottom: Math.max(clear.bottom, foot, deep ? talkRoom(h) : 0) }
}

export function useView(size: Size | null, { panel, page, rows, flat, figures, pose, lens, round, list, deep }: Over) {
  return useMemo((): View => {
    const free = { ...viewOf(size ?? FIRST, { panel, rows }), ...longer(size ?? FIRST, lens) }
    if (!pose) return { ...free, flat }
    if (list) return { ...free, flat, pose, ...listView(size ?? FIRST, list, figures) }
    const { head, foot } = roundOf(free.w, figures)
    if (page) return { ...free, flat, pose, clear: { left: 0, top: head, right: 0, bottom: foot } }
    // What is read in a section stays clear of its name, which a phone has lower, and of what is at the window's foot.
    return { ...free, flat, pose, clear: { ...free.clear, ...clearOf(free, { round, deep, foot }) } }
  }, [size, panel, page, rows, flat, figures, pose, lens, round, list, deep])
}

/** Seen whole, it stays whole: a goal that joins, or work that is read in after it, is brought into sight. */
function useStayWhole({ box: { left, top, right, bottom } }: Chart, seenWhole: () => boolean, show: () => void) {
  const latest = useRef(() => {})
  useEffect(() => {
    latest.current = () => {
      if (seenWhole()) show()
    }
  })
  useEffect(() => latest.current(), [left, top, right, bottom])
}

/** What of a list is brought into sight: the page that is open, or the group. */
function openIn({ spot, land }: At, chart: Chart, where: Where): Pick<Box, 'top' | 'bottom'> | null {
  if (spot) return boxAround([spot])
  return where.at === 'island' && chart.lands.length > 1 ? (land?.box ?? null) : null
}

interface Shot {
  own: readonly string[]
  must: boolean
  lookingFor: string
}

/** Where the camera goes for all that is asked of it now, worked out when it goes. */
function useTarget(flight: Flight, camera: Flying, { own, must, lookingFor }: Shot) {
  const { order, chart, spots, where, at, found, view, roll } = flight
  const { aim, follow } = useRoll(roll)
  const target = useRef(() => aimAt({ land: null, spot: null, with: [], found: null }, chart, view))
  useEffect(() => {
    follow(camera, chart, view)
    target.current = () => {
      if (chart.look?.rolls) return aim(chart, view, openIn(at, chart, where), `${order}|${lookingFor}`)
      const others = own.flatMap((k) => spots.get(k) ?? [])
      const boxes = found && found.length > 0 ? boxesOf(found, chart, spots) : null
      return aimAt({ ...at, with: others, must, found: boxes }, chart, view)
    }
  })
  return target
}

/** Flies to where the person is, whenever that changes, or what is with it does; a move by hand is left where it is. */
export function useFlights(flight: Flight): Strayed {
  const { order, stage, chart, where, at, work, found, seeking, size, view, go, flat, seen, before, beyond } = flight
  const all = useMemo(() => aimAt({ land: null, spot: null, with: [], found: null }, chart, view), [chart, view])
  const near = useMemo(() => aimAt({ ...at, with: [], found: null }, chart, view), [at, chart, view])
  // Where the person took the camera in their own hand beside a piece: it is theirs until they go somewhere else.
  const theirs = useRef<string | null>(null)
  const [strayed, setStrayed] = useState(false)
  const onRest = (c: Camera) => {
    if (at.spot) {
      theirs.current = `${order}|${placeKey(where)}`
      return
    }
    // Only the map is gone into by coming near: elsewhere all of it is read from its own look.
    const enters = chart.look?.nears === true
    const land = enters ? landInSight(c, chart) : null
    const next: Where = land ? { at: 'island', id: land.island.id } : ALL
    setStrayed(!land)
    // Still looking from afar: nothing changes, so there is no change to leave unanswered.
    if (!enters || placeKey(next) === placeKey(where)) return
    go(next, 'hand')
  }
  // A page is let go of from near; anything else, from where all of it is seen.
  const least = at.spot?.page ? near.k * LETS_GO : all.k * (beyond ? 1 : 0.8)
  const camera = useCamera(stage, { view, box: chart.box, least, seen, before, beyond }, onRest)
  const shot = inShot(work)
  const own = shot.keys.filter((k) => k !== at.spot?.piece.key)
  const lookingFor = found && found.length > 0 ? found.map((f) => f.key).join(',') : ''
  const heading = `${order}|${placeKey(where)}|${work.phase}|${own.join(',')}|${String(seeking)}|${lookingFor}|${at.spot?.page ? String(at.spot.h) : ''}|${String(size?.w)}x${String(size?.h)}|${String(flat)}|${String(chart.look?.rolls)}|${String(chart.clear)}`
  const target = useTarget(flight, camera, { own, must: shot.must, lookingFor })
  const opened = useRef(false)
  useEffect(() => {
    if (!size) return undefined
    if (theirs.current === `${order}|${placeKey(where)}` && !seeking) return undefined
    theirs.current = null
    setStrayed(false)
    if (!opened.current) {
      opened.current = true
      camera.open(target.current(), OPENING)
      return undefined
    }
    const timer = setTimeout(() => camera.to(target.current()), seeking ? WORDS_REST : 0)
    return () => clearTimeout(timer)
    // The heading names every reason to fly; the target is read as it is when it does.
  }, [heading, camera]) // oxlint-disable-line react-hooks/exhaustive-deps
  useStayWhole(
    chart,
    () => opened.current && where.at === 'all' && !strayed && !lookingFor,
    () => camera.to(target.current()),
  )
  useShowsHers(flight, camera)
  const whole = () => {
    setStrayed(false)
    camera.to(all)
  }
  return { strayed: strayed && where.at === 'all', whole }
}
