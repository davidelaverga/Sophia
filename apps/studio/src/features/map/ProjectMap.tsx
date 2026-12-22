// The project as a model of itself (docs/plans/project-map.md): each goal a base, its work and what came of it standing
// on it as far as they are built. A press goes in and the model turns to face the reader, Esc or the path comes out, the
// wheel or a drag moves by hand; the field finds things where they stand, or asks Sophia, and her reading happens on the
// model, by her own light. A prototype behind the map flag (app/map.ts): the Studio's other views are as they were.
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react'
import { EmptyState, ReadNote } from '@sophia/ui'
import type { Snapshot } from '@sophia/contracts'
import type { Identity } from '../../app/dev-identity.ts'
import { accountOf } from '../../app/auth-callback.ts'
import { useCommands } from '../../app/useCommands.ts'
import type { ReadBoard } from '../work/planning/ServedWork.tsx'
import { arranged, type Around } from './around.ts'
import { AroundSheet, type Lit } from './around-view.tsx'
import { roomOf, wholeWith } from './aim.ts'
import type { Camera, View } from './camera.ts'
import type { Found } from './find.ts'
import { LandView } from './land-view.tsx'
import type { Change } from './map-changes.ts'
import { MapField } from './map-field.tsx'
import { useFollowFocus, useMapKeys } from './map-keys.ts'
import type { Chart, Land, Point, Spot } from './map-layout.ts'
import { MapList } from './map-list.tsx'
import { islandNote, type Piece } from './map-model.ts'
import { MapSide } from './map-side.tsx'
import { MapTop, type TasksRead } from './map-top.tsx'
import { lightTelling, overOf, underPages } from './scene/asked.ts'
import { lookBefore, ModelView, type Sight } from './scene/ModelView.tsx'
import { TOP, topOf, type Now } from './scene/solids.ts'
import { useAsk } from './use-ask.ts'
import { useChanges } from './use-changes.ts'
import { atOf, useChart, type At } from './use-chart.ts'
import { useFlights, useView } from './use-flights.ts'
import { useSeek } from './use-seek.ts'
import { placed } from './words.ts'
import { ALL, useWhere, type Where } from './use-where.ts'
import { useWork, type Work as Read } from './use-work.ts'
import './map-tokens.css'
import './map.css'

export interface ProjectMapProps {
  projectId: string
  identity: Identity
  snapshot: Snapshot | undefined
  board: ReadBoard | undefined
  /** The board is on its way, or could not be read: the tasks on the map are missing, not none. */
  boardReading: boolean
  boardFailed: boolean
  retryBoard?: (() => void) | undefined
  /** Editors and admins ask Sophia and decide; viewers look. */
  canAct: boolean
}

export function ProjectMap({ snapshot, ...rest }: ProjectMapProps) {
  if (!snapshot)
    return (
      <section className="map" data-waiting>
        <ReadNote className="map-note">Drawing the map…</ReadNote>
      </section>
    )
  return <Stage snapshot={snapshot} {...rest} />
}

type StageProps = ProjectMapProps & { snapshot: Snapshot }

/** What she is at, or what a finished report rests on, with each page at its place on this stage. */
type Work = Omit<Read, 'pages'> & { pages: readonly Around[] }

function useArranged(read: Read, view: View): Work {
  const { pages, keeping } = read
  const { w, h } = roomOf(view)
  const around = useMemo(() => arranged(pages, { w, h }, keeping), [pages, w, h, keeping])
  return { ...read, pages: around }
}

/** What is around the piece that is open, and which of it is pointed at. */
function useAround(read: Read, view: View, at: At) {
  const work = useArranged(read, view)
  const [id, set] = useState<string | null>(null)
  const lit: Lit = { id, set }
  // Its goal's own words are there to be read only where all of its base is in sight.
  const withBase = useMemo(() => at.spot !== null && wholeWith(at.spot, at.land, view) !== null, [at, view])
  return { work, lit, withBase }
}

/** The model's canvas, told every look; or that it can't be drawn here. */
function useSight() {
  const sight = useRef<Sight>({ scene: null, last: null })
  const [flat, setFlat] = useState(false)
  const seen = useCallback((c: Camera, view: View) => {
    sight.current.last = { c, view }
    sight.current.scene?.look(c, view)
  }, [])
  const onFlat = useCallback(() => setFlat(true), [])
  return { sight, flat, seen, onFlat }
}

/** The goal and the piece looked at, and the one under the pointer, by name. */
const named = (at: At, pointed: Spot | null) => ({
  land: at.land?.island.id ?? null,
  chosen: at.spot?.piece.key ?? null,
  pointed: pointed?.piece.key ?? null,
})

