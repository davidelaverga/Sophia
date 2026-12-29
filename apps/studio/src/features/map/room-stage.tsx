// A section's own part of the one room (world/): the model as it is seen from this section's side of the table, with only
// what the section is about standing on it, and her light in its place there. What a person points at in the section's list
// steps forward on the model, and a press on the model opens the map there. Seen only: each section says all of it in its
// own words, and the way to the map is in the bar. SectionStage.tsx has a project's sections, PlaceStage.tsx the two places.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { HerLamp } from './HerLamp.tsx'
import { fit, onMap, type Camera, type View } from './camera.ts'
import type { Way } from './cross.ts'
import type { Chart, Land, Point } from './map-layout.ts'
import { Goals, Name, useHover, type Over } from './table-name.tsx'
import { stemOf, underPoint, type Under } from './table.ts'
import { lookBefore, ModelView, type Sight } from './scene/ModelView.tsx'
import { wholeOf, type Now } from './scene/solids.ts'
import { useGaze, type Look } from './use-camera.ts'
import { useTurns, type Ways } from './use-turns.ts'
import { hashOf } from './use-where.ts'
import { pointedBy, standsIn, type Section } from './world/sections.ts'
import { layFor, lookOf, SEATED } from './set/place.ts'
import { useSet } from './set/use-set.ts'
import { useLampOf } from './world/lamp.ts'
import { POSES, TALL } from './world/poses.ts'
import './map-tokens.css'
import './home-table.css'
import './section-stage.css'
import './door.css'

/** How much of its head a section gives the model: at a desk what is beside its name, on a phone the whole width over it. */
const PHONE = 760
const ROOM = { from: 0.38, side: 26, top: 26, bottom: 24 }
/** Where the model has the height of the window beside a list, from where across it: section-stage.css has the list's. */
const BESIDE: Partial<Record<Section, number>> = { goals: 0.45, projects: ROOM.from, personal: ROOM.from }

interface Size {
  w: number
  h: number
  /** On a phone, where the model's strip begins under what the section says first (section-stage.css). */
  from: number
}

/** Where a person's projects are the canvas: under the head, all across. */
const SPREAD = { side: 44, top: 76, bottom: 52 }

type Clear = View['clear']

/** Beside a list, or, on a phone, under it. */
const besideOf = (beside: number, stage: { w: number; h: number }, phone: boolean, over: number): Clear => ({
  left: phone ? 16 : stage.w * beside,
  right: ROOM.side,
  top: stage.h * (phone ? 0.5 : over),
  bottom: 60,
})

function clearOf(section: Section, { from, ...stage }: Size): Clear {
  // Under her light and the words beneath it, over the dock.
  if (section === 'studio') return { left: 40, right: 40, top: stage.h * 0.75, bottom: 72 }
  const phone = stage.w <= PHONE
  const beside = BESIDE[section]
  // On a phone Goals has the strip the other sections have; the two places, the whole width under their list.
  if (beside !== undefined && !(phone && section === 'goals'))
    return besideOf(beside, stage, phone, section === 'goals' ? 0.16 : 0.24)
  const { top, bottom, side } = ROOM
  if (phone) return { left: 16, right: 16, top: from, bottom }
  return { left: stage.w * ROOM.from, right: side, top, bottom }
}

function viewOf(section: Section, size: Size, look?: Chart['look']): View {
  const { w, h } = size
  const tall = Math.max(window.innerHeight, window.innerWidth * 0.6)
  if (!look) return { w, h, tall, pose: POSES[section], clear: clearOf(section, size) }
  const bar = document.querySelector('.places-bar')?.clientHeight ?? 0
  const { side, top, bottom } = SPREAD
  return {
    w,
    h,
    tall: tall * (look.lens ?? 1),
    pose: look.pose,
    clear: { left: side, right: side, top: bar + top, bottom },
  }
}

/** The head's size, followed as it changes. */
function useStageView(stage: RefObject<HTMLElement | null>, section: Section, look: Chart['look']): View | null {
  const [size, setSize] = useState<Size | null>(null)
  useLayoutEffect(() => {
    const el = stage.current
    if (!el) return undefined
    const read = () => {
      const from = parseFloat(getComputedStyle(el).getPropertyValue('--ws-from')) || 0
      const next = { w: el.clientWidth, h: el.clientHeight, from }
      setSize((was) => (was?.w === next.w && was.h === next.h && was.from === from ? was : next))
    }
    read()
    const sizes = new ResizeObserver(read)
    sizes.observe(el)
    return () => sizes.disconnect()
  }, [stage])
  return useMemo(() => size && viewOf(section, size, look), [section, size, look])
}

