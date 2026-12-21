// Where the camera goes by itself (docs/plans/project-map.md): to where the person is, to what the field's words find, and
// with Sophia to what she is reading. A move by hand is left where it is, and beside a piece it keeps the camera.
import { useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { aimAt, inShot, viewOf } from './aim.ts'
import { landInSight, type Camera, type View } from './camera.ts'
import { MOST_FOUND, type Found } from './find.ts'
import { boxAround, type Box, type Chart, type Spot } from './map-layout.ts'
import { useCamera } from './use-camera.ts'
import type { At } from './use-chart.ts'
import { ALL, placeKey, type Where } from './use-where.ts'
import type { Work } from './use-work.ts'

/** The stage's size, followed as it changes. */
function useSize(stage: RefObject<HTMLElement | null>) {
  const [size, setSize] = useState<{ w: number; h: number } | null>(null)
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
    if (f.piece) return spot ? [boxAround([spot])] : []
    return chart.lands.filter((l) => l.island.id === f.island.id).map((l) => l.box)
  })

/** How long the words rest before the map moves to show what they found: it lights at once, and moves once they settle. */
const WORDS_REST = 320
const OPENING = 1500

export interface Flight {
  stage: RefObject<HTMLElement | null>
  chart: Chart
  spots: ReadonlyMap<string, Spot>
  where: Where
  at: At
  work: Work
  found: readonly Found[] | null
  go: (to: Where, how?: 'press' | 'hand') => void
  /** The model can't be drawn here, so the map is its flat plan. */
  flat: boolean
  /** Told of every look, to draw it. */
  seen: (c: Camera, view: View) => void
}

/** The whole map moved by hand, and the way back to seeing all of it. */
export interface Strayed {
  strayed: boolean
  whole: () => void
}

/** What of the stage is free to look through, with a panel beside it or the field's list over it. */
function useView(
  stage: RefObject<HTMLElement | null>,
  { panel, list }: { panel: boolean; list: number },
  flat: boolean,
) {
  const size = useSize(stage)
  // One line for each thing found, and one to ask Sophia instead.
  const lines = list > 0 ? Math.min(list, MOST_FOUND) + 1 : 0
  const view = useMemo(
    () => ({ ...viewOf(size ?? { w: 1200, h: 800 }, { panel, list: lines }), flat }),
    [size, panel, lines, flat],
  )
  return { size, view }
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

/** Flies to where the person is, whenever that changes, or what is with it does; a move by hand is left where it is. */
export function useFlights({ stage, chart, spots, where, at, work, found, go, flat, seen }: Flight): Strayed {
  const { size, view } = useView(stage, { panel: at.spot !== null, list: found?.length ?? 0 }, flat)
  const all = useMemo(() => aimAt({ land: null, spot: null, with: [], found: null }, chart, view), [chart, view])
  const byHand = useRef<string | null>(null)
  // Where the person took the camera in their own hand beside a piece: it is theirs until they go somewhere else.
  const theirs = useRef<string | null>(null)
  const [strayed, setStrayed] = useState(false)
  const onRest = (c: Camera) => {
    if (at.spot) {
      theirs.current = placeKey(where)
      return
    }
    const land = landInSight(c, chart)
    const next: Where = land ? { at: 'island', id: land.island.id } : ALL
    setStrayed(!land)
    // Still looking from afar: nothing changes, so there is no change to leave unanswered.
    if (placeKey(next) === placeKey(where)) return
    byHand.current = placeKey(next)
    go(next, 'hand')
  }
  const camera = useCamera(stage, { view, box: chart.box, least: all.k * 0.8, seen }, onRest)
  const shot = inShot(work)
  const own = shot.keys.filter((k) => k !== at.spot?.piece.key)
  const lookingFor = found && found.length > 0 ? found.map((f) => f.key).join(',') : ''
  const heading = `${placeKey(where)}|${work.phase}|${own.join(',')}|${lookingFor}|${String(size?.w)}x${String(size?.h)}|${String(flat)}`
  const target = useRef<Camera>(all)
  const opened = useRef(false)
  useEffect(() => {
    const others = own.flatMap((k) => spots.get(k) ?? [])
    const boxes = found && found.length > 0 ? boxesOf(found, chart, spots) : null
    target.current = aimAt({ ...at, with: others, must: shot.must, found: boxes }, chart, view)
  })
  useEffect(() => {
    if (!size) return undefined
    if (byHand.current !== null) {
      byHand.current = null
      return undefined
    }
    if (theirs.current === placeKey(where) && !lookingFor) return undefined
    theirs.current = null
    setStrayed(false)
    if (!opened.current) {
      opened.current = true
      camera.to({ ...target.current, k: target.current.k * 0.8 }, 0)
      camera.to(target.current, OPENING)
      return undefined
    }
    const timer = setTimeout(() => camera.to(target.current), lookingFor ? WORDS_REST : 0)
    return () => clearTimeout(timer)
    // The heading names every reason to fly; the target is read as it is when it does.
  }, [heading, camera]) // oxlint-disable-line react-hooks/exhaustive-deps
  useStayWhole(
    chart,
    () => opened.current && where.at === 'all' && !strayed && !lookingFor,
    () => camera.to(target.current),
  )
  const whole = () => {
    setStrayed(false)
    camera.to(all)
  }
  return { strayed: strayed && where.at === 'all', whole }
}