interface Asked extends ReturnType<typeof named> {
  chart: Chart
  found: readonly { key: string }[] | null
  work: Work
}

const NONE: ReadonlySet<string> = new Set()

/** What is asked of the model now: a new answer only when one of its parts changes. */
function useNow({ chart, land, chosen, pointed, found, work }: Asked): Now {
  const { sheet, own, pages, phase } = work
  const making = work.light && sheet ? sheet.piece.key : null
  const opened = pages.length
  const { low, read } = useMemo(() => {
    const all = chart.lands.flatMap((l) => l.spots)
    const stay = phase === 'over' ? NONE : own
    const under = new Set(sheet && pages.length > 0 ? underPages(sheet, pages, all, stay) : NONE)
    return { low: under, read: new Set([...own].filter((key) => !under.has(key))) }
  }, [chart, sheet, own, pages, phase])
  return useMemo(
    () => ({
      land,
      chosen,
      pointed,
      found: found && new Set(found.map((f) => f.key)),
      read,
      making: making === null ? null : { key: making, opened },
      low,
    }),
    [land, chosen, pointed, found, read, making, opened, low],
  )
}

type Charted = ReturnType<typeof useChart>

interface Looking extends Charted, ReturnType<typeof useWhere> {
  stage: RefObject<HTMLElement | null>
  at: At
  /** What the field's words find; null while they find nothing in particular. */
  shown: readonly Found[] | null
  /** How many rows the field's words offer; null while nothing is typed. */
  rows: number | null
}

/** How the map is looked at: what is at work or open on it, with what is around that, and the flights there. */
function useLooking(on: Looking, { snapshot, projectId, identity }: StageProps) {
  const { stage, chart, spots, records, where, go, at, rows, shown: found } = on
  const model = useSight()
  const { flat, seen } = model
  const { size, view } = useView(stage, at.spot !== null, rows, flat)
  const before = useCallback(() => lookBefore(stage.current), [stage])
  const read = useWork({ snapshot, chart, chosen: at.spot?.piece ?? null, records, projectId, identity })
  const flight = {
    stage,
    chart,
    spots,
    where,
    at,
    work: read,
    found,
    seeking: rows !== null,
    size,
    view,
    go,
    flat,
    seen,
    before,
  }
  return { model, ...useAround(read, view, at), ...useFlights(flight) }
}

/** Where the person is on the map, what is with it, and how they move. */
function useStage(props: StageProps) {
  const { snapshot, board, projectId, identity, canAct } = props
  const stage = useRef<HTMLElement>(null)
  const [listed, setListed] = useState(false)
  const charted = useChart(snapshot, board)
  const { islands, chart, spots } = charted
  const { where, go } = useWhere()
  const at = useMemo(() => atOf(where, chart), [where, chart])
  const { seek, setWords, pointed, goal, setPointed, shown } = useSeek(islands, spots, canAct)
  const rows = seek.words.trim() === '' ? null : seek.choices.length
  const pressed = useFollowFocus(stage, where)
  const { strayed, whole, ...looked } = useLooking({ ...charted, stage, where, go, at, rows, shown }, props)
  const { work } = looked
  const press = useCallback(
    (to: Where) => {
      pressed.current = true
      // What was gone to takes the column, so the words that led to it are done.
      setPointed(null)
      setWords('')
      go(to)
    },
    [go, pressed, setPointed, setWords],
  )
  const openPiece = useCallback((piece: Piece) => press({ at: 'piece', key: piece.key }), [press])
  const tasks = tasksRead(props)
  const free = where.at === 'all' && rows === null && !work.light && !listed
  const changes = useChanges({ chart, projectId, account: accountOf(identity), tasks: tasks.state, free })
  const out = () => {
    if (changes.now) return changes.end()
    if (strayed) whole()
    else press(at.spot && at.land ? { at: 'island', id: at.land.island.id } : ALL)
    return undefined
  }
  // Esc is the map's only where there is somewhere to step out to.
  const leave = changes.now || strayed || at.land || at.spot ? out : null
  const now = useNow({ ...named(at, pointed), chart, found: shown, work })
  const seen = { ...charted, ...looked, stage, where, at, now }
  const field = { seek, seeking: rows !== null, pointed, goal, setPointed }
  return {
    ...seen,
    ...field,
    listed,
    setListed,
    tasks,
    changes,
    press,
    openPiece,
    out,
    leave,
    whole: strayed ? whole : null,
  }
}