const NONE: ReadonlySet<string> = new Set()
const STILL = { arcs: [], light: null, busy: false, named: false }
const NO_VIEW: View = { w: 1, h: 1, clear: { left: 0, top: 0, right: 0, bottom: 0 } }
/** How long the eye takes round the table, from the last section to this one. */
const TURNS = 1150

/** The eye goes to this section's side of the table, from wherever the last one left it. */
function useStageLook(
  stage: RefObject<HTMLElement | null>,
  chart: Chart,
  view: View | null,
  {
    section,
    told,
    around,
    over,
    on,
  }: Pick<RoomStageProps, 'section' | 'told' | 'around' | 'over'> & { on: Look | null },
) {
  const page = useRef<HTMLElement | null>(null)
  useLayoutEffect(() => {
    page.current = document.body
  }, [])
  const sight = useRef<Sight>({ scene: null, last: null })
  const tell = useRef(told)
  useLayoutEffect(() => {
    tell.current = told
  })
  const seen = useCallback((c: Camera, v: View) => {
    sight.current.last = { c, view: v }
    sight.current.scene?.look(c, v)
    tell.current?.(c, v)
  }, [])
  const before = useCallback(() => lookBefore(stage.current), [stage])
  const gaze = useGaze(stage, page, { view: view ?? NO_VIEW, seen, before })
  const aim = useMemo(
    () =>
      on?.c ??
      (view &&
        fit(chart.lands.length > 0 ? chart.lands.map((l) => l.box) : [chart.box], view, {
          most: chart.look?.most ?? (section === 'studio' ? 0.34 : 0.46),
        })),
    [chart, view, section, on],
  )
  useTurns(useWays(stage, chart, view, { sight, around, over }), gaze, aim)
  const last = useRef<{ section: Section; since: number } | null>(null)
  // Told what it shows by the person, it goes there; made larger or smaller by the page, it is there.
  const moves = chart.look !== undefined
  useEffect(() => {
    if (!aim) return
    const now = performance.now()
    const was = last.current
    last.current = was?.section === section ? was : { section, since: now }
    if (was?.section !== section) gaze.open(aim, TURNS)
    // The page took another shape while the eye was on its way: it goes on to there.
    else gaze.to(aim, moves || now - was.since < TURNS ? undefined : 0)
  }, [gaze, aim, section, moves])
  return sight
}

/** The project nearest to a point of the floor: over any part of the room there is one to come nearer to. */
function nearestTo({ lands }: Chart, { x, y }: Point): Land | null {
  const away = ({ box }: Land) =>
    Math.hypot(Math.max(box.left - x, 0, x - box.right), Math.max(box.top - y, 0, y - box.bottom))
  return lands.filter((l) => l.form === 'ground').toSorted((a, b) => away(a) - away(b))[0] ?? null
}

/** Where a turn of the wheel leads from here: out to what is around it, or into the project under the pointer. */
function useWays(
  stage: RefObject<HTMLElement | null>,
  chart: Chart,
  view: View | null,
  { sight, around, over }: Pick<RoomStageProps, 'around' | 'over'> & { sight: RefObject<Sight> },
): Ways | null {
  // The one it began to come nearer to stays the one, whatever comes under the pointer on the way.
  const into = useRef<Land | null>(null)
  if (!around || !view) return null
  const landAt = (at: Point) => {
    const [look, box] = [sight.current.last, stage.current?.getBoundingClientRect()]
    return look && box ? nearestTo(chart, onMap(look.c, look.view, { x: at.x - box.left, y: at.y - box.top })) : null
  }
  return {
    way: (farther, at) => {
      if (farther) return around.out
      const land = (into.current ??= landAt(at))
      return land && { to: null, go: () => around.into(land) }
    },
    nearer: () => {
      over?.(into.current)
      return into.current && fit([into.current.box], view, { most: 1 })
    },
    back: () => {
      into.current = null
      over?.(null)
    },
  }
}

/** What the person points at in the section's own list, on the model. */
function usePointed(chart: Chart): Under | null {
  const [on, setOn] = useState<Under | null>(null)
  useEffect(() => {
    const point = (e: Event) => {
      const next = e.target instanceof Element ? pointedBy(e.target, chart) : null
      setOn((was) => (was?.land === next?.land && was?.spot === next?.spot ? was : next))
    }
    document.addEventListener('pointerover', point)
    document.addEventListener('focusin', point)
    return () => {
      document.removeEventListener('pointerover', point)
      document.removeEventListener('focusin', point)
    }
  }, [chart])
  // What it was on may be of a chart since read again.
  return on && chart.lands.includes(on.land) ? on : null
}

