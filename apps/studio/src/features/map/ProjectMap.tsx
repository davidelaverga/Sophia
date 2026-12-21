// The project as a model of itself (docs/plans/project-map.md): each goal a base, its work and what came of it standing
// on it as far as they are built. A press goes in and the model turns to face the reader, Esc or the path comes out, the
// wheel or a drag moves by hand; the field finds things where they stand, or asks Sophia, and her reading happens on the
// model, by her own light. A prototype behind the map flag (app/map.ts): the Studio's other views are as they were.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { EmptyState, ReadNote } from '@sophia/ui'
import type { Snapshot } from '@sophia/contracts'
import type { Identity } from '../../app/dev-identity.ts'
import { useCommands } from '../../app/useCommands.ts'
import type { ReadBoard } from '../work/planning/ServedWork.tsx'
import { AroundSheet } from './around-view.tsx'
import type { Camera, View } from './camera.ts'
import { LandView, placeAt } from './land-view.tsx'
import { MapField } from './map-field.tsx'
import { useFollowFocus, useMapKeys } from './map-keys.ts'
import type { Chart, Land, Point, Spot } from './map-layout.ts'
import { MapList } from './map-list.tsx'
import { islandNote, type Piece } from './map-model.ts'
import { MapSide } from './map-side.tsx'
import { MapTop, type TasksRead } from './map-top.tsx'
import { overOf, underPages } from './scene/asked.ts'
import { ModelView, type Sight } from './scene/ModelView.tsx'
import { TOP, topOf, type Now } from './scene/solids.ts'
import { useAsk } from './use-ask.ts'
import { atOf, useChart, type At } from './use-chart.ts'
import { useFlights } from './use-flights.ts'
import { useSeek } from './use-seek.ts'
import { ALL, useWhere, type Where } from './use-where.ts'
import { useWork, type Work } from './use-work.ts'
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

/** What is asked of the model now: a new answer only when one of its parts changes. */
function useNow({ chart, land, chosen, pointed, found, work }: Asked): Now {
  const { sheet, own } = work
  const making = work.light && sheet ? sheet.piece.key : null
  const opened = work.pages.length
  const low = useMemo(() => {
    const base = sheet && opened > 0 ? chart.lands.find((l) => l.spots.includes(sheet)) : undefined
    return new Set(sheet && base ? underPages(sheet, base.spots, own) : [])
  }, [chart, sheet, own, opened])
  return useMemo(
    () => ({
      land,
      chosen,
      pointed,
      found: found && new Set(found.map((f) => f.key)),
      read: own,
      making: making === null ? null : { key: making, opened },
      low,
    }),
    [land, chosen, pointed, found, own, making, opened, low],
  )
}

/** Where the person is on the map, what is with it, and how they move. */
function useStage({ snapshot, board, projectId, identity, canAct }: StageProps) {
  const stage = useRef<HTMLElement>(null)
  const { islands, chart, spots, records } = useChart(snapshot, board)
  const { where, go } = useWhere()
  const at = useMemo(() => atOf(where, chart), [where, chart])
  const { seek, setWords, pointed, goal, setPointed, shown } = useSeek(islands, spots, canAct)
  const seeking = seek.words.trim() === '' ? null : seek.choices.length
  const work = useWork({ snapshot, chart, chosen: at.spot?.piece ?? null, records, projectId, identity })
  const pressed = useFollowFocus(stage, where)
  const model = useSight()
  const { flat, seen: onLook } = model
  const flight = { stage, chart, spots, where, at, work, found: shown, seeking, go, flat, seen: onLook }
  const { strayed, whole } = useFlights(flight)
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
  const out = () => {
    if (strayed) whole()
    else press(at.spot && at.land ? { at: 'island', id: at.land.island.id } : ALL)
  }
  // Esc is the map's only where there is somewhere to step out to.
  const leave = strayed || at.land || at.spot ? out : null
  const now = useNow({ ...named(at, pointed), chart, found: shown, work })
  const seen = { islands, chart, spots, records, where, at, work, now, model }
  return {
    ...seen,
    stage,
    seek,
    seeking: seeking !== null,
    pointed,
    goal,
    setPointed,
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
  const { stage, chart, spots, where, at, work, press, openPiece } = on
  const [listed, setListed] = useState(false)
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
      onKeyDown={keys}
    >
      <Model on={on} />
      <Lands on={on} listed={listed} />
      <OnTheMap work={work} now={on.now} />
      <span className="sr-only" role="status">
        {heard(work)}
      </span>
      <Planted on={on} />
      <MapTop {...{ at, press }} islands={on.islands} whole={on.whole} tasks={tasksRead(props)} />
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

/** How much of a page's place around a sheet a phone has room for: map.css's own `--reach`. */
const REACH = { desk: 1, phone: 0.56 }

function Model({ on }: { on: OnStage }) {
  const { chart, spots, work, now, model } = on
  const { sheet, pages, own, light } = work
  const over = useMemo(() => {
    const phone = window.matchMedia('(max-width: 720px)').matches
    return overOf({ sheet, pages, own, light }, spots, now, phone ? REACH.phone : REACH.desk)
  }, [sheet, pages, own, light, spots, now])
  if (model.flat) return null
  return <ModelView sight={model.sight} onFlat={model.onFlat} {...{ chart, now, over }} />
}

function Lands({ on, listed }: { on: OnStage; listed: boolean }) {
  const { chart, at, now, press, openPiece, setPointed } = on
  const here = at.land?.island.id ?? null
  if (chart.lands.length === 0)
    return (
      <EmptyState className="map-note map-none">Goals, and what Sophia makes for them, will be drawn here.</EmptyState>
    )
  return (
    <ul className="lands" inert={listed}>
      {chart.lands.map((land, i) => (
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
  const { at, work, records, press, out } = on
  if (!at.spot || !at.land) return null
  const { piece } = at.spot
  return (
    <MapSide
      {...{ projectId, identity, canAct, board, piece }}
      island={at.land.island}
      sources={work.sources}
      task={work.phase === 'over' ? undefined : work.task}
      from={piece.kind === 'report' ? snapshot.work.find((t) => t.id === piece.taskId) : undefined}
      own={records}
      onOpen={(key) => press({ at: 'piece', key })}
      onClose={out}
    />
  )
}

/** What a screen reader hears of her work: that it began, and that the report is out. */
function heard(work: Work): string {
  if (!work.task || !work.sheet) return ''
  return work.phase === 'reading' ? 'Sophia is researching' : `The report is ready: ${work.sheet.piece.title}`
}

/** Sophia at work on the map, or what a finished report rests on: the pages, and her words. */
function OnTheMap({ work, now }: { work: Work; now: Now }) {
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
      />
      {says && (
        <p className="map-says" style={placeAt(sheet, z)}>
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
  const { chart, at, now, pointed, goal } = on
  if (pointed) {
    const land = chart.lands.find((l) => l.spots.includes(pointed))
    // Inside its goal it can be read where it is.
    if (!now.found && land === at.land) return null
    const under = now.found ? land?.island.title : pointed.piece.note
    return <Tag at={pointed} z={topOf(pointed.piece, now)} title={pointed.piece.title} under={under} />
  }
  const land = now.found && goal ? chart.lands.find((l) => l.island === goal) : undefined
  return land ? <Tag at={byName(land)} z={TOP} title={land.island.title} under={islandNote(land.island)} /> : null
}

function Tag({ at, z, title, under }: { at: Point; z: number; title: string; under: string | undefined }) {
  return (
    <span className="map-tip" style={placeAt(at, z)} aria-hidden>
      <b>{title}</b>
      {under}
    </span>
  )
}