type OnStage = ReturnType<typeof useStage>

function Stage(props: StageProps) {
  const on = useStage(props)
  const { stage, chart, spots, where, at, work, press, openPiece, listed, setListed } = on
  const keys = useMapKeys(stage, chart, at, on.leave)
  const { asking, ask, arrived, taken } = useAsk({ projectId: props.projectId, identity: props.identity, spots })
  useEffect(() => {
    if (!arrived) return
    taken()
    openPiece(arrived.piece)
  }, [arrived, taken, openPiece])
  return (
    <section
      ref={stage}
      className="map"
      aria-label={`Map of ${props.snapshot.title}`}
      data-at={where.at}
      data-flat={on.model.flat || undefined}
      data-seeking={on.seeking || undefined}
      data-finding={on.now.found ? '' : undefined}
      data-working={work.light ? '' : undefined}
      data-around={at.spot && work.pages.length > 0 ? '' : undefined}
      data-whole={on.withBase || undefined}
      onKeyDown={keys}
    >
      <Model on={on} />
      <Lands on={on} listed={listed} />
      <OnTheMap on={on} />
      <span className="sr-only" role="status">
        {heard(work) || told(on.changes)}
      </span>
      <Planted on={on} />
      <MapTop {...{ at, press }} islands={on.islands} whole={on.whole} tasks={on.tasks} changes={on.changes} />
      {listed && <Listed on={on} />}
      {chart.lands.length > 0 && <AsWhat listed={listed} turn={() => setListed(!listed)} />}
      <Field on={on} asking={asking} onAsk={props.canAct ? ask : undefined} />
      <Side on={on} {...props} />
    </section>
  )
}

const tasksRead = ({ boardReading, boardFailed, retryBoard }: ProjectMapProps): TasksRead => ({
  state: boardFailed ? 'failed' : boardReading ? 'reading' : 'here',
  retry: retryBoard,
})

function Model({ on }: { on: OnStage }) {
  const { spots, work, now, model, changes } = on
  const { sheet, pages, own, light, phase } = work
  const change = changes.now?.change
  const over = useMemo(() => {
    const asked = overOf({ sheet, pages, own, light, gathering: phase === 'gathering' }, spots, now)
    if (light || !change) return asked
    const at = change.spot ?? byName(change.land)
    return { ...asked, light: lightTelling(at, change.spot?.h ?? 0, change.spot ? topOf(change.spot.piece, now) : TOP) }
  }, [sheet, pages, own, light, phase, spots, now, change])
  if (model.flat) return null
  return <ModelView sight={model.sight} onFlat={model.onFlat} chart={changes.drawn} {...{ now, over }} />
}

function Lands({ on, listed }: { on: OnStage; listed: boolean }) {
  const { chart, at, now, press, openPiece, setPointed, changes } = on
  const here = at.land?.island.id ?? null
  if (chart.lands.length === 0)
    return (
      <EmptyState className="map-note map-none">Goals, and what Sophia makes for them, will be drawn here.</EmptyState>
    )
  return (
    <ul className="lands" inert={listed}>
      {changes.drawn.lands.map((land, i) => (
        <LandView
          key={land.island.id}
          {...{ land, now }}
          order={i}
          on={here === land.island.id}
          aside={here !== null && here !== land.island.id}
          onEnter={() => press({ at: 'island', id: land.island.id })}
          onOpen={openPiece}
          onPoint={setPointed}
        />
      ))}
    </ul>
  )
}

const AsWhat = ({ listed, turn }: { listed: boolean; turn: () => void }) => (
  <button type="button" className="map-as pill" onClick={turn}>
    {listed ? 'As a map' : 'As a list'}
  </button>
)

const Listed = ({ on }: { on: OnStage }) => (
  <MapList islands={on.islands} chosen={on.at.spot?.piece.key ?? null} found={on.now.found} onOpen={on.openPiece} />
)

interface FieldProps {
  on: OnStage
  asking: ReturnType<typeof useAsk>['asking']
  onAsk: ((question: string, goalId: string | null) => Promise<void>) | undefined
}

/** The one field beside the map; a question asked inside a goal is about that goal. */
function Field({ on, asking, onAsk }: FieldProps) {
  const field = useRef<HTMLInputElement>(null)
  const goal = on.at.land?.island.goal ?? null
  useCommands([{ id: 'map-find', words: 'Find on the map', group: 'do', key: '/', run: () => field.current?.focus() }])
  return (
    <MapField
      {...{ field, asking }}
      seek={on.seek}
      onOpen={(f) => on.press(f.piece ? { at: 'piece', key: f.key } : { at: 'island', id: f.island.id })}
      onAsk={onAsk ? (question) => void onAsk(question, goal?.id ?? null) : undefined}
      about={goal?.title ?? null}
    />
  )
}