/** What stands on the model in this section, and which of it steps forward. */
function useStands(section: Section, chart: Chart, on: Under | null, under: Under | null): Now {
  const low = useMemo(() => standsIn(section, chart), [section, chart])
  // Among a person's projects, the one under the pointer steps forward whole.
  const forth = on ?? (under?.land.of ? under : null)
  const [land, chosen] = [forth ? wholeOf(forth.land) : null, on?.spot?.piece.key ?? null]
  const pointed = under?.spot?.piece.key ?? null
  return useMemo(
    () => ({
      land,
      chosen,
      pointed,
      found: null,
      read: chosen === null ? NONE : new Set([chosen]),
      making: null,
      low,
      tall: TALL,
      bare: true,
    }),
    [land, chosen, pointed, low],
  )
}

/** Every section but the map stands in the room by this: what of the model it shows, from its own side of it. */
export interface RoomStageProps {
  section: Section
  chart: Chart
  /** Told of a press on the model: the map's address there, and what was pressed. */
  open: (hash: string, land: Land) => void
  /** Told of every look, for what of the page is written on the model. */
  told?: ((c: Camera, view: View) => void) | undefined
  /** Where one comes to from here who goes on going farther, and who comes nearer to one of what stands here. */
  around?: { out: Way; into: (land: Land) => void } | undefined
  /** Told what the pointer is over. */
  over?: ((land: Land | null) => void) | undefined
}

/** In its room the Studio has the model on the table, seen from one's own seat there. */
function useTable(section: Section, chart: Chart, size: View | null): Look | null {
  // The model leaves the table once there are people: it goes as large as it lay there.
  const [box, setBox] = useState(chart.box)
  if (chart.lands.length > 0 && chart.box !== box) setBox(chart.box)
  // Clear or not it is the same room (one-place-two-ways.md): only what furnishes it goes.
  const place = useSet(section === 'studio', box)
  const [w, h] = [size?.w ?? 0, size?.h ?? 0]
  return useMemo(
    () => (place && w > 0 ? lookOf(place, SEATED[place.which], layFor(box), { w, h }) : null),
    [place, w, h, box],
  )
}

export function RoomStage({ section, chart, open, told, over, around }: RoomStageProps) {
  const stage = useRef<HTMLDivElement>(null)
  const own = useStageView(stage, section, chart.look)
  const table = useTable(section, chart, own)
  const view = table?.view ?? own
  const sight = useStageLook(stage, chart, view, { section, told, around, over, on: table })
  const drawn = useRef<Now | null>(null)
  const find = (px: { x: number; y: number }): Over | null => {
    // In the Studio's room the person's own eye may have it (set/look.ts).
    const look = table ? lookBefore(stage.current) : sight.current.last
    const box = stage.current?.getBoundingClientRect()
    if (table) return null
    if (!look || !box || !drawn.current) return null
    const on = underPoint(look.c, look.view, { x: px.x - box.left, y: px.y - box.top }, chart, drawn.current)
    return on && { ...on, stem: stemOf(look.c, look.view, on, drawn.current) }
  }
  const under = useHover(stage, find, (u) => open(placeOf(u), u.land))
  const land = under?.land ?? null
  useEffect(() => over?.(land), [over, land])
  const on = usePointed(chart)
  const now = useStands(section, chart, on, under)
  useEffect(() => {
    drawn.current = now
  })
  return (
    <div ref={stage} className="ws-stage" data-on={under !== null || undefined}>
      <ModelView sight={sight} chart={chart} now={now} over={STILL} onFlat={nothing} goes={GOES} of={section} />
      <Names {...{ section, chart, under }} lit={(under ?? on)?.land.island.id ?? null} />
    </div>
  )
}

/** What the model says of itself: its goals' names, and that of what is under the pointer; a project says only its own. */
function Names(props: { section: Section; chart: Chart; under: Over | null; lit: string | null }) {
  const { section, chart, under, lit } = props
  const named = section !== 'studio' && !chart.look
  return (
    <>
      {named && <Goals chart={chart} lit={lit} right={POSES[section].turn > 0} />}
      {under && under.land.of === undefined && <Name key={under.spot?.piece.key ?? under.land.island.id} {...under} />}
    </>
  )
}

/** Her light is beside the section's name; in the Studio it is the room's own. */
export function Lamp({ section }: { section: Section }) {
  useLampOf(section === 'studio' ? '.room-stage > .light' : '.ws-lamp')
  return section === 'studio' ? null : <HerLamp className="ws-lamp" />
}

const nothing = () => undefined
/** The model goes up with the page, until it is out of sight; the room stays. */
const GOES = 640

const placeOf = ({ land, spot }: Under): string =>
  hashOf(spot ? { at: 'piece', key: spot.piece.key } : { at: 'island', id: land.island.id })