function Side({ on, projectId, identity, canAct, board, snapshot }: StageProps & { on: OnStage }) {
  const { at, work, records, press, out, lit } = on
  if (!at.spot || !at.land) return null
  const { piece } = at.spot
  return (
    <MapSide
      {...{ projectId, identity, canAct, board, piece }}
      island={at.land.island}
      sources={work.sources}
      task={work.phase === 'over' ? undefined : work.task}
      from={piece.kind === 'report' ? snapshot.work.find((t) => t.id === piece.taskId) : undefined}
      own={records.key}
      lit={lit}
      onOpen={(key) => press({ at: 'piece', key })}
      onClose={out}
    />
  )
}

/** What a screen reader hears of her work: that it began, and that the report is out. */
function heard(work: Pick<Work, 'task' | 'sheet' | 'phase'>): string {
  if (!work.task || !work.sheet) return ''
  return work.phase === 'reading' ? 'Sophia is researching' : `The report is ready: ${work.sheet.piece.title}`
}

/** And what she tells changed, as each happens. */
const told = ({ now }: OnStage['changes']): string => (now?.shown ? `${now.change.title}: ${now.change.says}` : '')

/** Sophia at work on the map, or what a finished report rests on: the pages, and her words. */
function OnTheMap({ on }: { on: OnStage }) {
  const { work, now, lit, press } = on
  const { sheet, pages, phase, says } = work
  if (!sheet) return null
  const z = topOf(sheet.piece, now)
  return (
    <div className="map-work" data-phase={phase}>
      <AroundSheet
        spot={sheet}
        z={z}
        pages={pages}
        gathering={phase === 'gathering'}
        label={phase === 'over' ? 'What it cites' : 'What Sophia is reading'}
        lit={lit}
        onOpen={(key) => press({ at: 'piece', key })}
      />
      {says && (
        <p className="map-says" {...placed(sheet, z)}>
          <span key={says}>{says}</span>
        </p>
      )}
    </div>
  )
}

/** Where a goal's own label is planted: by the corner its name is printed at. */
const byName = ({ name }: Land) => ({ x: name.x + 90, y: name.y + 24 })

/**
 * The one name standing over the model. From afar a piece can't be read, so under the pointer it says its own; while
 * something is looked for it is what the picked row names, with its goal.
 */
function Planted({ on }: { on: OnStage }) {
  const { chart, at, now, pointed, goal, changes } = on
  if (changes.now)
    return changes.now.shown ? (
      <Told change={changes.now.change} inside={changes.now.change.land === at.land} now={now} />
    ) : null
  if (pointed) {
    const land = chart.lands.find((l) => l.spots.some((s) => s.piece.key === pointed.piece.key))
    // Inside its goal it can be read where it is.
    if (!now.found && land === at.land) return null
    const under = now.found ? land?.island.title : pointed.piece.note
    return <Tag at={pointed} z={topOf(pointed.piece, now)} title={pointed.piece.title} under={under} />
  }
  const land = now.found && goal ? chart.lands.find((l) => l.island === goal) : undefined
  return land ? <Tag at={byName(land)} z={TOP} title={land.island.title} under={islandNote(land.island)} /> : null
}

/** What changed, over where it did; from afar it stands clear of its goal, whose name is read with it. */
function Told({ change, inside, now }: { change: Change; inside: boolean; now: Now }) {
  const { spot, land, title, says, mark } = change
  const under = (
    <span className="map-told" data-standing={mark ?? undefined}>
      <span className="piece-mark" data-standing={mark ?? 'done'} />
      {says}
    </span>
  )
  const at = spot ? { at: spot, z: topOf(spot.piece, now) } : { at: byName(land), z: TOP }
  return <Tag key={change.key} {...at} title={title} under={under} over={inside ? 0 : at.at.y - land.box.top} telling />
}

interface TagProps {
  at: Point
  z: number
  title: string
  under: ReactNode
  telling?: boolean
  /** How much of its goal is behind its place, in the map's units: a label that is told stands clear of it. */
  over?: number
}

function Tag({ at, z, title, under, telling, over = 0 }: TagProps) {
  return (
    <span
      className="map-tip"
      {...placed(at, z)}
      style={{ ['--over' as string]: over }}
      data-telling={telling}
      aria-hidden
    >
      <b>{title}</b>
      {under}
    </span>
  )
}
